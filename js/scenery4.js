"use strict";
/* 25 more worlds, added to the same EXTRA registry as scenery3.js
   (passes: sky = behind the ridges, ground = after the ridges, fx = on top; mount hides default ridges). */

function puffCloud(g, x, y, s, col, a){
  g.fillStyle = css(col, a);
  for(let k = 0; k < 5; k++){ g.beginPath(); g.ellipse(x + (k - 2) * 30 * s, y - Math.sin(k * 1.3) * 9 * s, 40 * s, 20 * s, 0, 0, 7); g.fill(); }
}
function gearPath(g, x, y, r, teeth, rot){
  g.beginPath();
  for(let i = 0; i < teeth * 2; i++){
    const a0 = rot + i * Math.PI / teeth, rr = i % 2 ? r * 0.82 : r;
    g.lineTo(x + Math.cos(a0) * rr, y + Math.sin(a0) * rr); g.lineTo(x + Math.cos(a0 + Math.PI / teeth * 0.9) * rr, y + Math.sin(a0 + Math.PI / teeth * 0.9) * rr);
  }
  g.closePath();
}

Object.assign(EXTRA, {
  /* ---------- Temple ---------- */
  temple: { mount: 0.4,
    ground(g, v, wt){
      const { gy, world, pal, sec } = v;
      rep(world, 0.05, 1100 * S, (x, i) => {
        const cx = x + 500 * S, base = gy * 0.95, steps = 6, w0 = 300 * S, sh = 26 * S;
        g.fillStyle = css(dc(pal, 0.6), wt);
        for(let k = 0; k < steps; k++){ const w = w0 * (1 - k / (steps + 1)); g.fillRect(cx - w / 2, base - (k + 1) * sh, w, sh + 1); }
        g.fillRect(cx - 26 * S, base - steps * sh - 34 * S, 52 * S, 34 * S);
        g.fillStyle = css(pal.sunB, 0.55 * wt); g.fillRect(cx - 7 * S, base - steps * sh - 24 * S, 14 * S, 20 * S);
        g.fillStyle = css(mixRgb(dc(pal, 0.6), pal.sunA, 0.12), wt); g.fillRect(cx - 9 * S, base - steps * sh, 18 * S, steps * sh);
      });
      g.fillStyle = css(dc(pal, 0.95), wt);
      rep(world, 0.25, 120 * S, (x, i) => { for(let k = 0; k < 4; k++){ g.beginPath(); g.arc(x + (hash(i * 3 + k) - 0.5) * 90 * S, gy - (10 + hash(i + k) * 40) * S, (24 + hash(i * 7 + k) * 22) * S, 0, 7); g.fill(); } });
      const mg = g.createLinearGradient(0, gy * 0.6, 0, gy); mg.addColorStop(0, css(pal.haze, 0)); mg.addColorStop(1, css(pal.haze, 0.3 * wt));
      g.fillStyle = mg; g.fillRect(0, gy * 0.6 + Math.sin(sec * 0.3) * 6 * S, W, gy * 0.4);
    }
  },

  /* ---------- Harbor ---------- */
  harbor: { mount: 0.85,
    ground(g, v, wt){
      const { gy, world, pal, sec } = v;
      seaBand(g, v, wt, gy * 0.88);
      const col = css(dc(pal, 0.85), wt);
      rep(world, 0.1, 420 * S, (x, i) => {
        const b = gy * 0.88, h = 150 * S;
        g.strokeStyle = col; g.lineWidth = 4 * S; g.beginPath();
        g.moveTo(x, b); g.lineTo(x + 10 * S, b - h); g.moveTo(x + 50 * S, b); g.lineTo(x + 40 * S, b - h);
        g.moveTo(x - 40 * S, b - h); g.lineTo(x + 150 * S, b - h); g.moveTo(x + 25 * S, b - h); g.lineTo(x + 25 * S, b - h - 30 * S); g.lineTo(x + 150 * S, b - h); g.stroke();
        g.lineWidth = 1 * S; g.beginPath(); const cx = x + 90 * S + Math.sin(sec * 0.6 + i) * 20 * S; g.moveTo(cx, b - h); g.lineTo(cx, b - h * 0.45); g.stroke();
        const cc = [[200, 80, 60], [60, 120, 180], [220, 170, 60], [80, 160, 110]];
        for(let r = 0; r < 3; r++) for(let c = 0; c < 4; c++){ if(hash(i * 11 + r * 4 + c) < 0.3) continue; g.fillStyle = css(mixRgb(cc[mod(r + c + i, 4)], dc(pal, 0.85), 0.55), wt); g.fillRect(x + 160 * S + c * 34 * S, b - (r + 1) * 16 * S, 32 * S, 15 * S); }
      });
      rep(world, 0.04, 900 * S, (x, i) => {
        const b = gy * 0.885, L = 360 * S;
        g.fillStyle = css(dc(pal, 0.6), wt); g.beginPath(); g.moveTo(x, b - 26 * S); g.lineTo(x + L, b - 26 * S); g.lineTo(x + L - 30 * S, b); g.lineTo(x + 20 * S, b); g.closePath(); g.fill();
        g.fillRect(x + L * 0.72, b - 60 * S, 60 * S, 34 * S);
        g.fillStyle = css(pal.sunA, 0.7 * wt); for(let k = 0; k < 5; k++) g.fillRect(x + L * 0.72 + 6 * S + k * 11 * S, b - 52 * S, 5 * S, 4 * S);
      });
      if(Math.sin(sec * 3) > 0.4){ g.fillStyle = `rgba(255,80,80,${wt})`; rep(world, 0.3, 500 * S, x => { g.beginPath(); g.arc(x, gy - 6 * S, 3 * S, 0, 7); g.fill(); }); }
    }
  },

  /* ---------- Rooftops ---------- */
  rooftops: { mount: 0.95,
    ground(g, v, wt){
      const { gy, world, pal, sec } = v;
      g.fillStyle = css(dc(pal, 0.5), wt);
      rep(world, 0.05, 40 * S, (x, i) => { const h = gy * (0.2 + hash(i * 1.1) * 0.35); g.fillRect(x, gy - h, 38 * S, h); });
      g.fillStyle = css(pal.sunB, 0.25 * wt);
      rep(world, 0.05, 40 * S, (x, i) => { const h = gy * (0.2 + hash(i * 1.1) * 0.35); for(let k = 0; k < 6; k++) if(hash(i * 9 + k) > 0.7) g.fillRect(x + 6 * S + (k % 3) * 10 * S, gy - h + 10 * S + Math.floor(k / 3) * 14 * S, 4 * S, 6 * S); });
      const col = css(dc(pal, 1), wt);
      rep(world, 0.32, 260 * S, (x, i) => {
        const h = gy * (0.06 + hash(i * 2.3) * 0.1), w = 240 * S;
        g.fillStyle = col; g.fillRect(x, gy - h, w, h);
        if(hash(i + 1) > 0.4){ const tx = x + 40 * S, ty = gy - h; g.fillRect(tx, ty - 46 * S, 3 * S, 46 * S); g.fillRect(tx + 30 * S, ty - 46 * S, 3 * S, 46 * S); g.beginPath(); g.roundRect(tx - 6 * S, ty - 86 * S, 46 * S, 44 * S, 6 * S); g.fill(); g.beginPath(); g.moveTo(tx - 8 * S, ty - 86 * S); g.lineTo(tx + 17 * S, ty - 100 * S); g.lineTo(tx + 42 * S, ty - 86 * S); g.fill(); }
        for(let k = 0; k < 3; k++) g.fillRect(x + 110 * S + k * 34 * S, gy - h - 14 * S, 26 * S, 14 * S);
        const ax = x + w - 30 * S; g.fillRect(ax, gy - h - 70 * S, 2 * S, 70 * S);
        if(Math.sin(sec * 2 + i) > 0.3){ g.fillStyle = `rgba(255,60,80,${wt})`; g.beginPath(); g.arc(ax + 1 * S, gy - h - 72 * S, 3 * S, 0, 7); g.fill(); }
      });
    }
  },

  /* ---------- Hamlet ---------- */
  hamlet: { mount: 0.2,
    ground(g, v, wt){
      const { gy, world, pal, sec } = v;
      for(const [par, depth, unit, sc] of [[0.1, 0.65, 150, 0.7], [0.22, 1, 210, 1]]){
        const col = css(dc(pal, depth), wt);
        rep(world, par, unit * S, (x, i) => {
          if(hash(i * 1.7 + depth) < 0.25) return;
          const w = (60 + hash(i) * 40) * S * sc, h = (40 + hash(i + 1) * 20) * S * sc, rh = h * 0.7, y = gy - h;
          g.fillStyle = col; g.fillRect(x, y, w, h);
          g.beginPath(); g.moveTo(x - 6 * S * sc, y); g.lineTo(x + w / 2, y - rh); g.lineTo(x + w + 6 * S * sc, y); g.closePath(); g.fill();
          g.fillStyle = css([240, 246, 255], 0.8 * wt); g.beginPath(); g.moveTo(x - 6 * S * sc, y); g.lineTo(x + w / 2, y - rh); g.lineTo(x + w + 6 * S * sc, y); g.lineTo(x + w / 2, y - rh + 7 * S * sc); g.closePath(); g.fill();
          g.fillStyle = col; const chx = x + w * 0.7; g.fillRect(chx, y - rh * 0.8, 9 * S * sc, rh * 0.6);
          g.fillStyle = css(pal.sunB === undefined ? [255, 200, 120] : [255, 205, 130], 0.85 * wt);
          for(let k = 0; k < 2; k++) if(hash(i * 5 + k) > 0.3) g.fillRect(x + w * (0.2 + k * 0.45), y + h * 0.35, 10 * S * sc, 10 * S * sc);
          for(let j = 0; j < 5; j++){ const a = mod(sec * 0.2 + j / 5 + hash(i), 1); g.fillStyle = `rgba(200,210,230,${0.3 * (1 - a) * wt})`; g.beginPath(); g.arc(chx + 4 * S + a * 30 * S, y - rh * 0.8 - a * 60 * S, (4 + a * 14) * S * sc, 0, 7); g.fill(); }
        });
      }
    },
    fx(g, v, wt){ drawSnow(g, v, wt); }
  },

  /* ---------- Polder ---------- */
  polder: { mount: 0.75,
    ground(g, v, wt){
      const { gy, world, pal, sec, inten } = v;
      const tul = [[230, 70, 90], [250, 190, 60], [240, 120, 160], [170, 90, 220], [250, 250, 250]];
      for(let r = 0; r < 6; r++){
        const y0 = gy * (0.88 + r * 0.02), hh = gy * 0.02;
        g.fillStyle = css(mixRgb(tul[r % 5], pal.haze, 0.55 - r * 0.07), wt); g.fillRect(0, y0, W, hh * 0.6);
        g.fillStyle = css(mixRgb([60, 110, 60], pal.haze, 0.5 - r * 0.07), wt); g.fillRect(0, y0 + hh * 0.6, W, hh * 0.4);
      }
      const col = dc(pal, 0.75);
      rep(world, 0.07, 380 * S, (x, i) => {
        if(hash(i * 2.1) < 0.3) return;
        const b = gy * 0.88, h = 110 * S, top = b - h;
        g.fillStyle = css(col, wt); g.beginPath(); g.moveTo(x - 20 * S, b); g.lineTo(x - 12 * S, top); g.lineTo(x + 12 * S, top); g.lineTo(x + 20 * S, b); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(x - 16 * S, top); g.lineTo(x, top - 18 * S); g.lineTo(x + 16 * S, top); g.fill();
        const a0 = sec * (0.8 + inten) + i, L = 70 * S;
        g.strokeStyle = css(col, wt); g.lineWidth = 3 * S;
        for(let k = 0; k < 4; k++){
          const a = a0 + k * Math.PI / 2, ex = x + Math.cos(a) * L, ey = top - 6 * S + Math.sin(a) * L;
          g.beginPath(); g.moveTo(x, top - 6 * S); g.lineTo(ex, ey); g.stroke();
          g.fillStyle = css(mixRgb(col, pal.sunA, 0.25), 0.8 * wt); g.save(); g.translate(x, top - 6 * S); g.rotate(a); g.fillRect(L * 0.3, 0, L * 0.7, 10 * S); g.restore();
        }
      });
    }
  },

  /* ---------- Balloons ---------- */
  balloons: { mount: 0.4,
    sky(g, v, wt){
      const { gy, sec, pal, pulse } = v;
      const cols = [[240, 90, 80], [250, 200, 70], [90, 170, 230], [160, 110, 220], [80, 200, 150]];
      for(let i = 0; i < 7; i++){
        const sc = 0.5 + hash(i + 2) * 0.8, r = 34 * S * sc;
        const x = mod(hash(i) * W * 1.4 - sec * (8 + hash(i + 1) * 10) * S, W + 200 * S) - 100 * S, y = gy * (0.15 + hash(i + 3) * 0.45) + Math.sin(sec * 0.6 + i) * 10 * S;
        const c = mixRgb(cols[mod(i, 5)], pal.haze, 0.35 * (1 - sc));
        g.fillStyle = css(c, wt); g.beginPath(); g.ellipse(x, y, r, r * 1.15, 0, 0, 7); g.fill();
        g.fillStyle = css(mixRgb(c, [255, 255, 255], 0.35), wt);
        for(let k = -1; k <= 1; k += 2){ g.beginPath(); g.ellipse(x + k * r * 0.45, y, r * 0.18, r * 1.1, 0, 0, 7); g.fill(); }
        g.strokeStyle = css(dc(pal, 0.9), wt); g.lineWidth = 1 * S; g.beginPath(); g.moveTo(x - r * 0.5, y + r * 0.9); g.lineTo(x - r * 0.2, y + r * 1.6); g.moveTo(x + r * 0.5, y + r * 0.9); g.lineTo(x + r * 0.2, y + r * 1.6); g.stroke();
        g.fillStyle = css(dc(pal, 0.9), wt); g.fillRect(x - r * 0.22, y + r * 1.6, r * 0.44, r * 0.3);
        if(pulse > 0.6 && hash(i + v.beatIdx) > 0.6){ g.fillStyle = css([255, 200, 90], pulse * wt); g.beginPath(); g.ellipse(x, y + r * 1.45, 3 * S, 6 * S * pulse, 0, 0, 7); g.fill(); }
      }
    }
  },

  /* ---------- Canyon ---------- */
  canyon: { mount: 0.95,
    ground(g, v, wt){
      const { gy, world, pal } = v;
      for(const [par, depth, unit, hMin, hMax] of [[0.03, 0.4, 260, 0.2, 0.42], [0.08, 0.65, 320, 0.15, 0.32], [0.16, 0.9, 400, 0.1, 0.22]]){
        rep(world, par, unit * S, (x, i) => {
          if(hash(i * 1.3 + depth) < 0.25) return;
          const h = gy * (hMin + hash(i * 2.9 + depth) * (hMax - hMin)), w = unit * S * (0.5 + hash(i + 5) * 0.4), b = gy * 0.98, top = b - h;
          g.fillStyle = css(dc(pal, depth), wt); g.beginPath();
          g.moveTo(x - w * 0.2, b); g.lineTo(x, top + h * 0.15); g.lineTo(x + w * 0.05, top); g.lineTo(x + w * 0.95, top); g.lineTo(x + w, top + h * 0.15); g.lineTo(x + w * 1.2, b); g.closePath(); g.fill();
          g.strokeStyle = css(mixRgb(dc(pal, depth), pal.sunA, 0.18), 0.7 * wt); g.lineWidth = 1.5 * S;
          for(let k = 1; k < 5; k++){ const y = top + h * k / 5; g.beginPath(); g.moveTo(x - w * 0.2 * k / 5, y); g.lineTo(x + w + w * 0.2 * k / 5, y); g.stroke(); }
        });
      }
    }
  },

  /* ---------- Bayou ---------- */
  bayou: { mount: 0.85,
    ground(g, v, wt){
      const { gy, world, pal, sec } = v;
      seaBand(g, v, wt, gy * 0.86);
      for(const [par, depth, unit, sc] of [[0.08, 0.6, 180, 0.7], [0.2, 0.95, 240, 1]]){
        const col = css(dc(pal, depth), wt);
        rep(world, par, unit * S, (x, i) => {
          if(hash(i * 2.3 + depth) < 0.3) return;
          const h = (110 + hash(i) * 60) * S * sc, b = gy * 0.87, tw = 8 * S * sc;
          g.fillStyle = col; g.beginPath(); g.moveTo(x - tw * 2.2, b); g.quadraticCurveTo(x - tw, b - h * 0.2, x - tw * 0.6, b - h); g.lineTo(x + tw * 0.6, b - h); g.quadraticCurveTo(x + tw, b - h * 0.2, x + tw * 2.2, b); g.closePath(); g.fill();
          for(let k = 0; k < 3; k++){ g.beginPath(); g.ellipse(x + (k - 1) * 34 * S * sc, b - h - k % 2 * 10 * S, 40 * S * sc, 10 * S * sc, 0, 0, 7); g.fill(); }
          g.strokeStyle = css(mixRgb(dc(pal, depth), pal.sunA, 0.15), 0.8 * wt); g.lineWidth = 1.5 * S;
          for(let k = 0; k < 6; k++){ const mx = x + (hash(i * 7 + k) - 0.5) * 90 * S * sc, len = (20 + hash(i + k) * 40) * S * sc, sw = Math.sin(sec + k) * 3 * S; g.beginPath(); g.moveTo(mx, b - h + 6 * S); g.quadraticCurveTo(mx + sw, b - h + len * 0.5, mx + sw * 1.5, b - h + len); g.stroke(); }
        });
      }
    },
    fx(g, v, wt){ drawFireflies(g, v, wt); }
  },

  /* ---------- Lagoon ---------- */
  lagoon: { mount: 1,
    sky(g, v, wt){
      const { gy, sec, pal, world } = v;
      g.strokeStyle = css(pal.sunA, 0.12 * wt); g.lineWidth = 2 * S;
      for(let j = 0; j < 10; j++){ const y0 = gy * (0.04 + j * 0.03); g.beginPath(); for(let x = 0; x <= W + 20; x += 20){ const y = y0 + Math.sin(x * 0.02 + sec * 1.4 + j) * 4 * S; x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
      g.globalCompositeOperation = "lighter";
      for(let i = 0; i < 5; i++){ const x = W * (0.1 + i * 0.2) + Math.sin(sec * 0.4 + i) * 30 * S, gr = g.createLinearGradient(0, 0, 0, gy); gr.addColorStop(0, css(pal.sunA, 0.18 * wt)); gr.addColorStop(1, css(pal.sunA, 0)); g.fillStyle = gr; g.beginPath(); g.moveTo(x - 20 * S, 0); g.lineTo(x + 20 * S, 0); g.lineTo(x + 80 * S, gy); g.lineTo(x + 10 * S, gy); g.closePath(); g.fill(); }
      g.globalCompositeOperation = "source-over";
      hills(g, v, 0.1, 0.4, 18, 0.97, 2.2, wt, 0.002);
      for(let s2 = 0; s2 < 3; s2++){
        const cx = mod(W * (0.3 + s2 * 0.35) - sec * (30 + s2 * 12) * S - world * 0.05, W + 300 * S) - 150 * S, cy = gy * (0.35 + s2 * 0.15);
        g.fillStyle = css(s2 === 1 ? pal.crystal : pal.sunA, 0.75 * wt);
        for(let k = 0; k < 14; k++){
          const fx = cx + (hash(s2 * 40 + k) - 0.5) * 120 * S + Math.sin(sec * 2 + k) * 6 * S, fy = cy + (hash(s2 * 40 + k + 9) - 0.5) * 50 * S + Math.cos(sec * 2.3 + k) * 4 * S;
          g.beginPath(); g.moveTo(fx - 7 * S, fy); g.lineTo(fx + 3 * S, fy - 3 * S); g.lineTo(fx + 3 * S, fy + 3 * S); g.closePath(); g.fill();
          g.beginPath(); g.moveTo(fx + 3 * S, fy); g.lineTo(fx + 7 * S, fy - 3 * S); g.lineTo(fx + 7 * S, fy + 3 * S); g.closePath(); g.fill();
        }
      }
    },
    fx(g, v, wt){ drawBubbles(g, v, wt); }
  },

  /* ---------- Asteroids ---------- */
  asteroids: { mount: 1,
    sky(g, v, wt){
      const { gy, sec, pal, world } = v;
      for(let i = 0; i < 16; i++){
        const depth = 0.3 + hash(i + 4) * 0.7, r = (8 + hash(i) * 40) * S * depth;
        const x = mod(hash(i + 1) * W * 1.5 - world * 0.06 * depth - sec * 6 * S, W + 200 * S) - 100 * S, y = gy * (0.1 + hash(i + 2) * 0.85);
        g.save(); g.translate(x, y); g.rotate(sec * (hash(i + 3) - 0.5) * 0.6);
        g.fillStyle = css(mixRgb(pal.haze, [70, 60, 70], depth), wt); g.beginPath();
        for(let k = 0; k < 9; k++){ const a = k / 9 * Math.PI * 2, rr = r * (0.75 + hash(i * 9 + k) * 0.35); k ? g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        g.closePath(); g.fill();
        g.fillStyle = css(pal.sunB, 0.25 * wt); g.beginPath(); g.arc(r * 0.25, -r * 0.25, r * 0.45, 0, 7); g.fill();
        g.fillStyle = css([0, 0, 0], 0.25 * wt); g.beginPath(); g.arc(-r * 0.2, r * 0.1, r * 0.18, 0, 7); g.fill();
        g.restore();
      }
    }
  },

  /* ---------- Red Planet ---------- */
  redplanet: { mount: 0.9,
    sky(g, v, wt){
      const { gy, pal, sec } = v;
      for(const [fx, fy, r] of [[0.62, 0.18, 10], [0.85, 0.3, 6]]){ g.fillStyle = css([210, 200, 190], 0.85 * wt); g.beginPath(); g.arc(W * fx + Math.sin(sec * 0.02) * 10 * S, gy * fy, r * S, 0, 7); g.fill(); }
    },
    ground(g, v, wt){
      const { gy, sec, pal } = v;
      hills(g, v, 0.03, 0.45, 70, 0.86, 1.4, wt, 0.0011);
      hills(g, v, 0.1, 0.7, 40, 0.93, 3.1, wt, 0.0018);
      hills(g, v, 0.22, 0.95, 18, 0.985, 5.2, wt, 0.003);
      for(let j = 0; j < 3; j++){ const x0 = mod(-sec * (40 + j * 20) * S + j * 400 * S, W * 2) - W * 0.5, dg = g.createLinearGradient(x0, 0, x0 + W * 0.8, 0); dg.addColorStop(0, css(pal.haze, 0)); dg.addColorStop(0.5, css(pal.haze, 0.22 * wt)); dg.addColorStop(1, css(pal.haze, 0)); g.fillStyle = dg; g.fillRect(x0, gy * (0.7 + j * 0.08), W * 0.8, gy * 0.12); }
    }
  },

  /* ---------- Rings ---------- */
  rings: { mount: 0.6,
    sky(g, v, wt){
      const { gy, pal } = v;
      const cx = W * 0.62, cy = gy * 0.62, R = Math.min(W, gy) * 0.26, tilt = -0.32;
      const ring = (front) => {
        g.save(); g.translate(cx, cy); g.rotate(tilt);
        for(const [k, a] of [[1.45, 0.55], [1.62, 0.35], [1.9, 0.25], [2.05, 0.15]]){
          g.strokeStyle = css(mixRgb(pal.sunA, pal.sunB, k - 1.4), a * wt); g.lineWidth = (k < 1.7 ? 7 : 4) * S;
          g.beginPath(); g.ellipse(0, 0, R * k, R * k * 0.22, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2); g.stroke();
        }
        g.restore();
      };
      ring(false);
      const pl = g.createRadialGradient(cx - R * 0.4, cy - R * 0.45, R * 0.1, cx, cy, R);
      pl.addColorStop(0, css(pal.sunA, wt)); pl.addColorStop(0.55, css(pal.sunB, wt)); pl.addColorStop(1, css(mixRgb(pal.sunB, pal.sky[0], 0.7), wt));
      g.fillStyle = pl; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
      g.save(); g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
      g.fillStyle = css(pal.sky[1], 0.16 * wt);
      for(let k = -3; k <= 3; k++){ g.save(); g.translate(cx, cy + k * R * 0.24); g.rotate(tilt * 0.6); g.fillRect(-R * 1.2, -R * 0.04, R * 2.4, R * 0.08); g.restore(); }
      g.restore();
      ring(true);
    }
  },

  /* ---------- Cathedral ---------- */
  cathedral: { mount: 0.5,
    ground(g, v, wt){
      const { gy, world, pal, pulse } = v;
      rep(world, 0.06, 900 * S, (x, i) => {
        const cx = x + 400 * S, b = gy * 0.97, col = css(dc(pal, 0.8), wt);
        g.fillStyle = col; g.fillRect(cx - 120 * S, b - 150 * S, 240 * S, 150 * S);
        g.beginPath(); g.moveTo(cx - 120 * S, b - 150 * S); g.lineTo(cx, b - 230 * S); g.lineTo(cx + 120 * S, b - 150 * S); g.fill();
        for(const s2 of [-1, 1]){ const tx = cx + s2 * 150 * S; g.fillRect(tx - 28 * S, b - 260 * S, 56 * S, 260 * S); g.beginPath(); g.moveTo(tx - 28 * S, b - 260 * S); g.lineTo(tx, b - 380 * S); g.lineTo(tx + 28 * S, b - 260 * S); g.fill(); for(const k of [-1, 1]){ g.beginPath(); g.moveTo(tx + k * 28 * S - 6 * S, b - 260 * S); g.lineTo(tx + k * 28 * S, b - 296 * S); g.lineTo(tx + k * 28 * S + 6 * S, b - 260 * S); g.fill(); } }
        const rx = cx, ry = b - 120 * S, rr = 32 * S;
        const gl = g.createRadialGradient(rx, ry, 0, rx, ry, rr * 3); gl.addColorStop(0, css(pal.crystal, (0.35 + 0.3 * pulse) * wt)); gl.addColorStop(1, css(pal.crystal, 0));
        g.fillStyle = gl; g.fillRect(rx - rr * 3, ry - rr * 3, rr * 6, rr * 6);
        g.fillStyle = css(mixRgb(pal.crystal, pal.sunB, 0.4), 0.85 * wt); g.beginPath(); g.arc(rx, ry, rr, 0, 7); g.fill();
        g.strokeStyle = col; g.lineWidth = 2 * S; for(let k = 0; k < 8; k++){ const a = k * Math.PI / 4; g.beginPath(); g.moveTo(rx, ry); g.lineTo(rx + Math.cos(a) * rr, ry + Math.sin(a) * rr); g.stroke(); }
        g.fillStyle = css(pal.sunB, 0.5 * wt); for(const s2 of [-1, 1]) for(let k = 0; k < 3; k++){ g.beginPath(); g.roundRect(cx + s2 * 150 * S - 8 * S, b - 220 * S + k * 60 * S, 16 * S, 36 * S, [8 * S, 8 * S, 0, 0]); g.fill(); }
      });
    }
  },

  /* ---------- Lanterns ---------- */
  lanterns: { mount: 0.3,
    fx(g, v, wt){
      const { gy, sec, pal } = v;
      g.globalCompositeOperation = "lighter";
      for(let i = 0; i < 34; i++){
        const depth = 0.4 + hash(i + 7) * 0.6, s2 = depth * S;
        const x = mod(hash(i) * W * 1.2 + Math.sin(sec * 0.5 + i) * 20 * S - sec * 6 * S, W + 60) - 30, y = gy - mod(hash(i + 3) * gy + sec * (10 + hash(i + 5) * 14) * S, gy * 1.1);
        const gl = g.createRadialGradient(x, y, 0, x, y, 30 * s2); gl.addColorStop(0, css(pal.sunB, 0.5 * wt * depth)); gl.addColorStop(1, css(pal.sunB, 0));
        g.fillStyle = gl; g.fillRect(x - 30 * s2, y - 30 * s2, 60 * s2, 60 * s2);
        g.fillStyle = css(mixRgb(pal.sunB, pal.sunA, 0.4), 0.9 * wt * depth); g.beginPath(); g.roundRect(x - 7 * s2, y - 10 * s2, 14 * s2, 18 * s2, 4 * s2); g.fill();
      }
      g.globalCompositeOperation = "source-over";
    }
  },

  /* ---------- Twister ---------- */
  twister: { mount: 0.3,
    sky(g, v, wt){
      const { gy, sec, pal, world } = v;
      const cg = g.createLinearGradient(0, 0, 0, gy * 0.35); cg.addColorStop(0, css(dc(pal, 0.9), wt)); cg.addColorStop(1, css(dc(pal, 0.9), 0));
      g.fillStyle = cg; g.fillRect(0, 0, W, gy * 0.35);
      const cx = mod(W * 0.7 - world * 0.03, W + 400 * S) - 200 * S, b = gy * 0.9, top = gy * 0.15;
      g.fillStyle = css(pal.haze, 0.35 * wt); g.beginPath(); g.moveTo(cx - 14 * S, b);
      for(let k = 0; k <= 12; k++){ const p = k / 12; g.lineTo(cx + Math.sin(sec * 1.5 + p * 4) * 30 * S * p - lerp(14, 140, p * p) * S, lerp(b, top, p)); }
      for(let k = 12; k >= 0; k--){ const p = k / 12; g.lineTo(cx + Math.sin(sec * 1.5 + p * 4) * 30 * S * p + lerp(14, 140, p * p) * S, lerp(b, top, p)); }
      g.closePath(); g.fill();
      for(let k = 0; k < 26; k++){
        const p = k / 25, y = lerp(b, top, p), w = lerp(14, 140, p * p) * S, sway = Math.sin(sec * 1.5 + p * 4) * 30 * S * p;
        g.strokeStyle = css(mixRgb(pal.haze, pal.sunA, 0.25 + p * 0.3), 0.6 * wt); g.lineWidth = 5 * S;
        g.beginPath(); g.ellipse(cx + sway, y, w, w * 0.18, 0, sec * 6 + k, sec * 6 + k + 4.5); g.stroke();
      }
      g.fillStyle = css(dc(pal, 1), 0.8 * wt);
      for(let i = 0; i < 16; i++){ const a = sec * 4 + i, p = hash(i), y = lerp(b, top, p * 0.8), r = lerp(20, 120, p * p) * S; g.fillRect(cx + Math.cos(a) * r + Math.sin(sec * 1.5 + p * 4) * 30 * S * p, y + Math.sin(a) * r * 0.18, 3 * S, 3 * S); }
    },
    fx(g, v, wt){ drawRain(g, v, wt * 0.6); }
  },

  /* ---------- Meadow ---------- */
  meadow: { mount: 0.5,
    sky(g, v, wt){
      const { gy, sec, world, pal } = v;
      for(let i = 0; i < 6; i++){ const x = mod(i * 300 * S - world * 0.02 - sec * 5 * S, W + 300 * S) - 150 * S; puffCloud(g, x, gy * (0.15 + hash(i) * 0.25), S * (0.8 + hash(i + 3) * 0.7), [255, 255, 255], 0.75 * wt); }
    },
    ground(g, v, wt){
      const { gy, world, pal, sec } = v;
      hills(g, v, 0.05, 0.55, 50, 0.88, 0.7, wt, 0.0012);
      hills(g, v, 0.14, 0.8, 30, 0.95, 2.6, wt, 0.0017);
      const fl = [[255, 120, 160], [255, 220, 90], [255, 255, 255], [190, 130, 255]];
      rep(world, 0.3, 18 * S, (x, i) => { if(hash(i * 1.7) < 0.4) return; g.fillStyle = css(fl[mod(i, 4)], 0.9 * wt); g.beginPath(); g.arc(x, gy - (3 + hash(i) * 10) * S, 2.5 * S, 0, 7); g.fill(); });
      for(let i = 0; i < 6; i++){
        const x = mod(hash(i) * W + sec * 30 * S + Math.sin(sec + i) * 40 * S, W), y = gy * (0.55 + hash(i + 2) * 0.3) + Math.sin(sec * 2 + i) * 14 * S, f = Math.abs(Math.sin(sec * 14 + i));
        g.fillStyle = css(fl[mod(i, 4)], 0.95 * wt);
        for(const k of [-1, 1]){ g.beginPath(); g.ellipse(x + k * 4 * S * f, y, 4 * S * f + 1, 6 * S, k * 0.4, 0, 7); g.fill(); }
      }
    }
  },

  /* ---------- Summit ---------- */
  summit: { mount: 1,
    ground(g, v, wt){
      const { gy, world, pal, sec } = v;
      for(const [par, depth, unit, hMin, hMax] of [[0.02, 0.4, 300, 0.4, 0.6], [0.06, 0.65, 360, 0.3, 0.48], [0.12, 0.88, 440, 0.2, 0.34]]){
        rep(world, par, unit * S, (x, i) => {
          const h = gy * (hMin + hash(i * 2.3 + depth) * (hMax - hMin)), w = unit * S * 0.8, b = gy * 0.95, pk = x + w * (0.4 + hash(i) * 0.2);
          g.fillStyle = css(dc(pal, depth), wt); g.beginPath(); g.moveTo(x - w * 0.3, b); g.lineTo(pk, b - h); g.lineTo(x + w * 1.3, b); g.closePath(); g.fill();
          g.fillStyle = css(mixRgb(pal.sunA, dc(pal, depth), 0.15 + depth * 0.2), wt); g.beginPath();
          g.moveTo(pk, b - h); g.lineTo(pk + h * 0.28, b - h * 0.7); g.lineTo(pk + h * 0.12, b - h * 0.74); g.lineTo(pk, b - h * 0.66); g.lineTo(pk - h * 0.1, b - h * 0.72); g.lineTo(pk - h * 0.25, b - h * 0.68); g.closePath(); g.fill();
        });
      }
      for(let i = -1; i < 9; i++){ const x = mod(i * 220 * S - world * 0.15 - sec * 4 * S, W + 300 * S) - 150 * S; puffCloud(g, x, gy * 0.94, S * (1.3 + hash(i) * 0.6), mixRgb(pal.haze, pal.sunA, 0.5), 0.9 * wt); }
    }
  },

  /* ---------- Clockwork ---------- */
  clockwork: { mount: 0.6,
    sky(g, v, wt){
      const { gy, sec, pal, pulse } = v;
      const turn = sec * 0.35 + pulse * 0.05;
      const gears = [[0.2, 0.32, 120, 18, 1], [0.38, 0.5, 70, 11, -1.64], [0.72, 0.3, 150, 22, -0.82], [0.88, 0.55, 80, 12, 1.5], [0.55, 0.15, 55, 9, 2]];
      for(const [fx, fy, r, teeth, dir] of gears){
        const x = W * fx, y = gy * fy, R = r * S;
        g.fillStyle = css(mixRgb(dc(pal, 0.6), pal.sunB, 0.18), 0.9 * wt); gearPath(g, x, y, R, teeth, turn * dir); g.fill();
        g.fillStyle = css(pal.sky[1], wt); g.beginPath(); g.arc(x, y, R * 0.55, 0, 7); g.fill();
        g.strokeStyle = css(mixRgb(dc(pal, 0.6), pal.sunB, 0.3), wt); g.lineWidth = 5 * S;
        for(let k = 0; k < 5; k++){ const a = turn * dir + k * Math.PI * 2 / 5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * R * 0.55, y + Math.sin(a) * R * 0.55); g.stroke(); }
        g.fillStyle = css(pal.sunB, 0.8 * wt); g.beginPath(); g.arc(x, y, R * 0.1, 0, 7); g.fill();
      }
    }
  },

  /* ---------- Haunted ---------- */
  haunted: { mount: 0.4,
    ground(g, v, wt){
      const { gy, world, pal, sec } = v;
      const branch = (x, y, a, len, d) => { if(d === 0 || len < 4 * S) return; const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len; g.lineWidth = d * 1.6 * S; g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke(); branch(ex, ey, a - 0.5 + Math.sin(d * 3.1) * 0.2, len * 0.7, d - 1); branch(ex, ey, a + 0.45, len * 0.65, d - 1); };
      for(const [par, depth, unit] of [[0.1, 0.6, 260], [0.24, 0.95, 340]]){
        g.strokeStyle = css(dc(pal, depth), wt); g.lineCap = "round";
        rep(world, par, unit * S, (x, i) => { if(hash(i * 2.2 + depth) < 0.35) return; branch(x, gy, -Math.PI / 2 + (hash(i) - 0.5) * 0.3, (50 + hash(i + 1) * 40) * S * depth, 5); });
        g.lineCap = "butt";
      }
      for(let j = 0; j < 3; j++){ const y = gy * (0.78 + j * 0.07), fg = g.createLinearGradient(0, y - 20 * S, 0, y + 20 * S); fg.addColorStop(0, css(pal.haze, 0)); fg.addColorStop(0.5, css(pal.haze, 0.35 * wt)); fg.addColorStop(1, css(pal.haze, 0)); g.fillStyle = fg; g.fillRect(-20 + Math.sin(sec * 0.3 + j) * 20 * S, y - 20 * S, W + 40, 40 * S); }
    },
    fx(g, v, wt){
      const { gy, sec, pal } = v;
      g.strokeStyle = css(dc(pal, 1), 0.9 * wt); g.lineWidth = 2 * S;
      for(let i = 0; i < 7; i++){ const x = mod(hash(i) * W + sec * (50 + hash(i + 1) * 40) * S, W + 40) - 20, y = gy * (0.15 + hash(i + 2) * 0.3) + Math.sin(sec * 3 + i) * 10 * S, f = Math.sin(sec * 16 + i) * 5 * S; g.beginPath(); g.moveTo(x - 9 * S, y + f); g.quadraticCurveTo(x - 4 * S, y - 3 * S, x, y); g.quadraticCurveTo(x + 4 * S, y - 3 * S, x + 9 * S, y + f); g.stroke(); }
    }
  },

  /* ---------- Bridge ---------- */
  bridge: { mount: 0.7,
    ground(g, v, wt){
      const { gy, world, pal, sec } = v;
      seaBand(g, v, wt, gy * 0.86);
      const col = mixRgb(pal.crystal, dc(pal, 0.7), 0.45), deck = gy * 0.8, off = world * 0.05, span = 700 * S;
      const i0 = Math.floor(off / span) - 1;
      for(let i = i0; i < i0 + Math.ceil(W / span) + 3; i++){
        const tx = i * span - off, h = 190 * S;
        g.fillStyle = css(col, wt); g.fillRect(tx - 8 * S, deck - h, 16 * S, gy * 0.88 - deck + h);
        g.fillRect(tx - 12 * S, deck - h * 0.55, 24 * S, 6 * S); g.fillRect(tx - 12 * S, deck - h * 0.9, 24 * S, 6 * S);
        g.strokeStyle = css(col, wt); g.lineWidth = 2.5 * S; g.beginPath(); g.moveTo(tx, deck - h);
        g.quadraticCurveTo(tx + span / 2, deck + 20 * S, tx + span, deck - h); g.stroke();
        g.lineWidth = 1 * S; g.beginPath();
        for(let k = 1; k < 20; k++){ const p = k / 20, cx = tx + span * p, cy = (1 - p) * (1 - p) * (deck - h) + 2 * (1 - p) * p * (deck + 20 * S) + p * p * (deck - h); g.moveTo(cx, cy); g.lineTo(cx, deck); }
        g.stroke();
      }
      g.fillStyle = css(col, wt); g.fillRect(0, deck, W, 7 * S);
      g.globalCompositeOperation = "lighter";
      for(let i = 0; i < 18; i++){ const dir = i % 2 ? 1 : -1, x = mod(hash(i) * W + dir * sec * (90 + hash(i + 2) * 60) * S, W); g.fillStyle = dir > 0 ? `rgba(255,240,210,${0.9 * wt})` : `rgba(255,70,70,${0.9 * wt})`; g.fillRect(x, deck + 2 * S, 4 * S, 2 * S); }
      g.globalCompositeOperation = "source-over";
      const fg = g.createLinearGradient(0, gy * 0.7, 0, gy * 0.9); fg.addColorStop(0, css(pal.haze, 0)); fg.addColorStop(1, css(pal.haze, 0.4 * wt)); g.fillStyle = fg; g.fillRect(0, gy * 0.7, W, gy * 0.2);
    }
  },

  /* ---------- Arena (a crowd that moves with the music) ---------- */
  arena: { mount: 1,
    sky(g, v, wt){
      const { gy, sec, pal, pulse } = v;
      g.fillStyle = css(dc(pal, 1), wt); g.fillRect(0, gy * 0.06, W, 8 * S);
      g.globalCompositeOperation = "lighter";
      for(let i = 0; i < 7; i++){
        const ox = W * (0.08 + i * 0.14), ang = Math.PI / 2 + Math.sin(sec * (0.7 + i * 0.1) + i) * 0.5, len = gy * 1.1, wd = 0.09;
        const col = i % 2 ? pal.crystal : pal.accent, bm = g.createLinearGradient(ox, gy * 0.07, ox + Math.cos(ang) * len, gy * 0.07 + Math.sin(ang) * len);
        bm.addColorStop(0, css(col, (0.35 + 0.35 * pulse) * wt)); bm.addColorStop(1, css(col, 0));
        g.fillStyle = bm; g.beginPath(); g.moveTo(ox, gy * 0.07); g.lineTo(ox + Math.cos(ang - wd) * len, gy * 0.07 + Math.sin(ang - wd) * len); g.lineTo(ox + Math.cos(ang + wd) * len, gy * 0.07 + Math.sin(ang + wd) * len); g.closePath(); g.fill();
      }
      g.globalCompositeOperation = "source-over";
    },
    ground(g, v, wt){
      const { gy, pulse, sec, world, beatIdx } = v;
      g.fillStyle = css(v.pal.ridge, wt);
      rep(world, 0.15, 22 * S, (x, i) => {
        const bob = pulse * (5 + hash(i) * 6) * S, y = gy - 22 * S - hash(i * 1.3) * 10 * S - bob;
        g.beginPath(); g.arc(x, y, 8 * S, 0, 7); g.fill();
        g.fillRect(x - 11 * S, y + 6 * S, 22 * S, gy - y);
        if(hash(i * 3.1 + Math.floor(beatIdx / 4)) > 0.72){ g.lineWidth = 4 * S; g.strokeStyle = css(v.pal.ridge, wt); g.beginPath(); g.moveTo(x + 8 * S, y + 8 * S); g.lineTo(x + 14 * S, y - 16 * S - bob); g.stroke(); }
      });
    }
  },

  /* ---------- Disco ---------- */
  disco: { mount: 1,
    sky(g, v, wt){
      const { gy, sec, pal, pulse } = v;
      const bx = W * 0.5, by = gy * 0.2, r = 46 * S;
      g.strokeStyle = css(dc(pal, 1), wt); g.lineWidth = 2 * S; g.beginPath(); g.moveTo(bx, 0); g.lineTo(bx, by - r); g.stroke();
      g.globalCompositeOperation = "lighter";
      const cols = [pal.crystal, pal.line, pal.accent, [255, 255, 255]];
      for(let i = 0; i < 28; i++){
        const a = i * 2.399 + sec * 0.6, d = (0.25 + hash(i) * 0.75) * Math.max(W, gy), x = bx + Math.cos(a) * d, y = by + Math.sin(a) * d * 0.55;
        if(y < 0 || y > gy) continue;
        g.fillStyle = css(cols[i % 4], (0.18 + 0.3 * pulse) * wt); g.beginPath(); g.ellipse(x, y, 10 * S, 6 * S, a, 0, 7); g.fill();
      }
      g.globalCompositeOperation = "source-over";
      const bg2 = g.createRadialGradient(bx - r * 0.3, by - r * 0.3, 2, bx, by, r);
      bg2.addColorStop(0, css([255, 255, 255], wt)); bg2.addColorStop(1, css([110, 110, 130], wt));
      g.fillStyle = bg2; g.beginPath(); g.arc(bx, by, r, 0, 7); g.fill();
      g.save(); g.beginPath(); g.arc(bx, by, r, 0, 7); g.clip();
      g.strokeStyle = `rgba(40,40,60,${0.6 * wt})`; g.lineWidth = 1 * S;
      for(let k = -4; k <= 4; k++){ g.beginPath(); g.ellipse(bx, by, r, Math.abs(k) / 4 * r, 0, 0, 7); g.stroke(); }
      for(let k = 0; k < 8; k++){ const ph = (sec * 0.8 + k / 8) % 1, xx = bx + Math.cos(ph * Math.PI) * r; g.beginPath(); g.ellipse(bx, by, Math.abs(xx - bx), r, 0, 0, 7); g.stroke(); }
      g.restore();
      g.fillStyle = css([255, 255, 255], 0.8 * pulse * wt); g.beginPath(); g.arc(bx - r * 0.35, by - r * 0.3, 4 * S * (1 + pulse), 0, 7); g.fill();
    }
  },

  /* ---------- Spectrum (the song draws the mountains) ---------- */
  spectrum: { mount: 1,
    ground(g, v, wt){
      const { gy, pal, sec } = v;
      const live = typeof analyser !== "undefined" && analyser && freq;
      for(const [depth, scale, off] of [[0.5, 0.75, 0], [0.8, 0.5, 0.5]]){
        g.fillStyle = css(dc(pal, depth), wt); g.beginPath(); g.moveTo(-10, gy);
        const n = 64;
        for(let i = 0; i <= n; i++){
          const p = i / n, bin = Math.floor(Math.abs(p - 0.5) * 2 * 90) + 2;
          const val = live ? freq[bin] / 255 : 0.4 + 0.3 * Math.sin(sec * 2 + p * 9 + off * 7);
          g.lineTo(p * W, gy - val * val * gy * 0.45 * scale - 6 * S);
        }
        g.lineTo(W + 10, gy); g.closePath(); g.fill();
        g.strokeStyle = css(depth > 0.6 ? pal.accent : pal.crystal, 0.8 * wt); g.lineWidth = 2 * S; g.stroke();
      }
    }
  },

  /* ---------- Turntable ---------- */
  turntable: { mount: 0.5,
    sky(g, v, wt){
      const { gy, sec, pal, pulse } = v;
      const cx = W * 0.7, cy = gy * 0.4, R = Math.min(W, gy) * 0.3, rot = sec * 3.49;
      g.save(); g.globalAlpha = wt;
      g.fillStyle = "#0b0b0e"; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
      g.strokeStyle = "rgba(255,255,255,.06)"; g.lineWidth = 1;
      for(let k = 0.4; k < 1; k += 0.04){ g.beginPath(); g.arc(cx, cy, R * k, 0, 7); g.stroke(); }
      g.translate(cx, cy); g.rotate(rot);
      const sh = g.createLinearGradient(-R, -R, R, R); sh.addColorStop(0.3, "rgba(255,255,255,0)"); sh.addColorStop(0.5, "rgba(255,255,255,.12)"); sh.addColorStop(0.7, "rgba(255,255,255,0)");
      g.fillStyle = sh; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
      const lr = R * 0.33;
      if(Art.img){ g.save(); g.beginPath(); g.arc(0, 0, lr, 0, 7); g.clip(); const im = Art.img, s2 = Math.min(im.naturalWidth, im.naturalHeight); g.drawImage(im, (im.naturalWidth - s2) / 2, (im.naturalHeight - s2) / 2, s2, s2, -lr, -lr, lr * 2, lr * 2); g.restore(); }
      else { g.fillStyle = css(pal.sunB); g.beginPath(); g.arc(0, 0, lr, 0, 7); g.fill(); }
      g.fillStyle = "#111"; g.beginPath(); g.arc(0, 0, 4 * S, 0, 7); g.fill();
      g.restore();
      g.strokeStyle = css(mixRgb(dc(pal, 0.5), [220, 220, 230], 0.5), wt); g.lineWidth = 5 * S; g.lineCap = "round";
      const px = cx + R * 1.05, py = cy - R * 0.9, ang = 2.1 + pulse * 0.01;
      g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(ang) * R * 1.1, py + Math.sin(ang) * R * 1.1); g.stroke(); g.lineCap = "butt";
    }
  },

  /* ---------- Origami ---------- */
  origami: { mount: 1,
    ground(g, v, wt){
      const { gy, world, pal, sec } = v;
      for(const [par, depth, amp, base, seed] of [[0.03, 0.35, 90, 0.8, 1.1], [0.07, 0.55, 70, 0.86, 2.7], [0.13, 0.75, 50, 0.92, 4.4], [0.24, 0.95, 30, 0.98, 6.2]]){
        for(const sh of [6 * S, 0]){
          g.fillStyle = sh ? `rgba(0,0,0,${0.18 * wt})` : css(dc(pal, depth), wt);
          g.beginPath(); g.moveTo(-10, gy);
          for(let x = -10; x <= W + 40; x += 40){ const xx = x + world * par, y = gy * base - amp * S * (0.5 + 0.5 * Math.sin(xx * 0.003 + seed)) - (Math.floor(xx / 40) % 2 ? 6 * S : 0); g.lineTo(x, y + sh); }
          g.lineTo(W + 40, gy); g.closePath(); g.fill();
        }
      }
      for(let i = 0; i < 5; i++){
        const x = mod(hash(i) * W + sec * (30 + hash(i + 1) * 20) * S, W + 80) - 40, y = gy * (0.2 + hash(i + 2) * 0.35) + Math.sin(sec * 1.2 + i) * 12 * S, f = Math.sin(sec * 4 + i) * 6 * S, s2 = S * (0.8 + hash(i + 3) * 0.6);
        g.fillStyle = css(pal.sunA, 0.95 * wt); g.beginPath(); g.moveTo(x - 14 * s2, y); g.lineTo(x + 12 * s2, y - 2 * s2); g.lineTo(x, y + 5 * s2); g.closePath(); g.fill();
        g.fillStyle = css(pal.crystal, 0.9 * wt); g.beginPath(); g.moveTo(x - 2 * s2, y); g.lineTo(x + 4 * s2, y - 14 * s2 - f); g.lineTo(x + 6 * s2, y); g.closePath(); g.fill();
      }
    }
  },
});
