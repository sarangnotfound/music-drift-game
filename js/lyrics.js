"use strict";
/* Time-synced lyrics: fetched from LRCLIB (free, open lyrics database) or
   loaded from a .lrc file, drawn karaoke-style in the sky. */

const Lyrics = {
  lines: null,       // [{t, text}]
  shift: 0,          // seconds: + shows lyrics later
  source: "",
  key: "",
  get enabled(){ return Settings.lyrics; },
  set(lines, source){ this.lines = lines && lines.length ? lines : null; this.source = source || ""; },
  clear(){ this.lines = null; this.source = ""; this.shift = 0; },
  saveShift(){ if(this.key) store.set("lyrShift_" + this.key, this.shift); }
};

function parseLRC(text){
  const out = []; let offset = 0;
  for(const raw of text.split(/\r?\n/)){
    const off = raw.match(/^\[offset:\s*([+-]?\d+)\]/i); if(off){ offset = +off[1] / 1000; continue; }
    const times = [...raw.matchAll(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g)];
    if(!times.length) continue;
    // strip timestamps incl. enhanced word-level <mm:ss.xx> tags
    const content = raw.replace(/\[[^\]]*\]/g, "").replace(/<\d+:\d+(?:\.\d+)?>/g, "").trim();
    for(const m of times) out.push({ t: +m[1] * 60 + parseFloat(m[2].replace(":", ".")) - offset, text: content });
  }
  return out.sort((a, b) => a.t - b.t);
}

function cleanTitle(s){
  return s
    .replace(/\.(mp3|wav|ogg|m4a|flac|aac|webm|opus)$/i, "")
    .replace(/[([](?:[^)\]]*?)(official|video|audio|lyric|visuali[sz]er|\bmv\b|\bhd\b|\b4k\b|remaster|explicit|clean)(?:[^)\]]*)[)\]]/gi, "")
    .replace(/\b(official\s+(music\s+)?video|official\s+audio|lyrics?\s+video|lyrics?)\b/gi, "")
    .replace(/\s+(ft|feat|featuring)\.?\s+[^-–—(]*/i, " ")
    .replace(/_/g, " ").replace(/\s{2,}/g, " ").trim();
}

function guessArtistTrack(title, meta){
  if(meta && meta.artist && meta.track) return { artist: meta.artist.split(/,\s*/)[0], track: cleanTitle(meta.track) };
  const c = cleanTitle(title), parts = c.split(/\s+[-–—|]\s+/);
  if(parts.length >= 2) return { artist: parts[0].trim(), track: parts.slice(1).join(" ").trim() };
  return { artist: "", track: c };
}

async function lrclib(path, params){
  const qs = new URLSearchParams(params).toString();
  try{
    const r = await fetch("https://lrclib.net" + path + "?" + qs);
    if(r.status === 404) return null;
    if(r.ok) return r.json();
  }catch{ /* CORS/network: fall back to the local proxy */ }
  if(typeof serverOK !== "undefined" && serverOK){
    const r = await fetch(apiUrl("/api/lrclib?path=") + encodeURIComponent(path) + "&" + qs);
    if(r.ok) return r.json();
  }
  return null;
}

/** Finds synced lyrics; returns {lines, label, duration} or null. */
async function findLyrics(title, meta, duration){
  const { artist, track } = guessArtistTrack(title, meta);
  if(!track) return null;
  const pick = list => {
    const ok = (list || []).filter(x => x && x.syncedLyrics && !x.instrumental);
    if(!ok.length) return null;
    ok.sort((a, b) => Math.abs((a.duration || 0) - duration) - Math.abs((b.duration || 0) - duration));
    return Math.abs((ok[0].duration || duration) - duration) < 25 ? ok[0] : null;
  };
  let hit = null;
  if(artist){
    const r = await lrclib("/api/get", { artist_name: artist, track_name: track, duration: Math.round(duration) });
    if(r && r.syncedLyrics) hit = r;
    if(!hit) hit = pick(await lrclib("/api/search", { track_name: track, artist_name: artist }));
  }
  if(!hit) hit = pick(await lrclib("/api/search", { q: (artist + " " + track).trim() }));
  if(!hit) return null;
  return { lines: parseLRC(hit.syncedLyrics), label: `${hit.artistName} — ${hit.trackName}`, duration: hit.duration || duration };
}

