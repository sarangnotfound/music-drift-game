"""Music Drift local server.

Serves the game and fetches audio from YouTube links (via yt-dlp) so the
browser can analyse the beats.

    python server.py          -> open http://localhost:8765
"""
import array
import http.server
import json
import mimetypes
import os
import re
import shutil
import subprocess
import tempfile
import socketserver
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))
EXPORTS = os.path.join(ROOT, "exports")
CACHE = os.path.join(ROOT, "cache")
GTA_IMG = os.path.join(ROOT, "assets", "gta")   # your own images for the city worlds' billboards
GTA_EXT = (".png", ".jpg", ".jpeg", ".webp", ".gif")
PORT = int(os.environ.get("PORT", "8765"))
YT_RE = re.compile(r"^https?://([a-z0-9-]+\.)?(youtube\.com|youtu\.be|music\.youtube\.com)/", re.I)
_lock = threading.Lock()
VERSION = 8          # bump when the API changes; the launcher restarts older servers
_httpd = None
_last_seen = time.time()
ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")

# ---- cloud mode (CLOUD=1, e.g. on Render): an API for the GitHub Pages site ----
# Only the YouTube / lyrics / artwork endpoints, only for the allowed web origins, rate-limited.
CLOUD = os.environ.get("CLOUD") == "1"
ALLOW_ORIGINS = {o.strip() for o in os.environ.get(
    "ALLOW_ORIGINS", "https://sarangnotfound.github.io,http://localhost:8765,http://127.0.0.1:8765").split(",") if o.strip()}
YT_PER_HOUR = int(os.environ.get("YT_PER_HOUR", "15"))     # YouTube fetches per visitor per hour
CACHE_MAX_MB = int(os.environ.get("CACHE_MAX_MB", "400"))
_hits = {}
_hits_lock = threading.Lock()


def rate_ok(ip):
    now = time.time()
    with _hits_lock:
        q = [t for t in _hits.get(ip, []) if now - t < 3600]
        if len(q) >= YT_PER_HOUR:
            _hits[ip] = q
            return False
        q.append(now)
        _hits[ip] = q
        return True


def prune_cache():
    """Keep the download cache under CACHE_MAX_MB (oldest files go first)."""
    try:
        files = [os.path.join(CACHE, f) for f in os.listdir(CACHE)]
        files = [(os.path.getmtime(f), os.path.getsize(f), f) for f in files if os.path.isfile(f)]
    except OSError:
        return
    total = sum(sz for _, sz, _ in files)
    for _, sz, f in sorted(files):
        if total <= CACHE_MAX_MB * 1024 * 1024:
            break
        try:
            os.unlink(f)
            total -= sz
        except OSError:
            pass


def cookie_file():
    """Optional: YouTube cookies (Netscape cookies.txt text) from the YT_COOKIES env var, for when
    YouTube blocks the cloud server with its "confirm you're not a bot" check."""
    text = os.environ.get("YT_COOKIES", "").strip()
    if not text:
        return None
    path = os.path.join(tempfile.gettempdir(), "md_yt_cookies.txt")
    if not os.path.exists(path):
        with open(path, "w", encoding="utf-8") as f:
            f.write(text + "\n")
    return path


def canonical_url(url):
    """Any YouTube / YouTube Music / youtu.be / shorts link -> https://www.youtube.com/watch?v=ID.
    Drops playlist, radio and tracking parameters (list=, drli=, si=, ...)."""
    u = urllib.parse.urlparse(url)
    host = (u.hostname or "").lower()
    vid = None
    if host.endswith("youtu.be"):
        vid = u.path.strip("/").split("/")[0]
    else:
        vid = urllib.parse.parse_qs(u.query).get("v", [None])[0]
        if not vid:
            parts = [x for x in u.path.split("/") if x]
            if len(parts) >= 2 and parts[0] in ("shorts", "live", "embed", "v"):
                vid = parts[1]
    if vid and ID_RE.match(vid):
        return "https://www.youtube.com/watch?v=" + vid
    return url


_YT_ID = re.compile(r"(?:[?&]v=|youtu\.be/|/shorts/|/embed/|/live/)([A-Za-z0-9_-]{11})")


