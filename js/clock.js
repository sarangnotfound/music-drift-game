"use strict";
/* SongClock — the one authoritative timeline for a run.

   Everything in gameplay derives its time from here:
     • the music is an AudioBufferSourceNode started at an exact AudioContext time,
       so its playhead is locked to the audio hardware clock (no drift is possible between them);
     • song position = (AudioContext time that is audible right now) − anchor,
       where anchor is the context time at which song position 0 plays;
     • pause = remember the position and stop the source; resume/seek = start a new source at
       an exact future context time with the right buffer offset. The AudioContext itself is never
       suspended for pausing, so hit sounds / scheduled clicks keep the same clock.

   Time domains (all in seconds of song position):
     SongClock.position(perfMs)  audible song position at a performance.now() instant
     visual time  = position(frame presentation instant) − visualOffset
     input time   = position(event.timeStamp) − inputOffset − learned auto-sync
   Sounds that must land on the music (auto-mode hits, metronome) are scheduled on the
   AudioContext timeline at ctxTimeAt(pos) through AudioEvents below. */

const SongClock = {
  ctx: null, buffer: null, dest: null, src: null,
  anchor: 0,          // context time at which song position 0 is at the graph output
  segStart: 0,        // context time at which the current segment starts sounding
  segPos: 0,          // song position at segStart
  paused: true, pausedPos: 0,
  lat: null,          // learned output latency (currentTime − audible context time), smoothed
  source: "none",     // which estimator produced the last reading (debug)
  segPerf0: 0, segPos0: 0, // for drift measurement over the current segment
  segments: 0,

  /** Prepare a run. dest is the node the music connects to (analyser → destination). */
  load(ctx, buffer, dest){ this.stop(); this.ctx = ctx; this.buffer = buffer; this.dest = dest; this.pausedPos = 0; this.paused = true; },

  /** Start playing so that song position `pos` (may be negative = lead-in) sounds `lead` s from now. */
  play(pos, lead = 0.06){
    const c = this.ctx; this._kill();
    const when = c.currentTime + lead;
    this.anchor = when - pos; this.segStart = when; this.segPos = pos; this.paused = false; this.segments++;
    if(pos < this.buffer.duration){
      const s = c.createBufferSource(); s.buffer = this.buffer; s.connect(this.dest);
      if(pos >= 0) s.start(when, pos); else s.start(this.anchor, 0);   // negative pos: the music begins later
      this.src = s;
    }
    this.segPerf0 = 0;
    AudioEvents.reset(pos);
  },
  pause(perfMs = performance.now()){
    if(this.paused) return this.pausedPos;
    this.pausedPos = this.position(perfMs); this.paused = true; this._kill(); AudioEvents.cancel();
    return this.pausedPos;
  },
  resume(lead = 0.06){ if(this.paused && this.buffer) this.play(this.pausedPos, lead); },
  seek(pos){ if(this.paused){ this.pausedPos = pos; AudioEvents.reset(pos); } else this.play(pos); },
  stop(){ this._kill(); AudioEvents.cancel(); this.paused = true; },
  _kill(){ if(this.src){ try{ this.src.stop(); }catch{} try{ this.src.disconnect(); }catch{} this.src = null; } },

  /** The AudioContext time that is reaching the speakers at performance-time perfMs.
      Primary: getOutputTimestamp() (context time ↔ performance time pair from the audio device),
      re-anchored on every call so nothing accumulates. Fallback (timestamp missing/stale or
      context not running): currentTime − learned latency, which lines up with the primary path. */
  outputTime(perfMs = performance.now()){
    const c = this.ctx || actx; if(!c) return 0;
    const now = performance.now(), running = c.state === "running";
    if(running && c.getOutputTimestamp){
      const ts = c.getOutputTimestamp();
      if(ts && ts.performanceTime > 0 && ts.contextTime > 0 && Math.abs(now - ts.performanceTime) < 250){
        const audibleNow = ts.contextTime + (now - ts.performanceTime) / 1000;
        const l = c.currentTime - audibleNow;
        if(l > -0.01 && l < 0.5) this.lat = this.lat === null ? l : this.lat + (l - this.lat) * 0.05;
        this.source = "output-timestamp";
        return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
      }
    }
    this.source = running ? "currentTime-latency" : "frozen (" + c.state + ")";
    const lat = this.lat !== null ? this.lat : (c.outputLatency || c.baseLatency || 0);
    return c.currentTime - lat + (running ? (perfMs - now) / 1000 : 0);
  },
  /** Audible song position at perfMs. Never runs backwards across a (re)start: until the new
      segment is audible the position holds at the segment's start. */
  position(perfMs = performance.now()){
    if(this.paused) return this.pausedPos;
    const o = this.outputTime(perfMs);
    return o < this.segStart ? this.segPos : o - this.anchor;
  },
  /** Context time at which song position `pos` is rendered (for scheduling sounds on the music). */
  ctxTimeAt(pos){ return this.anchor + pos; },
  /** Accumulated difference between the audio clock and the system clock over this segment (s). */
  drift(perfMs = performance.now()){
    if(this.paused) return 0;
    const p = this.position(perfMs);
    if(!this.segPerf0 || p <= this.segPos){ if(p > this.segPos){ this.segPerf0 = perfMs; this.segPos0 = p; } return 0; }
    return (p - this.segPos0) - (perfMs - this.segPerf0) / 1000;
  }
};

