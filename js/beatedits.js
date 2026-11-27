"use strict";
/* Manual beat corrections, saved per song by the Beatmap Inspector (tools/inspector.html) and
   applied by the game right after analysis (loadAudio). Stored as the complete corrected list of
   beat times (seconds, WITHOUT the per-song beatmap offset `bmoff:<key>`, which stays separate and
   is still applied on top by the game).

   Song key = title + "_" + rounded duration — the same key the game uses for scores and offsets. */
const BeatEdits = {
  key: k => "bmedit:" + k,
  get(songKey){ const v = store.get(this.key(songKey), null); return v && Array.isArray(v.beats) ? v : null; },
  save(songKey, times, note = ""){ store.set(this.key(songKey), { v: 1, beats: times.map(t => Math.round(t * 1e5) / 1e5), saved: new Date().toISOString(), note }); },
  clear(songKey){ try{ localStorage.removeItem("md_" + this.key(songKey)); }catch{} },
  /** Replace analysis.beats with the corrected times. Each corrected beat keeps the features
      (kick/snare/loudness...) of the nearest detected beat, so charting still works. */
  /** Bar-1 correction: one beat time (s, without the beatmap offset) that is a downbeat. */
  getDownbeat(songKey){ const v = store.get("bmdown:" + songKey, null); return typeof v === "number" ? v : null; },
  saveDownbeat(songKey, t){ if(t === null || t === undefined){ try{ localStorage.removeItem("md_bmdown:" + songKey); }catch{} } else store.set("bmdown:" + songKey, Math.round(t * 1e5) / 1e5); },
  apply(analysis, songKey){
    const db = this.getDownbeat(songKey);
    if(db !== null){ analysis.downbeatAt = db; if(typeof labelRhythm === "function") labelRhythm(analysis); }
    const ed = this.get(songKey); if(!ed || !analysis.beats.length) return db !== null;
    analysis.detectedBeats = analysis.beats;
    analysis.beats = this.toBeats(analysis.beats, ed.beats);
    analysis.beatsEdited = true;
    return true;
  },
  /** Beat objects for a list of times, borrowing features from the nearest source beat. */
  toBeats(src, times){
    let j = 0;
    return times.slice().sort((a, b) => a - b).map(t => {
      while(j + 1 < src.length && Math.abs(src[j + 1].t - t) <= Math.abs(src[j].t - t)) j++;
      return { ...src[j], t, edited: true };
    });
  }
};
