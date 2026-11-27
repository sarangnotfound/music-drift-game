"use strict";
/* Hand detail for the emptiest worlds (2026-11-23). Each wraps the world's existing passes in EXTRA,
   adding what was missing at ground level; the terrain system (js/terrain.js) covers the rest. */
(function(){
  const wrap = (key, pass, before, after) => {
    const e = EXTRA[key]; if(!e) return;
    const orig = e[pass];
    e[pass] = function(g, v, wt){ if(before) before(g, v, wt); if(orig) orig(g, v, wt); if(after) after(g, v, wt); };
  };

  /* ---------- Disco: sweeping beams from the mirror ball, a dancing crowd ---------- */
  wrap("disco", "sky", (g, v, wt) => {
    const { gy, sec, pal, pulse } = v, bx = W * 0.5, by = gy * 0.2, L = Math.hypot(W, gy);
    const cols = [pal.crystal, pal.line, pal.accent, [120, 220, 255]];
    g.save(); g.globalCompositeOperation = "lighter";
    for(let i = 0; i < 6; i++){
      const a = Math.PI / 2 + Math.sin(sec * (0.35 + i * 0.07) + i * 1.7) * 1.05, w = 0.05 + 0.02 * Math.sin(sec + i);
      const gr = g.createLinearGradient(bx, by, bx + Math.cos(a) * L, by + Math.sin(a) * L);
      gr.addColorStop(0, css(cols[i % 4], (0.28 + 0.25 * pulse) * wt)); gr.addColorStop(1, css(cols[i % 4], 0));
      g.fillStyle = gr; g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + Math.cos(a - w) * L, by + Math.sin(a - w) * L); g.lineTo(bx + Math.cos(a + w) * L, by + Math.sin(a + w) * L); g.closePath(); g.fill();
    }
    g.restore();
  });
  EXTRA.disco.ground = function(g, v, wt){
    const { gy, world, pal, pulse, beatIdx, sec } = v;
    for(const [par, depth, unit, sc] of [[0.1, 0.7, 26, 0.7], [0.2, 0.98, 34, 1]]){
      g.fillStyle = css(dc(pal, depth), wt); g.strokeStyle = css(dc(pal, depth), wt); g.lineCap = "round";
      g.beginPath();
      rep(world, par, unit * S, (x, i) => {
        const hs = hash(i * 1.9 + depth), on = (i + (beatIdx || 0)) % 2 === 0, bob = (on ? pulse : pulse * 0.3) * 7 * S * sc;
        const h = (30 + hs * 14) * S * sc, cx = x + (hs - 0.5) * 8 * S, top = gy - h - bob;
        g.moveTo(cx + 6 * S * sc, top); g.arc(cx, top, 6 * S * sc, 0, 7);
        g.moveTo(cx - 9 * S * sc, gy); g.quadraticCurveTo(cx - 10 * S * sc, top + 8 * S * sc, cx, top + 7 * S * sc); g.quadraticCurveTo(cx + 10 * S * sc, top + 8 * S * sc, cx + 9 * S * sc, gy); g.closePath();
      });
      g.fill();
      g.lineWidth = 3.2 * S * sc; g.beginPath();
      rep(world, par, unit * S, (x, i) => {
        const hs = hash(i * 1.9 + depth); if(hs < 0.45) return;
        const on = (i + (beatIdx || 0)) % 2 === 0, bob = (on ? pulse : pulse * 0.3) * 7 * S * sc, h = (30 + hs * 14) * S * sc, cx = x + (hs - 0.5) * 8 * S, sh = gy - h - bob + 12 * S * sc;
        const wave = Math.sin(sec * 6 + i) * 4 * S * sc;
        g.moveTo(cx - 7 * S * sc, sh); g.lineTo(cx - 13 * S * sc + wave, sh - 20 * S * sc);
        if(hs > 0.7){ g.moveTo(cx + 7 * S * sc, sh); g.lineTo(cx + 13 * S * sc - wave, sh - 20 * S * sc); }
      });
      g.stroke();
    }
  };

  /* ---------- Spectrum: an LED equalizer behind the waveform mountains ---------- */
  const peaks = new Float32Array(48);
  wrap("spectrum", "ground", (g, v, wt) => {
    const { gy, pal, sec } = v, n = 48, live = typeof analyser !== "undefined" && analyser && typeof freq !== "undefined" && freq;
    const bw = W / n, seg = 7 * S, gap = 2.5 * S, maxH = gy * 0.62;
    for(let i = 0; i < n; i++){
      const p = i / (n - 1), bin = Math.floor(Math.pow(p, 1.6) * 110) + 2;
      const val = live ? freq[bin] / 255 : 0.35 + 0.3 * Math.sin(sec * 3 + i * 0.45) * Math.sin(sec * 1.3 + i * 0.11);
      const h = Math.max(0, val) * maxH, nSeg = Math.floor(h / (seg + gap));
      peaks[i] = Math.max(h, peaks[i] - maxH * 0.012);
      const x = i * bw + bw * 0.16, w = bw * 0.68;
      for(let k = 0; k < nSeg; k++){
        const t = k * (seg + gap) / maxH;
        g.fillStyle = css(mixRgb(pal.crystal, pal.accent, t), (0.22 + 0.25 * t) * wt);
        g.fillRect(x, gy - (k + 1) * (seg + gap), w, seg);
      }
      g.fillStyle = css(pal.sunA, 0.55 * wt); g.fillRect(x, gy - peaks[i] - seg * 0.6, w, 2.5 * S);
    }
  });

  /* ---------- Circuit: a skyline of board components ---------- */
  EXTRA.circuit.ground = function(g, v, wt){
    const { gy, world, pal, pulse, sec } = v;
    for(const [par, depth, unit, sc] of [[0.08, 0.65, 210, 1], [0.18, 0.95, 290, 1.4]]){
      const col = css(dc(pal, depth), wt), lit = css(mixRgb(dc(pal, depth), pal.crystal, 0.35), wt);
      rep(world, par, unit * S, (x, i) => {
        const kind = Math.floor(hash(i * 3.7 + depth) * 4), hs = hash(i + depth * 9);
        g.fillStyle = col; g.strokeStyle = col;
        if(kind === 0){   // chip with pins
          const w = (70 + hs * 50) * S * sc, h = (40 + hs * 30) * S * sc, y = gy - h - 8 * S * sc;
          g.fillRect(x, y, w, h);
          for(let k = 0; k < 7; k++) g.fillRect(x + 6 * S + k * (w - 12 * S) / 6 - 1.5 * S, y + h, 3 * S, 8 * S * sc);
          g.fillStyle = lit; g.fillRect(x + 6 * S, y + 6 * S, w * 0.35, 2 * S);
        } else if(kind === 1){   // capacitor
          const w = (26 + hs * 16) * S * sc, h = (60 + hs * 50) * S * sc, y = gy - h;
          g.fillRect(x, y, w, h); g.beginPath(); g.ellipse(x + w / 2, y, w / 2, w * 0.18, 0, 0, 7); g.fill();
          g.fillStyle = lit; g.fillRect(x + w * 0.62, y + 6 * S, w * 0.14, h - 12 * S);
        } else if(kind === 2){   // resistor on legs
          const w = (50 + hs * 20) * S * sc, h = 14 * S * sc, y = gy - 26 * S * sc;
          g.lineWidth = 2 * S; g.beginPath(); g.moveTo(x - 10 * S, gy); g.lineTo(x, y + h / 2); g.moveTo(x + w + 10 * S, gy); g.lineTo(x + w, y + h / 2); g.stroke();
          g.fillRect(x, y, w, h);
          for(let k = 0; k < 3; k++){ g.fillStyle = css([pal.crystal, pal.accent, pal.sunB][k], 0.8 * wt); g.fillRect(x + w * (0.25 + k * 0.18), y, 4 * S * sc, h); }
        } else {   // tall module with vents
          const w = (44 + hs * 30) * S * sc, h = (90 + hs * 60) * S * sc, y = gy - h;
          g.fillRect(x, y, w, h); g.fillStyle = lit; for(let k = 0; k < 5; k++) g.fillRect(x + 6 * S, y + 10 * S + k * 9 * S, w - 12 * S, 2 * S);
        }
        // status LED blinking on the beat
        const blink = hash(i * 5 + Math.floor(sec * 2 + hs * 4)) > 0.35 ? 1 : 0.2;
        g.save(); g.globalCompositeOperation = "lighter"; g.fillStyle = css(pal.crystal, (0.45 + 0.5 * pulse) * blink * wt);
        g.beginPath(); g.arc(x + 8 * S, gy - 14 * S * sc, 2.6 * S * (1 + 0.5 * pulse), 0, 7); g.fill(); g.restore();
      });
    }
  };

  /* ---------- Asteroids: rocky ground (craters via terrain) and little domed outposts ---------- */
  EXTRA.asteroids.ground = function(g, v, wt){
    const { gy, world, pal, sec } = v;
    hills(g, v, 0.03, 0.45, 80, 0.88, 1.3, wt, 0.0014);
    hills(g, v, 0.07, 0.68, 60, 0.92, 2.2, wt, 0.0019);
    hills(g, v, 0.16, 0.95, 30, 0.99, 4.4, wt, 0.003);   // outposts stand in front of the nearest hill
    rep(world, 0.22, 900 * S, (x, i) => {
      if(hash(i * 2.3) < 0.35) return;
      const cx = x + 380 * S, r = (34 + hash(i) * 20) * S, y = gy - 1 * S;
      g.fillStyle = css(dc(pal, 0.85), wt); g.beginPath(); g.arc(cx, y, r, Math.PI, 0); g.fill();
      g.strokeStyle = css(mixRgb(dc(pal, 0.85), pal.sunA, 0.4), 0.7 * wt); g.lineWidth = 1.2 * S; g.beginPath(); g.arc(cx, y, r * 0.72, Math.PI * 1.1, Math.PI * 1.6); g.stroke();
      g.strokeStyle = css(dc(pal, 0.85), wt); g.lineWidth = 2 * S; g.beginPath(); g.moveTo(cx + r * 0.5, y - r * 0.8); g.lineTo(cx + r * 0.7, y - r * 1.7); g.stroke();
      const on = Math.sin(sec * 3 + i) > 0.2;
      if(on){ g.save(); g.globalCompositeOperation = "lighter"; g.fillStyle = css(pal.sunB, 0.9 * wt); g.beginPath(); g.arc(cx + r * 0.7, y - r * 1.7, 3 * S, 0, 7); g.fill(); g.restore(); }
    });
  };
})();
