/* End-to-end A/V sync of the MP4 export.
   Records a synthetic kick track (known beats) with the debug overlay's beat lamp on, through the real
   export pipeline (MediaRecorder → /api/tomp4 → exports/*.mp4), then measures in the finished file:
   audio kick onsets (ffmpeg → PCM) vs. the frames where the lamp lights (ffmpeg crop + signalstats).
     node tests/export-av-test.js [--headed]            shipped behaviour (with per-export correction)
     MEASURE_ONLY=1 node tests/export-av-test.js         same, but the server only measures (no correction)
     node tests/export-av-test.js --graph               frames drawn at graph time (rejected design, for comparison)
   Needs the game server on :8765 and ffmpeg on PATH. */
const path = require("path"), fs = require("fs"), { execFileSync } = require("child_process");
let pw; try{ pw = require("playwright"); }catch{ pw = require(path.join(require("child_process").execSync("npm root -g").toString().trim(), "playwright")); }
const EXPORTS = path.join(__dirname, "..", "exports");

(async () => {
  const old = process.argv.includes("--graph");   // compare: frames drawn at graph time (rejected design)
  const before = new Set(fs.existsSync(EXPORTS) ? fs.readdirSync(EXPORTS) : []);
  const b = await pw.chromium.launch({ headless: !process.argv.includes("--headed"), args: ["--autoplay-policy=no-user-gesture-required"] });
  const p = await b.newPage(); p.setDefaultTimeout(0); p.on("pageerror", e => console.error("page error:", e.message));
  await p.goto(process.env.MD_URL || "http://127.0.0.1:8765/"); await p.waitForFunction(() => typeof SyncTest !== "undefined" && typeof SongClock !== "undefined" && typeof Spectrum !== "undefined");
  if(process.env.MEASURE_ONLY) await p.evaluate(() => { window.__measureOnly = true; });
  const info = await p.evaluate(async (old) => {
    // irregular gaps (0.45–1.0 s) so every flash pairs with exactly one kick
    const r = SyncTest.rng(9), gaps = Array.from({ length: 40 }, () => 0.45 + 0.55 * r()); let gi = 0;
    const { buffer, truth } = await SyncTest.synthSong(() => 60 / gaps[gi++ % gaps.length], 16, 0, 3);
    await loadAudio(async () => ({ buffer }), old ? "AV test graph" : "AV test", {});
    while(!track || busy) await SyncTest.sleep(100);
    if(window.__measureOnly){ const f0 = window.fetch; window.fetch = (u, o) => f0(String(u).replace("sync=1", "sync=measure"), o); }
    window.__recGraphDomain = old; window.__avMarks = [...truth, track.buffer.duration + 0.6]; Settings.lyrics = false;
    Rec.size = [1280, 720]; startRecording();
    return { truth, detected: track.analysis.beats.map(x => x.t) };
  }, old);
  // wait for the converted file
  let file = null; const t0 = Date.now();
  while(!file && Date.now() - t0 < 180000){ await new Promise(r => setTimeout(r, 1000)); const n = fs.readdirSync(EXPORTS).filter(f => !before.has(f) && f.endsWith(".mp4")); if(n.length) file = path.join(EXPORTS, n[0]); }
  if(!file) throw new Error("no export appeared");
  // the server writes the file while converting: wait until ffprobe can read it and its size is stable
  for(let last = -1, i = 0; i < 120; i++){
    await new Promise(r => setTimeout(r, 1000));
    const size = fs.statSync(file).size; let ok = false;
    try{ execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", file]); ok = true; }catch{}
    if(ok && size === last) break; last = size;
  }
  await b.close();

  // audio onsets (aresample pads to the stream's start time: raw PCM would otherwise drop it)
  const pcm = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vn", "-af", "aresample=async=1:first_pts=0", "-ac", "1", "-ar", "48000", "-f", "s16le", "-"], { maxBuffer: 1 << 28 });
  const sr = 48000, x = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2), win = 48, env = [];
  for(let i = 0; i + win < x.length; i += win){ let s = 0; for(let k = 0; k < win; k++) s += x[i + k] * x[i + k]; env.push(Math.sqrt(s / win)); }
  const peak = Math.max(...env), aOn = [];
  for(let i = 1; i < env.length; i++) if(env[i] > peak * 0.3 && env[i - 1] <= peak * 0.3 && (!aOn.length || i * win / sr - aOn[aOn.length - 1] > 0.25)){
    let j = i; while(j > 0 && env[j - 1] > env[j] * 0.15 && env[j - 1] > peak * 0.02) j--;   // walk back to the attack start
    aOn.push(j * win / sr); }
  // lamp brightness per frame (lamp at 1246,82 for a 1280×720 export: see SyncDebug.draw)
  const st = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", "crop=12:12:6:6,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-", "-an", "-f", "null", "-"], { maxBuffer: 1 << 26 }).toString();
  const fr = []; let pt = null; for(const line of st.split(/\r?\n/)){ const m = line.match(/pts_time:([\d.]+)/); if(m) pt = +m[1]; const y = line.match(/YAVG=([\d.]+)/); if(y && pt !== null) fr.push([pt, +y[1]]); }
  const ys = fr.map(f => f[1]), lo = Math.min(...ys), hi = Math.max(...ys), thr = lo + (hi - lo) * 0.5, vOn = [];
  for(let i = 1; i < fr.length; i++) if(fr[i][1] >= thr && fr[i - 1][1] < thr) vOn.push(fr[i][0]);
  // beats repeat every 0.5 s, so pairing by "nearest" is ambiguous: anchor on the FIRST onsets
  // (music starts after the 3 s lead-in; the lamp's first beat is the first detected beat), then
  // pair the k-th lamp onset with the audio onset nearest to (lamp − that coarse offset)
  const coarse = 0, d = [];
  for(const v of vOn){ let best = null; for(const a of aOn) if(best === null || Math.abs(v - coarse - a) < Math.abs(v - coarse - best)) best = a; if(best !== null && Math.abs(v - coarse - best) < 0.2) d.push(v - best); }
  console.error("first audio onsets", aOn.slice(0, 4).map(x => x.toFixed(3)).join(" "), "| first lamp onsets", vOn.slice(0, 4).map(x => x.toFixed(3)).join(" "));
  if(process.env.SERIES) console.error("lamp−audio over time (s: ms):", vOn.map(v => { let best = null; for(const x of aOn) if(best === null || Math.abs(v - x) < Math.abs(v - best)) best = x; return Math.abs(v - best) < 0.2 ? `${v.toFixed(1)}:${Math.round((v - best) * 1000)}` : null; }).filter(Boolean).join(" "));
  d.sort((a, b) => a - b); const mean = d.reduce((a, b) => a + b, 0) / d.length;
  const fps = fr.length / (fr[fr.length - 1][0] - fr[0][0]);
  const res = { mode: old ? "graph-time frames (rejected)" : "speaker-time frames (shipped)", file: path.basename(file), audioOnsets: aOn.length, lampOnsets: vOn.length, pairs: d.length, videoFps: +fps.toFixed(1),
    lampMinusAudio_mean_ms: +(mean * 1000).toFixed(1), median_ms: +(d[d.length >> 1] * 1000).toFixed(1), idealFrameSampledBias_ms: +(500 / Math.min(fps, 60)).toFixed(1) };
  console.log(JSON.stringify(res));
  if(!process.env.KEEP) fs.unlinkSync(file);   // test artefact
})().catch(e => { console.error(e); process.exit(1); });
