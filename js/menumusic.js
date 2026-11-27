"use strict";
/* Menu music: a quiet, seamless loop of the loaded song's best part while you're on the title screen.
   The loop crossfades into itself (two overlapping sources), so there is no click at the seam. */

const MenuMusic = {
  gain: null, srcs: [], starts: [], timer: null, playing: false, trackKey: "",
  LEN: 24, FADE: 1.6, VOL: 0.32,

  /** Chorus if we know it, else the build-up into the first drop, else ~1/3 into the song. */
  segment(){
    const an = track.analysis, dur = track.buffer.duration;
    let s0 = an.repeats && an.repeats.starts.length ? an.repeats.starts[0]
           : an.hyper && an.hyper.length ? an.hyper[0][0] - 6
           : dur * 0.33;
    s0 = typeof snapDownbeat === "function" ? snapDownbeat(an, s0, 1) : s0;
    s0 = clamp(s0, 0, Math.max(0, dur - this.LEN - 1));
    return { s0, len: Math.min(this.LEN, dur - s0) };
  },

  play(){
    if(!Settings.menuMusic || !track || state !== "menu" || window.__rec) return;
    if(this.playing && this.trackKey === track.key) return;
    this.stop(0.3);
    const ctx = audioCtx();
    this.gain = ctx.createGain(); this.gain.gain.value = this.VOL; this.gain.connect(ctx.destination);
    this.playing = true; this.trackKey = track.key;
    const seg = this.segment();
    const chain = (when) => {
      if(!this.playing || this.trackKey !== track.key) return;
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = track.buffer; src.connect(g).connect(this.gain);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(1, when + this.FADE);
      g.gain.setValueAtTime(1, when + seg.len - this.FADE);
      g.gain.exponentialRampToValueAtTime(0.0001, when + seg.len);
      src.start(when, seg.s0, seg.len); src.stop(when + seg.len + 0.05);
      this.starts.push({ when, s0: seg.s0 }); if(this.starts.length > 3) this.starts.shift();
      this.srcs.push(src); src.onended = () => { this.srcs = this.srcs.filter(x => x !== src); };
      // start the next copy so the fades overlap
      const next = when + seg.len - this.FADE;
      this.timer = setTimeout(() => chain(next), Math.max(0, (next - ctx.currentTime - 0.5) * 1000));
    };
    chain(ctx.currentTime + 0.05);
  },

  /** Song position audible now in the loop (for beat-synced menu visuals), or null. During a
      crossfade the newer copy takes over half-way through the fade. */
  pos(perfMs = performance.now()){
    if(!this.playing || !actx || !this.starts.length) return null;
    const A = SongClock.outputTime(perfMs + frameGap);
    let s = null; for(const x of this.starts) if(x.when + this.FADE / 2 <= A || (!s && x.when <= A)) s = x;
    return s ? s.s0 + (A - s.when) : null;
  },

  stop(fade = 0.5){
    clearTimeout(this.timer); this.playing = false; this.trackKey = ""; this.starts = [];
    if(!this.gain || !actx) return;
    const g = this.gain, t = actx.currentTime, srcs = this.srcs.slice();
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + fade);
    setTimeout(() => { srcs.forEach(s => { try{ s.stop(); }catch{} }); try{ g.disconnect(); }catch{} }, fade * 1000 + 60);
    this.gain = null; this.srcs = [];
  }
};

/* Hook into the game flow without touching its internals. */
(() => {
  const _startGame = startGame, _toMenu = toMenu, _showReady = showReady, _loadAudio = loadAudio;
  startGame = function(...a){ MenuMusic.stop(0.35); return _startGame.apply(this, a); };
  toMenu = function(...a){ const r = _toMenu.apply(this, a); setTimeout(() => MenuMusic.play(), 250); return r; };
  showReady = function(...a){ const r = _showReady.apply(this, a); if(state === "menu") MenuMusic.play(); return r; };
  loadAudio = function(...a){ MenuMusic.stop(0.4); return _loadAudio.apply(this, a); };
  document.addEventListener("visibilitychange", () => { if(document.hidden) MenuMusic.stop(0.2); else if(state === "menu") MenuMusic.play(); });
  const qb = $("quitGameBtn"); if(qb) qb.addEventListener("click", () => MenuMusic.stop(0.1), true);
  const ex = $("exStart"); if(ex) ex.addEventListener("click", () => MenuMusic.stop(0.1), true);
})();