/** Guess a start offset when a music video has a longer intro than the album version. */
function guessLyricShift(audioDur, lyricDur, firstMusic){
  const diff = audioDur - lyricDur;
  if(diff > 2.5 && firstMusic >= diff - 1.5) return Math.round(diff * 4) / 4;
  return 0;
}

function lyricIndex(t){
  const L = Lyrics.lines; let lo = 0, hi = L.length - 1, ans = -1;
  while(lo <= hi){ const m = (lo + hi) >> 1; if(L[m].t <= t){ ans = m; lo = m + 1; } else hi = m - 1; }
  return ans;
}

function fitFont(g, text, px, maxW, weight = 800){
  let size = px;
  g.font = `${weight} ${size}px Inter, system-ui, sans-serif`;
  const w = g.measureText(text).width;
  if(w > maxW){ size = Math.max(12, Math.floor(size * maxW / w)); g.font = `${weight} ${size}px Inter, system-ui, sans-serif`; }
  return size;
}

/* ---------------- kinetic lyrics ----------------
   Whole line rises in word by word, upcoming words dim, sung words solid,
   the current word lifts in the world's lyric colour. Overdrive adds a beat
   pulse and a hairline colour split on the active word. */
const LY = { idx: -2, layout: null, exit: null };

function layoutLine(g, text, px, maxW){
  const font = s => `800 ${s}px Inter, system-ui, sans-serif`;
  let size = px; g.font = font(size);
  const words = text.split(/\s+/).filter(Boolean);
  const space = () => g.measureText(" ").width;
  const widths = () => words.map(w => g.measureText(w).width);
  let ws = widths(), total = ws.reduce((a, b) => a + b, 0) + space() * (words.length - 1);
  // wrap into two balanced rows if long, then shrink to fit
  let rows = [words.map((_, i) => i)];
  if(total > maxW && words.length > 3){
    let acc = 0, split = 1;
    for(let i = 0; i < words.length; i++){ acc += ws[i] + space(); if(acc >= total / 2){ split = i + 1; break; } }
    rows = [words.slice(0, split).map((_, i) => i), words.slice(split).map((_, i) => i + split)];
  }
  const rowW = r => r.reduce((a, i) => a + ws[i], 0) + space() * (r.length - 1);
  const widest = Math.max(...rows.map(rowW));
  if(widest > maxW){ size = Math.max(14, Math.floor(size * maxW / widest)); g.font = font(size); ws = widths(); }
  const lh = size * 1.25, out = [];
  rows.forEach((r, ri) => {
    let x = -rowW(r) / 2;
    for(const i of r){ out[i] = { text: words[i], x: x + ws[i] / 2, y: (ri - (rows.length - 1) / 2) * lh, w: ws[i] }; x += ws[i] + space(); }
  });
  const tot = words.reduce((s, w) => s + w.length + 1, 0); let acc = 0;
  for(const w of out){ w.f0 = acc / tot; acc += w.text.length + 1; w.f1 = acc / tot; }
  return { text, size, words: out, font: font(size), height: lh * rows.length };
}

