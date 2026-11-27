"use strict";
/* Video export: plays the song in Auto mode at a fixed 1920×1080 (or 1280×720),
   captures the canvas + the song audio with MediaRecorder, then has the local
   server turn it into a standard MP4 (H.264 + AAC) with ffmpeg. */

const Rec = { active: false, recorder: null, chunks: [], mime: "", dest: null, size: [1920, 1080], t0: 0, cancelled: false, lyrics: true, prevLyrics: true };
window.__rec = false;

function pickMime(){
  const c = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm",
             "video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4"];
  return c.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
}
const safeName = s => s.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim().slice(0, 120) || "Music Drift";

function openExport(){
  if(!track) return;
  $("exDur").textContent = fmtTime(track.buffer.duration);
  $("exInfo").textContent = `${displayInfo(track).name}${displayInfo(track).artist ? " — " + displayInfo(track).artist : ""}`;
  exStage("setup"); show("exportModal");
}
function exStage(stage, msg){
  ["setup", "work", "done"].forEach(s => show("ex_" + s, s === stage));
  if(msg !== undefined) $(stage === "done" ? "exDoneMsg" : "exWorkMsg").textContent = msg;
}
$("exportBtn").onclick = openExport;
$("exCancel").onclick = () => show("exportModal", false);
$("exClose").onclick = () => { show("exportModal", false); if(state === "results") toMenu(); };
document.querySelectorAll("#exRes button").forEach(b => b.onclick = () => {
  document.querySelectorAll("#exRes button").forEach(x => x.classList.toggle("on", x === b));
  Rec.size = b.dataset.v === "720" ? [1280, 720] : [1920, 1080];
});
$("exLyrics").onclick = () => $("exLyrics").classList.toggle("on");
$("exStart").onclick = startRecording;

function startRecording(){
  if(!track || !window.MediaRecorder){ menuError("This browser can't record video."); return; }
  Rec.mime = pickMime();
  if(!Rec.mime){ menuError("This browser can't record video."); return; }
  show("exportModal", false);
  Rec.active = true; window.__rec = true; Rec.cancelled = false; Rec.chunks = [];
  Rec.prevLyrics = Settings.lyrics; Settings.lyrics = $("exLyrics").classList.contains("on");
  document.body.classList.add("recording");
  resize();
  startGame(true);
  // tap the game's audio into the recording
  Rec.dest = actx.createMediaStreamDestination();
  analyser.connect(Rec.dest);
  // A/V sync mark: Chrome's canvas capture and audio capture have different, machine-dependent
  // delays (measured 30–90 ms, video late). Just after the song ends, a 30 ms tick goes to the
  // recording only (not the speakers) and the canvas shows a 150 ms white mark at the same song time.
  // The server finds both in the converted file, shifts audio/video by the measured gap and cuts the
  // file just before the mark. (The start of a recording can't be used: Chrome's first canvas frames
  // arrive late and are padded with duplicates.)
  const MARK = track.buffer.duration + 0.6, at = SongClock.ctxTimeAt(MARK), o = actx.createOscillator(), gn = actx.createGain();
  o.frequency.value = 2000; gn.gain.setValueAtTime(0.6, at); gn.gain.setValueAtTime(0, at + 0.03);
  o.connect(gn).connect(Rec.dest); o.start(at); o.stop(at + 0.05);
  window.__recMark = MARK; Rec.markSeen = 0;
  const stream = new MediaStream([...cv.captureStream(60).getVideoTracks(), ...Rec.dest.stream.getAudioTracks()]);
  Rec.recorder = new MediaRecorder(stream, { mimeType: Rec.mime, videoBitsPerSecond: Rec.size[1] >= 1080 ? 14e6 : 8e6, audioBitsPerSecond: 192000 });
  Rec.recorder.ondataavailable = e => { if(e.data && e.data.size) Rec.chunks.push(e.data); };
  Rec.recorder.onstop = () => onRecorded();
  Rec.recorder.start(1000);
  Rec.t0 = performance.now();
  show("recPill");
  tickPill();
}

function tickPill(){
  if(!Rec.active) return;
  const el = (performance.now() - Rec.t0) / 1000, total = track.buffer.duration + 4.5;
  $("recTime").textContent = `${fmtTime(el)} / ${fmtTime(total)}`;
  $("recBar").style.width = clamp(el / total * 100, 0, 100) + "%";
  setTimeout(tickPill, 250);
}

/** Called by finish() when an export run reaches the end of the song. */
function recFinished(){
  if(!Rec.active) return;
  setTimeout(() => stopRecording(false), 1500); // keep a moment of the outro
}
function cancelRecording(){ if(Rec.active) stopRecording(true); }

function stopRecording(cancel){
  if(!Rec.active) return;
  Rec.cancelled = cancel; Rec.active = false; window.__rec = false;
  show("recPill", false);
  try{ Rec.recorder.state !== "inactive" && Rec.recorder.stop(); }catch{ onRecorded(); }
  try{ analyser && analyser.disconnect(Rec.dest); }catch{}
  Settings.lyrics = Rec.prevLyrics;
  document.body.classList.remove("recording");
  resize();
  if(cancel){ toMenu(); menuError("Video export cancelled."); }
}

async function onRecorded(){
  if(Rec.cancelled) return;
  const raw = new Blob(Rec.chunks, { type: Rec.mime.split(";")[0] });
  Rec.chunks = [];
  const info = displayInfo(track), base = safeName(`${info.artist ? info.artist + " - " : ""}${info.name} (Music Drift)`);
  show("exportModal"); exStage("work", `Converting to MP4… (${(raw.size / 1e6).toFixed(0)} MB recorded)`);
  let blob = null, ext = raw.type.includes("mp4") ? "mp4" : "webm", saved = "";
  if(!API && await checkServer()){   // MP4 conversion needs the local server (ffmpeg)
    try{
      const mark = Rec.markSeen ? `&mark=${((Rec.markSeen - Rec.t0) / 1000).toFixed(2)}` : "";
      const r = await fetch(`/api/tomp4?sync=1${mark}&name=` + encodeURIComponent(base), { method: "POST", body: raw, headers: { "Content-Type": raw.type } });
      if(r.ok){ blob = await r.blob(); ext = "mp4"; saved = decodeURIComponent(r.headers.get("X-Saved-As") || ""); Rec.avOffset = r.headers.get("X-AV-Offset"); }
      else { let m = ""; try{ m = (await r.json()).error; }catch{} console.warn("convert failed", m); }
    }catch(e){ console.warn(e); }
  }
  if(!blob) blob = raw;
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = `${base}.${ext}`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  exStage("done", ext === "mp4"
    ? `Saved “${base}.mp4” (${(blob.size / 1e6).toFixed(0)} MB) to your Downloads folder.${saved ? " A copy is also in " + saved + "." : ""}`
    : `Saved “${base}.webm” to your Downloads folder. MP4 conversion needs the game server with ffmpeg installed.`);
}
