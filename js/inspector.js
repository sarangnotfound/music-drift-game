"use strict";
/* Beatmap Inspector (tools/inspector.html) — a development tool, not part of the game UI.

   Shows exactly what the game uses: the same analyze() / buildChart(), the same per-song keys and
   offsets, and playback through the same SongClock. Lanes, top to bottom:
     overview · time ruler (drag = scrub) · waveform (+ beat grid: downbeats gold, beats without an
     audible event dashed orange) · game objects (colour = rhythmic level) · local tempo ·
     spectrogram (Web Worker) · onset curve + onset events (colour = kick/snare/hat/tonal; hollow =
     off the rhythm grid) · ground truth (when present)
   Shift+drag selects a section (stats + loop playback). Beatmap settings regenerate live.
   Beat times are edited as "corrected beats" (saved per song → BeatEdits, used by the game) plus
   the per-song beatmap offset (Beatmap offset, also adjustable in-game with the F3 overlay). */

const I = {
  buf: null, mono: null, sr: 44100, dur: 0, title: "", key: "", an: null, analyzeMs: 0,
  detected: [], beats: [], offset: 0, onsets: [], notes: [], truth: null, truthSource: "", acc: null,
  phase: 0, undo: [], savedSig: "", sel: -1, hoverT: 0, R: null, downSet: new Set(), downbeatAt: null, chartOpts: {}, selA: null, selB: null,
  view: { t0: 0, z: 40 }, playing: false, music: null, clickNodes: [], schedUpTo: 0,
  peaks: null, overview: null, lanes: null, dirty: true,
  spec: { worker: null, tiles: new Map(), pending: new Set(), order: [] }
};
const cv = $("cv"), g = cv.getContext("2d");
let cw = 0, ch = 0, dpr = 1;
const TILE = 256, ROWS = 160, MIN_SPP = 0.0002;
const sppOf = z => MIN_SPP * Math.pow(2, z / 4);
const spp = () => sppOf(I.view.z);
const fmt = t => { const s = Math.max(0, t), m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(3).padStart(6, "0")}`; };
const eff = () => I.beats.map(t => t + I.offset);
const setStatus = s => { $("status").textContent = s; };
const prog = p => { $("prog").style.width = (p * 100).toFixed(1) + "%"; };

/* ------------------------------------------------------------ layout */
function resize(){
  const r = $("stage").getBoundingClientRect(); dpr = Math.min(2, window.devicePixelRatio || 1);
  cw = Math.max(200, Math.floor(r.width)); ch = Math.max(240, Math.floor(r.height));
  cv.width = cw * dpr; cv.height = ch * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const L = {}; let y = 0; const add = (k, h) => { L[k] = { y, h }; y += h; };
  add("overview", 44); y += 4; add("ruler", 18);
  const truthH = I.truth ? 30 : 0, rest = ch - y - 26 - 40 - 78 - truthH;
  add("wave", Math.round(rest * 0.34)); add("notes", 26); add("tempo", 40); add("spec", rest - Math.round(rest * 0.34)); add("env", 78);
  if(truthH) add("truth", truthH);
  I.lanes = L; I.overview = null; I.dirty = true;
}
const laneAt = y => { for(const [k, l] of Object.entries(I.lanes)) if(y >= l.y && y < l.y + l.h) return k; return null; };
const xOf = t => (t - I.view.t0) / spp();
const tOf = x => I.view.t0 + x * spp();
function clampView(){ const span = cw * spp(); I.view.t0 = clamp(I.view.t0, -0.5, Math.max(-0.5, I.dur - span + 0.5)); }
function fit(){ if(!I.dur) return; I.view.z = clamp(Math.ceil(4 * Math.log2((I.dur + 1) / cw / MIN_SPP)), 0, 80); I.view.t0 = -0.5; clampView(); I.dirty = true; }
function zoomAt(dz, x){ const t = tOf(x); I.view.z = clamp(I.view.z + dz, 0, 80); I.view.t0 = t - x * spp(); clampView(); I.dirty = true; }

/* ------------------------------------------------------------ loading */
async function loadBuffer(getBuffer, title){
  stop(); setStatus("Loading…"); prog(0.02);
  try{
    const res = await getBuffer(); if(!res) return;
    const buf = res.buffer, ctx = audioCtx();
    I.source = res.source || null;
    I.buf = buf; I.sr = buf.sampleRate; I.dur = buf.duration; I.title = res.title || title;
    I.key = I.title + "_" + Math.round(buf.duration);              // same key the game uses
    const mono = new Float32Array(buf.length), nc = buf.numberOfChannels;
    for(let c = 0; c < nc; c++){ const d = buf.getChannelData(c); for(let i = 0; i < d.length; i++) mono[i] += d[i] / nc; }
    I.mono = mono; buildPeaks();
    setStatus("Analysing (same analyze() as the game)…");
    const t0 = performance.now(); I.an = await analyze(buf, p => prog(0.05 + p * 0.9)); I.analyzeMs = performance.now() - t0;
    I.detected = I.an.beats.map(b => b.t); I.phase = downbeatPhase(I.an);
    const ed = BeatEdits.get(I.key);
    I.beats = ed ? ed.beats.slice() : I.detected.slice();
    I.offset = Beatmap.offset({ key: I.key });
    I.downbeatAt = BeatEdits.getDownbeat(I.key);
    I.chartOpts = store.get("chartopt:" + I.key, {}); settingsUI();
    I.savedSig = sig(); I.undo = []; I.sel = -1; I.selA = I.selB = null;
    I.onsets = findOnsets(I.an);
    I.truth = res.truth || null; I.truthSource = res.truth ? "synthetic (exact)" : "";
    startSpecWorker();
    resize(); fit(); recompute();
    $("playBtn").disabled = false; prog(1); setTimeout(() => prog(0), 600);
    setStatus(`${I.title} — ${I.detected.length} beats detected${ed ? ", your saved corrections loaded" : ""}.`);
  }catch(e){ console.error(e); setStatus("Couldn't load: " + (e.message || e)); prog(0); }
}
function buildPeaks(){
  const B = 64, n = Math.ceil(I.mono.length / B), mn = new Float32Array(n), mx = new Float32Array(n);
  for(let b = 0; b < n; b++){ let lo = 1, hi = -1; const e = Math.min(I.mono.length, (b + 1) * B); for(let i = b * B; i < e; i++){ const v = I.mono[i]; if(v < lo) lo = v; if(v > hi) hi = v; } mn[b] = lo; mx[b] = hi; }
  I.peaks = { B, mn, mx };
}
/** Onsets = local maxima of the game's onset envelope above a fixed level (shared helper in analysis.js). */
const findOnsets = an => envOnsets(an, 1.5);
const sig = () => I.beats.length + ":" + I.beats.reduce((a, b) => a + b, 0).toFixed(5) + ":" + I.offset.toFixed(4) + ":" + I.downbeatAt + ":" + JSON.stringify(I.chartOpts);

const loadFile = f => loadBuffer(async () => ({ buffer: await audioCtx().decodeAudioData(await f.arrayBuffer()), source: { kind: "file", name: f.name } }), f.name.replace(/\.[^.]+$/, ""));
$("file").onchange = e => { const f = e.target.files[0]; if(f) loadFile(f); e.target.value = ""; };
$("ytBtn").onclick = () => {
  const url = $("yt").value.trim(); if(!url) return setStatus("Paste a YouTube link first.");
  loadBuffer(async () => {
    setStatus("Downloading from YouTube (game server)…");
    const r = await fetch("/api/yt?url=" + encodeURIComponent(/^https?:/i.test(url) ? url : "https://" + url));
    if(!r.ok){ let m = "download failed"; try{ m = (await r.json()).error || m; }catch{} throw new Error(m); }
    const h = k => { const v = r.headers.get(k); return v ? decodeURIComponent(v) : ""; };
    const title = h("X-Title") || "YouTube track";
    return { buffer: await audioCtx().decodeAudioData(await r.arrayBuffer()), title, source: { kind: "yt", url } };
  }, "YouTube track");
};
$("demoBtn").onclick = () => loadBuffer(async () => ({ buffer: await makeDemo(), title: "Demo Track", source: { kind: "demo" } }), "Demo Track");
$("synth").innerHTML = BeatSuite.PRESETS.map(p => `<option value="${p.id}">${p.name}</option>`).join("");
$("synthBtn").onclick = () => { const p = BeatSuite.preset($("synth").value); loadBuffer(async () => { setStatus("Synthesising " + p.name + "…"); const { buffer, truth } = await BeatSuite.make(p); return { buffer, truth, title: "Synthetic: " + p.name, source: { kind: "synthetic", id: p.id } }; }, p.name); };
$("stage").addEventListener("dragover", e => e.preventDefault());
$("stage").addEventListener("drop", e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if(f) loadFile(f); });

/* ------------------------------------------------------------ derived data */
let recomputeTimer = 0;
function recompute(){
  clearTimeout(recomputeTimer);
  recomputeTimer = setTimeout(() => {
    if(!I.an) return;
    const e = eff();
    try{
      const an2 = { ...I.an, beats: BeatEdits.toBeats(I.an.beats, e), downbeatAt: I.downbeatAt === null ? null : I.downbeatAt + I.offset };
      I.R = labelRhythm(an2); I.downSet = new Set(I.R.downbeats);
      I.onsets = I.R.events;
      I.notes = buildChart(an2, $("diff").value, I.chartOpts).notes;
    }catch(err){ console.warn(err); I.notes = []; }
    I.acc = I.truth ? BeatMetrics.evaluate(e, I.truth) : null;
    I.extraSet = new Set(I.acc ? I.acc.extras.map(t => t.toFixed(5)) : []);
    panels(); I.dirty = true;
  }, 60);
  panels(); I.dirty = true;
}
$("diff").onchange = recompute;

function panels(){
  if(!I.an) return;
  const e = eff(), local = e.map((_, i) => Beatmap.localBpm(e, i)).filter(Boolean).sort((a, b) => a - b);
  const kv = (el, rows) => { $(el).innerHTML = rows.map(([k, v]) => `<span>${k}</span><span>${v}</span>`).join(""); };
  const ed = BeatEdits.get(I.key);
  kv("songKv", [["title", esc(I.title)], ["key", esc(I.key)], ["length", fmt(I.dur)], ["rate", I.sr + " Hz"],
    ["bpm", `${I.an.bpm.toFixed(1)} global` + (local.length ? ` · ${Math.round(local[Math.floor(local.length * 0.05)])}–${Math.round(local[Math.floor(local.length * 0.95)])} local` : "")],
    ["beats", `${I.detected.length} detected · ${I.beats.length} current`], ["onsets", I.onsets.length],
    ["snap", I.an.sync ? `${I.an.sync.snapped}/${I.an.sync.total} to transients, grid ${(I.an.sync.global * 1000).toFixed(1)} ms` : "-"],
    ["analyze", Math.round(I.analyzeMs) + " ms"], ["notes", `${I.notes.length} (${$("diff").value})`]]);
  const changed = sig() !== I.savedSig;
  kv("corrKv", [["offset", `${(I.offset * 1000).toFixed(1)} ms`], ["edited", `${countEdits()} beats differ from detection`],
    ["saved", ed ? `corrections saved ${ed.saved.slice(0, 16).replace("T", " ")}` : "no saved corrections"], ["state", changed ? "<span class='fail'>unsaved changes</span>" : "<span class='ok'>in sync with the game</span>"]]);
  if(I.sel >= 0 && I.sel < I.beats.length){
    const t = I.beats[I.sel] + I.offset, d = nearestDetected(I.beats[I.sel]), on = nearestOnset(t);
    const bi = I.R && I.R.beatInfo[I.sel];
    kv("selKv", [["beat", `#${I.sel}${I.downSet.has(I.sel) ? " (downbeat)" : ""}${bi && !bi.supported ? " · <span class='fail'>no audible event</span>" : ""}`], ["time", fmt(t)],
      ["vs detected", d === null ? "added" : `${((I.beats[I.sel] - d) * 1000).toFixed(1)} ms`], ["nearest onset", on ? `${((on.t - t) * 1000).toFixed(1)} ms away` : "-"],
      ["local bpm", Beatmap.localBpm(e, I.sel).toFixed(1)]]);
  } else kv("selKv", [["none", "<span class='dim'>click a beat line</span>"]]);
  if(I.acc){
    const a = I.acc, cls = a.F >= 0.95 ? "ok" : a.F >= 0.85 ? "" : "fail";
    kv("acc", [["truth", `${a.truthBeats} beats · ${esc(I.truthSource)}`], ["F-measure", `<b class="${cls}">${a.F.toFixed(3)}</b> (±${a.tolerance_ms} ms)`],
      ["precision", a.precision.toFixed(3)], ["recall", a.recall.toFixed(3)], ["continuity", a.continuity.toFixed(3)],
      ["timing", `median ${a.timing_ms.median} · p95 |${a.timing_ms.p95Abs}| · max |${a.timing_ms.maxAbs}| ms`],
      ["tempo", `${a.tempo.estimatedBpm} vs ${a.tempo.truthBpm} (×${a.tempo.ratio})`], ["misses", `${a.truthBeats - a.hits} missed · ${a.extras.length} extra`]]);
  } else $("acc").innerHTML = `<span class="dim">no ground truth</span><span></span>`;
  if(I.R && I.R.confidence){
    const c = I.R.confidence, pct = x => Math.round(x * 100) + " %";
    kv("confKv", [["overall", `<b class="${c.needsReview ? "fail" : c.overall >= 0.65 ? "ok" : ""}">${pct(c.overall)}</b>${c.needsReview ? " — needs manual review" : ""}`],
      ["beats on hits", `${pct(c.beatSupport)} (lift over chance ${pct(c.beatLift)})`], ["on the grid", `${pct(c.gridFit)} of strong events (lift ${pct(c.gridLift)})`],
      ["tempo", pct(c.tempo)], ["downbeats", pct(c.downbeat) + (I.R.downbeatFixed ? " · set by hand" : "")], ["meter", I.R.meter + "/4 · " + I.R.bars.length + " bars"],
      ["events", Object.entries(I.R.events.reduce((a, x) => (a[x.level] = (a[x.level] || 0) + 1, a), {})).map(([k, v]) => k + " " + v).join(" · ")]]);
    $("confWarn").textContent = c.needsReview ? `Detection is unsure: ${c.reason}. Check the beat grid against the audio (Click on beats) and correct it before trusting the beatmap.` : "";
  }
  if(I.selA !== null && I.R){
    const a = Math.min(I.selA, I.selB), b = Math.max(I.selA, I.selB), ev = I.R.events.filter(x => x.t >= a && x.t < b), nt = I.notes.filter(n => n.t >= a && n.t < b);
    const tp = I.R.tempo.filter(x => x.t >= a && x.t < b).map(x => x.bpm), bars = I.R.bars.filter(x => x.t0 >= a && x.t0 < b);
    kv("secKv", [["range", `${fmt(a)} – ${fmt(b)} (${(b - a).toFixed(2)} s)`], ["tempo", tp.length ? `${Math.min(...tp)}–${Math.max(...tp)} BPM` : "-"],
      ["events", `${ev.length} (${(ev.length / Math.max(0.1, b - a)).toFixed(1)}/s) · ${ev.filter(x => x.level === "free").length} off-grid`], ["objects", `${nt.length} (${(nt.length / Math.max(0.1, b - a)).toFixed(1)}/s)`],
      ["activity", bars.length ? (bars.reduce((x, y) => x + y.activity, 0) / bars.length).toFixed(2) + (bars.some(x => x.quiet) ? " · has quiet bars" : "") : "-"]]);
  } else $("secKv").innerHTML = `<span class="dim">none</span><span class="dim">Shift+drag on the timeline</span>`;
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function countEdits(){ let n = 0; for(const t of I.beats){ const d = nearestDetected(t); if(d === null || Math.abs(d - t) > 1e-5) n++; } return n + Math.max(0, I.detected.length - I.beats.length); }
function nearestDetected(t){ const d = I.detected; let lo = 0, hi = d.length - 1; while(lo < hi){ const m = (lo + hi) >> 1; if(d[m] < t) lo = m + 1; else hi = m; } let best = null; for(const k of [lo - 1, lo]) if(k >= 0 && k < d.length && (best === null || Math.abs(d[k] - t) < Math.abs(best - t))) best = d[k]; return best !== null && Math.abs(best - t) < 0.08 ? best : null; }
function nearestOnset(t){ let best = null; for(const o of I.onsets || []){ if(Math.abs(o.t - t) < 0.12 && (!best || Math.abs(o.t - t) < Math.abs(best.t - t))) best = o; if(o.t > t + 0.12) break; } return best; }