function drawLyrics(g, v){
  if(!Lyrics.enabled || !Lyrics.lines) return;
  const { pal, pulse, gy, sec } = v, hyper = v.hyper || 0, lt = v.t - Lyrics.shift, L = Lyrics.lines;
  const i = lyricIndex(lt), maxW = Math.min(W * 0.8, 900 * S), cy = gy * 0.28;
  g.textAlign = "center"; g.textBaseline = "middle";

  if(i !== LY.idx){
    if(LY.layout && i > LY.idx) LY.exit = { layout: LY.layout, t0: sec };
    LY.idx = i; LY.layout = null;
  }
  // outgoing line drifts up and fades
  if(LY.exit){
    const e = (sec - LY.exit.t0) / 0.32;
    if(e >= 1) LY.exit = null;
    else {
      const lay = LY.exit.layout; g.font = lay.font; g.globalAlpha = 1 - easeOutCubic(e); g.fillStyle = "#fff";
      for(const w of lay.words) g.fillText(w.text, W / 2 + w.x, cy + w.y - easeOutCubic(e) * 26 * S);
      g.globalAlpha = 1;
    }
  }

  const cur = i >= 0 ? L[i] : null, nxt = L[i + 1];
  if(!cur || !cur.text){
    // waiting for vocals: three dots fill up as the next line approaches
    const until = nxt ? nxt.t - lt : 99, prevT = cur ? cur.t : 0, span = nxt ? Math.min(4, nxt.t - prevT) : 4;
    if(until < 4 && nxt && nxt.text){
      const p = clamp(1 - until / span, 0, 1);
      for(let d = 0; d < 3; d++){
        const fill = clamp(p * 3 - d, 0, 1), x = W / 2 + (d - 1) * 22 * S;
        g.fillStyle = "rgba(255,255,255,.2)"; g.beginPath(); g.arc(x, cy, 5 * S, 0, 7); g.fill();
        g.fillStyle = css(pal.lyric, fill); g.beginPath(); g.arc(x, cy, 5 * S * (0.6 + 0.4 * fill), 0, 7); g.fill();
      }
      fitFont(g, nxt.text, Math.round(18 * S), maxW, 600);
      g.fillStyle = "rgba(255,255,255,.4)"; g.fillText(nxt.text, W / 2, cy + 40 * S);
    }
    return;
  }

  const px = Math.round(40 * S);
  if(!LY.layout || LY.layout.text !== cur.text){ LY.layout = layoutLine(g, cur.text, px, maxW); }
  const lay = LY.layout;
  const span = nxt ? nxt.t - cur.t : 4, age = lt - cur.t;
  const sweep = Math.min(span * 0.88, Math.max(0.7, cur.text.length * 0.07));
  const prog = clamp(age / sweep, 0, 1);

  g.font = lay.font;
  g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 14 * S; g.shadowOffsetY = 2 * S;
  lay.words.forEach((w, wi) => {
    const enter = easeOutCubic(clamp((age - wi * 0.035) / 0.35, 0, 1));
    if(enter <= 0) return;
    const sung = prog >= w.f1, active = prog >= w.f0 && prog < w.f1;
    const local = active ? (prog - w.f0) / (w.f1 - w.f0) : 0;
    const pop = active ? 1 + 0.07 * Math.sin(Math.min(1, local * 2.5) * Math.PI / 2) : 1;
    const beat = 1 + hyper * 0.035 * pulse * Settings.k;
    const lift = active ? -3 * S : 0;
    const x = W / 2 + w.x, y = cy + w.y + (1 - enter) * 16 * S + lift;
    g.save(); g.translate(x, y); g.scale(pop * beat, pop * beat);
    if(active && hyper > 0.2 && Settings.k > 0.5){
      g.shadowBlur = 0; g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.5 * hyper * enter;
      g.fillStyle = "#ff3355"; g.fillText(w.text, -2 * S, 0);
      g.fillStyle = "#33ddff"; g.fillText(w.text, 2 * S, 0);
      g.globalCompositeOperation = "source-over"; g.shadowBlur = 14 * S;
    }
    g.globalAlpha = enter * (sung ? 1 : active ? 1 : 0.38);
    g.fillStyle = active ? css(pal.lyric) : "#ffffff";
    g.fillText(w.text, 0, 0);
    g.restore();
  });
  g.shadowBlur = 0; g.shadowOffsetY = 0; g.globalAlpha = 1;

  if(nxt && nxt.text){
    const k = easeOutCubic(clamp(age / 0.5, 0, 1));
    g.globalAlpha = 0.34 * k;
    fitFont(g, nxt.text, Math.round(17 * S), maxW, 600); g.fillStyle = "#fff";
    g.fillText(nxt.text, W / 2, cy + lay.height / 2 + 26 * S);
    g.globalAlpha = 1;
  }
}
