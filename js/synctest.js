"use strict";
/* Repeatable synchronization tests. Run from the browser console (or the dev tools of the game):
     await SyncTest.all()            every test below, returns a report object
     await SyncTest.playback()       click tracks through SongClock, measured on the audio thread
     await SyncTest.beatDetection()  synthetic songs with known beats through analyze()
     await SyncTest.game()           real runs: frame rates, backgrounding, pause/resume, offsets

   Playback measurement: test tracks contain 3-sample clicks at known song positions. An
   AudioWorklet probe (js/probe-worklet.js) reports the exact sample frame at which each click
   reaches the graph output. Song position of a click = frame / sampleRate − SongClock.anchor of
   the segment that played it, so deviation = that − the click's true position.
   (Speaker output latency itself cannot be observed without a microphone loop-back; it is
   compensated through getOutputTimestamp() and the input calibration.) */

const SyncTest = {
  report: {},
  sleep: ms => new Promise(r => setTimeout(r, ms)),
  rng(seed){ let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); },
  stat(arr){
    if(!arr.length) return { n: 0 };
    const s = arr.slice().sort((a, b) => a - b), ms = x => Math.round(x * 1e6) / 1e3;
    const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
    return { n: arr.length, mean_ms: ms(mean), median_ms: ms(s[s.length >> 1]), maxAbs_ms: ms(Math.max(...arr.map(Math.abs))), p95Abs_ms: ms(arr.map(Math.abs).sort((a, b) => a - b)[Math.floor(arr.length * 0.95)]) };
  },
  /** Least-squares slope of y over x. */
  slope(xs, ys){ const n = xs.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n; let a = 0, b = 0; for(let i = 0; i < n; i++){ a += (xs[i] - mx) * (ys[i] - my); b += (xs[i] - mx) ** 2; } return b ? a / b : 0; },

  /* ------------------------------------------------------------ playback through SongClock */
  beats(bpmAt, dur, jitter = 0, seed = 7){
    const r = this.rng(seed), out = []; let t = 0.5;
    while(t < dur - 0.3){ out.push(Math.max(0.05, t + (jitter ? (r() * 2 - 1) * jitter : 0))); t += 60 / bpmAt(t); }
    return out;
  },
  clickTrack(ctx, beats, dur){
    const sr = ctx.sampleRate, buf = ctx.createBuffer(1, Math.ceil(dur * sr), sr), d = buf.getChannelData(0), truth = [];
    for(const t of beats){ const s = Math.round(t * sr); if(s + 2 >= d.length) continue; d[s] = d[s + 1] = d[s + 2] = 0.9; truth.push(s / sr); }
    return { buf, truth };
  },
  async probe(ctx){
    if(!this._mod){ await ctx.audioWorklet.addModule("js/probe-worklet.js"); this._mod = true; }
    const node = new AudioWorkletNode(ctx, "md-probe"), mute = ctx.createGain(); mute.gain.value = 0;
    node.connect(mute).connect(ctx.destination);
    const frames = []; node.port.onmessage = e => frames.push(e.data);
    return { node, frames, done(){ try{ node.disconnect(); mute.disconnect(); }catch{} } };
  },
  /** Drive SongClock with `script`, then match every detected click to its true position. */
  async session(name, trk, script){
    const ctx = audioCtx(); if(typeof MenuMusic !== "undefined") MenuMusic.stop(0);
    if(ctx.state !== "running") await ctx.resume();
    const pr = await this.probe(ctx), segs = [], clockSamples = [];
    SongClock.load(ctx, trk.buf, pr.node);
    const seg = from => segs.push({ anchor: SongClock.anchor, start: SongClock.segStart, from, end: Infinity });
    const close = () => { const s = segs[segs.length - 1]; if(s && s.end === Infinity) s.end = ctx.currentTime - s.anchor; };
    let sampling = false;
    const sampleLoop = () => { if(!sampling) return; const now = performance.now();
      if(!SongClock.paused && SongClock.position(now) > SongClock.segPos + 0.1) clockSamples.push({ perf: now, pos: SongClock.position(now), graph: ctx.currentTime - SongClock.anchor, seg: SongClock.segments });
      requestAnimationFrame(sampleLoop); };
    const api = {
      play: pos => { close(); SongClock.play(pos); seg(pos); },
      pause: () => { const p = SongClock.pause(); close(); segs[segs.length - 1].pausedAt = p; return p; },
      resume: () => { const p = SongClock.pausedPos; SongClock.resume(); seg(p); },
      seek: pos => { close(); SongClock.seek(pos); seg(pos); },
      wait: ms => this.sleep(ms),
      pos: () => SongClock.position(),
    };
    sampling = true; requestAnimationFrame(sampleLoop);
    await script(api);
    close(); sampling = false; SongClock.stop(); await this.sleep(250); pr.done();

    const sr = ctx.sampleRate, devs = [], matched = new Set(), matchedSeg = new Set(); let unmatched = 0, dup = 0;
    for(const f of pr.frames){
      const tc = f / sr; let s = null;
      for(const x of segs) if(x.start - 1e-4 <= tc) s = x;
      if(!s) { unmatched++; continue; }
      const si = segs.indexOf(s);
      const pos = tc - s.anchor; let best = -1, bd = 1;
      for(let i = 0; i < trk.truth.length; i++){ const d = Math.abs(trk.truth[i] - pos); if(d < bd){ bd = d; best = i; } }
      if(bd > 0.03){ unmatched++; continue; }
      if(matchedSeg.has(si + ":" + best)) dup++;            // the same click twice within ONE segment
      matchedSeg.add(si + ":" + best); matched.add(best); devs.push(pos - trk.truth[best]);
    }
    // every click inside a played range (away from its edges) must have been heard exactly once
    let expected = 0, missing = 0;
    trk.truth.forEach((t, i) => { if(segs.some(s => t > s.from + 0.08 && t < s.end - 0.08)){ expected++; if(!matched.has(i)) missing++; } });
    // clock mapping: graph position − audible position (= effective output latency) over time
    const lat = clockSamples.map(c => c.graph - c.pos);
    const res = { test: name, clicks: pr.frames.length, expected, missing, duplicates: dup, unmatched, deviation: this.stat(devs), segments: segs.length };
    if(clockSamples.length > 20){
      // rate is measured on the longest continuous segment (seeks/pauses legitimately jump)
      const bySeg = {}; clockSamples.forEach(c => (bySeg[c.seg] = bySeg[c.seg] || []).push(c));
      const longest = Object.values(bySeg).sort((a, b) => b.length - a.length)[0];
      const xs = longest.map(c => c.perf / 1000), ps = longest.map(c => c.pos);
      const skew = this.slope(xs, ps) - 1;   // audio clock rate vs system clock
      const latL = longest.map(c => c.graph - c.pos);
      res.audibleLatency_ms = { mean: +(lat.reduce((a, b) => a + b, 0) / lat.length * 1000).toFixed(2), trend_ms_per_min: +(this.slope(xs, latL) * 60000).toFixed(3) };
      res.audioVsSystemClock_ppm = +(skew * 1e6).toFixed(1);
      // frame-to-frame: position advance minus wall-clock advance (should be ~0; residual = jitter)
      const steps = []; for(let i = 1; i < clockSamples.length; i++){ const a = clockSamples[i - 1], b = clockSamples[i]; if(a.seg === b.seg) steps.push((b.pos - a.pos) - (b.perf - a.perf) / 1000 * (1 + skew)); }
      res.positionJitter = this.stat(steps);
    }
    return res;
  },
  async playback(){
    const ctx = audioCtx(), out = [], T = (bpm, dur, jit, seed) => { const b = this.beats(typeof bpm === "function" ? bpm : () => bpm, dur, jit, seed); return this.clickTrack(ctx, b, dur); };
    const full = (dur) => async a => { a.play(-0.3); await a.wait((dur + 0.5) * 1000); };
    out.push(await this.session("90 BPM, 8 s", T(90, 8), full(8)));
    out.push(await this.session("128 BPM, 8 s", T(128, 8), full(8)));
    out.push(await this.session("174 BPM, 8 s", T(174, 8), full(8)));
    out.push(await this.session("tempo ramp 100→140 BPM + ±15 ms rubato, 12 s", T(t => 100 + 40 * t / 12, 12, 0.015, 3), full(12)));
    out.push(await this.session("pause/resume ×2", T(128, 12), async a => {
      a.play(0); await a.wait(3000); a.pause(); await a.wait(1000); a.resume(); await a.wait(2500); a.pause(); await a.wait(400); a.resume(); await a.wait(4000);
    }));
    const long = T(120, 300);
    out.push(await this.session("long file (5 min): seek to 4:50, back to 0:10, to 2:30", long, async a => {
      a.play(290); await a.wait(3500); a.seek(10); await a.wait(2500); a.seek(150); await a.wait(2500);
    }));
    out.push(await this.session("restart ×3 (consecutive playthroughs)", T(140, 4), async a => {
      for(let i = 0; i < 3; i++){ a.play(-0.2); await a.wait(3600); }
    }));
    out.push(await this.session("continuous 60 s (drift)", T(120, 62), full(60)));
    return (this.report.playback = out);
  },

  /* ------------------------------------------------------------ beat detection accuracy */
  /** opts.style: "four" (default: kick every beat, snare on 2+4, 8th hats) | "backbeat" (rock/pop:
      kick on 1+3, snare on 2+4, 8th hats) | "syncopated" (kick on 1, the "and" of 2, and 3; snare 2+4)
      | "sparse" (kick on 1, snare on 3, no hats — a ballad / breakdown).
      opts.lead: a vibrato lead melody (sawtooth, 5.5 Hz ±2.5 % vibrato) with a long sustained note
      every 4 bars — vibrato is what makes plain spectral flux fire false onsets inside held notes.
      opts.legato: short lead notes touch (no gaps).
      opts.hats: "8ths" (default) | "16ths" | "triplets" (shuffle).  opts.breakAt: [t0, t1] drums muted.
      opts.reverb: wet level 0–1 (2.2 s decaying-noise impulse response).
      Returns { buffer, truth: beat times, onsets: every true note/hit start (merged within 30 ms),
      sustains: [{ t, end }] long held lead notes }. Without opts the audio is unchanged. */
  async synthSong(bpmAt, dur, jitter, seed, opts = {}){
    const style = opts.style || "four";
    const sr = 44100, off = new OfflineAudioContext(2, Math.ceil(dur * sr), sr), truth = this.beats(bpmAt, dur, jitter, seed);
    const r = this.rng(seed + 1), nb = off.createBuffer(1, sr, sr), nd = nb.getChannelData(0); for(let i = 0; i < nd.length; i++) nd[i] = r() * 2 - 1;
    const master = off.createGain(); master.gain.value = 0.6; master.connect(off.destination);
    if(opts.reverb){
      const ir = off.createBuffer(2, Math.round(2.2 * sr), sr), rr = this.rng(seed + 99);
      for(let c = 0; c < 2; c++){ const d = ir.getChannelData(c); for(let i = 0; i < d.length; i++) d[i] = (rr() * 2 - 1) * Math.exp(-i / sr * 3.2); }
      const cv = off.createConvolver(), wet = off.createGain(); cv.buffer = ir; wet.gain.value = opts.reverb * 0.35;
      master.connect(cv).connect(wet).connect(off.destination);
    }
    const hits = [], sustains = [], labeled = [];   // labeled: { t, kind, level } — exact metrical truth
    const lab = (t, kind, level) => labeled.push({ t, kind, level });
    const muted = t => opts.breakAt && t >= opts.breakAt[0] && t < opts.breakAt[1];   // drum break
    const noise = (t, len, type, f, vol) => { const s = off.createBufferSource(), fl = off.createBiquadFilter(), g = off.createGain(); s.buffer = nb; fl.type = type; fl.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(fl).connect(g).connect(master); s.start(t, r() * 0.5); s.stop(t + len + 0.02); hits.push(t); };
    const kick = t => { const o = off.createOscillator(), g = off.createGain();
      o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      g.gain.setValueAtTime(1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      o.connect(g).connect(master); o.start(t); o.stop(t + 0.35); hits.push(t); };
    const hats = opts.hats || "8ths";
    truth.forEach((t, i) => {
      const bar = i % 4, next = truth[i + 1], beatLv = bar === 0 ? "downbeat" : "beat";
      if(muted(t)) return;
      if(style === "sparse"){ if(bar === 0){ kick(t); lab(t, "kick", beatLv); } if(bar === 2){ noise(t, 0.16, "bandpass", 1800, 0.5); lab(t, "snare", beatLv); } return; }
      if(style === "four" || bar % 2 === 0){ kick(t); lab(t, "kick", beatLv); }
      if(style === "syncopated" && bar === 1 && next !== undefined){ kick((t + next) / 2); lab((t + next) / 2, "kick", "8th"); }
      if(i % 2 === 1){ noise(t, 0.16, "bandpass", 1800, 0.5); lab(t, "snare", beatLv); }   // snare on 2 and 4
      if(next !== undefined){
        const sp = next - t;
        if(hats === "triplets"){ for(const q of [1 / 3, 2 / 3]){ noise(t + sp * q, 0.05, "highpass", 7000, 0.18); lab(t + sp * q, "hat", "triplet"); } }
        else {
          noise(t + sp / 2, 0.05, "highpass", 7000, 0.18); lab(t + sp / 2, "hat", "8th");              // off-beat hat
          if(hats === "16ths") for(const q of [0.25, 0.75]){ noise(t + sp * q, 0.03, "highpass", 8000, 0.1); lab(t + sp * q, "hat", "16th"); }
        }
      }
      noise(t, 0.04, "highpass", 7000, 0.12);
    });
    if(opts.lead){
      const rl = this.rng(seed + 7), scale = [220, 261.6, 293.7, 329.6, 392, 440, 523.3, 587.3];
      const note = (t, end, f) => {
        const o = off.createOscillator(), lfo = off.createOscillator(), dep = off.createGain(), fl = off.createBiquadFilter(), g = off.createGain();
        o.type = "sawtooth"; o.frequency.value = f; lfo.frequency.value = 5.5; dep.gain.value = f * 0.025;
        lfo.connect(dep).connect(o.frequency); fl.type = "lowpass"; fl.frequency.value = 2600;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.012); g.gain.setValueAtTime(0.2, Math.max(t + 0.013, end - 0.05)); g.gain.exponentialRampToValueAtTime(0.0001, end);
        o.connect(fl).connect(g).connect(master); o.start(t); o.stop(end + 0.02); lfo.start(t); lfo.stop(end + 0.02); hits.push(t); lab(t, "lead", null);
      };
      for(let i = 2; i < truth.length - 1; ){
        const t = truth[i], f = scale[Math.floor(rl() * scale.length)];
        if(i % 16 === 8 && i + 4 < truth.length){ const end = truth[i + 3] + (truth[i + 4] - truth[i + 3]) * 0.8; note(t, end, f); sustains.push({ t, end }); i += 4; continue; }
        // opts.legato: short notes run into each other (no gap) — the hard case for hold detection
        const L = opts.legato ? 1.02 : 0.85, L8 = opts.legato ? 0.52 : 0.4;
        if(rl() < 0.7) note(t, t + (truth[i + 1] - t) * L, f);
        if(rl() < 0.35) note((t + truth[i + 1]) / 2, (t + truth[i + 1]) / 2 + (truth[i + 1] - t) * L8, scale[Math.floor(rl() * scale.length)]);
        i++;
      }
    }
    const pad = off.createOscillator(), pg = off.createGain(); pad.type = "sawtooth"; pad.frequency.value = 55; pg.gain.value = 0.05; pad.connect(pg).connect(master); pad.start(0); pad.stop(dur);
    hits.sort((a, b) => a - b); const onsets = []; for(const t of hits) if(!onsets.length || t - onsets[onsets.length - 1] > 0.03) onsets.push(t);
    // metrical level of lead notes from their exact position between true beats
    for(const e of labeled){ if(e.level) continue; let i = 0; while(i + 1 < truth.length && truth[i + 1] <= e.t + 1e-6) i++;
      const sp = (truth[i + 1] || truth[i] + 0.5) - truth[i], pos = (e.t - truth[i]) / sp;
      e.level = pos < 0.02 || pos > 0.98 ? ((pos > 0.98 ? i + 1 : i) % 4 === 0 ? "downbeat" : "beat") : Math.abs(pos - 0.5) < 0.02 ? "8th" : "16th"; }
    labeled.sort((a, b) => a.t - b.t);
    return { buffer: await off.startRendering(), truth, onsets, sustains, labeled, downbeats: truth.filter((_, i) => i % 4 === 0) };
  },
  /** MIREX-style beat F-measure: a detection within ±tol of an unmatched true beat is a hit. */
  fmeasure(est, truth, tol = 0.07){
    const used = new Set(); let hit = 0; const errs = [];
    for(const e of est){ let bi = -1, bd = tol; truth.forEach((t, i) => { const d = Math.abs(e - t); if(d <= bd && !used.has(i)){ bd = d; bi = i; } }); if(bi >= 0){ used.add(bi); hit++; errs.push(e - truth[bi]); } }
    const p = est.length ? hit / est.length : 0, r = truth.length ? hit / truth.length : 0;
    return { f: p + r ? 2 * p * r / (p + r) : 0, errs };
  },
  async beatDetection(){
    const cases = [
      ["90 BPM steady", () => 90, 30, 0],
      ["128 BPM steady", () => 128, 30, 0],
      ["174 BPM steady", () => 174, 30, 0],
      ["ramp 100→130 BPM", t => 100 + 30 * t / 40, 40, 0],
      ["120 BPM humanised ±12 ms", () => 120, 30, 0.012],
      ["rubato 110±8 BPM (10 s cycle)", t => 110 + 8 * Math.sin(2 * Math.PI * t / 10), 40, 0],
    ];
    const out = [];
    for(const [name, fn, dur, jit] of cases){
      const { buffer, truth } = await this.synthSong(fn, dur, jit, 11);
      const an = await analyze(buffer, () => {});
      const est = an.beats.map(b => b.t);
      const main = this.fmeasure(est, truth);
      // the same beats at double / half the metrical level also count as a correct pulse
      const dbl = []; truth.forEach((t, i) => { dbl.push(t); if(i + 1 < truth.length) dbl.push((t + truth[i + 1]) / 2); });
      const half0 = truth.filter((_, i) => i % 2 === 0), half1 = truth.filter((_, i) => i % 2 === 1);
      const alt = Math.max(this.fmeasure(est, dbl).f, this.fmeasure(est, half0).f, this.fmeasure(est, half1).f);
      const trueBpm = 60 / ((truth[truth.length - 1] - truth[0]) / (truth.length - 1));
      out.push({ song: name, trueBpm: +trueBpm.toFixed(1), detectedBpm: +an.bpm.toFixed(1), F: +main.f.toFixed(3), F_anyMetricalLevel: +Math.max(main.f, alt).toFixed(3), timing: this.stat(main.errs) });
    }
    return (this.report.beatDetection = out);
  },

  /* ------------------------------------------------------------ real runs */
  async game(){
    if(!track){ $("demo").click(); while(!track || busy) await this.sleep(200); }
    const out = {}, burn = { ms: 0, on: false };
    const burner = () => { if(!burn.on) return; const t = performance.now(); while(performance.now() - t < burn.ms){} requestAnimationFrame(burner); };
    const run = async (label, ms) => {
      burn.ms = ms; burn.on = ms > 0; if(burn.on) requestAnimationFrame(burner);
      startGame(true); const frames = []; let go = true;
      const fl = n => { if(!go) return; frames.push(n); requestAnimationFrame(fl); }; requestAnimationFrame(fl);
      await this.sleep(9000); go = false; burn.on = false;
      const st = SyncDebug.stats(), fps = frames.length / ((frames[frames.length - 1] - frames[0]) / 1000);
      toMenu(); await this.sleep(300);
      return { label, fps: +fps.toFixed(1), clockJitterRms_ms: +st.jitterRms.toFixed(3), clockJitterMax_ms: +st.jitterMax.toFixed(3), beatLatenessMean_ms: +st.lateMean.toFixed(2), beatLatenessMax_ms: +st.lateMax.toFixed(2), frameGap_ms: +frameGap.toFixed(2) };
    };
    out.frameRates = [await run("native", 0), await run("~30 fps (burn 30 ms)", 30), await run("~20 fps (burn 48 ms)", 48)];

    // backgrounding: the real visibilitychange handler must pause; position must freeze and resume seamlessly
    startGame(true); await this.sleep(4000);
    const hid = Object.getOwnPropertyDescriptor(Document.prototype, "hidden");
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange"));
    const p1 = SongClock.position(), stateHidden = state; await this.sleep(1500); const p2 = SongClock.position();
    delete document.hidden; document.dispatchEvent(new Event("visibilitychange"));
    resumeGame(); const trace = []; const t0 = performance.now();
    while(performance.now() - t0 < 1500){ await new Promise(r => requestAnimationFrame(r)); trace.push(SongClock.position()); }
    let back = 0; for(let i = 1; i < trace.length; i++) back = Math.min(back, trace[i] - trace[i - 1]);
    out.background = { stateWhenHidden: stateHidden, frozenWhileHidden_ms: +((p2 - p1) * 1000).toFixed(3), firstPosAfterResume_minus_paused_ms: +((trace[0] - p1) * 1000).toFixed(2), largestBackwardStep_ms: +(back * 1000).toFixed(3), hiddenDescriptorRestored: !!hid };

    // offsets act on one domain each
    const saveI = offsetMs, saveV = visualOffsetMs; offsetMs = 50; visualOffsetMs = 0; game.liveOff = 0;
    const now = performance.now(), vis = visualTime(now - frameGap), inp = inputTime(now);
    visualOffsetMs = 30; const vis2 = visualTime(now - frameGap), inp2 = inputTime(now);
    out.offsets = { inputOffset50_shiftsInput_ms: +((vis - inp) * 1000).toFixed(3), visualOffset30_shiftsVisual_ms: +((vis - vis2) * 1000).toFixed(3), visualOffset_leavesInput_ms: +((inp2 - inp) * 1000).toFixed(3) };
    offsetMs = saveI; visualOffsetMs = saveV;

    // seek while playing keeps the clock continuous from the new position
    const target = Math.round(track.buffer.duration * 0.6), ps = performance.now(); seekGame(target); await this.sleep(400);
    const sp = SongClock.position(), el = (performance.now() - ps) / 1000;
    out.seek = { target, elapsed_s: +el.toFixed(3), position: +sp.toFixed(3), error_vs_target_plus_elapsed_ms: +((sp - target - el) * 1000).toFixed(1), notesBehindSkipped: game.notes.filter(n => n.t < target && n.state === 3).length };
    toMenu();
    return (this.report.game = out);
  },

  /* ------------------------------------------------------------ visual sync */
  /** When do spectrum-driven visuals react to a click, relative to when it is heard?
      Ideal = the first frame whose (speaker-domain) song time is past the click. */
  async spectrumAlignment(){
    const ctx = audioCtx(); if(typeof MenuMusic !== "undefined") MenuMusic.stop(0);
    // 80 ms noise bursts with an instant attack (an analyser read every frame cannot see a 3-sample click)
    const trk = (() => { const sr = ctx.sampleRate, dur = 14, buf = ctx.createBuffer(1, dur * sr, sr), d = buf.getChannelData(0), r = this.rng(5), truth = [];
      for(const t of this.beats(() => 120, dur)){ const s0 = Math.round(t * sr); for(let i = 0; i < 0.08 * sr && s0 + i < d.length; i++) d[s0 + i] = (r() * 2 - 1) * 0.5; truth.push(s0 / sr); }
      return { buf, truth }; })();
    const an = ctx.createAnalyser(); an.fftSize = 512;
    const old = ctx.createAnalyser(); old.fftSize = 512; old.smoothingTimeConstant = 0.75;  // previous method
    const mute = ctx.createGain(); mute.gain.value = 0; an.connect(old); an.connect(mute).connect(ctx.destination); old.connect(mute);
    const bytes = Spectrum.attach(trk.buf), ob = new Uint8Array(old.frequencyBinCount);
    SongClock.load(ctx, trk.buf, an); SongClock.play(-0.3);
    const rows = []; let lastT = null, go = true;
    const loop = now => { if(!go) return;
      const t = SongClock.position(now + frameGap), dt = lastT === null ? 0 : Math.max(0, t - lastT); lastT = t;
      Spectrum.frame(t, dt); old.getByteFrequencyData(ob);
      const m = arr => { let s = 0; for(let i = 2; i < 120; i++) s += arr[i]; return s / 118; };
      rows.push({ t, e: m(bytes), o: m(ob) }); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await this.sleep(14000); go = false; SongClock.stop(); Spectrum.detach(); try{ an.disconnect(); old.disconnect(); mute.disconnect(); }catch{}
    const onsetErr = key => {
      const vals = rows.map(r => r[key]), lo = vals.slice().sort((a, b) => a - b)[Math.floor(vals.length * 0.2)], hi = Math.max(...vals), thr = lo + (hi - lo) * 0.5;
      const errs = [], ideal = [];
      for(const c of trk.truth){
        if(c < 0.6 || c > 13.2) continue;
        const i = rows.findIndex(r => r.t > c - 0.25 && r[key] >= thr && (rows[rows.indexOf(r) - 1] || { [key]: 0 })[key] < thr);
        const j = rows.findIndex(r => r.t >= c);
        if(i > 0 && j > 0){ errs.push(rows[i].t - c); ideal.push(rows[j].t - c); }
      }
      const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
      return { clicks: errs.length, reactsAt_mean_ms: +(mean(errs) * 1000).toFixed(1), idealFrameSampled_mean_ms: +(mean(ideal) * 1000).toFixed(1), bias_ms: +((mean(errs) - mean(ideal)) * 1000).toFixed(1), worst_ms: +(Math.max(...errs.map(Math.abs)) * 1000).toFixed(1) };
    };
    return (this.report.spectrum = { frameGap_ms: +frameGap.toFixed(1), new_songTimeSpectrum: onsetErr("e"), old_rawAnalyser: onsetErr("o") });
  },
  /** A flash triggered by a musical moment must look the same at any frame rate and phase. */
  effectPhase(){
    const out = [];
    for(const fps of [144, 60, 30, 20]){
      let worstNew = 0, worstOld = 0;
      for(let ph = 0; ph < 1; ph += 0.05){
        for(const useLate of [true, false]){
          FX.reset(); const dt = 1 / fps, t0 = 1; let t = t0 - 0.5 - ph * dt, fired = false, val = null;
          while(t < t0 + 0.4){ t += dt;
            if(!fired && t >= t0){ fired = true; flash([255, 255, 255], 0.75, useLate ? t - t0 : 0); }
            else if(fired) updateFX(dt, 0);
            if(fired && val === null && t >= t0 + 0.2) val = FX.flash / Math.exp(-FADE.flash * (t - t0));   // normalised to the ideal curve
          }
          const A = 0.75 * (Settings.reduceFlash ? 0.25 : 1) * (0.5 + 0.5 * Settings.k), err = Math.abs(val - A) / A;
          if(useLate) worstNew = Math.max(worstNew, err); else worstOld = Math.max(worstOld, err);
        }
      }
      out.push({ fps, worstFlashError_new_pct: +(worstNew * 100).toFixed(2), worstFlashError_old_pct: +(worstOld * 100).toFixed(2) });
    }
    FX.reset();
    return (this.report.effectPhase = out);
  },
  async visual(){ await this.spectrumAlignment(); this.effectPhase(); return { spectrum: this.report.spectrum, effectPhase: this.report.effectPhase }; },

  async all(){
    const t0 = performance.now();
    this.report = { when: new Date().toISOString(), userAgent: navigator.userAgent, sampleRate: audioCtx().sampleRate, baseLatency_ms: audioCtx().baseLatency * 1000, outputLatency_ms: (audioCtx().outputLatency || 0) * 1000 };
    await this.playback(); await this.beatDetection(); await this.visual(); await this.game();
    this.report.seconds = Math.round((performance.now() - t0) / 1000);
    return this.report;
  }
};
