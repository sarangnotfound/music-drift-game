"use strict";
/* Drop camera choreography (2026-11-23), music-video style.
   · build-up (the bar before each drop): on every beat the camera whips to a new angle (left, right,
     rise, dive, zoom in / out, diagonals, a slight dutch tilt on High effects). Each beat picks a
     different move than the one before, seeded per drop, so every drop is its own sequence; moves
     grow stronger toward the drop.
   · the drop: hard snap back to centre (the existing punch: zoom kick, slam, speed lines).
   · aftershocks: the next bar jolts on each beat in random directions, settling down.
   The pose is a pure function of song time and the beat grid, so it is identical at any frame rate.
   Visual only — music, notes and input timing are untouched. Off with Screen shake. */
const DropCam = {
  MOVES: [
    { x: -1, y: 0, z: 0, r: 0 },      // pan left
    { x: 1, y: 0, z: 0, r: 0 },       // pan right
    { x: 0, y: 1, z: -0.5, r: 0 },    // rise: scene sinks, low angle
    { x: 0, y: -0.8, z: 0.4, r: 0 },  // dive: scene lifts, zoom in
    { x: 0, y: 0, z: 1, r: 0 },       // punch in
    { x: 0, y: 0.4, z: -1, r: 0 },    // pull out
    { x: -0.7, y: 0.6, z: 0.3, r: -1 },   // diagonal up-left, tilt
    { x: 0.7, y: -0.5, z: 0.3, r: 1 },    // diagonal down-right, tilt
    { x: 0.8, y: 0.7, z: -0.4, r: 0.6 },
    { x: -0.8, y: -0.4, z: 0.6, r: -0.6 },
  ],
  AMP: { x: 0.075, y: 0.13, z: 0.17, r: 0.055 },    // full-strength pose (x of W, y of ground height, zoom, rad ≈ 3°)
  plans: null, plansKey: null,

  /** per-drop plan: build beats with their moves, aftershock beats with their jolts */
  plan(){
    const an = track && track.analysis, bt = game && game.chart && game.chart.beatTimes;
    if(!an || !an.hyper || !bt || !bt.length) return [];
    const key = bt.length + ":" + an.hyper.length + ":" + bt[0];
    if(this.plansKey === key) return this.plans;
    const out = [];
    an.hyper.forEach(([a], di) => {
      // the beat the drop lands on, and the 4 before / after it
      let j = 0; while(j < bt.length && bt[j] < a - 0.05) j++;
      const beats = [], after = [];
      for(let k = Math.max(0, j - 4); k < j; k++) beats.push(bt[k]);
      for(let k = j + 1; k < Math.min(bt.length, j + 5); k++) after.push(bt[k]);
      if(beats.length < 2) return;
      const rnd = n => hash(a * 13.37 + di * 7.1 + n * 3.3);
      let prev = -1; const moves = beats.map((t, i) => {
        let m = Math.floor(rnd(i) * this.MOVES.length); if(m === prev) m = (m + 1 + Math.floor(rnd(i + 9) * (this.MOVES.length - 1))) % this.MOVES.length;
        prev = m; const s = 0.45 + 0.55 * (i + 1) / beats.length;   // stronger toward the drop
        const M = this.MOVES[m]; return { t, x: M.x * s, y: M.y * s, z: M.z * s, r: M.r * s };
      });
      const jolts = after.map((t, i) => { const s = [0.55, 0.38, 0.24, 0.12][i] || 0.1, ang = rnd(20 + i) * Math.PI * 2;
        return { t, x: Math.cos(ang) * s, y: Math.sin(ang) * s * 0.8, z: (rnd(30 + i) - 0.5) * s, r: (rnd(40 + i) - 0.5) * s }; });
      out.push({ a, moves, jolts, end: after.length ? after[after.length - 1] + 0.5 : a + 2 });
    });
    this.plans = out; this.plansKey = key; return out;
  },

  /** camera pose at song time t: {x, y, z, r} in screen terms (0 = neutral) */
  pose(t){
    const zero = { x: 0, y: 0, z: 0, r: 0, on: false };
    if(!Settings.shake || !game) return zero;
    for(const p of this.plan()){
      if(t < p.moves[0].t || t > p.end) continue;
      const whip = (from, to, f) => { const e = 1 - Math.pow(1 - clamp(f, 0, 1), 4);   // fast whip, then hold
        return { x: lerp(from.x, to.x, e), y: lerp(from.y, to.y, e), z: lerp(from.z, to.z, e), r: lerp(from.r, to.r, e) }; };
      let q;
      if(t < p.a){
        // build-up: whip from the previous beat's pose to this beat's
        let i = 0; while(i + 1 < p.moves.length && p.moves[i + 1].t <= t) i++;
        const cur = p.moves[i], prv = i > 0 ? p.moves[i - 1] : { x: 0, y: 0, z: 0, r: 0 }, len = (p.moves[i + 1] ? p.moves[i + 1].t : p.a) - cur.t;
        q = whip(prv, cur, (t - cur.t) / Math.max(0.08, len * 0.35));   // every move starts exactly on its beat
      } else {
        // the drop snaps to centre; then aftershock jolts that spring back within each beat
        let i = -1; while(i + 1 < p.jolts.length && p.jolts[i + 1].t <= t) i++;
        if(i < 0) q = { x: 0, y: 0, z: 0, r: 0 };
        else { const j = p.jolts[i], len = (p.jolts[i + 1] ? p.jolts[i + 1].t : j.t + 0.5) - j.t, f = (t - j.t) / Math.max(0.1, len);
          const k = f < 0.18 ? 1 - Math.pow(1 - f / 0.18, 3) : Math.pow(1 - (f - 0.18) / 0.82, 2);   // snap out, ease home
          q = { x: j.x * k, y: j.y * k, z: j.z * k, r: j.r * k }; }
      }
      return { ...q, on: true };
    }
    return zero;
  },

  /** apply the pose to the canvas (called inside the camera transform, around the ground centre) */
  apply(g, v, t){
    const p = this.pose(t); if(!p.on) return 1;
    const k = Settings.k, A = this.AMP, cx = W / 2, cy = v.gy;
    const dx = p.x * A.x * W * k, dy = p.y * A.y * v.gy * k, rot = Settings.fx === "high" ? p.r * A.r * k : 0;
    // overscan from the screen centre, just enough that a pan / dip / tilt never shows an edge
    const cover = 1 + Math.max(2 * Math.abs(dx) / W, 2 * Math.abs(dy) / H) + Math.abs(rot) * 1.3;
    g.translate(W / 2, H / 2); g.scale(cover, cover); g.translate(-W / 2, -H / 2);
    g.translate(dx, dy);
    if(Math.abs(rot) > 0.0005){ g.translate(cx, cy); g.rotate(rot); g.translate(-cx, -cy); }
    return 1 + p.z * A.z * k;   // zoom factor for the camera spring target
  },
};