/* ------------------------------------------------------------ editing */
function snapshot(){ I.undo.push({ beats: I.beats.slice(), offset: I.offset, sel: I.sel, downbeatAt: I.downbeatAt }); if(I.undo.length > 200) I.undo.shift(); }
function changed(){ I.beats.sort((a, b) => a - b); recompute(); if(I.playing) resched(); }
function addBeatAt(t){ snapshot(); const b = t - I.offset; I.beats.push(b); I.beats.sort((a, c) => a - c); I.sel = I.beats.indexOf(b); changed(); }
function delSel(){ if(I.sel < 0) return; snapshot(); I.beats.splice(I.sel, 1); I.sel = Math.min(I.sel, I.beats.length - 1); changed(); }
function nudgeSel(d){ if(I.sel < 0) return; snapshot(); I.beats[I.sel] += d; const v = I.beats[I.sel]; changed(); I.sel = I.beats.indexOf(v); }
function snapSel(){ if(I.sel < 0) return; const on = nearestOnset(I.beats[I.sel] + I.offset); if(!on) return setStatus("No onset within 120 ms."); snapshot(); I.beats[I.sel] = on.t - I.offset; const v = I.beats[I.sel]; changed(); I.sel = I.beats.indexOf(v); }
function shiftAll(d){ snapshot(); I.offset = Math.round((I.offset + d) * 1e4) / 1e4; changed(); }
function undo(){ const u = I.undo.pop(); if(!u) return; I.beats = u.beats; I.offset = u.offset; I.sel = u.sel; if("downbeatAt" in u) I.downbeatAt = u.downbeatAt; changed(); }
function setBar1(){ if(I.sel < 0) return setStatus("Select a beat first (click a beat line)."); snapshot(); I.downbeatAt = I.beats[I.sel]; recompute(); setStatus("Bar 1 set: downbeats now every " + (I.R ? I.R.meter : 4) + " beats from this beat (Save for the game to keep it)."); }
$("bar1Btn").onclick = setBar1;
$("bar1Clear").onclick = () => { snapshot(); I.downbeatAt = null; recompute(); };
function settingsUI(){
  const o = I.chartOpts; $("optDensity").value = Math.round((o.density ?? 1) * 100); $("optLevel").value = o.maxLevel || ""; $("optGap").value = o.minGap ? Math.round(o.minGap * 1000) : "";
  $("optDensityLbl").textContent = Math.round((o.density ?? 1) * 100) + " %";
}
const readSettings = () => { const o = {}; const d = +$("optDensity").value / 100; if(Math.abs(d - 1) > 0.001) o.density = d; if($("optLevel").value) o.maxLevel = $("optLevel").value; const gms = +$("optGap").value; if(gms > 0) o.minGap = gms / 1000; I.chartOpts = o; settingsUI(); recompute(); };
["optDensity", "optLevel", "optGap"].forEach(id => $(id).oninput = readSettings);
$("optReset").onclick = () => { I.chartOpts = {}; settingsUI(); recompute(); };
$("nudgeL").onclick = () => nudgeSel(-0.001); $("nudgeR").onclick = () => nudgeSel(0.001);
$("snapBtn").onclick = snapSel; $("delBtn").onclick = delSel; $("undoBtn").onclick = undo;
$("offL").onclick = () => shiftAll(-0.005); $("offR").onclick = () => shiftAll(0.005);
$("revertBtn").onclick = () => { if(!I.an) return; snapshot(); I.beats = I.detected.slice(); I.sel = -1; changed(); setStatus("Reverted to the detected beats (not saved yet)."); };
$("saveBtn").onclick = () => {
  if(!I.an) return;
  if(countEdits() === 0) BeatEdits.clear(I.key); else BeatEdits.save(I.key, I.beats, "inspector");
  Beatmap.setOffset({ key: I.key }, I.offset);
  BeatEdits.saveDownbeat(I.key, I.downbeatAt);
  if(Object.keys(I.chartOpts).length) store.set("chartopt:" + I.key, I.chartOpts); else { try{ localStorage.removeItem("md_chartopt:" + I.key); }catch{} }
  I.savedSig = sig(); panels();
  setStatus(countEdits() ? `Saved ${countEdits()} corrected beats + ${(I.offset * 1000).toFixed(1)} ms offset. Reload this song in the game to use them.` : `Saved: detected beats + ${(I.offset * 1000).toFixed(1)} ms offset${I.downbeatAt !== null ? ", bar 1 set" : ""}${Object.keys(I.chartOpts).length ? ", beatmap settings" : ""}.`);
};

