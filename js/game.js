"use strict";
/* UI flow, game loop, input, HUD, results, calibration. */

let difficulty = store.get("diff", "normal");
let offsetMs = store.get("offset", 0);          // INPUT offset (ms): your tap latency; affects judging only
let visualOffsetMs = store.get("visualOffset", 0); // VISUAL offset (ms): + draws everything later; affects visuals only
let track = null;          // {title, display, artist, buffer, analysis, meta, key, demo}
let serverOK = false;
/* A frame drawn at rAF timestamp T reaches the screen about one refresh later. The refresh
   interval is measured (median of recent frame gaps) instead of assumed, and changes by at most
   0.25 ms per frame so visual time never steps. */
let frameGap = 1000 / 60;
const frameGaps = [];
function noteFrameGap(ms){
  if(ms <= 2 || ms > 100) return;
  frameGaps.push(ms); if(frameGaps.length > 30) frameGaps.shift();
  const s = frameGaps.slice().sort((a, b) => a - b), target = clamp(s[s.length >> 1], 4, 34);
  // ease toward the measured interval: a sudden change would shift visual time by the same amount in one frame
  frameGap += clamp(target - frameGap, -0.25, 0.25);
}
// lenient timing windows (seconds either side of the beat)
const JUDGE = { perfect: 0.06, great: 0.115, early: 0.2 };
/* Mods: optional rules that change a run and scale its score (multipliers stack). */
const MOD_DEFS = [
  { id: "mirror", label: "Mirror", short: "MR", mult: 1.05, desc: "The track runs right to left" },
  { id: "hidden", label: "Hidden", short: "HD", mult: 1.12, desc: "Shards fade out just before they reach you" },
  { id: "fast", label: "Fast Scroll", short: "FS", mult: 1.08, desc: "The track moves 30% faster" },
  { id: "sudden", label: "Sudden Death", short: "SD", mult: 1.2, desc: "One miss ends the run" },
  { id: "nofail", label: "No Fail", short: "NF", mult: 0.5, desc: "Health can't run out" },
];
const Mods = {
  on: new Set(store.get("mods", [])),
  has(id){ return this.on.has(id); },
  mult(){ let m = 1; for(const d of MOD_DEFS) if(this.on.has(d.id)) m *= d.mult; return Math.round(m * 100) / 100; },
  toggle(id){
    if(this.on.has(id)) this.on.delete(id); else this.on.add(id);
    if(id === "sudden" && this.on.has("sudden")) this.on.delete("nofail");   // these two contradict each other
    if(id === "nofail" && this.on.has("nofail")) this.on.delete("sudden");
    store.set("mods", [...this.on]);
  },
  list(){ return MOD_DEFS.filter(d => this.on.has(d.id)); }
};
const modActive = id => game && game.mods && game.mods.has(id);

const JCOL = { perfect: "#ffd36b", great: "#7cc8ff", good: "#7ee0a1", miss: "#ff5a6e" };

/* ================================================================ helpers */
const fmtTime = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
const show = (id, on = true) => $(id).classList.toggle("hidden", !on);
const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);
function panelState(s){ show("trackEmpty", s === "empty"); show("trackLoading", s === "loading"); show("trackReady", s === "ready"); }
function setStatus(msg){ $("status").textContent = msg; }
function setProgress(p){ $("prog").style.width = (p * 100).toFixed(1) + "%"; }
function menuError(msg){ $("menuErr").textContent = msg || ""; }

/* ================================================================ settings UI */
function setOffset(v){
  offsetMs = v; $("offset").value = v; store.set("offset", v);
  $("offsetLbl").textContent = v === 0 ? "0 ms" : `${v > 0 ? "+" : ""}${v} ms · ${v > 0 ? "you hit late" : "you hit early"}`;
}
setOffset(offsetMs);
$("offset").oninput = e => setOffset(+e.target.value);
function setVisualOffset(v){
  visualOffsetMs = v; $("voffset").value = v; store.set("visualOffset", v);
  $("voffsetLbl").textContent = v === 0 ? "0 ms" : `${v > 0 ? "+" : ""}${v} ms · visuals ${v > 0 ? "later" : "earlier"}`;
}
setVisualOffset(visualOffsetMs);
$("voffset").oninput = e => setVisualOffset(+e.target.value);

function syncSettingsUI(){
  document.querySelectorAll(".switch[data-set]").forEach(s => s.classList.toggle("on", !!Settings[s.dataset.set]));
  document.querySelectorAll("#fxSeg button").forEach(b => b.classList.toggle("on", b.dataset.v === Settings.fx));
  document.querySelectorAll("#mixSeg button").forEach(b => b.classList.toggle("on", b.dataset.v === WorldOpts.mix));
  $("mixDesc").textContent = { pure: "One scenery per world", blend: "Most worlds blend in a second scenery", wild: "Every world layers two or three sceneries" }[WorldOpts.mix];
  $("loveOnly").classList.toggle("on", !!WorldOpts.loveOnly);
  document.querySelectorAll(".world").forEach(w => { const on = WorldOpts.enabled.includes(w.dataset.l) && (!WorldOpts.loveOnly || w.dataset.love === "1"); w.classList.toggle("on", on); w.classList.toggle("off", !on); });
}
document.querySelectorAll(".switch[data-set]").forEach(s => s.onclick = () => {
  Settings.set(s.dataset.set, !Settings[s.dataset.set]); syncSettingsUI();
  if(s.dataset.set === "menuMusic" && typeof MenuMusic !== "undefined"){ Settings.menuMusic ? MenuMusic.play() : MenuMusic.stop(0.4); }
});
document.querySelectorAll("#fxSeg button").forEach(b => b.onclick = () => { Settings.set("fx", b.dataset.v); syncSettingsUI(); });
document.querySelectorAll("#mixSeg button").forEach(b => b.onclick = () => { WorldOpts.mix = b.dataset.v; WorldOpts.save(); syncSettingsUI(); showReady(); });
document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => {
  document.querySelectorAll("#tabs button").forEach(x => x.classList.toggle("on", x === b));
  document.querySelectorAll("[data-pane]").forEach(p => p.classList.toggle("hidden", p.dataset.pane !== b.dataset.tab));
});
// world tiles with a little painted swatch of each scenery
for(const th of THEMES){
  const b = document.createElement("button"); b.className = "world"; b.dataset.l = th.layer;
  const [a, m, h] = th.sky.map(c => css(c));
  b.style.background = `radial-gradient(circle at ${th.sun[0] * 100}% ${th.sun[1] * 70}%, ${css(th.sunA)} 0 ${th.sun[2] ? 9 : 0}%, transparent ${th.sun[2] ? 10 : 0}%), linear-gradient(180deg, ${a}, ${m} 55%, ${h} 78%, ${css(th.ridge)} 78%)`;
  b.innerHTML = `<span>${th.love ? "♥ " : th.gta ? "★ " : ""}${th.name}</span>`; if(th.love) b.dataset.love = "1";
  b.onclick = () => {
    const en = WorldOpts.enabled, i = en.indexOf(th.layer);
    if(i >= 0){ if(en.length > 1) en.splice(i, 1); } else en.push(th.layer);
    WorldOpts.save(); syncSettingsUI(); showReady();
  };
  $("worldGrid").appendChild(b);
}
$("loveOnly").onclick = () => { WorldOpts.loveOnly = !WorldOpts.loveOnly; WorldOpts.save(); syncSettingsUI(); showReady(); };
$("wAll").onclick = () => { WorldOpts.enabled = LAYERS.slice(); WorldOpts.save(); syncSettingsUI(); showReady(); };
$("wNone").onclick = () => { WorldOpts.enabled = [WorldOpts.enabled[0] || "dusk"]; WorldOpts.save(); syncSettingsUI(); showReady(); };

let settingsFrom = "menu";
function openSettings(from){ settingsFrom = from; syncSettingsUI(); show("settings"); if(from === "pause") show("pause", false); }
function closeSettings(){ show("settings", false); if(settingsFrom === "pause") show("pause"); }
$("settingsBtn").onclick = () => openSettings("menu");
$("pauseSettings").onclick = () => openSettings("pause");
$("settingsDone").onclick = closeSettings;

/* ================================================================ track panel */
function displayInfo(t){
  const { artist, track: name } = guessArtistTrack(t.title, t.meta);
  return { name: name || t.title, artist: t.meta.artist || artist || "" };
}
/** Per-song beatmap settings saved from the Beatmap Inspector (density, max subdivision, gap). */
const chartOpts = trk => store.get("chartopt:" + trk.key, {});
function showReady(){
  const cityOn = CityWorlds.only(track);   // GTA song → city worlds, in the song-select background too
  document.body.classList.toggle("city", !!cityOn);
  if(cityOn !== MENU_ONLY){ MENU_ONLY = cityOn; refreshMenuWorlds(); }
  if(!track){ panelState("empty"); return; }
  const an = track.analysis, ch = buildChart(an, difficulty, chartOpts(track)), sched = themeSchedule(an, track.title, CityWorlds.only(track));
  const info = displayInfo(track);
  $("rTitle").textContent = info.name;
  $("rSub").textContent = [info.artist, track.album].filter(Boolean).join(" — ") || (track.demo ? "Built-in demo" : "Local file");
  $("rBpm").textContent = Math.round(an.bpm);
  $("rLen").textContent = fmtTime(track.buffer.duration);
  $("rJumps").textContent = ch.notes.length;
  $("rWorlds").textContent = sched.worlds.length;
  const fp = an.feelParts;
  if(fp){
    const f = an.feel, word = f > 0.72 ? "Energetic" : f > 0.52 ? "Upbeat" : f > 0.32 ? "Easygoing" : "Calm";
    const tags = [an.feelTag || "", fp.busyness > 0.6 ? "busy" : fp.busyness < 0.3 ? "sparse" : "", fp.punch < 0.35 ? "soft" : fp.punch > 0.7 ? "punchy" : "", fp.brightness > 0.6 ? "bright" : fp.brightness < 0.3 ? "warm" : "", fp.energy > 0.6 ? "loud" : ""].filter(Boolean);
    $("rFeel").innerHTML = `<span class="feel-bar"><i style="width:${Math.round(f * 100)}%"></i></span><span>Feel: <b>${word}</b>${tags.length ? " · " + tags.join(" · ") : ""} — the track flows at this pace</span>`;
  }
  // low-confidence rhythm detection is said out loud, not hidden
  const q = ch.quality;
  if(q && q.needsReview) $("rFeel").innerHTML += `<span class="rhythm-warn" title="Confidence ${Math.round(q.overall * 100)} % — ${q.reason}">⚠ Beat detection is unsure for this song (${q.reason}). Check it in the Beatmap Inspector: tools/inspector.html</span>`;
  if(CityWorlds.match(track)) $("rFeel").innerHTML += `<button class="city-tag${cityOn ? "" : " off"}" id="cityTag" title="Click to turn the city worlds ${cityOn ? "off" : "on"} for GTA songs">${cityOn ? "★ GTA song · city worlds on" : "GTA song · city worlds off"}</button>`;
  renderMods();
  document.querySelectorAll(".diff").forEach(b => {
    b.classList.toggle("on", b.dataset.d === difficulty);
    const best = store.get("best_" + track.key + "_" + b.dataset.d, 0);
    b.querySelector("[data-best]").textContent = best ? best.toLocaleString() : "—";
  });
  $("route").innerHTML = sched.worlds.map((w, i) => `<span>${String(i + 1).padStart(2, "0")} ${worldName(w)}</span>`).join("");
  const cover = $("rCover");
  if(Art.img){ cover.src = Art.url; cover.classList.remove("hidden"); $("artBg").style.backgroundImage = `url("${Art.url}")`; $("artBg").classList.add("on"); }
  else { cover.classList.add("hidden"); $("artBg").classList.remove("on"); }
  panelState("ready");
}
document.querySelectorAll(".diff").forEach(b => b.onclick = () => { difficulty = b.dataset.d; store.set("diff", difficulty); showReady(); });
function renderMods(){
  const box = $("mods"); if(!box) return;
  box.innerHTML = MOD_DEFS.map(d => `<button class="mod${Mods.has(d.id) ? " on" : ""}" data-m="${d.id}" title="${d.desc}">${d.label}<small>×${d.mult}</small></button>`).join("")
    + `<span class="mod-total">Score ×${Mods.mult().toFixed(2)}</span>`;
  box.querySelectorAll(".mod").forEach(b => b.onclick = () => { Mods.toggle(b.dataset.m); renderMods(); });
}
function setLyricStatus(txt, ok){ $("rLyr").textContent = txt; $("lyrDot").classList.toggle("ok", !!ok); }