def _cached_audio(vid):
    for ext in ("m4a", "webm", "opus", "mp3", "mp4", "ogg"):
        p = os.path.join(CACHE, f"{vid}.{ext}")
        if os.path.exists(p):
            return p
    return None


def _meta_file(vid):
    return os.path.join(CACHE, vid + ".json")


def fetch_youtube(url):
    """Offline-first: a song whose audio and metadata are cached is served without contacting
    YouTube. If YouTube refuses (e.g. its "confirm you're not a bot" check) but the audio is cached,
    the cached audio is still served (metadata may be missing for songs cached before 2026-11-22)."""
    m = _YT_ID.search(canonical_url(url))
    vid = m.group(1) if m else None
    if vid and _cached_audio(vid) and os.path.exists(_meta_file(vid)):
        try:
            with open(_meta_file(vid), encoding="utf-8") as f:
                return _cached_audio(vid), json.load(f)
        except (OSError, ValueError):
            pass
    try:
        path, meta = _fetch_youtube_online(url)
    except Exception:
        cached = _cached_audio(vid) if vid else None
        if not cached:
            raise
        return cached, {"title": "", "artist": "", "track": "", "thumb": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"}
    if vid:
        try:
            with open(_meta_file(vid), "w", encoding="utf-8") as f:
                json.dump(meta, f)
        except OSError:
            pass
    return path, meta


def _fetch_youtube_online(url):
    try:
        import yt_dlp
    except ImportError:
        raise RuntimeError("yt-dlp is not installed. Run: python -m pip install yt-dlp")

    os.makedirs(CACHE, exist_ok=True)
    opts = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        # m4a/aac decodes in every browser; fall back to any audio stream.
        "format": "bestaudio[ext=m4a]/bestaudio/best",
        "outtmpl": os.path.join(CACHE, "%(id)s.%(ext)s"),
        "max_filesize": 80 * 1024 * 1024,
    }
    if cookie_file():
        opts["cookiefile"] = cookie_file()
    url = canonical_url(url)
    with _lock, yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(url, download=False)
        if info.get("_type") == "playlist" and info.get("entries"):
            info = next(e for e in info["entries"] if e)
        if info.get("duration") and info["duration"] > 20 * 60:
            raise RuntimeError("That video is longer than 20 minutes.")
        path = ydl.prepare_filename(info)
        if not os.path.exists(path):
            info = ydl.extract_info(info.get("webpage_url") or url, download=True)
            path = ydl.prepare_filename(info)
    meta = {
        "title": info.get("title") or "YouTube track",
        "artist": info.get("artist") or info.get("creator") or "",
        "track": info.get("track") or "",
        "thumb": info.get("thumbnail") or "",
    }
    return path, meta


def youtube_captions(url):
    """Timed lines from the video's captions (uploaded first, auto-generated as a fallback)."""
    import yt_dlp
    url = canonical_url(url)
    with yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True, "skip_download": True, "noplaylist": True}) as ydl:
        info = ydl.extract_info(url, download=False)
    lang = (info.get("language") or "en").split("-")[0]

    def pick(tracks):
        if not tracks:
            return None
        keys = list(tracks.keys())
        order = [k for k in keys if k.split("-")[0] == lang] + [k for k in keys if k.startswith("en")] + keys
        for k in order:
            for f in tracks[k]:
                if f.get("ext") == "json3":
                    return k, f["url"]
        return None

    kind, choice = "uploaded", pick(info.get("subtitles"))
    if not choice:
        auto = info.get("automatic_captions") or {}
        orig = {k: v for k, v in auto.items() if k.endswith("-orig")}
        kind, choice = "auto", pick(orig) or pick({k: v for k, v in auto.items() if k.split("-")[0] == lang})
    if not choice:
        return None
    code, _, body = fetch_remote(choice[1])
    if code != 200:
        return None
    lines = []
    for ev in json.loads(body.decode("utf-8", "replace")).get("events", []):
        text = "".join(sg.get("utf8", "") for sg in ev.get("segs") or []).replace("\n", " ").strip()
        text = re.sub(r"\s+", " ", text)
        if not text or re.fullmatch(r"[\[\(♪ ].*[\]\)♪ ]|♪+", text):
            continue
        lines.append({"t": ev.get("tStartMs", 0) / 1000, "text": text.replace("♪", "").strip()})
    lines = [l for l in lines if l["text"]]
    return {"lines": lines, "kind": kind, "lang": choice[0]} if len(lines) >= 4 else None