/* ------------------------------------------------------------ ground truth + export */
$("truthFile").onchange = async e => {
  const f = e.target.files[0]; e.target.value = ""; if(!f) return;
  try{ I.truth = BeatMetrics.parseTruth(await f.text()); I.truthSource = f.name; resize(); recompute(); setStatus(`Ground truth: ${I.truth.length} beats from ${f.name}.`); }
  catch(err){ setStatus("Couldn't read that truth file: " + err.message); }
};
$("truthFromEdits").onclick = () => { if(!I.an) return; I.truth = eff(); I.truthSource = "hand-corrected in inspector"; resize(); recompute(); setStatus("Current beats copied as ground truth. Export it to keep it (Ground-truth file)."); };
$("truthClear").onclick = () => { I.truth = null; I.truthSource = ""; resize(); recompute(); };
function download(name, obj){ const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: "application/json" })); a.download = name.replace(/[\\/:*?"<>|]+/g, ""); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }
const r4 = x => Math.round(x * 1e4) / 1e4;
$("expMap").onclick = () => I.an && download(`${I.title} - beatmap.json`, {
  format: "music-drift-beatmap", version: 2, title: I.title, key: I.key, duration: r4(I.dur), bpm: r4(I.an.bpm), beatmapOffset: I.offset,
  beats: eff().map(r4), detectedBeats: I.detected.map(r4), downbeats: I.R ? I.R.downbeats.map(i => r4(eff()[i])) : [], meter: I.R ? I.R.meter : 4,
  tempo: I.R ? I.R.tempo : [], confidence: I.R ? I.R.confidence : null,
  events: (I.R ? I.R.events : []).map(o => ({ t: r4(o.t), s: o.s, cls: o.cls, level: o.level, sync: o.sync, sus: o.sus })),
  notes: I.notes.map(n => ({ t: r4(n.t), type: n.type, level: n.level, ...(n.end !== undefined ? { end: r4(n.end) } : {}) })), difficulty: $("diff").value, settings: I.chartOpts });
$("expTruth").onclick = () => { if(!I.an) return; const tr = I.truth || eff(); download(`${I.title} - truth.json`, { format: "music-drift-truth", version: 1, title: I.title, key: I.key, duration: r4(I.dur), source: I.truth ? I.truthSource : "hand-corrected in inspector", audio: I.source, created: new Date().toISOString(), truth: tr.map(r4) }); };
$("expReport").onclick = () => { if(!I.acc) return setStatus("Add ground truth first (import, synthetic, or 'Use my beats as truth')."); const { beats, extras, ...summary } = I.acc;
  download(`${I.title} - accuracy.json`, { title: I.title, key: I.key, truthSource: I.truthSource, analyzer: "analyze() js/analysis.js", edited: countEdits() > 0, offset_ms: I.offset * 1000, ...summary,
    missed: beats.filter(b => b.est === null).map(b => r4(b.t)), extra: extras.map(r4) }); };

/* ------------------------------------------------------------ synthetic suite */
$("suiteBtn").onclick = async () => {
  $("suiteBtn").disabled = true; $("suiteSt").textContent = "running…";
  const rows = [];
  const draw = () => { $("suite").innerHTML = `<table><tr><th>case</th><th>F</th><th>med</th><th>p95</th><th>bpm</th><th></th></tr>${rows.map(c =>
    `<tr><td>${esc(c.name)}</td><td>${c.F.toFixed(3)}</td><td>${c.timing_ms.median}</td><td>${c.timing_ms.p95Abs}</td><td>${c.tempo.estimatedBpm}</td><td class="${c.pass ? (c.known ? "" : "ok") : "fail"}" title="${esc(c.known)}">${c.pass ? (c.known ? "weak" : "pass") : "FAIL"}</td></tr>`).join("")}</table>`; };
  try{ const r = await BeatSuite.run(c => { rows.push(c); draw(); }); $("suiteSt").innerHTML = r.pass ? "<span class='ok'>all pass</span>" : "<span class='fail'>regression</span>"; window.__suite = r; }
  catch(e){ $("suiteSt").textContent = "error: " + e.message; }
  $("suiteBtn").disabled = false;
};

/* ------------------------------------------------------------ playback + metronome (shared SongClock) */
I.pos = 0;   // position while stopped/paused
const cursor = () => I.playing ? SongClock.position() : I.pos;
function play(){
  if(!I.buf) return; const ctx = audioCtx();
  if(!I.music){ I.music = ctx.createGain(); I.music.connect(ctx.destination); }
  I.music.gain.value = $("vol").value / 100;
  if(SongClock.buffer !== I.buf) SongClock.load(ctx, I.buf, I.music);
  SongClock.play(clamp(I.pos, 0, I.dur - 0.05)); I.playing = true; resched(); $("playBtn").textContent = "Pause";
}
function pause(){ if(!I.playing) return; I.pos = SongClock.pause(); killClicks(); I.playing = false; $("playBtn").textContent = "Play"; }
function stop(){ pause(); SongClock.stop(); I.pos = 0; }
function seek(t){ t = clamp(t, 0, Math.max(0, I.dur - 0.05)); if(I.playing){ SongClock.play(t); resched(); } else I.pos = t; I.dirty = true; }
function killClicks(){ for(const n of I.clickNodes){ try{ n.stop(); }catch{} } I.clickNodes = []; }
function resched(){ killClicks(); I.schedUpTo = SongClock.ctx ? SongClock.ctx.currentTime - SongClock.anchor : 0; }
function click(pos, f, vol, len){
  const c = SongClock.ctx, at = SongClock.ctxTimeAt(pos); if(at < c.currentTime) return;
  const o = c.createOscillator(), gn = c.createGain(); o.type = "triangle"; o.frequency.value = f;
  gn.gain.setValueAtTime(vol, at); gn.gain.exponentialRampToValueAtTime(0.001, at + len);
  o.connect(gn).connect(c.destination); o.start(at); o.stop(at + len + 0.01); I.clickNodes.push(o);
}
/** Look-ahead scheduling onto the audio clock (same pattern as AudioEvents): clicks land on the song. */
function pump(){
  if(!I.playing || !SongClock.ctx) return;
  const c = SongClock.ctx, gp = c.currentTime - SongClock.anchor, until = gp + 0.2, from = I.schedUpTo; if(until <= from) return; I.schedUpTo = until;
  const inRange = t => t > from && t <= until;
  if($("mBeats").checked) eff().forEach((t, i) => { if(inRange(t)) click(t, I.downSet.has(i) ? 1760 : 1320, 0.3, 0.04); });
  if($("mOnsets").checked) for(const o of I.onsets) if(inRange(o.t)) click(o.t, 2600, 0.12, 0.02);
  if($("mNotes").checked) for(const n of I.notes) if(inRange(n.t)) click(n.t, n.type === "slide" ? 660 : 990, 0.32, 0.05);
  // loop the selected section
  if($("loopSel").checked && I.selA !== null){ const a = Math.min(I.selA, I.selB), b = Math.max(I.selA, I.selB); if(b - a > 0.3 && gp > b){ SongClock.play(a); resched(); return; } }
  if($("mTruth").checked && I.truth) for(const t of I.truth) if(inRange(t)) click(t, 880, 0.3, 0.05);
  if(gp > I.dur + 0.2) pause();
}
$("playBtn").onclick = () => I.playing ? pause() : play();
$("vol").oninput = () => { if(I.music) I.music.gain.value = $("vol").value / 100; };
["mBeats", "mOnsets", "mTruth", "mNotes"].forEach(id => $(id).onchange = () => { if(I.playing) resched(); });
$("zoomIn").onclick = () => zoomAt(-4, cw / 2); $("zoomOut").onclick = () => zoomAt(4, cw / 2); $("zoomFit").onclick = fit;

/* ------------------------------------------------------------ spectrogram worker */
function startSpecWorker(){
  if(I.spec.worker) I.spec.worker.terminate();
  const w = new Worker("../js/spectro-worker.js"); I.spec = { worker: w, tiles: new Map(), pending: new Set(), order: [] };
  const copy = I.mono.slice(); w.postMessage({ type: "pcm", pcm: copy, sr: I.sr }, [copy.buffer]);
  w.onmessage = e => {
    const m = e.data; I.spec.pending.delete(m.id);
    const c = document.createElement("canvas"); c.width = m.count; c.height = m.rows;
    const x = c.getContext("2d"), img = x.createImageData(m.count, m.rows);
    for(let r = 0; r < m.rows; r++) for(let i = 0; i < m.count; i++){ const v = m.data[r * m.count + i], o = ((m.rows - 1 - r) * m.count + i) * 4, col = LUT[v]; img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255; }
    x.putImageData(img, 0, 0); I.spec.tiles.set(m.id, c); I.spec.order.push(m.id);
    while(I.spec.order.length > 240){ I.spec.tiles.delete(I.spec.order.shift()); }
    I.dirty = true;
  };
}
const LUT = (() => { const stops = [[0, [0, 0, 4]], [0.25, [59, 15, 112]], [0.5, [140, 41, 129]], [0.75, [222, 73, 104]], [0.9, [254, 159, 109]], [1, [252, 253, 191]]], out = [];
  for(let v = 0; v < 256; v++){ const k = v / 255; let i = 0; while(i < stops.length - 2 && k > stops[i + 1][0]) i++; const [a, ca] = stops[i], [b, cb] = stops[i + 1], u = (k - a) / (b - a); out.push(ca.map((x, j) => Math.round(x + (cb[j] - x) * u))); } return out; })();

/* ------------------------------------------------------------ drawing */
function frame(){
  pump();
  if(I.playing){
    const p = SongClock.position(), x = xOf(p);
    if(x > cw * 0.85 || x < 0){ I.view.t0 = p - cw * spp() * 0.15; clampView(); }
    I.dirty = true;
  }
  $("time").textContent = I.buf ? `${fmt(cursor())} / ${fmt(I.dur)}` : "0:00.000";
  if(I.dirty){ I.dirty = false; draw(); }
  requestAnimationFrame(frame);
}
function draw(){
  g.fillStyle = "#0c0c11"; g.fillRect(0, 0, cw, ch);
  $("dropHint").style.display = I.buf ? "none" : "flex";
  if(!I.buf || !I.lanes) return;
  const L = I.lanes, s = spp(), t0 = I.view.t0, t1 = t0 + cw * s;
  drawOverview(L.overview); drawRuler(L.ruler, t0, t1); drawWave(L.wave, t0, s); drawSpec(L.spec, t0, s); drawEnv(L.env, t0, t1, s); drawNotes(L.notes, t0, t1); drawTempo(L.tempo, t0, t1);
  if(L.truth) drawTruth(L.truth, t0, t1);
  // beat lines across waveform → envelope
  const top = L.wave.y, bot = L.env.y + L.env.h, e = eff();
  // density: below 7 px per beat only downbeats are drawn, below 7 px per bar none (zoom in to see them)
  const pxPerBeat = e.length > 1 ? (e[e.length - 1] - e[0]) / (e.length - 1) / s : 99;
  for(let i = 0; i < e.length; i++){
    const t = e[i]; if(t < t0 - 0.01) continue; if(t > t1) break;
    const x = Math.round(xOf(t)) + 0.5, down = I.downSet.has(i), sel = i === I.sel, extra = I.extraSet && I.extraSet.has(t.toFixed(5));
    const unsup = I.R && I.R.beatInfo[i] && !I.R.beatInfo[i].supported && !I.R.beatInfo[i].quiet;
    if(!sel && !extra && (pxPerBeat < 7 && !down || pxPerBeat * 4 < 7)) continue;
    g.strokeStyle = sel ? "#ffd36b" : extra ? "rgba(255,90,110,.9)" : unsup ? "rgba(255,150,80,.75)" : down ? "rgba(255,211,107,.75)" : "rgba(233,231,242,.32)";
    g.setLineDash(unsup && !sel ? [4, 4] : []);
    g.lineWidth = sel ? 2 : down ? 1.5 : 1; g.beginPath(); g.moveTo(x, top); g.lineTo(x, bot); g.stroke(); g.setLineDash([]);
    if(s < 0.02 && down){ g.fillStyle = "rgba(255,211,107,.85)"; g.font = "600 10px JetBrains Mono, monospace"; g.fillText(String(I.R.downbeats.indexOf(i) + 1), x + 3, top + 11); }
  }
  // selected section
  if(I.selA !== null){ const a = xOf(Math.min(I.selA, I.selB)), b = xOf(Math.max(I.selA, I.selB)); g.fillStyle = "rgba(111,211,255,.10)"; g.fillRect(a, L.ruler.y, b - a, ch - L.ruler.y); g.fillStyle = "rgba(111,211,255,.8)"; g.fillRect(a, L.ruler.y, 1, ch); g.fillRect(b, L.ruler.y, 1, ch); }
  // cursor
  const p = cursor(), cx = Math.round(xOf(p)) + 0.5;
  g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx, L.ruler.y); g.lineTo(cx, ch); g.stroke();
  // lane labels
  g.font = "600 10px Inter, sans-serif"; g.fillStyle = "rgba(233,231,242,.5)";
  for(const [k, l] of Object.entries(L)) if(k !== "overview" && k !== "ruler") g.fillText(k.toUpperCase(), 6, l.y + 12);
}
function drawOverview(l){
  if(!I.overview){
    const c = document.createElement("canvas"); c.width = cw * dpr; c.height = l.h * dpr; const x = c.getContext("2d"); x.scale(dpr, dpr);
    x.fillStyle = "#14141b"; x.fillRect(0, 0, cw, l.h); x.fillStyle = "rgba(233,231,242,.55)";
    const per = I.mono.length / cw, { B, mn, mx } = I.peaks;
    for(let px = 0; px < cw; px++){ const b0 = Math.floor(px * per / B), b1 = Math.max(b0 + 1, Math.floor((px + 1) * per / B)); let lo = 0, hi = 0; for(let b = b0; b < b1 && b < mn.length; b++){ lo = Math.min(lo, mn[b]); hi = Math.max(hi, mx[b]); } x.fillRect(px, l.h / 2 - hi * l.h / 2, 1, Math.max(1, (hi - lo) * l.h / 2)); }
    if(I.an && I.an.hyper) { x.fillStyle = "rgba(255,143,200,.18)"; for(const [a, b] of I.an.hyper) x.fillRect(a / I.dur * cw, 0, (b - a) / I.dur * cw, l.h); }
    I.overview = c;
  }
  g.drawImage(I.overview, 0, l.y, cw, l.h);
  const a = I.view.t0 / I.dur * cw, w = cw * spp() / I.dur * cw;
  g.strokeStyle = "#ffd36b"; g.lineWidth = 1; g.strokeRect(Math.max(0, a) + 0.5, l.y + 0.5, Math.min(cw, w) - 1, l.h - 1);
  const p = cursor(); g.fillStyle = "#fff"; g.fillRect(p / I.dur * cw, l.y, 1.5, l.h);
}
function drawRuler(l, t0, t1){
  g.fillStyle = "#101016"; g.fillRect(0, l.y, cw, l.h);
  const span = t1 - t0, steps = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60], step = steps.find(st => span / st <= cw / 70) || 60;
  g.fillStyle = "rgba(233,231,242,.55)"; g.font = "10px JetBrains Mono, monospace";
  for(let t = Math.ceil(t0 / step) * step; t <= t1; t += step){ const x = Math.round(xOf(t)) + 0.5; g.fillRect(x, l.y + l.h - 5, 1, 5); g.fillText(step < 1 ? t.toFixed(step < 0.1 ? 2 : 1) : fmt(t).replace(/\.\d+$/, ""), x + 3, l.y + 11); }
}
function drawWave(l, t0, s){
  g.fillStyle = "#111118"; g.fillRect(0, l.y, cw, l.h);
  const mid = l.y + l.h / 2, amp = l.h / 2 - 3, { B, mn, mx } = I.peaks, sr = I.sr, data = I.mono;
  g.fillStyle = "rgba(126,200,255,.75)";
  for(let px = 0; px < cw; px++){
    const s0 = Math.floor((t0 + px * s) * sr), s1 = Math.floor((t0 + (px + 1) * s) * sr);
    if(s1 <= 0 || s0 >= data.length) continue;
    let lo = 0, hi = 0;
    if(s1 - s0 >= B * 2){ for(let b = Math.max(0, Math.floor(s0 / B)); b < Math.min(mn.length, Math.ceil(s1 / B)); b++){ if(mn[b] < lo) lo = mn[b]; if(mx[b] > hi) hi = mx[b]; } }
    else { for(let i = Math.max(0, s0); i <= Math.min(data.length - 1, Math.max(s0, s1)); i++){ const v = data[i]; if(v < lo) lo = v; if(v > hi) hi = v; } }
    g.fillRect(px, mid - hi * amp, 1, Math.max(1, (hi - lo) * amp));
  }
}
function drawSpec(l, t0, s){
  g.fillStyle = "#000004"; g.fillRect(0, l.y, cw, l.h);
  const tileDur = TILE * s, first = Math.floor(Math.max(0, t0) / tileDur), last = Math.floor((t0 + cw * s) / tileDur);
  for(let k = first; k <= last; k++){
    const id = I.view.z + ":" + k, tile = I.spec.tiles.get(id), x = xOf(k * tileDur);
    if(tile) g.drawImage(tile, x, l.y, TILE, l.h);
    else if(!I.spec.pending.has(id) && k * tileDur < I.dur){ I.spec.pending.add(id); I.spec.worker.postMessage({ type: "cols", id, t0: k * tileDur + s / 2, dt: s, count: TILE, rows: ROWS }); }
  }
  // frequency guides
  g.fillStyle = "rgba(255,255,255,.35)"; g.font = "9px JetBrains Mono, monospace";
  const lo = Math.log(30), hi = Math.log(Math.min(11000, I.sr / 2 - 1));
  for(const f of [60, 150, 500, 2000, 8000]){ const y = l.y + l.h - (Math.log(f) - lo) / (hi - lo) * l.h; g.fillRect(cw - 34, y, 6, 1); g.fillText(f >= 1000 ? f / 1000 + "k" : f, cw - 26, y + 3); }
}
function drawEnv(l, t0, t1, s){
  g.fillStyle = "#111118"; g.fillRect(0, l.y, cw, l.h);
  const an = I.an, env = an.onsetEnv || an.env, hop = an.hop, sh = an.shift, top = 6;   // the curve onsets are picked from
  const sorted = Array.from(env).sort((a, b) => a - b), vmax = (sorted[Math.floor(sorted.length * 0.995)] || 1) * 1.1;
  g.strokeStyle = "rgba(233,231,242,.7)"; g.lineWidth = 1; g.beginPath();
  for(let px = 0; px < cw; px++){
    const fa = Math.max(0, Math.floor((t0 + px * s - sh) / hop)), fb = Math.min(env.length - 1, Math.max(fa, Math.floor((t0 + (px + 1) * s - sh) / hop)));
    let m = 0; for(let f = fa; f <= fb; f++) m = Math.max(m, env[f]);
    const y = l.y + l.h - 2 - Math.min(1, m / vmax) * (l.h - top - 2); px ? g.lineTo(px, y) : g.moveTo(px, y);
  }
  g.stroke();
  const thrY = l.y + l.h - 2 - Math.min(1, 1.5 / vmax) * (l.h - top - 2); g.strokeStyle = "rgba(111,211,255,.25)"; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(0, thrY); g.lineTo(cw, thrY); g.stroke(); g.setLineDash([]);
  // onset EVENTS (Stage A): colour = what kind of sound, filled = on the rhythm grid, hollow = off it
  const CLS = { kick: "#ff6b6b", snare: "#ffd36b", hat: "#6fd3ff", tonal: "#b48cff" };
  for(const o of I.onsets || []){
    if(o.t < t0) continue; if(o.t > t1) break;
    const x = xOf(o.t), hh = Math.min(1, o.s / 1.5) * (l.h - top - 12), col = CLS[o.cls] || "#ccc";
    g.fillStyle = col; g.globalAlpha = 0.85; g.fillRect(x - 0.75, l.y + l.h - 2 - hh, 1.5, hh); g.globalAlpha = 1;
    g.beginPath(); g.moveTo(x - 3.5, l.y + 2); g.lineTo(x + 3.5, l.y + 2); g.lineTo(x, l.y + 8); g.closePath();
    if(o.level === "free"){ g.strokeStyle = col; g.lineWidth = 1; g.stroke(); } else g.fill();
  }
}
function drawNotes(l, t0, t1){
  g.fillStyle = "#14141b"; g.fillRect(0, l.y, cw, l.h);
  const cy = l.y + l.h / 2;
  for(const n of I.notes){
    const end = n.end !== undefined ? n.end : n.t; if(end < t0) continue; if(n.t > t1) break;
    const LV = { downbeat: "#ffd36b", beat: "#ff8fc8", "8th": "#7ee0a1", "16th": "#6fd3ff", triplet: "#b48cff", free: "#999" };
    const x = xOf(n.t); g.fillStyle = n.boss ? "#ff5a6e" : LV[n.level] || "#ff8fc8"; g.strokeStyle = g.fillStyle;
    if(n.type === "hold"){ g.globalAlpha = 0.45; g.fillRect(x, cy - 3, xOf(n.end) - x, 6); g.globalAlpha = 1; g.beginPath(); g.arc(x, cy, 4.5, 0, 7); g.fill(); }
    else if(n.type === "slide"){ g.beginPath(); g.moveTo(x - 5, cy - 4); g.lineTo(x + 5, cy - 4); g.lineTo(x, cy + 5); g.fill(); }
    else if(n.type === "double"){ g.beginPath(); g.arc(x, cy - 4, 3.2, 0, 7); g.arc(x, cy + 4, 3.2, 0, 7); g.fill(); }
    else { g.beginPath(); g.arc(x, cy, 4, 0, 7); g.fill(); }
  }
}
function drawTempo(l, t0, t1){
  g.fillStyle = "#111118"; g.fillRect(0, l.y, cw, l.h);
  if(!I.R || I.R.tempo.length < 2) return;
  const tp = I.R.tempo, v = tp.map(x => x.bpm).sort((a, b) => a - b), lo = v[Math.floor(v.length * 0.02)] - 3, hi = v[Math.floor(v.length * 0.98)] + 3;
  const y = b => l.y + l.h - 4 - (clamp(b, lo, hi) - lo) / Math.max(1, hi - lo) * (l.h - 10);
  g.strokeStyle = "#7ee0a1"; g.lineWidth = 1.5; g.beginPath(); let started = false;
  for(const p2 of tp){ if(p2.t < t0 - 2) continue; if(p2.t > t1 + 2) break; const x = xOf(p2.t); started ? g.lineTo(x, y(p2.bpm)) : g.moveTo(x, y(p2.bpm)); started = true; }
  g.stroke();
  g.fillStyle = "rgba(233,231,242,.55)"; g.font = "9px JetBrains Mono, monospace"; g.fillText(Math.round(hi) + "", cw - 30, l.y + 10); g.fillText(Math.round(lo) + "", cw - 30, l.y + l.h - 3);
  const here = tp.find(x => x.t >= t0); if(here) g.fillText(here.bpm.toFixed(1) + " BPM", 60, l.y + 12);
}
function drawTruth(l, t0, t1){
  g.fillStyle = "#101a14"; g.fillRect(0, l.y, cw, l.h);
  if(!I.acc) return;
  g.font = "9px JetBrains Mono, monospace";
  for(const b of I.acc.beats){
    if(b.t < t0) continue; if(b.t > t1) break;
    const x = Math.round(xOf(b.t)) + 0.5, hit = b.est !== null;
    g.strokeStyle = hit ? "#7ee0a1" : "#ff5a6e"; g.lineWidth = hit ? 1 : 2; g.beginPath(); g.moveTo(x, l.y + 2); g.lineTo(x, l.y + l.h - 2); g.stroke();
    if(hit && spp() < 0.004){ g.fillStyle = Math.abs(b.err) > 0.02 ? "#ffd36b" : "rgba(126,224,161,.8)"; g.fillText(`${b.err >= 0 ? "+" : ""}${(b.err * 1000).toFixed(1)}`, x + 3, l.y + l.h - 5); }
  }
}