/* ================================================================ loading */
let busy = false, loadToken = 0;
async function loadAudio(getData, title, extra = {}){
  if(busy) return; busy = true;
  const prevTrack = track;
  track = null; Lyrics.clear(); Art.clear(); menuError(""); panelState("loading");
  const token = ++loadToken;
  try{
    setStatus("Loading audio"); setProgress(0.03);
    const data = await getData();
    if(typeof data.title === "string") title = data.title;
    let coverBlob = null;
    if(data.buffer instanceof ArrayBuffer) coverBlob = embeddedCover(data.buffer);
    setStatus("Decoding");
    const buffer = data.buffer instanceof AudioBuffer ? data.buffer : await audioCtx().decodeAudioData(data.buffer);
    setStatus("Analysing rhythm");
    const analysis = await analyze(buffer, p => setProgress(0.05 + p * 0.85));
    applyTitleMood(analysis, title + " " + ((data.meta && data.meta.track) || ""));
    const key = title + "_" + Math.round(buffer.duration);
    if(typeof BeatEdits !== "undefined" && BeatEdits.apply(analysis, key)) setStatus("Using your corrected beats");
    const t = { title, buffer, analysis, meta: data.meta || {}, key, demo: !!data.demo, coverBlob, source: extra.source || null };
    Lyrics.key = key;
    if(!t.demo){ setStatus("Finding album art"); setProgress(0.95); await withTimeout(findArt(t), 7000); }
    if(token !== loadToken) return;
    track = t; setProgress(1);
    if(extra.recentUrl) addRecent(displayInfo(t).name, displayInfo(t).artist, extra.recentUrl);
    showReady();
    if(!t.demo) searchLyrics(token); else setLyricStatus("Instrumental", false);
  }catch(e){
    console.error(e);
    track = prevTrack; showReady();
    menuError(e && e.message ? e.message : "Couldn't load that audio.");
  }finally{ busy = false; }
}

/** Titles often say how a version should feel ("slowed + reverb", "sped up", "lofi", "nightcore"). */
function applyTitleMood(an, title){
  const t = (title || "").toLowerCase();
  let d = 0, tag = "";
  if(/slowed|reverb|lo-?fi|chill|acoustic|piano|ambient|ballad|sleep|relax|unplugged/.test(t)){ d -= 0.25; tag = "slow mood"; }
  if(/sped up|speed up|nightcore|hardstyle|phonk|drum ?(and|&|n) ?bass|dnb|rave|hyperpop/.test(t)){ d += 0.18; tag = "fast mood"; }
  if(d){ an.feel = clamp((an.feel ?? 0.6) + d, 0, 1); an.feelTag = tag; }
}

/** Choruses from repeated lyric lines -> world changes + repeating obstacle patterns. */
function structureFromLyrics(){
  if(!track || !Lyrics.lines) return;
  const r = lyricRepeats(Lyrics.lines, Lyrics.shift);
  track.analysis.repeats = r.blocks.length ? r : null;
  showReady();
}

async function searchLyrics(token){
  setLyricStatus("Looking for synced lyrics…", false);
  try{
    const res = await findLyrics(track.title, track.meta, track.buffer.duration);
    if(token !== loadToken) return;
    if(res && res.lines.length){
      Lyrics.set(res.lines, res.label);
      const saved = store.get("lyrShift_" + track.key, null);
      Lyrics.shift = saved !== null ? saved : guessLyricShift(track.buffer.duration, res.duration, track.analysis.firstMusic);
      let note = "";
      if(saved === null && Math.abs(track.buffer.duration - res.duration) > 2){
        const a = alignLyrics(track.analysis, res.lines, Lyrics.shift);
        if(a !== null){ Lyrics.shift = a; note = ` · auto-aligned ${a > 0 ? "+" : ""}${a.toFixed(2)}s`; }
      }
      structureFromLyrics();
      setLyricStatus(`Synced lyrics · ${res.lines.filter(l => l.text).length} lines${note}`, true);
      return;
    }
  }catch(e){ console.warn(e); }
  if(token !== loadToken) return;
  // Fallback for YouTube songs: the video's own captions (uploaded first, auto-generated last)
  if(track.meta.url && serverOK){
    setLyricStatus("Checking the video's captions…", false);
    try{
      const r = await fetch(apiUrl("/api/ytsubs?url=") + encodeURIComponent(track.meta.url));
      const j = r.ok ? await r.json() : null;
      if(token !== loadToken) return;
      if(j && j.lines && j.lines.length){
        Lyrics.set(j.lines.map(l => ({ t: l.t, text: l.text })), "YouTube captions");
        Lyrics.shift = store.get("lyrShift_" + track.key, null);
        if(Lyrics.shift === null){ const a = alignLyrics(track.analysis, Lyrics.lines, 0); Lyrics.shift = a === null ? 0 : a; }
        structureFromLyrics();
        setLyricStatus(`Lyrics from the video's ${j.kind === "auto" ? "auto-generated " : ""}captions · ${j.lines.length} lines`, true);
        return;
      }
    }catch(e){ console.warn(e); }
  }
  if(token === loadToken) setLyricStatus("No synced lyrics exist for this song yet — drop a .lrc file to add them", false);
}

const drop = $("drop"), fileIn = $("file");
drop.onclick = () => fileIn.click();
drop.onkeydown = e => { if(e.key === "Enter" || e.key === " "){ e.preventDefault(); fileIn.click(); } };
fileIn.onchange = () => { for(const f of fileIn.files) handleFile(f); fileIn.value = ""; };
["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", e => { for(const f of e.dataTransfer.files) handleFile(f); });
window.addEventListener("dragover", e => e.preventDefault());
window.addEventListener("drop", e => { e.preventDefault(); if(state === "menu" && e.target !== drop && !drop.contains(e.target)) for(const f of e.dataTransfer.files) handleFile(f); });

async function handleFile(f){
  if(/\.lrc$/i.test(f.name)){
    const lines = parseLRC(await f.text());
    if(!lines.length) return menuError("That .lrc file has no timed lines.");
    if(!track) return menuError("Load the song first, then drop its .lrc file.");
    Lyrics.set(lines, f.name); Lyrics.shift = 0; structureFromLyrics(); setLyricStatus(`Lyrics from ${f.name}`, true);
    return;
  }
  return loadAudio(async () => ({ buffer: await f.arrayBuffer() }), f.name.replace(/\.[^.]+$/, ""), { source: { kind: "file", file: f, name: f.name.replace(/\.[^.]+$/, "") } });
}

/** Is the local game server reachable? Also keeps a launcher-started server alive while the game is open. */
async function checkServer(){
  try{
    // the free cloud server sleeps when unused and takes up to a minute to wake
    const r = await withTimeout(fetch(apiUrl("/api/ping"), { cache: "no-store" }), API ? 75000 : 2500);
    serverOK = !!(r && r.ok && (await r.json()).ok);
  }catch{ serverOK = false; }
  if(!API){ show("ytHint", !serverOK); $("ytRow").style.opacity = serverOK ? 1 : 0.5; }
  return serverOK;
}
checkServer();
setInterval(checkServer, 60000);
const NO_SERVER = API ? "The YouTube server isn't responding right now. Try again in a minute, or load an audio file."
  : "The game server isn't running. Double-click “Music Drift.bat” to start it, then try again.";
const YT_LINK = /^(https?:\/\/)?([a-z0-9-]+\.)?(youtube\.com|youtu\.be)\//i;

async function loadYT(url){
  url = (url || $("yt").value).trim();
  if(!url) return menuError("Paste a YouTube or YouTube Music link first.");
  if(!/^https?:/i.test(url)) url = "https://" + url;
  if(!YT_LINK.test(url)) return menuError("That doesn't look like a YouTube or YouTube Music link.");
  if(API && !serverOK){ $("ytHint").textContent = "Waking up the YouTube server… this can take up to a minute the first time."; show("ytHint", true); }
  const up = serverOK || await checkServer(); show("ytHint", false);
  if(!up) return menuError(NO_SERVER);
  return loadAudio(async () => {
    setStatus("Downloading from YouTube");
    let r;
    try{ r = await fetch(apiUrl("/api/yt?url=") + encodeURIComponent(url)); }
    catch{ serverOK = false; throw new Error(NO_SERVER); }
    if(!r.ok){ let m = "Download failed."; try{ m = (await r.json()).error || m; }catch{} throw new Error(m); }
    const h = k => { const v = r.headers.get(k); return v ? decodeURIComponent(v) : ""; };
    return { buffer: await r.arrayBuffer(), title: h("X-Title") || "YouTube track", meta: { artist: h("X-Artist"), track: h("X-Track"), thumb: h("X-Thumb"), url } };
  }, "YouTube track", { recentUrl: url, source: { kind: "yt", url } });
}
$("ytBtn").onclick = () => loadYT();
$("yt").addEventListener("keydown", e => { if(e.key === "Enter") loadYT(); e.stopPropagation(); });
$("demo").onclick = () => loadAudio(async () => ({ buffer: await makeDemo(), demo: true }), "Demo Track", { source: { kind: "demo", name: "Demo Track" } });

function addRecent(name, artist, url){
  const list = store.get("recent", []).filter(r => r.url !== url);
  list.unshift({ name, artist, url }); store.set("recent", list.slice(0, 6)); renderRecent();
}
function renderRecent(){
  const list = store.get("recent", []);
  show("recentWrap", list.length > 0);
  $("recent").innerHTML = "";
  for(const r of list){
    const li = document.createElement("li"), b = document.createElement("button");
    const best = 0;
    b.innerHTML = `<span class="t"></span><span class="s"></span>`;
    b.querySelector(".t").textContent = r.artist ? `${r.name} · ${r.artist}` : r.name;
    b.querySelector(".s").textContent = "YT";
    b.onclick = () => { $("yt").value = r.url; loadYT(r.url); };
    li.appendChild(b); $("recent").appendChild(li);
  }
}
renderRecent();

/* ================================================================ clock */
/* All gameplay time comes from SongClock (js/clock.js). The offsets below are the only
   corrections, each applied to exactly one domain:
     visual  – frame presentation instant, minus the visual offset
     input   – the event's own timestamp, minus your input offset and the learned auto-sync
   Per-song beatmap corrections are applied to the beatmap data itself (see applyBeatmapOffset). */
function audibleTime(perfMs = performance.now()){ return SongClock.outputTime(perfMs); }
function visualTime(frameTs){
  // Video export uses the same (speaker) domain, measured best in tests/export-av-test.js
  // (graph-time frames came out 41 ms early). The visual offset is a display correction, so it is
  // left out of exports; the remaining recorder gap is measured and corrected per export (js/record.js).
  if(window.__rec) return SongClock.position(frameTs + frameGap) - (window.__recGraphDomain ? -(SongClock.lat || 0) + frameGap / 1000 : 0);
  return SongClock.position(frameTs + frameGap) - visualOffsetMs / 1000;
}
function inputTime(perfMs = performance.now()){ return SongClock.position(perfMs) - offsetMs / 1000 - (game.liveOff || 0); }
/** Accept an event timestamp only if it is a plausible recent performance.now() value. */
const evTime = perfMs => { const now = performance.now(); return perfMs && perfMs <= now && now - perfMs < 100 ? perfMs : now; };