/* AudioEvents — sounds that must line up with the music are placed on the AudioContext
   timeline ahead of time (look-ahead scheduling). pump() only decides *when to enqueue*;
   the audio clock decides when they sound, so frame-rate hiccups cannot move them.
   Sources: auto-mode hit ticks, and the debug metronome (one click per beatmap beat). */
const AudioEvents = {
  HORIZON: 0.2, upTo: -1e9, nodes: [], metronome: false, lateness: [],
  reset(pos){ this.cancel(); this.upTo = pos; },
  cancel(){ for(const n of this.nodes){ try{ n.stop(); }catch{} } this.nodes = []; },
  /** Enqueue everything with song position in (upTo, graphPos + HORIZON]. */
  pump(){
    const c = SongClock.ctx; if(!c || SongClock.paused || !game) return;
    const graphPos = c.currentTime - SongClock.anchor, until = graphPos + this.HORIZON;
    if(until <= this.upTo) return;
    const from = this.upTo; this.upTo = until;
    if(game.auto && Settings.hitSounds){
      for(const n of game.notes) { if(n.t <= from) continue; if(n.t > until) break; this.click(n.t, n.accent ? 2100 : 1600, 0.14, 0.05); }
    }
    if(this.metronome){
      const bt = game.chart.beatTimes;
      for(let i = 0; i < bt.length; i++){ const b = bt[i]; if(b <= from) continue; if(b > until) break; this.click(b, i % 4 === 0 ? 1760 : 1320, 0.3, 0.04); }
    }
    this.nodes = this.nodes.filter(n => n._end > c.currentTime);
  },
  click(pos, f, vol, len){
    const c = SongClock.ctx, at = SongClock.ctxTimeAt(pos);
    if(at < c.currentTime) { this.lateness.push(c.currentTime - at); return; }   // missed the slot: never play late
    const o = c.createOscillator(), gn = c.createGain();
    o.type = "triangle"; o.frequency.value = f;
    gn.gain.setValueAtTime(vol, at); gn.gain.exponentialRampToValueAtTime(0.001, at + len);
    o.connect(gn).connect(c.destination); o.start(at); o.stop(at + len + 0.01); o._end = at + len + 0.02;
    this.nodes.push(o);
  }
};

/* Spectrum at the song position being shown. Visuals that follow the sound (sun swell, Spectrum
   world bars) used to read an AnalyserNode: that sees audio when the graph renders it (about one
   output latency BEFORE the speakers), only at the instants a frame happens to read it, and its
   smoothingTimeConstant added a frame-rate-dependent lag. Instead the spectrum is computed directly
   from the decoded song at the frame's song time (512-point FFT, Blackman window, analyser-like
   dB scaling), so it is derived from the same timeline as everything else and is exact at any
   frame rate. Smoothing: instant rise, release on song time. */
const Spectrum = {
  N: 512, buffer: null, ch: [], bytes: new Uint8Array(256), level: new Float32Array(256), RELEASE: 0.12,
  _fft: null, _re: null, _im: null, _win: null,
  attach(buffer){
    this.buffer = buffer; this.ch = []; for(let c = 0; c < Math.min(2, buffer.numberOfChannels); c++) this.ch.push(buffer.getChannelData(c));
    const N = this.N;
    if(!this._fft){ this._fft = makeFFT(N); this._re = new Float64Array(N); this._im = new Float64Array(N); this._win = new Float64Array(N);
      for(let i = 0; i < N; i++) this._win[i] = 0.42 - 0.5 * Math.cos(2 * Math.PI * i / N) + 0.08 * Math.cos(4 * Math.PI * i / N); }
    this.bytes = new Uint8Array(N / 2); this.level = new Float32Array(N / 2);
    return this.bytes;
  },
  detach(){ this.buffer = null; this.ch = []; this.level.fill(0); this.bytes.fill(0); },
  /** t: song time this frame shows (s). dt: song-time step (s). Window ends at t. */
  frame(t, dt){
    if(!this.buffer) return this.bytes;
    const N = this.N, re = this._re, im = this._im, w = this._win, sr = this.buffer.sampleRate, end = Math.round(t * sr), len = this.ch[0].length, nc = this.ch.length;
    for(let i = 0; i < N; i++){
      const k = end - N + i; let v = 0;
      if(k >= 0 && k < len){ for(let c = 0; c < nc; c++) v += this.ch[c][k]; v /= nc; }
      re[i] = v * w[i]; im[i] = 0;
    }
    this._fft(re, im);
    const rel = Math.exp(-Math.max(0, dt) / this.RELEASE);
    for(let i = 0; i < N / 2; i++){
      const mag = Math.hypot(re[i], im[i]) / N, db = 20 * Math.log10(mag + 1e-12);
      const raw = Math.max(0, Math.min(255, (db + 100) / 70 * 255));   // analyser defaults: −100…−30 dB
      this.level[i] = Math.max(raw, this.level[i] * rel);
      this.bytes[i] = this.level[i];
    }
    return this.bytes;
  }
};