/* ------------------------------------------------------------ input */
let drag = null;
function beatNear(x){ const e = eff(); let best = -1, bd = 6; for(let i = 0; i < e.length; i++){ const d = Math.abs(xOf(e[i]) - x); if(d < bd){ bd = d; best = i; } } return best; }
cv.addEventListener("mousedown", ev => {
  if(!I.buf) return; const r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top, lane = laneAt(y);
  if(lane === "overview"){ drag = { kind: "overview" }; I.view.t0 = x / cw * I.dur - cw * spp() / 2; clampView(); I.dirty = true; return; }
  if(lane === "ruler"){ drag = { kind: "scrub" }; seek(tOf(x)); return; }
  if(ev.shiftKey){ drag = { kind: "select" }; I.selA = I.selB = tOf(x); I.dirty = true; return; }
  const b = beatNear(x);
  if(b >= 0){ I.sel = b; drag = { kind: "beat", moved: false, x0: x }; panels(); I.dirty = true; return; }
  drag = { kind: "pan", x0: x, t00: I.view.t0, moved: false };
});
window.addEventListener("mousemove", ev => {
  if(!I.buf) return; const r = cv.getBoundingClientRect(), x = ev.clientX - r.left; I.hoverT = tOf(x);
  if(!drag) return;
  if(drag.kind === "scrub"){ const now = performance.now(); if(!drag.last || now - drag.last > 60){ drag.last = now; seek(tOf(x)); } return; }
  if(drag.kind === "select"){ I.selB = tOf(x); I.dirty = true; panels(); return; }
  if(drag.kind === "overview"){ I.view.t0 = x / cw * I.dur - cw * spp() / 2; clampView(); I.dirty = true; }
  else if(drag.kind === "pan"){ if(Math.abs(x - drag.x0) > 3) drag.moved = true; if(drag.moved){ I.view.t0 = drag.t00 - (x - drag.x0) * spp(); clampView(); I.dirty = true; } }
  else if(drag.kind === "beat"){
    if(!drag.moved && Math.abs(x - drag.x0) < 2) return;
    if(!drag.moved){ snapshot(); drag.moved = true; }
    const lo = I.sel > 0 ? I.beats[I.sel - 1] + 0.02 : -1, hi = I.sel < I.beats.length - 1 ? I.beats[I.sel + 1] - 0.02 : 1e9;
    I.beats[I.sel] = clamp(tOf(x) - I.offset, lo, hi); panels(); I.dirty = true;
  }
});
window.addEventListener("mouseup", ev => {
  if(!drag) return; const d = drag; drag = null;
  if(d.kind === "select"){ if(Math.abs(I.selB - I.selA) < 0.05){ I.selA = I.selB = null; } panels(); I.dirty = true; return; }
  if(d.kind === "pan" && !d.moved){ const r = cv.getBoundingClientRect(); seek(tOf(ev.clientX - r.left)); I.sel = -1; panels(); }
  if(d.kind === "beat" && d.moved) changed();
});
cv.addEventListener("wheel", ev => {
  if(!I.buf) return; ev.preventDefault(); const r = cv.getBoundingClientRect(), x = ev.clientX - r.left;
  if(ev.shiftKey || Math.abs(ev.deltaX) > Math.abs(ev.deltaY)){ I.view.t0 += (ev.deltaX || ev.deltaY) * spp(); clampView(); I.dirty = true; }
  else zoomAt(ev.deltaY > 0 ? 1 : -1, x);
}, { passive: false });
window.addEventListener("keydown", ev => {
  if(ev.target.tagName === "INPUT" && ev.target.type === "text") return;
  if(ev.target.tagName === "SELECT") return;
  const k = ev.key;
  if(k === " "){ ev.preventDefault(); if(I.buf) (I.playing ? pause() : play()); }
  else if((k === "z" || k === "Z") && (ev.ctrlKey || ev.metaKey)){ ev.preventDefault(); undo(); }
  else if(k === "z" || k === "Z") fit();
  else if(k === "a" || k === "A"){ if(I.an) addBeatAt(I.hoverT); }
  else if(k === "Delete" || k === "Backspace"){ ev.preventDefault(); delSel(); }
  else if(k === "ArrowLeft" || k === "ArrowRight"){ ev.preventDefault(); const d = (k === "ArrowLeft" ? -1 : 1) * (ev.shiftKey ? 0.01 : 0.001); if(I.sel >= 0) nudgeSel(d); else { I.view.t0 += d * 50 / 0.001 * spp(); clampView(); I.dirty = true; } }
  else if(k === "s" || k === "S") snapSel();
  else if(k === "d" || k === "D") setBar1();
  else if(k === "Escape"){ I.selA = I.selB = null; panels(); I.dirty = true; }
  else if(k === "[") shiftAll(-0.005); else if(k === "]") shiftAll(0.005);
  else if(k === "+" || k === "=") zoomAt(-2, cw / 2); else if(k === "-") zoomAt(2, cw / 2);
});
window.addEventListener("resize", () => { if(I.buf) resize(); });
window.addEventListener("beforeunload", ev => { if(I.an && sig() !== I.savedSig){ ev.preventDefault(); ev.returnValue = ""; } });

// buttons must not keep focus, or Space would also "click" the last one used
document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("button"); if(b) b.blur(); });
resize(); requestAnimationFrame(frame);