function tick(accent){
  if(!Settings.hitSounds || !actx) return;
  const c = actx, o = c.createOscillator(), gn = c.createGain(), t = c.currentTime;
  o.type = "triangle"; o.frequency.value = accent ? 2100 : 1600;
  gn.gain.setValueAtTime(0.14, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  o.connect(gn).connect(c.destination); o.start(t); o.stop(t + 0.06);
}

/* ================================================================ canvas */
const cv = $("c"), g = cv.getContext("2d");
/* Adaptive resolution: if frames start taking too long (heavy drops on slower GPUs), render at a
   slightly lower internal resolution, then step back up once things are smooth again. */
let renderScale = 1, frameLog = [], lastScaleChange = 0;
function adaptResolution(frameMs, now){
  if(window.__rec || state !== "play") { frameLog.length = 0; return; }
  frameLog.push(frameMs);
  if(frameLog.length < 40) return;
  const sorted = frameLog.slice().sort((a, b) => a - b), med = sorted[sorted.length >> 1];
  frameLog.length = 0;
  if(med > 19 && renderScale > 0.55 && now - lastScaleChange > 1200){ renderScale = Math.max(0.55, renderScale - 0.15); lastScaleChange = now; resize(); }
  else if(med < 17.5 && renderScale < 1 && now - lastScaleChange > 5000){ renderScale = Math.min(1, renderScale + 0.1); lastScaleChange = now; resize(); }
}

function resize(){
  DPR = Math.min(2, window.devicePixelRatio || 1) * renderScale;
  W = window.innerWidth; H = window.innerHeight;
  if(window.__rec){ DPR = 1; W = Rec.size[0]; H = Rec.size[1]; }  // exporting: fixed video frame
  cv.width = W * DPR; cv.height = H * DPR; g.setTransform(DPR, 0, 0, DPR, 0, 0);
  S = Math.max(0.6, Math.min(1.35, Math.min(W / 1150, H / 720)));
}
window.addEventListener("resize", resize); resize();

/* ================================================================ game */
let state = "menu"; // menu | play | pause | results
let game = null, analyser = null, freq = null;

const POWERS = {
  shield: { label: "SHIELD", sub: "BLOCKS ONE MISS", col: "#7cc8ff" },
  magnet: { label: "MAGNET", sub: "GOOD BECOMES GREAT · 10s", col: "#ff8fc8" },
  focus:  { label: "FOCUS",  sub: "WIDER TIMING · 10s", col: "#b9ff9c" },
};
let lastAuto = false;

function newGame(auto = false){
  const chart = buildChart(track.analysis, difficulty, chartOpts(track));
  Beatmap.shiftChart(chart, Beatmap.offset(track));   // per-song beat-grid correction (data, not clock)
  const gm = {
    chart, notes: chart.notes, ni: 0, bi: 0, sched: themeSchedule(track.analysis, track.title, CityWorlds.only(track)), stopIdx: -1,
    score: 0, shown: 0, combo: 0, maxCombo: 0, health: 100, pts: 0, judged: 0, fever: false,
    counts: { perfect: 0, great: 0, good: 0, miss: 0 }, errs: [], hits: [],
    inHyper: false, hyper: 0, lastBeat: -1, introShown: false,
    jumpStart: -99, jumpFromH: 0, slideStart: -99, holding: null, lastHit: -99, wasAir: false, judge: null, note: null,
    shield: false, magnetUntil: -1, focusUntil: -1, holdsDone: 0, auto,
    trail: [], failed: false, done: false,
  };
  gm.bosses = planBosses(track.analysis, chart.notes);
  gm.mods = new Set(Mods.on);
  if(gm.mods.has("fast")) chart.speed *= 1.3;
  buildPace(gm);
  // power-ups ride on accented jump notes, roughly every 26 s
  const kinds = ["shield", "magnet", "focus"]; let last = 8, k = 0;
  for(const n of chart.notes){
    if(n.boss || n.type !== "jump" || !n.accent || n.t - last < 26) continue;
    n.power = kinds[k++ % kinds.length]; last = n.t;
  }
  return gm;
}

function startGame(auto){
  if(!track) return;
  if(typeof auto !== "boolean") auto = lastAuto;
  lastAuto = auto;
  const ctx = audioCtx(); watchContext(ctx);
  stopAudio(); FX.reset();
  game = newGame(auto);
  analyser = ctx.createAnalyser(); analyser.fftSize = 512;
  freq = Spectrum.attach(track.buffer);   // visuals read the song itself at the shown time (js/clock.js)
  analyser.connect(ctx.destination);
  if(typeof Playlist !== "undefined" && Playlist.active) game.health = Playlist.health;
  SongClock.load(ctx, track.buffer, analyser);
  SongClock.play(-3);
  SyncDebug.reset();                       // 3 s lead-in, music starts at an exact context time
  ["menu", "results", "pause", "settings"].forEach(id => show(id, false));
  state = "play";
}
function stopAudio(){
  SongClock.stop();
  if(actx && actx.state === "suspended") actx.resume();
}
/* Pause stops the music source and remembers the exact audible position; the AudioContext keeps
   running (so its clock, hit sounds and menus are unaffected). Resume restarts the source at an
   exact context time from that position. */
function pauseGame(){ if(state !== "play" || window.__rec) return; state = "pause"; SongClock.pause(); show("pause"); }
function resumeGame(){
  if(state !== "pause") return;
  show("pause", false); show("settings", false);
  const go = () => { if(state !== "pause" && state !== "resuming") return; SongClock.resume(); state = "play"; };
  state = "resuming";
  if(actx.state !== "running") actx.resume().then(go, go); else go();
}
/** Jump to a song position (practice / debug). Works while playing or paused. */
function seekGame(pos){
  if(!game || (state !== "play" && state !== "pause")) return;
  pos = clamp(pos, -3, track.buffer.duration - 0.5);
  SongClock.seek(pos);
  // notes behind the new position are no longer judgeable; notes ahead become live again
  for(const n of game.notes){ if(n.t < pos + 0.25){ if(!n.state) n.state = 3; } else if(n.state === 3) n.state = 0; }
  game.ni = 0; while(game.ni < game.notes.length && game.notes[game.ni].state) game.ni++;
  game.holding = null; game.bi = 0; game.lastBeat = -1; game.stopIdx = -1; game.lastLine = -2;
  while(game.stopIdx + 1 < game.sched.stops.length && pos >= game.sched.stops[game.stopIdx + 1]) game.stopIdx++;
  hudNote(`Seek ${fmtTime(pos)}`);
}
/* If the browser or OS suspends/interrupts the AudioContext mid-run, pause the game too,
   so the run never continues against a frozen clock. */
function watchContext(ctx){
  if(ctx._watched) return; ctx._watched = true;
  ctx.addEventListener("statechange", () => { if(ctx.state !== "running" && state === "play" && !window.__rec) pauseGame(); });
}
function toMenu(){ stopAudio(); state = "menu"; game = null; analyser = null; Spectrum.detach(); ["pause", "results", "settings"].forEach(id => show(id, false)); show("menu"); showReady(); }

$("playBtn").onclick = () => startGame(false);
$("autoBtn").onclick = () => startGame(true);
$("resumeBtn").onclick = resumeGame;
$("restartBtn").onclick = () => startGame();
$("quitBtn").onclick = toMenu;
$("againBtn").onclick = () => startGame();
$("menuBtn").onclick = toMenu;

/* ---------- results ---------- */
function finish(failed){
  if(!game || game.done) return;
  game.done = true; game.failed = failed; state = "results";
  if(window.__rec){ recFinished(); return; }
  if(failed) stopAudio();
  const acc = game.judged ? game.pts / (game.judged * 300) : 0;
  const grade = failed ? "F" : acc >= 0.94 ? "S" : acc >= 0.86 ? "A" : acc >= 0.75 ? "B" : acc >= 0.62 ? "C" : "D";
  const key = "best_" + track.key + "_" + difficulty;
  const prev = store.get(key, 0), isBest = !failed && !game.auto && game.score > prev;
  if(isBest) store.set(key, game.score);
  game.result = { grade, score: game.score, acc, maxCombo: game.maxCombo, failed, isBest, difficulty, auto: game.auto,
                  bosses: game.bosses.filter(b => b.state === "dead").length, bossTotal: game.bosses.length,
                  worlds: game.sched.worlds.slice(0, game.stopIdx + 2).map(worldName), counts: { ...game.counts },
                  mods: MOD_DEFS.filter(d => game.mods && game.mods.has(d.id)).map(d => d.label), modMult: runMult() };
  const info = displayInfo(track);
  $("resHead").textContent = game.auto ? "Auto play · not ranked" : failed ? "Run ended" : "Track complete";
  $("resTitle").textContent = `${info.name}${info.artist ? " — " + info.artist : ""} · ${difficulty}`;
  $("grade").textContent = grade;
  $("grade").style.color = { S: "#ffd36b", A: "#7cc8ff", B: "#7ee0a1", C: "#f2f1f6", D: "rgba(242,241,246,.5)", F: "#ff5a6e" }[grade];
  $("sAcc").textContent = (acc * 100).toFixed(2) + "%";
  $("sCombo").textContent = game.maxCombo;
  $("best").innerHTML = isBest ? `<span class="best">New best</span>` : prev ? `<div class="res-sub" style="margin-top:8px">Best ${prev.toLocaleString()}</div>` : "";
  if(game.mods && game.mods.size) $("best").innerHTML += `<div class="res-sub" style="margin-top:6px;color:#ffd36b">Mods: ${MOD_DEFS.filter(d => game.mods.has(d.id)).map(d => d.label).join(", ")} (×${runMult().toFixed(2)})</div>`;
  if(game.bosses.length) $("best").innerHTML += `<div class="res-sub" style="margin-top:6px">Bosses defeated ${game.bosses.filter(b => b.state === "dead").length} / ${game.bosses.length}</div>`;
  const rc = $("resCover"); if(Art.img){ rc.src = Art.url; rc.classList.remove("hidden"); } else rc.classList.add("hidden");
  const c = game.counts, tot = Math.max(1, c.perfect + c.great + c.good + c.miss);
  $("jrows").innerHTML = ["perfect", "great", "good", "miss"].map(k =>
    `<div class="jrow"><span style="color:${JCOL[k]}">${k[0].toUpperCase() + k.slice(1)}</span><i><b style="width:${c[k] / tot * 100}%;background:${JCOL[k]}"></b></i><span>${c[k]}</span></div>`).join("");
  // count-up
  const target = game.score, t0 = performance.now();
  (function up(){ const k = Math.min(1, (performance.now() - t0) / 900); $("sScore").textContent = Math.round(target * easeOutCubic(k)).toLocaleString(); if(k < 1) requestAnimationFrame(up); })();
  // timing
  const e = game.errs.slice().sort((a, b) => a - b), med = e.length ? e[e.length >> 1] * 1000 : 0;
  const mean = e.length ? e.reduce((a, b) => a + b, 0) / e.length * 1000 : 0;
  $("meanErr").textContent = e.length ? `avg ${mean > 0 ? "+" : ""}${mean.toFixed(0)} ms` : "no hits";
  const learned = (game.liveOff || 0) * 1000;
  const showCal = e.length >= 8 && (Math.abs(med) >= 10 || Math.abs(learned) >= 10);
  show("calib", showCal);
  if(showCal){
    const fix = clamp(Math.round((offsetMs + learned + med) / 5) * 5, -250, 250);
    $("calibTxt").textContent = Math.abs(learned) >= 10
      ? `Auto-sync shifted your timing by ${learned > 0 ? "+" : ""}${Math.round(learned)} ms. Keep it as your offset (${fix} ms)?`
      : `You hit ${Math.abs(Math.round(med))} ms ${med > 0 ? "late" : "early"} on average. Set offset to ${fix} ms?`;
    $("calibBtn").onclick = () => { setOffset(fix); show("calib", false); };
  }
  setTimeout(() => { if(state === "results"){ show("results"); drawHistogram(game.errs); } }, failed ? 900 : 500);
  if(typeof Playlist !== "undefined" && Playlist.active) onPlaylistSongEnd(failed);
}

function drawHistogram(errs){
  const c = $("hist"), w = c.clientWidth, h = c.clientHeight, x = c.getContext("2d");
  c.width = w * DPR; c.height = h * DPR; x.setTransform(DPR, 0, 0, DPR, 0, 0); x.clearRect(0, 0, w, h);
  const R = 0.17, bins = 34, counts = new Array(bins).fill(0);
  for(const e of errs){ const b = Math.floor((e + R) / (2 * R) * bins); if(b >= 0 && b < bins) counts[b]++; }
  const mx = Math.max(1, ...counts), bw = w / bins;
  const zone = (lim, col) => { x.fillStyle = col; x.fillRect(w / 2 - lim / R * w / 2, 0, lim / R * w, h); };
  zone(JUDGE.early, "rgba(126,224,161,.05)"); zone(JUDGE.great, "rgba(124,200,255,.06)"); zone(JUDGE.perfect, "rgba(255,211,107,.08)");
  counts.forEach((n, i) => {
    const mid = (i + 0.5) / bins * 2 * R - R, ad = Math.abs(mid);
    x.fillStyle = ad <= JUDGE.perfect ? JCOL.perfect : ad <= JUDGE.great ? JCOL.great : JCOL.good;
    const bh = n / mx * (h - 6);
    x.fillRect(i * bw + 1, h - bh, bw - 2, bh);
  });
  x.fillStyle = "rgba(255,255,255,.5)"; x.fillRect(w / 2 - 0.5, 0, 1, h);
}

/* ---------- geometry ---------- */
const groundY = () => H * 0.74;
const playerX = () => Math.min(W * 0.26, 320 * S + 40);
/* Pace: scroll speed follows the song's feel. The track position of a moment is the integral of
   speed over time (precomputed), so obstacles stay exactly on their beats while the speed flows. */
const PACE_DT = 0.02, PACE_T0 = -6;
function paceMult(an, t){
  if(!an.pace) return 1;
  const x = t / an.IB, i = Math.floor(x), p = an.pace;
  const local = i < 0 ? p[0] : i >= p.length - 1 ? p[p.length - 1] : lerp(p[i], p[i + 1], x - i);
  const overall = lerp(0.74, 1.3, an.feel);          // calm song → slow glide, energetic song → rush
  return overall * lerp(0.84, 1.16, local);           // verses vs. choruses within the song
}
function buildPace(gm){
  const an = track.analysis, n = Math.ceil((track.buffer.duration + 12) / PACE_DT), d = new Float64Array(n + 1);
  for(let i = 0; i < n; i++) d[i + 1] = d[i] + gm.chart.speed * paceMult(an, PACE_T0 + (i + 0.5) * PACE_DT) * PACE_DT;
  gm.dist = d;
}
function distAt(t){
  const d = game.dist, x = (t - PACE_T0) / PACE_DT, i = Math.floor(x);
  if(i < 0) return d[0] + (t - PACE_T0) * game.chart.speed;
  if(i >= d.length - 1) return d[d.length - 1] + (x - (d.length - 1)) * PACE_DT * game.chart.speed;
  return lerp(d[i], d[i + 1], x - i);
}
const speedAt = t => game.chart.speed * paceMult(track.analysis, t) * S;
const speedPx = () => speedAt(game.nowT || 0);                    // current scroll speed (px/s)
const xAt = (time, t) => playerX() + (distAt(time) - distAt(t)) * S;
/** 0..1: how energetic the song feels right now (overall feel + current section). */
function feelNow(t){
  const an = track.analysis; if(!an.pace) return 0.7;
  const i = clamp(Math.round(t / an.IB), 0, an.pace.length - 1);
  return clamp(0.5 * (an.feel ?? 0.6) + 0.5 * an.pace[i], 0, 1);
}
const jumpH = () => 118 * S;
const screenPX = () => modActive("mirror") ? W - playerX() : playerX();   // where the orb appears on screen
const HOVER = () => 46 * S;          // ride height on hold rails
const SLIDE_T = 0.42;                // seconds a slide lasts
/** Height of the orb above its resting line. Double jumps start from the current height. */
function heightAt(t){
  if(game.holding){
    const k = easeOutCubic(clamp((t - game.holdStart) / 0.14, 0, 1));
    return lerp(game.holdFromH, HOVER(), k) + Math.sin(t * 9) * 2 * S * k;
  }
  const p = (t - game.jumpStart) / game.chart.jd;
  if(p < 0 || p > 1) return 0;
  return game.jumpFromH * (1 - p) + 4 * p * (1 - p) * jumpH();
}
const isSliding = t => t - game.slideStart >= 0 && t - game.slideStart < SLIDE_T && heightAt(t) < 1;
function playerY(t){ return groundY() - 14 * S - heightAt(t) + (isSliding(t) ? 7 * S : 0); }
let curPal = blendTheme(THEMES[0], THEMES[0], 0);

/* ---------- actions + judging ---------- */
function windows(t){ const f = t < game.focusUntil ? 1.45 : 1; return { perfect: JUDGE.perfect * f, great: JUDGE.great * f, early: JUDGE.early * f }; }
const lateWin = t => Math.min(0.18, game.chart.jd * 0.5 + 0.05) * (t < game.focusUntil ? 1.3 : 1);
const fits = (kind, type) => kind === "slide" ? type === "slide" : type !== "slide";

function doJump(t){ game.jumpFromH = heightAt(t); game.holding = null; game.jumpStart = t; }
function doSlide(t){ game.slideStart = t; if(heightAt(t) > 1){ game.jumpStart = -99; game.jumpFromH = 0; } }

function findNote(kind, t){
  const notes = game.notes, w = windows(t), late = lateWin(t);
  let best = null, bd = 1e9;
  for(let j = game.ni; j < Math.min(notes.length, game.ni + 6); j++){
    const n = notes[j]; if(n.state || !fits(kind, n.type)) continue;
    const d = t - n.t; if(d < -w.early || d > late) continue;
    if(Math.abs(d) < bd){ bd = Math.abs(d); best = n; }
  }
  return best;
}

function press(kind, perfMs){
  if(state !== "play" || game.auto) return;
  const t = inputTime(evTime(perfMs));
  if(t < -0.3) return;
  kind === "slide" ? doSlide(t) : doJump(t);
  const n = findNote(kind, t);
  if(n) judgeNote(n, t - n.t, t);
  // stray taps no longer break your combo; they only cost a sliver of health
  else if(t - game.lastHit > 0.16){ game.health = Math.max(0, game.health - 1); }
}

function release(perfMs){
  if(state !== "play" || game.auto || !game.holding) return;
  const t = inputTime(evTime(perfMs));
  const n = game.holding;
  if(t < n.end - 0.15) breakHold(n, t); else completeHold(n, t);
}

function judgeNote(n, d, t){
  const w = windows(t), ad = Math.abs(d), now = performance.now();
  let res = ad <= w.perfect ? "perfect" : ad <= w.great ? "great" : "good";
  if(res === "good" && t < game.magnetUntil) res = "great";
  n.state = 1; n.res = res; game.errs.push(d); game.hits.push({ d, res, at: now });
  // Auto-sync: if recent hits lean early or late, shift the game clock toward the player (max ±90 ms)
  if(Settings.autoSync && !game.auto){
    (game.syncWin = game.syncWin || []).push(d);
    if(game.syncWin.length >= 12){
      const w2 = game.syncWin.slice().sort((x, y) => x - y), m = w2[w2.length >> 1]; game.syncWin.length = 0;
      if(Math.abs(m) > 0.012){
        game.liveOff = clamp((game.liveOff || 0) + m * 0.5, -0.09, 0.09);
        hudNote(`Timing synced ${game.liveOff > 0 ? "+" : ""}${Math.round(game.liveOff * 1000)} ms`);
      }
    }
  }
  if(game.hits.length > 24) game.hits.shift();
  if(n.boss) bossHit(game, n, res, t);
  if(typeof LyricWords !== "undefined") LyricWords.hit(n, t);   // collect the lyric word riding on this note
  const pts = { perfect: 300, great: 250, good: 160 }[res];
  game.combo++; game.maxCombo = Math.max(game.maxCombo, game.combo);
  game.score += Math.round(pts * comboMult() * runMult()); game.pts += pts; game.judged++; game.counts[res]++;
  game.health = Math.min(100, game.health + (res === "perfect" ? 3 : res === "great" ? 2 : 1));
  game.lastHit = t;
  if(!game.auto) tick(n.accent);   // auto-mode ticks are scheduled on the audio clock (AudioEvents)
  game.judge = { res, d, at: now, label: null };
  const x = xAt(n.t, t), y = groundY() - 22 * S, base = noteColor(n, curPal);
  burst(x, y, css(base), res === "perfect" ? 10 : 6, 1, true);
  burst(x, y, css(curPal.sunA), res === "perfect" ? 10 : 4, 0.8);
  shockwave(x, groundY(), css(curPal.accent), res === "perfect" ? 90 : 60, 2);
  if(res === "perfect") FX.zoom = Math.max(FX.zoom, 0.5);
  if(n.type === "hold"){ game.holdFromH = heightAt(t); game.holdStart = t; game.holding = n; n.holdFrom = t; }
  if(n.power) grantPower(n.power, t);
  if(game.combo === 30 && !game.fever){ game.fever = true; if(!game.auto) hudNote("In the zone · score ×1.5"); }
}

function completeHold(n, t){
  game.holding = null; n.holdDone = true;
  const bonus = Math.round(120 * (n.end - n.t) * comboMult() * runMult());
  game.score += bonus; game.combo++; game.maxCombo = Math.max(game.maxCombo, game.combo); game.holdsDone++;
  game.judge = { res: "perfect", d: 0, at: performance.now(), label: `HOLD +${bonus}` };
  game.jumpFromH = HOVER(); game.jumpStart = t;
  burst(playerX(), playerY(t), css(curPal.accent), 12, 1);
}
function breakHold(n, t){
  game.holding = null; n.holdDone = false;
  breakCombo(); game.health = Math.max(0, game.health - 3);
  if(modActive("sudden") && !game.auto) game.health = 0;
  game.judge = { res: "miss", d: 0, at: performance.now(), label: "LET GO" };
  game.jumpFromH = HOVER(); game.jumpStart = t;
}

function grantPower(kind, t){
  const P = POWERS[kind];
  if(kind === "shield") game.shield = true;
  if(kind === "magnet") game.magnetUntil = t + 10;
  if(kind === "focus") game.focusUntil = t + 10;
  if(!game.auto) hudNote(`${P.label} · ${P.sub}`);
  shockwave(playerX(), groundY(), P.col, 160, 3);
}

function missNote(n, t){
  n.state = 2; n.res = "miss"; game.counts.miss++; game.judged++;
  if(typeof LyricWords !== "undefined") LyricWords.miss(n, t);
  if(game.shield){
    game.shield = false;
    game.judge = { res: "great", d: 0, at: performance.now(), label: "BLOCKED" };
    burst(playerX(), playerY(t), POWERS.shield.col, 16, 1.2, true); shockwave(playerX(), playerY(t), POWERS.shield.col, 80, 3);
    return;
  }
  breakCombo(); game.health -= 6;
  if(modActive("sudden") && !game.auto) game.health = 0;
  FX.missVig = 1; shake(0.5);
  game.judge = { res: "miss", d: 0, at: performance.now() };
  burst(xAt(n.t, t), groundY() - 22 * S, "#ff5a6e", 8, 1, true);
}

/** Score multiplier from this run's mods. */
function runMult(){ if(!game || !game.mods) return 1; let m = 1; for(const d of MOD_DEFS) if(game.mods.has(d.id)) m *= d.mult; return m; }
function comboMult(){ return Math.min(4, 1 + Math.floor(game.combo / 10) * 0.5) * (game.fever ? 1.5 : 1) * (game.inHyper ? 2 : 1); }
function breakCombo(){ game.combo = 0; game.fever = false; }
function hudNote(text){ if(game) game.note = { text, at: performance.now() }; }

/* ---------- input ---------- */
const JUMP_KEYS = ["Space", "ArrowUp", "KeyW", "Enter"], SLIDE_KEYS = ["ArrowDown", "KeyS"];
window.addEventListener("keydown", e => {
  if(e.target.tagName === "INPUT" && e.target.type === "text") return;
  if(!calib && SyncDebug.key(e)) return;
  if(calib){ if(["Space", "Enter", "ArrowUp"].includes(e.code)){ e.preventDefault(); if(!e.repeat) calibTap(e.timeStamp); } if(e.code === "Escape") endCalib(true); return; }
  if(!$("settings").classList.contains("hidden")){ if(e.code === "Escape") closeSettings(); return; }
  if(window.__rec){ if(e.code === "Escape") cancelRecording(); return; }
  if(e.code === "Escape" || e.code === "KeyP"){ if(state === "play") pauseGame(); else if(state === "pause") resumeGame(); else if(state === "results") toMenu(); return; }
  if(e.code === "KeyR" && (state === "results" || state === "pause")){ startGame(); return; }
  if(state === "play" || state === "pause"){
    if((e.code === "BracketLeft" || e.code === "BracketRight") && Lyrics.lines){
      Lyrics.shift = Math.round((Lyrics.shift + (e.code === "BracketRight" ? 0.1 : -0.1)) * 10) / 10;
      Lyrics.saveShift(); hudNote(`Lyrics ${Lyrics.shift > 0 ? "+" : ""}${Lyrics.shift.toFixed(1)} s`); return;
    }
    if(e.code === "KeyL"){ Settings.set("lyrics", !Settings.lyrics); hudNote("Lyrics " + (Settings.lyrics ? "on" : "off")); return; }
    if(e.code === "KeyH"){ Settings.set("hitSounds", !Settings.hitSounds); hudNote("Hit sounds " + (Settings.hitSounds ? "on" : "off")); return; }
  }
  if(state === "play" && JUMP_KEYS.includes(e.code)){ e.preventDefault(); if(!e.repeat) press("jump", e.timeStamp); return; }
  if(state === "play" && SLIDE_KEYS.includes(e.code)){ e.preventDefault(); if(!e.repeat) press("slide", e.timeStamp); return; }
  if(state === "menu" && track && !busy && (e.code === "Space" || e.code === "Enter") && !(document.activeElement && document.activeElement.closest("button,input"))){ e.preventDefault(); startGame(false); }
});
window.addEventListener("keyup", e => { if(JUMP_KEYS.includes(e.code)) release(e.timeStamp); });
// mouse / touch: the bottom strip slides, the rest jumps; lifting ends a hold
cv.addEventListener("pointerdown", e => { e.preventDefault(); press(e.clientY > H * 0.8 ? "slide" : "jump", e.timeStamp); });
cv.addEventListener("pointerup", e => release(e.timeStamp));
cv.addEventListener("contextmenu", e => e.preventDefault());
document.addEventListener("visibilitychange", () => { if(document.hidden) pauseGame(); });

/* ---------- update ---------- */
/** t = this frame's visual song time (the same value the frame is drawn with). Misses are
    judged in the input domain (what a press made right now would have been judged at). */
function update(dt, t){
  if(typeof LyricWords !== "undefined") LyricWords.ensure(t);   // attach lyric words to notes (when lyrics / timing change)
  const notes = game.notes, an = track.analysis, tIn = inputTime();
  game.nowT = t;
  AudioEvents.pump();
  while(game.ni < notes.length && notes[game.ni].state) game.ni++;
  if(game.auto){
    // Auto mode: hit every note dead on its beat
    for(let j = game.ni; j < notes.length && notes[j].t <= t; j++){
      const n = notes[j]; if(n.state) continue;
      n.type === "slide" ? doSlide(n.t) : doJump(n.t);
      judgeNote(n, 0, n.t);
    }
  }
  for(let j = game.ni; j < notes.length && notes[j].t < Math.max(t, tIn); j++){
    const n = notes[j];
    if(!n.state && tIn - n.t > lateWin(tIn)) missNote(n, tIn);
  }
  // a soft pulse through the scenery each time a new lyric line starts
  if(Lyrics.lines && Settings.lyrics){
    const li = lyricIndex(t - Lyrics.shift);
    if(li !== game.lastLine){ game.lastLine = li; if(li >= 0 && Lyrics.lines[li].text) FX.lpulse = Math.max(0, 1 - FADE.lpulse * (t - Lyrics.shift - Lyrics.lines[li].t)); }
  }
  if(game.holding){
    const n = game.holding;
    if(t >= n.end) completeHold(n, t);
    else if(Math.random() < dt * 30) burst(playerX(), playerY(t) + 10 * S, css(curPal.accent), 1, 0.4);
  }
  if(isSliding(t) && Math.random() < dt * 40) burst(playerX() - 8 * S, groundY() - 2 * S, css(curPal.sunA), 1, 0.5);
  if(!game.introShown && t >= 0){ game.introShown = true; FX.card = { index: 1, name: worldName(game.sched.worlds[0]), age: t }; }
  const st = game.sched.stops;
  while(game.stopIdx + 1 < st.length && t >= st[game.stopIdx + 1]){
    game.stopIdx++;
    const late = t - st[game.stopIdx];
    FX.card = { index: game.stopIdx + 2, name: worldName(game.sched.worlds[game.stopIdx + 1]), age: late };
    flash([255, 255, 255], 0.35, late); kickZoom(0.6, late);
  }
  updateBosses(game, t, dt);
  let inH = false, hStart = 0; for(const [a, b] of an.hyper) if(t >= a && t < b){ inH = true; hStart = a; break; }
  if(inH && !game.inHyper) dropMoment(curPal, game.bosses.some(b => b.state === "dead" && Math.abs(b.deathAt - t) < 0.5), t - hStart);
  game.inHyper = inH;
  game.hyper += ((inH ? 1 : 0) - game.hyper) * Math.min(1, dt * (inH ? 8 : 1.2));

  if(game.health <= 0 && modActive("nofail")) game.health = 0.001;
  if(game.health <= 0 && !game.done){ game.health = 0; burst(playerX(), playerY(t), css(curPal.accent), 30, 1.4, true); finish(true); }
  if(t > track.buffer.duration + 0.8 && !game.done) finish(false);

  const py = playerY(t), air = heightAt(t) > 1;
  if(game.wasAir && !air && !isSliding(t)) dust(playerX(), groundY(), css(curPal.sunA));
  game.wasAir = air;

  game.shown += (game.score - game.shown) * Math.min(1, dt * 12);
  updateFX(dt, speedPx() * dt);
}

/* ---------- render ---------- */
/** 0..~1.6: how hard the world moves on this frame (Settings → "Worlds dance to the beat").
    A sharp attack on every beat, stronger on bar downbeats, in energetic songs, in drops / overdrive
    and with more bass. Feeds drawBackdrop (sky, ground, fx layers), notes and the runner. */
function beatVibe(v, an){
  if(!Settings.beatVibe) return 0;
  const R = an && an.rhythm, down = R && R.barPos && R.barPos[v.beatIdx] === 0 ? 1.35 : 1;
  const hit = Math.pow(v.pulse || 0, 1.3);
  return clamp(Settings.k * (hit * down * (0.75 + 0.5 * (v.feel ?? 0.6)) * (1 + 0.6 * (v.hyper || 0)) + 0.35 * (v.bass || 0) * hit), 0, 1.6);
}

function beatPulse(t){
  const bt = game.chart.beatTimes;
  while(game.bi + 1 < bt.length && bt[game.bi + 1] <= t) game.bi++;
  while(game.bi > 0 && bt[game.bi] > t) game.bi--;
  const last = bt[game.bi]; if(last === undefined || last > t) return 0;
  const k = track && track.analysis.feel !== undefined ? lerp(5, 10, track.analysis.feel) : 8;
  return Math.exp(-(t - last) * k);
}

let lastFrame = performance.now(), lastAccent = 0;
function render(frameTs){
  // while the intro trailer covers the whole screen, skip drawing the game behind it: it frees the CPU
  // for the intro's animation and music (js/intro.js)
  if(typeof Intro !== "undefined" && Intro.covering && state !== "play"){ lastFrame = typeof frameTs === "number" ? frameTs : performance.now(); requestAnimationFrame(render); return; }
  // the frame timestamp is identical for everything drawn this frame -> jitter-free motion
  const now = typeof frameTs === "number" ? frameTs : performance.now(), sec = now / 1000;
  const frameMs = now - lastFrame;
  const dt = clamp(frameMs / 1000, 0, 0.05); lastFrame = now;
  noteFrameGap(frameMs);
  adaptResolution(frameMs, now);
  if(game) game.drawT = null;
  // one clock reading per frame: update() and drawing use the identical song time
  const frameT = game && actx && state !== "menu" ? visualTime(now) : 0;
  // while playing, fades and decays advance on SONG time: they freeze with the music, stay in
  // phase after a stall, and a seek does not fast-forward them by wall time
  const adt = state === "play" && game ? clamp(frameT - (game.fxT ?? frameT), 0, 0.1) : dt;
  if(game) game.fxT = frameT;
  if(state === "play") update(adt, frameT);
  else if(state !== "pause") updateFX(dt, 0);

  const active = !!(game && actx && state !== "menu");
  let v;
  if(active){
    const t = frameT; game.drawT = t; game.nowT = t;
    SyncDebug.frame(now, t);
    let bass = 0;
    if(analyser && state === "play"){ Spectrum.frame(t, adt); for(let i = 1; i < 8; i++) bass += freq[i]; bass /= 7 * 255; }
    const pal = tintPalette(themeAt(game.sched, t));
    const t0 = t - playerX() / (speedPx() * 0.8) - 0.2, t1 = t + (W - playerX()) / (speedPx() * 0.8) + 0.2, beatXs = [];
    for(const b of game.chart.beatTimes){ if(b < t0) continue; if(b > t1) break; beatXs.push(xAt(b, t)); }
    const pulse = beatPulse(t);
    if(state === "play" && game.bi !== game.lastBeat && t >= 0){
      game.lastBeat = game.bi;
      if(game.hyper > 0.3) overdriveBeat(curPal, t - game.chart.beatTimes[game.bi]);
    }
    let bossK = 0, build = 0;
    for(const b of game.bosses) if((b.state === "fight" || b.state === "stagger") && t < b.drop){
      bossK = Math.max(bossK, clamp((t - b.start) / 0.8, 0, 1)); build = Math.max(build, clamp((t - b.start) / (b.drop - b.start), 0, 1));
    }
    game.bossK = lerp(game.bossK || 0, bossK, Math.min(1, dt * 4));
    v = { t, sec, pal, pulse, inten: Math.max(intensityAt(track.analysis, t), game.hyper * 0.8, build * 0.7), bass, world: distAt(t) * S, gy: groundY(), feel: feelNow(t),
          beatXs, beatIdx: game.bi, hyper: game.hyper, bossK: game.bossK, build };
    v.vibe = beatVibe(v, track.analysis);
  } else {
    // title screen: pulse on the beats of the menu-music loop when it plays, else a calm 120 BPM
    const mp = typeof MenuMusic !== "undefined" && track ? MenuMusic.pos(now) : null;
    let pulse = Math.exp(-mod(sec, 0.5) * 8), mBeat = Math.floor(sec * 2);
    if(mp !== null){ const bt = track.analysis.beats; let lo = 0, hi = bt.length - 1; while(lo < hi){ const m = (lo + hi + 1) >> 1; if(bt[m].t <= mp) lo = m; else hi = m - 1; }
      if(bt.length && bt[lo].t <= mp){ pulse = Math.exp(-(mp - bt[lo].t) * 8); mBeat = lo; } }
    v = { t: sec, sec, pal: track ? tintPalette(menuTheme(sec)) : menuTheme(sec), pulse: pulse * 0.4, inten: 0.3, bass: 0, world: sec * 120 * S, gy: groundY(),
          beatXs: [], beatIdx: mBeat, hyper: 0, bossK: 0, build: 0 };
    v.vibe = beatVibe(v, mp !== null ? track.analysis : null) * 0.6;
  }
  curPal = v.pal;
  if(now - lastAccent > 400){ lastAccent = now; document.documentElement.style.setProperty("--accent", css(mixRgb(v.pal.accent, [255, 255, 255], 0.1))); }

  g.save();
  // smooth camera: shake follows layered sine "noise" (no per-frame random jumps)
  if(FX.shake > 0.002){
    const s = FX.shake * 8 * S;
    g.translate((Math.sin(sec * 31.7) * 0.6 + Math.sin(sec * 17.3 + 1.1) * 0.4) * s, (Math.sin(sec * 27.1 + 2.3) * 0.6 + Math.sin(sec * 13.9) * 0.4) * s);
  }
  // zoom kicks feed a critically-damped spring, so the camera punches in and eases out instead of snapping
  { const py = punchOffset(); if(py) g.translate(0, py); }   // drop / overdrive camera slam
  // drop camera choreography (js/dropcam.js): beat-synced whips before each drop, snap on the drop,
  // aftershock jolts after it. Visual only; off with Screen shake.
  const camZoom = active && typeof DropCam !== "undefined" ? DropCam.apply(g, v, v.t) : 1;
  const zTarget = 1 + ((0.006 + 0.04 * v.hyper) * v.pulse * (v.feel || 0.7) * 1.4 + 0.025 * FX.zoom + 0.05 * v.build * v.build) * Settings.k;
  FX.camZ = FX.camZ || zTarget; FX.camZV = FX.camZV || 0;
  const kz = 260, cz = 2 * Math.sqrt(kz);
  // sub-stepped (≤ 1/240 s, semi-implicit): one big step per frame went unstable on slow or
  // background frames (dt > ~60 ms) and flipped the zoom every frame (found 2026-11-23)
  { const n = Math.min(60, Math.ceil(dt * 240)), h = dt / Math.max(1, n);
    for(let k = 0; k < n; k++){ FX.camZV += ((zTarget - FX.camZ) * kz - FX.camZV * cz) * h; FX.camZ += FX.camZV * h; } }
  if(!isFinite(FX.camZ) || dt === 0) FX.camZ = zTarget;
  const z = FX.camZ * camZoom;   // drop-camera zoom applied after the spring, so its whips stay sharp
  const zx = active ? playerX() : W / 2;
  const mirror = active && modActive("mirror");
  if(mirror){ g.translate(W, 0); g.scale(-1, 1); }
  // no rotation: rotated full-screen fills are slow on many GPUs; zoom kicks carry the drop instead
  g.translate(zx, v.gy); g.scale(z, z); g.translate(-zx, -v.gy);

  drawBackdrop(g, v);
  drawOverdrive(g, v);
  if(active){
    drawBosses(g, v);
    // during a boss fight the lyrics slide down-left and shrink, clear of the boss and its HP bar
    const k = v.bossK, lcx = W / 2, lcy = v.gy * 0.28, s = 1 - 0.25 * k;
    g.save();
    if(mirror){ g.translate(W, 0); g.scale(-1, 1); }   // keep the words readable
    g.translate(lcx - k * W * 0.17 * (mirror ? -1 : 1), lcy + k * v.gy * 0.12 + (game.auto ? v.gy * 0.06 : 0)); g.scale(s, s); g.translate(-lcx, -lcy);
    drawLyrics(g, v); g.restore();
  }
  drawSpeed(g, v);
  drawFloor(g, v);
  if(active){ drawNotes(v); if(typeof LyricWords !== "undefined") LyricWords.draw(g, v); drawBossShots(g, v); drawPlayer(v); }
  drawRings(g);
  drawParticles(g);
  g.restore();

  drawPost(g, cv, v.hyper, v.pulse);
  // no full-screen overlays (warning screen, text banners): messages go to the small HUD note
  if(active){ drawHUD(v); drawBossHUD(g, v); drawCard(g); SyncDebug.draw(g, v); }
  drawStreaks(g);
  requestAnimationFrame(render);
}

function noteColor(n, pal){
  if(n.boss && n.thrown) return DANGER;
  let c = game.fever ? [255, 211, 107] : n.type === "slide" ? pal.sunB : n.accent ? pal.crystal2 : pal.crystal;
  if(game.hyper > 0.05) c = mixRgb(c, pal.sunA, 0.25 * game.hyper);
  return c;
}

function drawShard(x, gy, h, bw, base, near){
  g.fillStyle = css(mixRgb(base, [0, 0, 0], 0.15));
  g.beginPath(); g.moveTo(x, gy - h); g.lineTo(x - bw, gy - h * 0.38); g.lineTo(x - bw * 0.55, gy); g.lineTo(x, gy); g.closePath(); g.fill();
  g.fillStyle = css(mixRgb(base, [255, 255, 255], 0.25));
  g.beginPath(); g.moveTo(x, gy - h); g.lineTo(x + bw, gy - h * 0.38); g.lineTo(x + bw * 0.55, gy); g.lineTo(x, gy); g.closePath(); g.fill();
  g.strokeStyle = css([255, 255, 255], 0.35 + 0.4 * near); g.lineWidth = 1 * S;
  g.beginPath(); g.moveTo(x, gy - h); g.lineTo(x + bw, gy - h * 0.38); g.lineTo(x + bw * 0.55, gy); g.moveTo(x, gy - h); g.lineTo(x - bw, gy - h * 0.38); g.lineTo(x - bw * 0.55, gy); g.stroke();
}

function drawPowerIcon(kind, x, y, r, a = 1){
  const col = POWERS[kind].col;
  g.save(); g.globalAlpha = a;
  g.fillStyle = "rgba(0,0,0,.45)"; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  g.strokeStyle = col; g.lineWidth = 2 * S; g.stroke();
  g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 2 * S;
  const k = r * 0.5;
  if(kind === "shield"){
    g.beginPath(); g.moveTo(x, y - k); g.lineTo(x + k * 0.85, y - k * 0.6); g.lineTo(x + k * 0.7, y + k * 0.3); g.lineTo(x, y + k); g.lineTo(x - k * 0.7, y + k * 0.3); g.lineTo(x - k * 0.85, y - k * 0.6); g.closePath(); g.fill();
  } else if(kind === "magnet"){
    g.lineWidth = 3 * S; g.beginPath(); g.arc(x, y, k * 0.75, 0, Math.PI); g.stroke();
    g.beginPath(); g.moveTo(x - k * 0.75, y); g.lineTo(x - k * 0.75, y - k * 0.7); g.moveTo(x + k * 0.75, y); g.lineTo(x + k * 0.75, y - k * 0.7); g.stroke();
  } else {
    g.beginPath(); g.arc(x, y, k * 0.85, 0, 7); g.stroke(); g.beginPath(); g.arc(x, y, k * 0.3, 0, 7); g.fill();
  }
  g.restore();
}

function drawNotes(v){
  const { t, pal, pulse, gy, sec } = v, t0 = t - playerX() / (speedPx() * 0.8) - 0.4, t1 = t + (W - playerX()) / (speedPx() * 0.8) + 0.3;
  const railY = gy - 14 * S - HOVER();
  for(const n of game.notes){
    const tEnd = n.type === "hold" ? n.end : n.t;
    if(tEnd < t0) continue; if(n.t > t1) break;
    const activeHold = n.type === "hold" && game.holding === n;
    if(n.state !== 0 && !activeHold) continue;
    if(n.boss && ((n.thrown && !n.landed) || (!n.thrown && (n.boss.state === "fight" || n.boss.state === "warn")))) continue;
    const x = xAt(n.t, t), dtn = n.t - t, near = clamp(1 - Math.abs(dtn) / 0.5, 0, 1);
    const hid = modActive("hidden") && !game.auto && !activeHold ? clamp((dtn - 0.36) / 0.28, 0, 1) : 1;
    if(hid <= 0.01 && n.type !== "hold") continue;
    g.globalAlpha = hid;
    const base = noteColor(n, pal), grow = smooth(clamp((W - x) / (140 * S), 0, 1));

    if(n.type === "hold"){
      // a light rail you ride by holding jump
      const xs = activeHold ? playerX() : x, xe = xAt(n.end, t);
      const gr = g.createLinearGradient(xs, 0, xe, 0);
      gr.addColorStop(0, css(base, activeHold ? 0.95 : 0.7)); gr.addColorStop(1, css(base, 0.35));
      g.fillStyle = gr; g.fillRect(xs, railY - 3 * S, Math.max(0, xe - xs), 6 * S);
      g.globalCompositeOperation = "lighter";
      g.fillStyle = css(base, 0.18 + (activeHold ? 0.2 * pulse : 0)); g.fillRect(xs, railY - 10 * S, Math.max(0, xe - xs), 20 * S);
      g.globalCompositeOperation = "source-over";
      g.fillStyle = css(base, 0.5);
      for(const b of game.chart.beatTimes){ if(b <= n.t || b >= n.end) continue; const bx = xAt(b, t); if(bx > xs) g.fillRect(bx - 1 * S, railY - 7 * S, 2 * S, 14 * S); }
      // posts + end cap
      g.fillStyle = css(base, 0.35); g.fillRect(xe - 1 * S, railY, 2 * S, gy - railY);
      g.fillStyle = css(base); g.beginPath(); g.moveTo(xe, railY - 8 * S); g.lineTo(xe + 7 * S, railY); g.lineTo(xe, railY + 8 * S); g.lineTo(xe - 7 * S, railY); g.closePath(); g.fill();
      if(!activeHold){
        g.fillStyle = css(base, 0.35); g.fillRect(x - 1 * S, railY, 2 * S, gy - railY);
        drawShard(x, gy, 40 * S * grow, 11 * S, base, near);
        g.fillStyle = "rgba(255,255,255,.75)"; g.font = `700 ${Math.round(9 * S)}px Inter, sans-serif`; g.textAlign = "center";
        if(dtn < 1.2 && dtn > 0){ g.save(); g.translate(x, railY - 14 * S); if(modActive("mirror")) g.scale(-1, 1); g.fillText("HOLD", 0, 0); g.restore(); }
      }
    } else if(n.type === "slide"){
      // an overhead gate: slide under it
      const top = gy - 30 * S, bh = 14 * S, bw = 30 * S * grow;
      g.strokeStyle = css(base, 0.6); g.lineWidth = 1.5 * S;
      g.beginPath(); g.moveTo(x - bw * 0.7, top); g.lineTo(x - bw * 0.4, gy - 150 * S); g.moveTo(x + bw * 0.7, top); g.lineTo(x + bw * 0.4, gy - 150 * S); g.stroke();
      const glow = g.createRadialGradient(x, top + bh / 2, 0, x, top + bh / 2, 40 * S);
      glow.addColorStop(0, css(base, 0.35)); glow.addColorStop(1, css(base, 0));
      g.fillStyle = glow; g.fillRect(x - 40 * S, top - 30 * S, 80 * S, 70 * S);
      g.fillStyle = css(base); g.beginPath(); g.roundRect(x - bw, top, bw * 2, bh, 4 * S); g.fill();
      g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 1.5 * S; g.stroke();
      // hazard stripes so it reads as "duck under" at a glance
      g.save(); g.beginPath(); g.roundRect(x - bw, top, bw * 2, bh, 4 * S); g.clip();
      g.fillStyle = "rgba(0,0,0,.35)";
      for(let sx2 = x - bw - bh; sx2 < x + bw; sx2 += 10 * S){ g.beginPath(); g.moveTo(sx2, top + bh); g.lineTo(sx2 + bh, top); g.lineTo(sx2 + bh + 4 * S, top); g.lineTo(sx2 + 4 * S, top + bh); g.closePath(); g.fill(); }
      g.restore();
      // down chevron
      g.strokeStyle = css(base, 0.6 + 0.4 * near); g.lineWidth = 2 * S;
      const cy = top - 22 * S + Math.sin(sec * 8) * 2 * S;
      g.beginPath(); g.moveTo(x - 6 * S, cy - 3 * S); g.lineTo(x, cy + 3 * S); g.lineTo(x + 6 * S, cy - 3 * S); g.stroke();
    } else {
      const h = (30 + Math.min(1, n.s / 6) * 26) * S * grow * (1 + 0.05 * pulse + 0.16 * (v.vibe || 0)), bw = 11 * S;
      const gl = g.createRadialGradient(x, gy, 0, x, gy, 34 * S);
      gl.addColorStop(0, css(base, 0.35 * grow)); gl.addColorStop(1, css(base, 0));
      g.fillStyle = gl; g.fillRect(x - 34 * S, gy - 12 * S, 68 * S, 24 * S);
      if(n.boss && n.thrown && n.style === "monolith" && n.type !== "slide"){
        // shockwave crest from the Monolith's slam
        g.fillStyle = css(DANGER, 0.85); g.beginPath();
        g.moveTo(x - 26 * S, gy); g.quadraticCurveTo(x - 6 * S, gy - h * 1.1, x, gy - h * 0.9); g.quadraticCurveTo(x + 6 * S, gy - h * 1.1, x + 26 * S, gy); g.closePath(); g.fill();
        g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 1.5 * S; g.stroke();
      } else drawShard(x, gy, h, bw, base, near);
      if(n.type === "double"){
        // a second, floating shard says "jump again in the air"
        const fy = gy - h - 26 * S + Math.sin(sec * 6 + n.t) * 3 * S;
        drawShard(x, fy, 18 * S * grow, 7 * S, base, near);
        g.strokeStyle = css(base, 0.7); g.lineWidth = 1.5 * S;
        g.beginPath(); g.moveTo(x - 5 * S, fy + 8 * S); g.lineTo(x, fy + 3 * S); g.lineTo(x + 5 * S, fy + 8 * S); g.stroke();
      }
    }
    g.globalAlpha = 1;
    if(hid < 1) continue;
    // approach ring closes exactly on the beat
    if(dtn > 0 && dtn < 0.65){
      const k = dtn / 0.65, r = (14 + 60 * k) * S, ry = n.type === "slide" ? gy - 22 * S : n.type === "hold" ? gy - 20 * S : gy - 20 * S;
      g.strokeStyle = css(n.type === "slide" ? pal.sunB : pal.accent, (1 - k) * 0.9); g.lineWidth = (1 + (1 - k) * 1.5) * S;
      g.beginPath(); g.arc(x, ry, r, 0, Math.PI * 2); g.stroke();
    }
    if(n.power && n.state === 0){
      const iy = gy - 100 * S + Math.sin(sec * 3) * 4 * S, col = hexRgb(POWERS[n.power].col);
      const hg = g.createRadialGradient(x, iy, 0, x, iy, 40 * S); hg.addColorStop(0, css(col, 0.45 * grow)); hg.addColorStop(1, css(col, 0));
      g.fillStyle = hg; g.fillRect(x - 40 * S, iy - 40 * S, 80 * S, 80 * S);
      g.strokeStyle = css(col, 0.4 * grow); g.lineWidth = 1 * S; g.setLineDash([3 * S, 4 * S]);
      g.beginPath(); g.moveTo(x, iy + 18 * S); g.lineTo(x, gy - 40 * S); g.stroke(); g.setLineDash([]);
      drawPowerIcon(n.power, x, iy, 17 * S, grow);
    }
  }
}

function drawPlayer(v){
  const { t, pal, pulse, sec } = v, px = playerX(), r = 13 * S;
  const tc = game.fever ? [255, 211, 107] : pal.accent;
  const dt = clamp(t - (game.lastDrawT ?? t), 0, 0.05); game.lastDrawT = t;

  // eased slide amount (0 = standing, 1 = fully flattened)
  const slTarget = isSliding(t) ? 1 : 0;
  game.slideK = (game.slideK || 0) + (slTarget - (game.slideK || 0)) * (1 - Math.exp(-dt * (slTarget ? 30 : 16)));
  const h = heightAt(t), py = groundY() - 14 * S - h + 7 * S * game.slideK;

  // vertical velocity (for stretch) + spring-driven landing squash
  const vy = dt > 0 ? (h - (game.lastH ?? h)) / dt : 0; game.lastH = h;
  if(game.prevAir && h <= 1) game.sqV = (game.sqV || 0) - clamp(Math.abs(game.prevVy || 0) / (600 * S), 0.4, 1.6) * 7;
  game.prevAir = h > 1; game.prevVy = vy;
  const target = 0;
  game.sq = game.sq || 0; game.sqV = game.sqV || 0;
  game.sqV += ((target - game.sq) * 420 - game.sqV * 26) * dt; game.sq += game.sqV * dt;

  // trail: one sample per drawn frame, drawn as a smooth tapered ribbon
  const tr = game.trail;
  tr.push({ t, y: py }); while(tr.length && t - tr[0].t > 0.3) tr.shift();
  if(tr.length > 3){
    const pts = tr.map((p, i) => ({ x: px - (t - p.t) * speedPx(), y: p.y, w: r * 0.85 * Math.pow(i / (tr.length - 1), 0.8) }));
    const grad = g.createLinearGradient(pts[0].x, 0, px, 0);
    grad.addColorStop(0, css(tc, 0)); grad.addColorStop(1, css(tc, game.holding ? 0.8 : 0.55));
    g.fillStyle = grad; g.beginPath();
    g.moveTo(pts[0].x, pts[0].y - pts[0].w);
    for(let i = 1; i < pts.length - 1; i++){ const a2 = pts[i], b2 = pts[i + 1]; g.quadraticCurveTo(a2.x, a2.y - a2.w, (a2.x + b2.x) / 2, (a2.y - a2.w + b2.y - b2.w) / 2); }
    const last = pts[pts.length - 1]; g.lineTo(last.x, last.y - last.w); g.lineTo(last.x, last.y + last.w);
    for(let i = pts.length - 2; i > 0; i--){ const a2 = pts[i], b2 = pts[i - 1]; g.quadraticCurveTo(a2.x, a2.y + a2.w, (a2.x + b2.x) / 2, (a2.y + a2.w + b2.y + b2.w) / 2); }
    g.lineTo(pts[0].x, pts[0].y + pts[0].w); g.closePath(); g.fill();
  }
  if(game.failed && game.done) return;

  // shape: stretch along vertical speed in the air, spring squash on landing, flatten when sliding, gentle beat breathe on the ground
  const air = h > 1;
  const stretch = air ? clamp(Math.abs(vy) / (1400 * S), 0, 1) * 0.16 : 0;
  const breathe = air ? 0 : (0.06 * pulse + 0.1 * (v.vibe || 0)) * (1 - game.slideK);
  let sy = (1 + stretch) * (1 + game.sq * 0.09) * (1 - breathe);
  sy = lerp(sy, 0.48, game.slideK);
  const sx = 1 / Math.sqrt(Math.max(0.3, sy)) * (1 + 0.35 * game.slideK);
  const gl = g.createRadialGradient(px, py, 0, px, py, r * 3.2);
  gl.addColorStop(0, css(tc, game.holding ? 0.55 : 0.35)); gl.addColorStop(1, css(tc, 0));
  g.fillStyle = gl; g.fillRect(px - r * 3.2, py - r * 3.2, r * 6.4, r * 6.4);
  g.save(); g.translate(px, py + (air ? 0 : r * (1 - sy))); g.scale(sx, sy);
  const og = g.createRadialGradient(-r * 0.35, -r * 0.35, 1, 0, 0, r);
  og.addColorStop(0, "#ffffff"); og.addColorStop(0.5, css(mixRgb(tc, [255, 255, 255], 0.35))); og.addColorStop(1, css(tc));
  g.fillStyle = og; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
  // inner ring spins with an eased angular speed (faster in the air)
  game.spinV = lerp(game.spinV || 5, air ? 12 : 5, 1 - Math.exp(-dt * 8)); game.spin = (game.spin || 0) + game.spinV * dt;
  g.rotate(game.spin); g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 1.5 * S;
  g.beginPath(); g.arc(0, 0, r * 0.55, 0, Math.PI * 0.9); g.stroke();
  g.restore();
  g.strokeStyle = css([255, 255, 255], (0.25 + 0.35 * pulse) * (1 - game.slideK)); g.lineWidth = 1 * S;
  g.beginPath(); g.arc(px, py, r + (4 + pulse * 3) * S, 0, Math.PI * 2); g.stroke();
  // power-up auras
  if(game.shield){
    g.strokeStyle = POWERS.shield.col; g.globalAlpha = 0.55 + 0.25 * Math.sin(sec * 5); g.lineWidth = 2 * S;
    g.beginPath(); for(let i = 0; i <= 6; i++){ const a = i / 6 * Math.PI * 2 + sec * 0.5; const rr = r * 2; i ? g.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr) : g.moveTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr); } g.stroke();
    g.globalAlpha = 1;
  }
  if(t < game.magnetUntil){
    g.fillStyle = POWERS.magnet.col;
    for(let i = 0; i < 3; i++){ const a = sec * 4 + i * 2.094; g.beginPath(); g.arc(px + Math.cos(a) * r * 2.2, py + Math.sin(a) * r * 1.4, 2.5 * S, 0, 7); g.fill(); }
  }
  if(t < game.focusUntil){
    g.strokeStyle = POWERS.focus.col; g.lineWidth = 1.5 * S; g.setLineDash([4 * S, 5 * S]); g.lineDashOffset = -sec * 30;
    g.beginPath(); g.arc(px, py, r * 2.6, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
  }
}