LRCLIB_PATHS = {"/api/get", "/api/search"}
# Hosts the image proxy may fetch from (album art + YouTube thumbnails).
IMG_HOST_RE = re.compile(r"^(i\d?\.ytimg\.com|img\.youtube\.com|is\d+-ssl\.mzstatic\.com|[a-z0-9-]+\.mzstatic\.com)$", re.I)


def fetch_remote(url, limit=8 * 1024 * 1024):
    req = urllib.request.Request(url, headers={"User-Agent": "MusicDrift/1.0 (local rhythm game)"})
    try:
        with urllib.request.urlopen(req, timeout=12) as r:
            return r.status, r.headers.get("Content-Type", "application/octet-stream"), r.read(limit)
    except urllib.error.HTTPError as e:
        return e.code, "application/json", e.read(limit)


def lrclib(path, params):
    """Proxy to lrclib.net (only used if the browser can't reach it directly)."""
    code, _, body = fetch_remote("https://lrclib.net" + path + "?" + urllib.parse.urlencode(params))
    return code, body


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def end_headers(self):
        # always serve the latest game files (no stale JS/CSS after an update)
        if not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")
        origin = self.headers.get("Origin") if hasattr(self, "headers") and self.headers else None
        if CLOUD and origin in ALLOW_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Expose-Headers", "X-Title, X-Artist, X-Track, X-Thumb")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "86400")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def client_ip(self):
        fwd = self.headers.get("X-Forwarded-For", "")
        return fwd.split(",")[0].strip() if fwd else self.client_address[0]

    def log_message(self, fmt, *args):
        sys.stderr.write("  " + (fmt % args) + "\n")

    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _raw(self, code, ctype, body, cache=False):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        if cache:
            self.send_header("Cache-Control", "max-age=86400")
        self.end_headers()
        self.wfile.write(body)

    def _measure_av(self, ffmpeg, path, tail=4.0):
        """Find the export sync mark in the last `tail` seconds of the converted file: the 30 ms tick
        in the audio and the 150 ms white square at the top-left of the video, both placed at the same
        song time by the game. Returns (video-minus-audio seconds, absolute time of the tick) or None."""
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        ffprobe = shutil.which("ffprobe")
        try:
            dur = float(subprocess.run([ffprobe, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                                       capture_output=True, timeout=30, creationflags=flags).stdout.decode().strip())
            start = max(0.0, dur - tail)
            # absolute times for both: the whole audio is decoded from t=0 (aresample pads to the stream's
            # start time), and video frames keep their original timestamps (-copyts)
            pcm = subprocess.run([ffmpeg, "-v", "error", "-i", path, "-vn", "-af", "aresample=async=1:first_pts=0", "-ac", "1", "-ar", "48000", "-f", "s16le", "-"],
                                 capture_output=True, timeout=120, creationflags=flags).stdout
            a = array.array("h"); a.frombytes(pcm[:len(pcm) // 2 * 2])
            # the mark is the LAST burst in the file (the song's audio has ended by then)
            first = int(start * 48000)
            loud = [first + i for i, v in enumerate(a[first:]) if abs(v) > 8000]
            ta = None
            if loud:
                k = len(loud) - 1
                while k > 0 and loud[k] - loud[k - 1] < 2400:   # same burst: gaps under 50 ms
                    k -= 1
                ta = loud[k] / 48000
            st = subprocess.run([ffmpeg, "-v", "error", "-ss", f"{start:.3f}", "-copyts", "-i", path, "-an", "-vf",
                                 "crop=12:12:6:6,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-", "-f", "null", "-"],
                                capture_output=True, timeout=120, creationflags=flags).stdout.decode("utf-8", "replace")
            frames, pt = [], None
            for line in st.splitlines():
                m = re.search(r"pts_time:([\d.]+)", line)
                if m:
                    pt = float(m.group(1))
                y = re.search(r"YAVG=([\d.]+)", line)
                if y and pt is not None:
                    frames.append((pt, float(y.group(1))))
            if ta is None or len(frames) < 10:
                print(f"export A/V mark: audio tick {'missing' if ta is None else 'ok'}, {len(frames)} video frames", flush=True)
                return None
            ys = sorted(f[1] for f in frames)
            thr = max(ys[len(ys) // 2] + 60, 170)
            lit = [f[0] for f in frames if f[1] >= thr]
            # keep only the last lit run (the mark comes last)
            k = len(lit) - 1
            while k > 0 and lit[k] - lit[k - 1] < 0.1:
                k -= 1
            lit = lit[k:]
            if not lit or lit[-1] - lit[0] > 0.3:
                print(f"export A/V mark: no clean white mark (threshold {thr:.0f}, lit {len(lit)} frames, Y range {ys[0]:.0f}-{ys[-1]:.0f})", flush=True)
                return None
            # the converted file is constant 60 fps (duplicated frames carry no new timing), so the
            # first lit frame is late by 0..1 frame of the ORIGINAL capture; the lit run is 150 ms long,
            # so its centre minus 75 ms estimates the mark's start without that bias
            tv = (lit[0] + lit[-1] + 1 / 60) / 2 - 0.075
            d = tv - ta
            print(f"export A/V mark: audio {ta:.4f}s video {tv:.4f}s (lit {len(lit)} frames)", flush=True)
            return (d, ta) if abs(d) < 0.15 else None   # larger gaps mean a misdetection: leave the file alone
        except Exception as e:
            print(f"export A/V mark: error {e!r}", flush=True)
            return None

    def do_POST(self):
        global _last_seen
        _last_seen = time.time()
        parsed = urllib.parse.urlparse(self.path)
        if CLOUD:   # uploads (MP4 export, images) are for the local game only
            return self._json(404, {"error": "not available on the web server"})
        if parsed.path == "/api/gtaimages":
            # save one picked image into assets/gta (Settings -> Worlds -> City billboard images)
            length = int(self.headers.get("Content-Length") or 0)
            if length <= 0 or length > 15 * 1024 ** 2:
                return self._json(400, {"error": "image must be under 15 MB"})
            name = urllib.parse.parse_qs(parsed.query).get("name", ["image.png"])[0]
            name = re.sub(r'[^A-Za-z0-9 ._-]+', "", os.path.basename(name)).strip()[:80] or "image.png"
            if not name.lower().endswith(GTA_EXT):
                return self._json(400, {"error": "use a png, jpg, webp or gif"})
            os.makedirs(GTA_IMG, exist_ok=True)
            with open(os.path.join(GTA_IMG, name), "wb") as f:
                f.write(self.rfile.read(length))
            return self._json(200, {"ok": True, "url": "assets/gta/" + urllib.parse.quote(name)})
        if parsed.path != "/api/tomp4":
            return self._json(404, {"error": "not found"})
        ffmpeg = shutil.which("ffmpeg")
        if not ffmpeg:
            return self._json(501, {"error": "ffmpeg is not installed"})
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > 4 * 1024 ** 3:
            return self._json(400, {"error": "bad upload size"})
        name = urllib.parse.parse_qs(parsed.query).get("name", ["Music Drift"])[0]
        name = re.sub(r'[\\/:*?"<>|]+', "", name).strip()[:120] or "Music Drift"
        os.makedirs(CACHE, exist_ok=True)
        os.makedirs(EXPORTS, exist_ok=True)
        src = tempfile.NamedTemporaryFile(dir=CACHE, suffix=".rec", delete=False)
        try:
            left = length
            while left > 0:
                chunk = self.rfile.read(min(1 << 20, left))
                if not chunk:
                    break
                src.write(chunk)
                left -= len(chunk)
            src.close()
            out = os.path.join(EXPORTS, name + ".mp4")
            n = 2
            while os.path.exists(out):
                out = os.path.join(EXPORTS, f"{name} ({n}).mp4")
                n += 1
            # constant 60 fps H.264 + AAC, web-optimised: plays everywhere (phones, editors, social apps)
            q = urllib.parse.parse_qs(parsed.query)
            cmd = [ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-i", src.name,
                   "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-r", "60",
                   "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out]
            res = subprocess.run(cmd, capture_output=True, timeout=3600,
                                 creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            if res.returncode != 0 or not os.path.exists(out):
                return self._json(500, {"error": res.stderr.decode("utf-8", "replace")[-300:]})
            av = None
            if q.get("sync", ["0"])[0] in ("1", "measure"):
                m = self._measure_av(ffmpeg, out)
                try:
                    fallback = float(q.get("mark", [""])[0])   # client's estimate of the mark (s into the recording)
                except ValueError:
                    fallback = None
                if m is None and fallback:
                    m = (0.0, fallback)   # not measurable: no shift, but still cut the mark off
                if m is not None and q.get("sync", ["0"])[0] == "1":
                    d, tick = m
                    # the single-mark measurement is good to about ±15 ms; only gaps clearly larger than
                    # that are corrected (measured on the dev machine: uncorrected exports within ~15 ms)
                    if abs(d) < 0.025:
                        d = 0.0
                    # Chrome captures canvas frames later than audio: delay the audio by the measured gap
                    # (or the video, if it is ever the other way round), and end the file just before the mark.
                    tmp = out + ".sync.mp4"
                    shift_a, shift_v = (d, 0.0) if d > 0 else (0.0, -d)
                    remux = [ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
                             "-itsoffset", f"{shift_v:.4f}", "-i", out, "-itsoffset", f"{shift_a:.4f}", "-i", out,
                             "-map", "0:v:0", "-map", "1:a:0", "-c", "copy", "-t", f"{tick + max(shift_a, shift_v) - 0.05:.3f}",
                             "-movflags", "+faststart", tmp]
                    r2 = subprocess.run(remux, capture_output=True, timeout=600, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
                    if r2.returncode == 0 and os.path.exists(tmp):
                        os.replace(tmp, out); av = d
                    else:
                        try:
                            os.unlink(tmp)
                        except OSError:
                            pass
                print(f"export A/V sync: {'mark not trimmed' if av is None else ('within tolerance, mark trimmed' if av == 0 else f'video was {av * 1000:+.1f} ms vs audio, corrected, mark trimmed')}", flush=True)
            with open(out, "rb") as f:
                data = f.read()
            self.send_response(200)
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("X-Saved-As", urllib.parse.quote(os.path.relpath(out, ROOT)))
            if av is not None:
                self.send_header("X-AV-Offset", f"{av * 1000:.1f}")
            self.end_headers()
            self.wfile.write(data)
        finally:
            try:
                os.unlink(src.name)
            except OSError:
                pass

    def do_GET(self):
        global _last_seen
        _last_seen = time.time()
        parsed = urllib.parse.urlparse(self.path)
        if CLOUD:
            if parsed.path == "/":
                return self._raw(200, "text/plain; charset=utf-8", b"Music Drift API: https://sarangnotfound.github.io/music-drift-game/")
            if not parsed.path.startswith("/api/") or parsed.path in ("/api/quit", "/api/gtaimages"):
                return self._json(404, {"error": "not found"})
            if parsed.path == "/api/yt" and not rate_ok(self.client_ip()):
                return self._json(429, {"error": f"Too many YouTube songs this hour (limit {YT_PER_HOUR}). Try again later, or load an audio file."})
        if parsed.path == "/api/ping":
            return self._json(200, {"ok": True, "v": VERSION, "cloud": CLOUD})
        if parsed.path == "/api/quit":
            # used by the launcher to replace an outdated server
            threading.Thread(target=_httpd.shutdown, daemon=True).start()
            return self._json(200, {"ok": True})
        if parsed.path == "/api/gtaimages":
            os.makedirs(GTA_IMG, exist_ok=True)
            files = sorted(f for f in os.listdir(GTA_IMG) if f.lower().endswith(GTA_EXT))
            return self._json(200, {"images": ["assets/gta/" + urllib.parse.quote(f) for f in files]})
        if parsed.path == "/api/yt":
            url = urllib.parse.parse_qs(parsed.query).get("url", [""])[0].strip()
            if not YT_RE.match(url):
                return self._json(400, {"error": "Please paste a youtube.com or youtu.be link."})
            try:
                path, meta = fetch_youtube(url)
            except Exception as e:  # noqa: BLE001 - report any yt-dlp failure to the page
                msg = re.sub(r"\x1b\[[0-9;]*m", "", str(e)).replace("ERROR: ", "")
                return self._json(500, {"error": msg[:300]})
            with open(path, "rb") as f:
                data = f.read()
            if CLOUD:
                prune_cache()
            self.send_response(200)
            self.send_header("Content-Type", mimetypes.guess_type(path)[0] or "audio/mp4")
            self.send_header("Content-Length", str(len(data)))
            for k in ("title", "artist", "track", "thumb"):
                self.send_header("X-" + k.capitalize(), urllib.parse.quote(meta[k]))
            self.end_headers()
            self.wfile.write(data)
            return
        if parsed.path == "/api/lrclib":
            q = dict(urllib.parse.parse_qsl(parsed.query))
            path = q.pop("path", "")
            if path not in LRCLIB_PATHS:
                return self._json(400, {"error": "bad path"})
            try:
                code, body = lrclib(path, q)
            except Exception as e:  # noqa: BLE001
                return self._json(502, {"error": str(e)[:200]})
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if parsed.path == "/api/ytsubs":
            url = urllib.parse.parse_qs(parsed.query).get("url", [""])[0].strip()
            if not YT_RE.match(url):
                return self._json(400, {"error": "not a YouTube link"})
            try:
                res = youtube_captions(url)
            except Exception as e:  # noqa: BLE001
                return self._json(502, {"error": str(e)[:200]})
            return self._json(200, res or {"lines": []})
        if parsed.path == "/api/itunes":
            q = dict(urllib.parse.parse_qsl(parsed.query))
            params = {"term": q.get("term", "")[:200], "entity": "song", "limit": q.get("limit", "8")}
            try:
                code, ctype, body = fetch_remote("https://itunes.apple.com/search?" + urllib.parse.urlencode(params))
            except Exception as e:  # noqa: BLE001
                return self._json(502, {"error": str(e)[:200]})
            return self._raw(code, "application/json", body)
        if parsed.path == "/api/img":
            url = urllib.parse.parse_qs(parsed.query).get("url", [""])[0]
            host = urllib.parse.urlparse(url).hostname or ""
            if not url.startswith("https://") or not IMG_HOST_RE.match(host):
                return self._json(400, {"error": "image host not allowed"})
            try:
                code, ctype, body = fetch_remote(url)
            except Exception as e:  # noqa: BLE001
                return self._json(502, {"error": str(e)[:200]})
            if not ctype.startswith("image/"):
                return self._json(502, {"error": "not an image"})
            return self._raw(code, ctype, body, cache=True)
        if parsed.path.startswith("/cache/"):
            return self._json(404, {"error": "not found"})
        return super().do_GET()


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def idle_watch(httpd, minutes):
    """When started by the launcher (hidden), quit after the game has been closed for a while."""
    while True:
        time.sleep(30)
        if time.time() - _last_seen > minutes * 60:
            httpd.shutdown()
            return


if __name__ == "__main__":
    if sys.stdout is None or sys.stderr is None:  # started hidden (pythonw): log to a file instead
        os.makedirs(CACHE, exist_ok=True)
        sys.stdout = sys.stderr = open(os.path.join(CACHE, "server.log"), "a", buffering=1, encoding="utf-8")
    idle = None
    if "--idle-exit" in sys.argv:
        i = sys.argv.index("--idle-exit")
        idle = float(sys.argv[i + 1]) if i + 1 < len(sys.argv) else 15
    with Server(("0.0.0.0" if CLOUD else "127.0.0.1", PORT), Handler) as httpd:
        _httpd = httpd
        if idle:
            threading.Thread(target=idle_watch, args=(httpd, idle), daemon=True).start()
        link = f"http://localhost:{PORT}"
        print(f"\n  Music Drift running at {link}  (Ctrl+C to stop)\n")
        if "--no-browser" not in sys.argv and not CLOUD:
            threading.Timer(0.6, lambda: webbrowser.open(link)).start()
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
