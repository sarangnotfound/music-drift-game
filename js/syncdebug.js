"use strict";
/* Beatmap data + per-song correction, and the sync debug overlay (F3 to toggle; always starts hidden).

   Beatmap: every timestamp is in seconds of song position (not derived from a BPM at play time).
   The detected beat grid can be corrected per song with a beatmap offset that is stored by track
   key and applied to the beatmap data (notes, holds, beat times) — never to the clock.

   Debug keys (overlay open, in a run):  , / .  beatmap offset −/+5 ms (Shift: 1 ms)
                                          0     reset beatmap offset
                                          M     metronome: a click on every beatmap beat, scheduled
                                                on the audio clock (check the grid by ear)
                                          J / K seek −5 s / +5 s
                                          E     export the beatmap as JSON */

const Beatmap = {
  key(trk){ return "bmoff:" + (trk && trk.key || ""); },
  offset(trk){ return trk ? +store.get(this.key(trk), 0) || 0 : 0; },
  setOffset(trk, v){ store.set(this.key(trk), Math.round(v * 1000) / 1000); },
  /** Shift a chart's timestamps by d seconds (data correction, not a clock offset). */
  shiftChart(chart, d){
    if(!d) return;
    for(const n of chart.notes){ n.t += d; if(n.end !== undefined) n.end += d; if(n.launchAt !== undefined) n.launchAt += d; }
    chart.beatTimes = chart.beatTimes.map(b => b + d);
  },
  /** Local tempo around beat i (median interval of the neighbouring beats). Songs drift, so the
      beatmap stores one BPM per beat instead of assuming a single global tempo. */
  localBpm(bt, i){
    const iv = []; for(let k = Math.max(1, i - 4); k <= Math.min(bt.length - 1, i + 4); k++) iv.push(bt[k] - bt[k - 1]);
    iv.sort((a, b) => a - b); const m = iv[iv.length >> 1]; return m > 0 ? 60 / m : 0;
  },
  build(trk, chart){
    const an = trk.analysis, bt = chart.beatTimes, r3 = x => Math.round(x * 1000) / 1000;
    const local = bt.map((_, i) => this.localBpm(bt, i)).filter(Boolean).sort((a, b) => a - b);
    return {
      format: "music-drift-beatmap", version: 1,
      title: displayInfo(trk).name, artist: displayInfo(trk).artist || "",
      duration: r3(trk.buffer.duration), sampleRate: trk.buffer.sampleRate,
      bpm: Math.round(an.bpm * 100) / 100,
      bpmRange: local.length ? [Math.round(local[Math.floor(local.length * 0.05)]), Math.round(local[Math.floor(local.length * 0.95)])] : null,
      beatmapOffset: this.offset(trk),
      beats: bt.map((t, i) => ({ t: r3(t), bpm: Math.round(this.localBpm(bt, i) * 10) / 10 })),
      notes: chart.notes.map(n => ({ t: r3(n.t), type: n.type, ...(n.end !== undefined ? { end: r3(n.end) } : {}), ...(n.accent ? { accent: true } : {}) })),
      drops: (an.hyper || []).map(([a, b]) => [r3(a), r3(b)]),
      transientSnap: an.sync ? { globalShift: r3(an.sync.global), snapped: an.sync.snapped, total: an.sync.total } : null
    };
  },
  export(){
    if(!game || !track) return;
    const data = this.build(track, game.chart), blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = `${data.title} - beatmap.json`.replace(/[\\/:*?"<>|]+/g, ""); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 20000);
  }
};

try{ localStorage.removeItem("syncDebug"); }catch{}   // clear the old remembered "on"
const SyncDebug = {
  on: false,   // never restored on load: a stray key press must not leave the overlay on (2026-11-23)
  lastNow: 0, lastT: null, lastSeg: -1, jit: [], late: [], lastBeatSeen: -1, worstLate: 0,
  reset(){ this.lastT = null; this.jit.length = 0; this.late.length = 0; this.lastBeatSeen = -1; this.worstLate = 0; },
  /** Called once per frame with the frame's visual song time. Measures:
      jitter   – how far the clock advanced vs. the frame interval (should be ~0)
      lateness – visual time at the first frame showing a beat, minus the beat's time
                 (bounded by one frame interval: rendering is sampled, the clock is not) */
  frame(now, t){
    if(state === "play" && SongClock.segments === this.lastSeg && this.lastT !== null && this.lastT > SongClock.segPos - visualOffsetMs / 1000 + 1e-6){   // skip the start-up hold
      const e = (t - this.lastT) - (now - this.lastNow) / 1000;
      this.jit.push(e); if(this.jit.length > 240) this.jit.shift();
    }
    if(SongClock.segments !== this.lastSeg){ this.lastSeg = SongClock.segments; this.lastBeatSeen = -1; }
    this.lastNow = now; this.lastT = t;
    if(state !== "play" || !game) return;
    const bt = game.chart.beatTimes;
    let i = this.lastBeatSeen < 0 ? Math.max(0, game.bi - 1) : this.lastBeatSeen + 1;
    for(; i < bt.length && bt[i] <= t; i++){
      if(this.lastBeatSeen >= 0){ const l = t - bt[i]; this.late.push(l); if(this.late.length > 240) this.late.shift(); this.worstLate = Math.max(this.worstLate, l); }
      this.lastBeatSeen = i;
    }
    if(this.lastBeatSeen < 0 && i > 0) this.lastBeatSeen = i - 1;
  },
  stats(){
    const ms = x => x * 1000, abs = this.jit.map(Math.abs);
    const rms = abs.length ? Math.sqrt(abs.reduce((s, x) => s + x * x, 0) / abs.length) : 0;
    const lm = this.late.length ? this.late.reduce((s, x) => s + x, 0) / this.late.length : 0;
    return { jitterRms: ms(rms), jitterMax: ms(abs.length ? Math.max(...abs) : 0), lateMean: ms(lm), lateMax: ms(this.late.length ? Math.max(...this.late) : 0), n: this.jit.length };
  },
  toggle(){ this.on = !this.on; },
  key(e){
    if(e.code === "F3"){ e.preventDefault(); this.toggle(); return true; }
    if(!this.on || !game || (state !== "play" && state !== "pause")) return false;
    const step = e.shiftKey ? 0.001 : 0.005;
    if(e.code === "Comma" || e.code === "Period"){ this.nudge(e.code === "Period" ? step : -step); return true; }
    if(e.code === "Digit0"){ this.nudge(-Beatmap.offset(track)); return true; }
    if(e.code === "KeyM"){ AudioEvents.metronome = !AudioEvents.metronome; AudioEvents.reset(SongClock.ctx.currentTime - SongClock.anchor); hudNote("Metronome " + (AudioEvents.metronome ? "on" : "off")); return true; }
    if(e.code === "KeyJ" || e.code === "KeyK"){ seekGame(SongClock.position() + (e.code === "KeyK" ? 5 : -5)); return true; }
    if(e.code === "KeyE"){ Beatmap.export(); hudNote("Beatmap exported"); return true; }
    return false;
  },
  nudge(d){
    if(!d) return;
    Beatmap.setOffset(track, Beatmap.offset(track) + d);
    Beatmap.shiftChart(game.chart, d);
    AudioEvents.reset(SongClock.ctx.currentTime - SongClock.anchor);
    hudNote(`Beatmap offset ${Math.round(Beatmap.offset(track) * 1000)} ms`);
  },
  draw(g, v){
    // test hook (tests/export-av-test.js): a white square at the top-left while the song time is within
    // 150 ms after each mark; marks are exact song times, so the square shows the visual time domain
    // Video export: a white square for 150 ms from the sync-mark song time (the recorder also gets a
    // tick at that exact song time); the server measures the gap and trims both off (js/record.js)
    const marks = window.__avMarks || (window.__rec && window.__recMark !== undefined ? [window.__recMark] : null);
    if(marks && game){ const m = marks.find(x => v.t >= x && v.t < x + 0.15);
      if(m !== undefined && window.__rec && typeof Rec !== "undefined" && !Rec.markSeen) Rec.markSeen = performance.now();
      if(m !== undefined || window.__avMarks){ g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.fillStyle = m !== undefined ? "#fff" : "#000"; g.fillRect(0, 0, 24, 24); g.restore(); } }
    if(!this.on || !game) return;
    const t = v.t, bt = game.chart.beatTimes, c = SongClock.ctx;
    let bi = game.bi; while(bi < bt.length && bt[bi] <= t) bi++;
    let ni = game.ni; while(ni < game.notes.length && game.notes[ni].state) ni++;
    const nb = bt[bi], nn = game.notes[ni], st = this.stats(), f = x => (x >= 0 ? "+" : "") + x.toFixed(1);
    const lat = c ? (c.currentTime - SongClock.outputTime()) * 1000 : 0;
    const lines = [
      ["AUDIO POSITION", `${SongClock.position().toFixed(3)} s   ${SongClock.paused ? "paused" : "playing"} · ctx ${c ? c.state : "-"}`],
      ["CLOCK SOURCE", SongClock.source],
      ["OUTPUT LATENCY", `${lat.toFixed(1)} ms (device reports ${c ? ((c.outputLatency || 0) * 1000).toFixed(0) : 0})`],
      ["BPM", `${track.analysis.bpm.toFixed(1)} global · ${bi > 0 ? Beatmap.localBpm(bt, Math.min(bi, bt.length - 1)).toFixed(1) : "-"} local`],
      ["NEXT BEAT", nb !== undefined ? `#${bi}  ${nb.toFixed(3)} s  in ${((nb - t) * 1000).toFixed(0)} ms` : "-"],
      ["NEXT NOTE", nn ? `${nn.type}  ${nn.t.toFixed(3)} s  in ${((nn.t - t) * 1000).toFixed(0)} ms` : "-"],
      ["SYNC ERROR", `clock jitter ${st.jitterRms.toFixed(2)} rms / ${st.jitterMax.toFixed(2)} max ms`],
      ["EVENT LATENESS", `${st.lateMean.toFixed(1)} mean / ${st.lateMax.toFixed(1)} max ms  (frame ${frameGap.toFixed(1)} ms)`],
      ["DRIFT", `${f(SongClock.drift() * 1000)} ms audio vs system clock this segment`],
      ["OFFSETS ms", `input ${f(offsetMs)} · auto ${f((game.liveOff || 0) * 1000)} · visual ${f(visualOffsetMs)} · map ${f(Beatmap.offset(track) * 1000)}`],
      ["KEYS", `, . nudge · M click${AudioEvents.metronome ? " (on)" : ""} · J K seek · E export`],
    ];
    const S2 = Math.max(0.8, S), lh = 17 * S2, w = Math.min(470 * S2, W - 32 * S2), h = lines.length * lh + 16 * S2, x0 = W - w - 16 * S2, y0 = 64 * S2;
    g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.fillStyle = "rgba(6,6,12,.82)"; g.strokeStyle = "rgba(255,255,255,.15)"; g.lineWidth = 1;
    g.beginPath(); g.roundRect(x0, y0, w, h, 8 * S2); g.fill(); g.stroke();
    g.textBaseline = "middle"; g.textAlign = "left";
    lines.forEach(([k, val], i) => {
      const y = y0 + 8 * S2 + (i + 0.5) * lh;
      g.font = `700 ${Math.round(9.5 * S2)}px "JetBrains Mono", monospace`; g.fillStyle = "rgba(255,255,255,.45)"; g.fillText(k, x0 + 12 * S2, y);
      g.font = `500 ${Math.round(11 * S2)}px "JetBrains Mono", monospace`; g.fillStyle = "#e9e7f2"; g.fillText(val, x0 + 132 * S2, y);
    });
    // beat lamp: lights on each beatmap beat (visual domain)
    const lb = bt[Math.max(0, bi - 1)], k = lb !== undefined && t >= lb ? Math.exp(-(t - lb) * 12) : 0;
    g.fillStyle = `rgba(255,211,107,${0.15 + 0.85 * k})`; g.beginPath(); g.arc(x0 + w - 18 * S2, y0 + 18 * S2, 7 * S2, 0, Math.PI * 2); g.fill();
    g.restore();
  }
};