/** Auto mode / video export: big cover + title instead of score and combo. */
function drawNowPlaying(v, info, dur){
  const { t, pal, pulse } = v, pad = 26 * S;
  const a = clamp((t - 0.2) / 0.8, 0, 1);
  if(a <= 0) return;
  const cs = 104 * S, x = pad, y = pad + 6 * S;
  g.save(); g.globalAlpha = a;
  // soft glow behind the cover that breathes with the beat
  const gl = g.createRadialGradient(x + cs / 2, y + cs / 2, cs * 0.3, x + cs / 2, y + cs / 2, cs * (1 + 0.15 * pulse));
  gl.addColorStop(0, css(pal.accent, 0.35)); gl.addColorStop(1, css(pal.accent, 0));
  g.fillStyle = gl; g.fillRect(x - cs, y - cs, cs * 3, cs * 3);
  g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 18 * S; g.shadowOffsetY = 6 * S;
  if(Art.img) drawCover(g, x, y, cs, 10 * S);
  else { g.fillStyle = css(pal.accent, 0.3); g.beginPath(); g.roundRect(x, y, cs, cs, 10 * S); g.fill(); }
  g.shadowColor = "transparent"; g.shadowBlur = 0; g.shadowOffsetY = 0;
  const tx = x + cs + 18 * S, maxW = Math.min(W * 0.42, 520 * S);
  g.textAlign = "left"; g.textBaseline = "alphabetic";
  g.fillStyle = "rgba(255,255,255,.6)"; g.font = `600 ${Math.round(11 * S)}px Inter, sans-serif`; g.letterSpacing = `${Math.round(3 * S)}px`;
  g.fillText("NOW PLAYING", tx, y + 20 * S); g.letterSpacing = "0px";
  g.fillStyle = "#fff";
  let size = Math.round(28 * S); g.font = `700 ${size}px Unbounded, Inter, sans-serif`;
  while(g.measureText(info.name).width > maxW && size > 14 * S){ size -= 1; g.font = `700 ${size}px Unbounded, Inter, sans-serif`; }
  g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 10 * S;
  g.fillText(info.name, tx, y + 56 * S);
  g.fillStyle = "rgba(255,255,255,.78)"; g.font = `500 ${Math.round(17 * S)}px Inter, sans-serif`;
  g.fillText(info.artist || (track.album || ""), tx, y + 82 * S);
  g.shadowBlur = 0;
  // progress
  const bw = Math.min(maxW, 300 * S), by = y + cs - 4 * S, k = clamp(t / dur, 0, 1);
  g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(tx, by, bw, 3 * S);
  g.fillStyle = css(pal.accent); g.fillRect(tx, by, bw * k, 3 * S);
  g.fillStyle = "rgba(255,255,255,.6)"; g.font = `500 ${Math.round(11 * S)}px Inter, sans-serif`;
  g.fillText(`${fmtTime(Math.max(0, t))} / ${fmtTime(dur)}`, tx + bw + 10 * S, by + 4 * S);
  g.restore();
}

function drawHUD(v){
  const { t, pal, pulse } = v, pad = 22 * S, now = performance.now();
  const dur = track.buffer.duration, info = displayInfo(track);
  g.textBaseline = "alphabetic";

  // progress line + world markers
  g.fillStyle = "rgba(255,255,255,.1)"; g.fillRect(0, 0, W, 3);
  g.fillStyle = css(pal.accent); g.fillRect(0, 0, W * clamp(t / dur, 0, 1), 3);
  g.fillStyle = "rgba(255,255,255,.6)"; for(const s of game.sched.stops) g.fillRect(W * s / dur - 1, 0, 2, 6);

  if(game.auto){
    drawNowPlaying(v, info, dur);
  } else {
  // score + accuracy
  g.textAlign = "left"; g.fillStyle = "#fff";
  g.font = `700 ${Math.round(26 * S)}px Unbounded, Inter, sans-serif`;
  g.fillText(Math.round(game.shown).toLocaleString().padStart(1, "0"), pad, pad + 26 * S);
  const acc = game.judged ? (game.pts / (game.judged * 300) * 100).toFixed(2) + "%" : "100.00%";
  g.font = `600 ${Math.round(12 * S)}px Inter, sans-serif`; g.fillStyle = "rgba(255,255,255,.6)";
  g.fillText(acc, pad, pad + 46 * S);
  if(game.mods && game.mods.size){
    const tags = MOD_DEFS.filter(d => game.mods.has(d.id)).map(d => d.short).join(" · ");
    g.fillStyle = "#ffd36b"; g.font = `700 ${Math.round(10 * S)}px Inter, sans-serif`; g.letterSpacing = `${Math.round(2 * S)}px`;
    g.fillText(`${tags}  ×${runMult().toFixed(2)}`, pad, pad + 64 * S); g.letterSpacing = "0px";
  }

  // track + cover + health (top right)
  const cs = 40 * S, cx = W - pad - cs;
  if(Art.img) drawCover(g, cx, pad, cs, 6 * S);
  const tx = Art.img ? cx - 12 * S : W - pad;
  g.textAlign = "right"; g.fillStyle = "#fff"; g.font = `600 ${Math.round(13 * S)}px Inter, sans-serif`;
  g.fillText(info.name.length > 34 ? info.name.slice(0, 33) + "…" : info.name, tx, pad + 15 * S);
  g.fillStyle = "rgba(255,255,255,.55)"; g.font = `500 ${Math.round(11 * S)}px Inter, sans-serif`;
  g.fillText(`${info.artist ? info.artist + " · " : ""}${fmtTime(dur - Math.max(0, t))}`, tx, pad + 31 * S);
  const hw = 120 * S, hy = pad + 40 * S;
  g.fillStyle = "rgba(255,255,255,.12)"; g.fillRect(tx - hw, hy, hw, 3 * S);
  g.fillStyle = game.health > 30 ? "#fff" : "#ff5a6e"; g.fillRect(tx - hw, hy, hw * game.health / 100, 3 * S);
  // active power-ups
  let px2 = tx - 10 * S; const py2 = hy + 22 * S;
  const pw = [["shield", game.shield ? 1 : 0], ["magnet", clamp((game.magnetUntil - t) / 10, 0, 1)], ["focus", clamp((game.focusUntil - t) / 10, 0, 1)]];
  for(const [k, f] of pw){
    if(f <= 0) continue;
    drawPowerIcon(k, px2, py2, 10 * S, 1);
    if(k !== "shield"){ g.strokeStyle = POWERS[k].col; g.lineWidth = 2 * S; g.beginPath(); g.arc(px2, py2, 13 * S, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); g.stroke(); }
    px2 -= 30 * S;
  }
  // combo + multiplier
  g.textAlign = "center";
  if(game.combo >= 4){
    const pop = 1 + 0.06 * pulse;
    g.save(); g.translate(W / 2, pad + 26 * S); g.scale(pop, pop);
    g.fillStyle = game.fever ? "#ffd36b" : "#fff"; g.font = `700 ${Math.round(28 * S)}px Unbounded, Inter, sans-serif`;
    g.fillText(game.combo, 0, 0); g.restore();
    g.fillStyle = "rgba(255,255,255,.5)"; g.font = `600 ${Math.round(10 * S)}px Inter, sans-serif`; g.letterSpacing = `${Math.round(3 * S)}px`;
    g.fillText(`COMBO  ×${comboMult()}`, W / 2, pad + 44 * S); g.letterSpacing = "0px";
  }
  // judgement above the player
  if(game.judge){
    const age = (now - game.judge.at) / 1000;
    if(age < 0.5){
      const j = game.judge, a = 1 - easeInCubic(clamp((age - 0.25) / 0.25, 0, 1));
      g.globalAlpha = a; g.fillStyle = JCOL[j.res]; g.font = `700 ${Math.round(13 * S)}px Unbounded, Inter, sans-serif`; g.letterSpacing = `${Math.round(2 * S)}px`;
      g.fillText(j.label || j.res.toUpperCase(), screenPX(), groundY() - 160 * S - easeOutCubic(clamp(age / 0.2, 0, 1)) * 10 * S);
      if(!j.label && j.res !== "perfect" && j.res !== "miss"){
        g.font = `600 ${Math.round(9 * S)}px Inter, sans-serif`; g.fillStyle = "rgba(255,255,255,.6)";
        g.fillText(j.d < 0 ? "EARLY" : "LATE", screenPX(), groundY() - 146 * S);
      }
      g.letterSpacing = "0px"; g.globalAlpha = 1;
    }
  }

  // hit-error meter (bottom centre)
  const mw = 220 * S, mx = W / 2, my = H - 26 * S, half = mw / 2, R = JUDGE.early;
  const band = (lim, col) => { g.fillStyle = col; g.fillRect(mx - lim / R * half, my - 2 * S, lim / R * mw, 4 * S); };
  band(R, "rgba(126,224,161,.25)"); band(JUDGE.great, "rgba(124,200,255,.35)"); band(JUDGE.perfect, "rgba(255,211,107,.5)");
  for(const h of game.hits){
    const age = (now - h.at) / 1000; if(age > 4) continue;
    g.globalAlpha = 1 - age / 4; g.fillStyle = JCOL[h.res];
    g.fillRect(mx + clamp(h.d / R, -1, 1) * half - 1 * S, my - 8 * S, 2 * S, 16 * S);
  }
  g.globalAlpha = 1; g.fillStyle = "#fff"; g.fillRect(mx - 0.5 * S, my - 10 * S, 1 * S, 20 * S);

  }
  if(game.hyper > 0.3){
    g.globalAlpha = game.hyper; g.fillStyle = css(pal.accent); g.font = `700 ${Math.round(10 * S)}px Inter, sans-serif`; g.letterSpacing = `${Math.round(3 * S)}px`;
    g.fillText("OVERDRIVE", W / 2, pad + 62 * S); g.letterSpacing = "0px"; g.globalAlpha = 1;
  }

  // small notices (lyric timing, toggles)
  if(game.note){
    const age = (now - game.note.at) / 1000;
    if(age < 1.4){ g.globalAlpha = 1 - clamp((age - 1) / 0.4, 0, 1); g.fillStyle = "rgba(255,255,255,.8)"; g.font = `600 ${Math.round(12 * S)}px Inter, sans-serif`; g.fillText(game.note.text, W / 2, H - 52 * S); g.globalAlpha = 1; }
  }

  // intro card + countdown
  if(t < 0.3 && state !== "results"){
    const a = t < -2.6 ? clamp((t + 3) / 0.4, 0, 1) : t > -0.2 ? clamp(1 - (t + 0.2) / 0.5, 0, 1) : 1;
    const e = easeOutCubic(clamp((t + 3) / 0.6, 0, 1));
    g.save(); g.globalAlpha = a;
    const size = 132 * S, totalW = size + 24 * S + 340 * S, x0 = W / 2 - totalW / 2 + (1 - e) * -30 * S, y0 = H * 0.36 - size / 2;
    g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.roundRect(x0 - 18 * S, y0 - 18 * S, totalW + 36 * S, size + 36 * S, 14 * S); g.fill();
    if(Art.img) drawCover(g, x0, y0, size, 8 * S);
    else { g.fillStyle = css(pal.accent, 0.25); g.beginPath(); g.roundRect(x0, y0, size, size, 8 * S); g.fill(); }
    const tx2 = x0 + size + 24 * S;
    g.textAlign = "left"; g.fillStyle = "rgba(255,255,255,.55)"; g.font = `600 ${Math.round(10 * S)}px Inter, sans-serif`; g.letterSpacing = `${Math.round(3 * S)}px`;
    g.fillText(`${difficulty.toUpperCase()} · ${Math.round(track.analysis.bpm)} BPM`, tx2, y0 + 22 * S); g.letterSpacing = "0px";
    g.fillStyle = "#fff"; g.font = `700 ${Math.round(22 * S)}px Unbounded, Inter, sans-serif`;
    let nm = info.name; while(g.measureText(nm).width > 340 * S && nm.length > 4) nm = nm.slice(0, -2);
    g.fillText(nm === info.name ? nm : nm + "…", tx2, y0 + 56 * S);
    g.fillStyle = "rgba(255,255,255,.65)"; g.font = `500 ${Math.round(14 * S)}px Inter, sans-serif`;
    g.fillText(info.artist || " ", tx2, y0 + 80 * S);
    if(Settings.lyrics && !Lyrics.lines && !track.demo){
      g.fillStyle = "rgba(255,255,255,.4)"; g.font = `500 ${Math.round(11 * S)}px Inter, sans-serif`;
      g.fillText("No synced lyrics for this song", tx2, y0 + 100 * S);
    }
    if(t < 0){
      const n = Math.ceil(-t);
      g.fillStyle = css(pal.accent); g.font = `700 ${Math.round(30 * S)}px Unbounded, Inter, sans-serif`;
      g.fillText(n <= 3 ? String(n) : "", tx2, y0 + size - 4 * S);
      g.fillStyle = "rgba(255,255,255,.45)"; g.font = `500 ${Math.round(11 * S)}px Inter, sans-serif`;
      g.fillText(game.auto ? "Auto play — sit back and watch" : "SPACE jump · ↓ slide · hold SPACE on rails", tx2 + 34 * S, y0 + size - 10 * S);
    }
    g.restore();
  }
}

/* ================================================================ calibration */
let calib = null;
$("calBtn").onclick = startCalib;
$("calBtn2").onclick = () => { show("settings", false); startCalib(); };
$("calCancel").onclick = () => endCalib(true);
$("calPad").addEventListener("pointerdown", e => { e.preventDefault(); calibTap(e.timeStamp); });

function startCalib(){
  const c = audioCtx(), bpm = 100, beat = 60 / bpm, n = 20, t0 = c.currentTime + 1.2;
  for(let i = 0; i < n; i++){
    const t = t0 + i * beat, o = c.createOscillator(), gn = c.createGain();
    o.frequency.value = i % 4 === 0 ? 1500 : 1000;
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.5, t + 0.002); gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    o.connect(gn).connect(c.destination); o.start(t); o.stop(t + 0.08);
  }
  calib = { t0, beat, n, taps: [] };
  show("calibrate"); requestAnimationFrame(calibFrame);
}
function calibTap(ts){
  if(!calib) return;
  const now = performance.now();
  calib.taps.push(audibleTime(ts && ts <= now && now - ts < 100 ? ts : now));
  $("calPad").classList.remove("hit"); void $("calPad").offsetWidth; $("calPad").classList.add("hit");
}
function calibFrame(){
  if(!calib) return;
  const a = audibleTime(), k = Math.floor((a - calib.t0) / calib.beat), since = a - (calib.t0 + k * calib.beat);
  const on = k >= 0 && k < calib.n ? Math.exp(-since * 9) : 0;
  $("calDot").style.transform = `scale(${0.6 + on * 0.5})`; $("calDot").style.opacity = 0.3 + on * 0.7;
  $("calCount").textContent = k < 0 ? "Get ready" : `${Math.min(k + 1, calib.n)} / ${calib.n}`;
  if(a > calib.t0 + calib.n * calib.beat + 0.4) return endCalib(false);
  requestAnimationFrame(calibFrame);
}
function endCalib(cancel){
  const c = calib; calib = null; show("calibrate", false);
  if(cancel || !c) return;
  const errs = c.taps.map(a => { const k = Math.round((a - c.t0) / c.beat); return k >= 4 && k < c.n ? a - (c.t0 + k * c.beat) : null; })
    .filter(e => e !== null && Math.abs(e) < 0.25).sort((x, y) => x - y);
  if(errs.length < 6) return menuError("Calibration needs at least 6 taps after the first bar — try again.");
  const med = errs[errs.length >> 1] * 1000;
  setOffset(clamp(Math.round(med / 5) * 5, -250, 250));
  menuError(""); $("menuErr").textContent = `Calibrated — input offset set to ${offsetMs} ms.`;
}

requestAnimationFrame(render);

/* Quit: stop the local server and close the game window. */
$("quitGameBtn").onclick = async () => {
  try{ await withTimeout(fetch("/api/quit"), 1500); }catch{}
  window.close();
  setTimeout(() => { document.body.innerHTML = '<div style="display:flex;height:100vh;align-items:center;justify-content:center;color:#aaa;font:600 16px Inter,sans-serif">Music Drift has stopped. You can close this window.</div>'; }, 300);
};
// GTA badge on the song panel: click to turn the city worlds off / on (on by default)
$("rFeel").addEventListener("click", e => { if(e.target.closest("#cityTag")){ CityWorlds.toggle(); showReady(); } });
