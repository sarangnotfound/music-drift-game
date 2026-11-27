"use strict";
/* 22 more worlds, plugged in through one registry.
   Each entry can draw in three passes:
     sky    – behind the mountain ridges (far features)
     ground – after the ridges (mid / near silhouettes)
     fx     – last, over everything in the scene (weather, particles)
   `mount` hides the default mountain ridges by that much (0..1).
   Same art rules as the rest: silhouettes coloured by depth (haze → ridge). */

const dc = (pal, d) => mixRgb(pal.haze, pal.ridge, d);
/** Repeat an item every `unit` px with parallax `par`; fn(x, i). */
function rep(world, par, unit, fn, pad = 1){
  const off = world * par, i0 = Math.floor(off / unit) - pad, n = Math.ceil(W / unit) + pad * 2;
  for(let i = i0; i <= i0 + n; i++) fn(i * unit - off, i);
}
/** Smooth rolling hills. */
function hills(g, v, par, depth, amp, base, seed, a, freq = 0.0016){
  const { gy, world, pal } = v, off = world * par, T = typeof Terrain !== "undefined" && Terrain.on() ? Terrain : null;
  const jk = T ? T.jagAmount(pal) * amp * S * 0.16 : 0;   // peaky for rocky / mountain worlds (js/terrain.js)
  const yAt = x => { const xx = x + off; return gy * base - amp * S * (0.5 + 0.5 * Math.sin(xx * freq + seed)) - amp * S * 0.3 * Math.sin(xx * freq * 2.7 + seed * 1.7) - (jk ? jk * T.jag(xx / 38 + seed * 3) : 0); };
  const col = dc(pal, depth);
  g.fillStyle = css(col, a); g.beginPath(); g.moveTo(-10, gy);
  for(let x = -10; x <= W + 16; x += 16) g.lineTo(x, yAt(x));
  g.lineTo(W + 16, gy); g.closePath(); g.fill();
  if(T) T.detail(g, v, yAt, depth, col, a, off, gy * base, amp * S * 1.3);
}
function seaBand(g, v, wt, top){
  const { gy, sec, pal } = v;
  const sg = g.createLinearGradient(0, top, 0, gy);
  sg.addColorStop(0, css(pal.haze, wt)); sg.addColorStop(1, css(mixRgb(pal.sky[1], pal.floor, 0.5), wt));
  g.fillStyle = sg; g.fillRect(0, top, W, gy - top);
  g.strokeStyle = css(pal.sunA, 0.14 * wt); g.lineWidth = 1;
  for(let j = 0; j < 4; j++){
    const y0 = top + (gy - top) * (0.15 + j * 0.22); g.beginPath();
    for(let x = 0; x <= W + 16; x += 16){ const y = y0 + Math.sin(x * 0.02 + sec * (1 + j * 0.3) + j) * 2 * S; x ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
  }
}
const beatAge = v => v.pulse > 0.001 ? -Math.log(v.pulse) / 8 : 9;   // seconds since the last beat

const EXTRA = {
  /* ---------------- Caldera ---------------- */
  volcano: { mount: 0.2,
    sky(g, v, wt){
      const { gy, world, pal, sec, pulse } = v;
      rep(world, 0.02, 1500 * S, (x, i) => {
        const cx = x + 700 * S, base = gy * 0.9, h = gy * 0.44, w = h * 1.4;
        g.fillStyle = css(dc(pal, 0.5), wt); g.beginPath();
        g.moveTo(cx - w, base); g.quadraticCurveTo(cx - w * 0.3, base - h * 0.6, cx - w * 0.12, base - h); g.lineTo(cx + w * 0.12, base - h); g.quadraticCurveTo(cx + w * 0.3, base - h * 0.6, cx + w, base); g.closePath(); g.fill();
        const gl = g.createRadialGradient(cx, base - h, 0, cx, base - h, h * 0.7);
        gl.addColorStop(0, css(pal.sunB, 0.7 * wt * (0.7 + 0.3 * pulse))); gl.addColorStop(1, css(pal.sunB, 0));
        g.fillStyle = gl; g.fillRect(cx - h * 0.7, base - h * 1.7, h * 1.4, h * 1.4);
        g.strokeStyle = css(pal.sunB, 0.85 * wt); g.lineWidth = 2 * S;
        for(let k = 0; k < 3; k++){
          let px = cx + (k - 1) * w * 0.07, py = base - h; g.beginPath(); g.moveTo(px, py);
          for(let s = 1; s <= 8; s++){ px += (hash(i * 9 + k * 3 + s) - 0.5) * w * 0.07 + (k - 1) * w * 0.035; py += h * 0.11; g.lineTo(px, py); }
          g.stroke();
        }
        for(let j = 0; j < 12; j++){
          const a = mod(sec * 0.12 + j / 12, 1), r = (18 + a * 90) * S;
          g.fillStyle = `rgba(28,14,12,${0.55 * (1 - a) * wt})`;
          g.beginPath(); g.arc(cx + Math.sin(j + sec * 0.3) * 18 * S + a * 140 * S, base - h - a * gy * 0.55, r, 0, 7); g.fill();
        }
      });
    },
    fx(g, v, wt){ drawEmbers(g, v, wt * 0.8); }
  },

  /* ---------------- Glacier ---------------- */
  glacier: { mount: 0.9,
    ground(g, v, wt){
      const { gy, world, pal } = v;
      seaBand(g, v, wt, gy * 0.9);
      for(const [par, depth, hMax, unit] of [[0.06, 0.5, 0.34, 46], [0.16, 0.85, 0.22, 38]]){
        const col = mixRgb(dc(pal, depth), pal.sunA, 0.18);
        g.fillStyle = css(col, wt); g.beginPath(); g.moveTo(-10, gy * 0.92);
        rep(world, par, unit * S, (x, i) => { g.lineTo(x, gy * 0.92 - gy * hMax * (0.25 + hash(i * 1.7 + depth) * 0.75)); g.lineTo(x + unit * S * 0.5, gy * 0.92 - gy * hMax * 0.2 * hash(i * 2.3 + depth)); });
        g.lineTo(W + 10, gy * 0.92); g.closePath(); g.fill();
        // lit facets
        g.fillStyle = css(pal.sunA, 0.12 * wt);
        rep(world, par, unit * S, (x, i) => { const top = gy * 0.92 - gy * hMax * (0.25 + hash(i * 1.7 + depth) * 0.75); g.beginPath(); g.moveTo(x, top); g.lineTo(x + unit * S * 0.5, gy * 0.92 - gy * hMax * 0.2 * hash(i * 2.3 + depth)); g.lineTo(x + unit * S * 0.15, gy * 0.92); g.closePath(); g.fill(); });
      }
      // icebergs
      g.fillStyle = css(mixRgb(pal.haze, pal.sunA, 0.5), wt);
      rep(world, 0.3, 260 * S, (x, i) => { if(hash(i * 3.1) < 0.5) return; const w = (30 + hash(i) * 50) * S, y = gy - 4 * S; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w * 0.3, y - w * 0.5); g.lineTo(x + w * 0.55, y - w * 0.35); g.lineTo(x + w, y); g.closePath(); g.fill(); });
    },
    fx(g, v, wt){ drawSnow(g, v, wt * 0.6); }
  },

  /* ---------------- Savanna ---------------- */
  savanna: { mount: 0.6,
    ground(g, v, wt){
      const { gy, world, pal, sec } = v;
      hills(g, v, 0.05, 0.55, 30, 0.93, 1.2, wt, 0.001);
      for(const [par, depth, sc, unit] of [[0.1, 0.75, 0.7, 320], [0.22, 1, 1, 420]]){
        g.fillStyle = css(dc(pal, depth), wt); g.strokeStyle = css(dc(pal, depth), wt);
        rep(world, par, unit * S, (x, i) => {
          if(hash(i * 1.9 + depth) < 0.35) return;
          const h = (70 + hash(i) * 40) * S * sc, cw = (80 + hash(i + 2) * 60) * S * sc, lean = (hash(i + 3) - 0.5) * 20 * S;
          g.lineWidth = 4 * S * sc; g.beginPath(); g.moveTo(x, gy); g.quadraticCurveTo(x + lean, gy - h * 0.6, x + lean * 1.4, gy - h); g.stroke();
          for(let k = 0; k < 3; k++){ g.beginPath(); g.ellipse(x + lean * 1.4 + (k - 1) * cw * 0.3, gy - h - k % 2 * 6 * S, cw * 0.38, 9 * S * sc, 0, 0, 7); g.fill(); }
        });
      }
      g.strokeStyle = css(dc(pal, 1), 0.7 * wt); g.lineWidth = 1 * S; g.beginPath();
      rep(world, 0.35, 9 * S, (x, i) => { const h = (6 + hash(i) * 12) * S; g.moveTo(x, gy); g.lineTo(x + Math.sin(sec * 1.5 + i) * 2 * S, gy - h); });
      g.stroke();
    }
  },

  /* ---------------- Bamboo ---------------- */
  bamboo: { mount: 0.5,
    ground(g, v, wt){
      const { gy, world, pal, sec } = v;
      for(const [par, depth, unit, wd] of [[0.12, 0.55, 34, 7], [0.3, 0.9, 52, 10]]){
        const col = dc(pal, depth);
        rep(world, par, unit * S, (x, i) => {
          if(hash(i * 2.9 + depth) < 0.25) return;
          const sway = Math.sin(sec * 0.8 + i * 0.7) * 6 * S, w = wd * S;
          g.fillStyle = css(col, wt);
          g.beginPath(); g.moveTo(x, gy); g.lineTo(x + sway, -10); g.lineTo(x + sway + w, -10); g.lineTo(x + w, gy); g.closePath(); g.fill();
          g.fillStyle = css(mixRgb(col, pal.sunA, 0.15), wt);
          for(let y = gy - 40 * S; y > 0; y -= (46 + hash(i) * 20) * S) g.fillRect(x + sway * (1 - y / gy) - 1 * S, y, w + 2 * S, 3 * S);
          g.fillStyle = css(col, wt);
          for(let k = 0; k < 4; k++){
            const ly = gy * (0.15 + hash(i * 5 + k) * 0.55), lx = x + sway * (1 - ly / gy) + w / 2, dir = k % 2 ? 1 : -1;
            g.beginPath(); g.ellipse(lx + dir * 16 * S, ly, 18 * S, 3 * S, dir * 0.4 + Math.sin(sec + k) * 0.1, 0, 7); g.fill();
          }
        });
      }
    },
    fx(g, v, wt){
      const { gy, sec, pal } = v;
      for(let j = 0; j < 3; j++){ const y = gy * (0.55 + j * 0.13); const mg = g.createLinearGradient(0, y - 30 * S, 0, y + 30 * S); mg.addColorStop(0, css(pal.haze, 0)); mg.addColorStop(0.5, css(pal.haze, 0.22 * wt)); mg.addColorStop(1, css(pal.haze, 0)); g.fillStyle = mg; g.fillRect(0, y - 30 * S + Math.sin(sec * 0.3 + j) * 8 * S, W, 60 * S); }
    }
  },

  /* ---------------- Bazaar ---------------- */
  bazaar: { mount: 0.85,
    ground(g, v, wt){
      const { gy, world, pal, sec, pulse } = v;
      for(const [par, depth, unit] of [[0.1, 0.6, 70], [0.28, 1, 96]]){
        rep(world, par, unit * S, (x, i) => {
          const h = gy * (depth > 0.8 ? 0.22 + hash(i * 1.3) * 0.25 : 0.3 + hash(i * 1.3) * 0.3), w = unit * S * 0.92, y = gy - h;
          g.fillStyle = css(dc(pal, depth), wt); g.fillRect(x, y, w, h);
          if(depth > 0.8){
            // neon signs
            const cols = [pal.sunB, pal.accent, pal.sunA];
            for(let k = 0; k < 2; k++){
              if(hash(i * 7 + k) < 0.35) continue;
              const vert = hash(i * 11 + k) > 0.6, sw = vert ? 14 * S : w * 0.7, sh = vert ? h * 0.45 : 16 * S;
              const sx = x + (vert ? w * (0.15 + k * 0.6) : w * 0.15), sy = y + h * (0.15 + k * 0.35);
              const flick = hash(i * 13 + k + Math.floor(sec * 6)) > 0.06 ? 1 : 0.2, c = cols[mod(i + k, 3)];
              g.globalCompositeOperation = "lighter";
              const gl = g.createRadialGradient(sx + sw / 2, sy + sh / 2, 0, sx + sw / 2, sy + sh / 2, Math.max(sw, sh));
              gl.addColorStop(0, css(c, 0.3 * wt * flick * (0.8 + 0.2 * pulse))); gl.addColorStop(1, css(c, 0));
              g.fillStyle = gl; g.fillRect(sx - sw, sy - sh, sw * 3, sh * 3);
              g.globalCompositeOperation = "source-over";
              g.strokeStyle = css(c, wt * flick); g.lineWidth = 2 * S; g.strokeRect(sx, sy, sw, sh);
              g.fillStyle = css(c, 0.6 * wt * flick);
              for(let m = 0; m < (vert ? 3 : 4); m++) vert ? g.fillRect(sx + 4 * S, sy + 6 * S + m * sh / 3.4, sw - 8 * S, 3 * S) : g.fillRect(sx + 6 * S + m * sw / 4.3, sy + 5 * S, sw / 6, sh - 10 * S);
            }
          }
        });
      }
      // hanging wires + lanterns
      g.strokeStyle = css(dc(pal, 1.1), wt); g.lineWidth = 1 * S;
      rep(world, 0.45, 180 * S, (x, i) => {
        const y0 = gy * 0.18 + hash(i) * gy * 0.1; g.beginPath(); g.moveTo(x, y0); g.quadraticCurveTo(x + 90 * S, y0 + 40 * S, x + 180 * S, y0 + hash(i + 1) * 20 * S); g.stroke();
        for(let k = 1; k < 4; k++){ const t2 = k / 4, lx = x + 180 * S * t2, ly = y0 + 40 * S * 2 * t2 * (1 - t2) + 6 * S; g.fillStyle = css(k % 2 ? pal.sunB : pal.accent, 0.8 * wt); g.beginPath(); g.ellipse(lx, ly, 4 * S, 6 * S, 0, 0, 7); g.fill(); }
      });
    }
  },

  /* ---------------- Ruins ---------------- */
  ruins: { mount: 0.4,
    ground(g, v, wt){
      const { gy, world, pal } = v;
      for(const [par, depth, unit, sc] of [[0.08, 0.6, 90, 0.7], [0.2, 0.95, 120, 1]]){
        g.fillStyle = css(dc(pal, depth), wt);
        rep(world, par, unit * S, (x, i) => {
          const r = hash(i * 1.7 + depth); if(r < 0.2) return;
          const full = 150 * S * sc, h = r > 0.75 ? full : full * (0.3 + r * 0.6), cw = 16 * S * sc;
          g.fillRect(x, gy - h, cw, h);
          if(h >= full){ g.fillRect(x - 6 * S * sc, gy - h - 8 * S * sc, cw + 12 * S * sc, 8 * S * sc); if(hash(i + 9) > 0.5) g.fillRect(x - 6 * S * sc, gy - h - 16 * S * sc, unit * S + cw, 9 * S * sc); }
          else { g.beginPath(); g.moveTo(x, gy - h); g.lineTo(x + cw * 0.4, gy - h - 10 * S * sc); g.lineTo(x + cw, gy - h - 3 * S * sc); g.lineTo(x + cw, gy - h); g.fill(); }
          if(r < 0.35){ g.save(); g.translate(x + cw * 2, gy - 6 * S * sc); g.rotate(-0.08); g.fillRect(0, 0, 60 * S * sc, 10 * S * sc); g.restore(); }
        });
      }
    }
  },

  /* ---------------- Turbines ---------------- */
  turbines: { mount: 0.7,
    ground(g, v, wt){
      const { gy, world, pal, sec, inten } = v;
      hills(g, v, 0.04, 0.5, 50, 0.86, 0.4, wt, 0.0012);
      hills(g, v, 0.1, 0.75, 34, 0.93, 2.1, wt, 0.0015);
      for(const [par, depth, unit, sc, base] of [[0.04, 0.55, 230, 0.6, 0.83], [0.1, 0.8, 300, 1, 0.9]]){
        const col = css(mixRgb(dc(pal, depth), pal.sunA, 0.3), wt);
        rep(world, par, unit * S, (x, i) => {
          if(hash(i * 2.2 + depth) < 0.3) return;
          const h = 130 * S * sc, top = gy * base - h, bl = 46 * S * sc;
          g.strokeStyle = col; g.lineWidth = 3 * S * sc; g.beginPath(); g.moveTo(x, gy * base); g.lineTo(x, top); g.stroke();
          g.fillStyle = col; g.beginPath(); g.arc(x, top, 3.5 * S * sc, 0, 7); g.fill();
          const ang = sec * (1.2 + inten * 2) + i;
          g.lineWidth = 2.4 * S * sc;
          for(let k = 0; k < 3; k++){ const a = ang + k * 2.094; g.beginPath(); g.moveTo(x, top); g.lineTo(x + Math.cos(a) * bl, top + Math.sin(a) * bl); g.stroke(); }
          if(Math.sin(sec * 2.5 + i) > 0.7){ g.fillStyle = `rgba(255,60,60,${wt})`; g.fillRect(x - 1.5 * S, top - 6 * S, 3 * S, 3 * S); }
        });
      }
    }
  },

  /* ---------------- Beacon ---------------- */
  beacon: { mount: 0.9,
    ground(g, v, wt){
      const { gy, world, pal, sec, pulse } = v;
      seaBand(g, v, wt, gy * 0.84);
      rep(world, 0.05, 1300 * S, (x, i) => {
        const cx = x + 500 * S, base = gy * 0.86, ch = 80 * S, cw = 260 * S;
        g.fillStyle = css(dc(pal, 0.85), wt); g.beginPath();
        g.moveTo(cx - cw, gy * 0.9); g.lineTo(cx - cw * 0.5, base - ch); g.lineTo(cx + cw * 0.3, base - ch * 1.05); g.lineTo(cx + cw * 0.5, gy * 0.9); g.closePath(); g.fill();
        const tx = cx, ty = base - ch, th = 90 * S;
        g.fillStyle = css(mixRgb(dc(pal, 0.85), pal.sunA, 0.35), wt);
        g.beginPath(); g.moveTo(tx - 10 * S, ty); g.lineTo(tx - 7 * S, ty - th); g.lineTo(tx + 7 * S, ty - th); g.lineTo(tx + 10 * S, ty); g.closePath(); g.fill();
        g.fillStyle = css(dc(pal, 1), wt); for(let k = 1; k < 4; k++) g.fillRect(tx - 9 * S, ty - th * k / 4, 18 * S, 4 * S);
        g.fillRect(tx - 9 * S, ty - th - 12 * S, 18 * S, 4 * S);
        const lx = tx, ly = ty - th - 6 * S, ang = sec * 1.3 + pulse * 0.2;
        g.globalCompositeOperation = "lighter";
        for(const dir of [0, Math.PI]){
          const a = ang + dir, len = W * 0.9, spread = 0.08;
          const bm = g.createRadialGradient(lx, ly, 0, lx, ly, len);
          bm.addColorStop(0, css(pal.sunB, 0.45 * wt * Math.max(0.25, Math.abs(Math.cos(a))))); bm.addColorStop(1, css(pal.sunB, 0));
          g.fillStyle = bm; g.beginPath(); g.moveTo(lx, ly); g.lineTo(lx + Math.cos(a - spread) * len, ly + Math.sin(a - spread) * len * 0.25); g.lineTo(lx + Math.cos(a + spread) * len, ly + Math.sin(a + spread) * len * 0.25); g.closePath(); g.fill();
        }
        const hl = g.createRadialGradient(lx, ly, 0, lx, ly, 22 * S); hl.addColorStop(0, css(pal.sunA, wt)); hl.addColorStop(1, css(pal.sunB, 0));
        g.fillStyle = hl; g.fillRect(lx - 22 * S, ly - 22 * S, 44 * S, 44 * S);
        g.globalCompositeOperation = "source-over";
      });
    }
  },

  /* ---------------- Fungal ---------------- */
  fungal: { mount: 0.5,
    ground(g, v, wt){
      const { gy, world, pal, pulse, sec } = v;
      for(const [par, depth, unit, sc] of [[0.08, 0.6, 170, 0.7], [0.22, 0.95, 230, 1.1]]){
        rep(world, par, unit * S, (x, i) => {
          if(hash(i * 2.7 + depth) < 0.3) return;
          const h = (60 + hash(i) * 90) * S * sc, cr = (28 + hash(i + 1) * 30) * S * sc, cx = x + Math.sin(sec * 0.5 + i) * 3 * S, cy = gy - h;
          g.fillStyle = css(mixRgb(dc(pal, depth), pal.sunA, 0.12), wt);
          g.beginPath(); g.moveTo(x - 5 * S * sc, gy); g.quadraticCurveTo(x + 6 * S * sc, gy - h * 0.5, cx - 3 * S * sc, cy); g.lineTo(cx + 5 * S * sc, cy); g.quadraticCurveTo(x + 12 * S * sc, gy - h * 0.5, x + 6 * S * sc, gy); g.closePath(); g.fill();
          const col = i % 2 ? pal.crystal : pal.crystal2;
          g.globalCompositeOperation = "lighter";
          const gl = g.createRadialGradient(cx, cy + cr * 0.2, 0, cx, cy + cr * 0.2, cr * 2.4);
          gl.addColorStop(0, css(col, (0.3 + 0.25 * pulse) * wt)); gl.addColorStop(1, css(col, 0));
          g.fillStyle = gl; g.fillRect(cx - cr * 2.4, cy - cr * 2.4, cr * 4.8, cr * 4.8);
          g.globalCompositeOperation = "source-over";
          g.fillStyle = css(mixRgb(dc(pal, depth), col, 0.45), wt);
          g.beginPath(); g.ellipse(cx, cy, cr, cr * 0.6, 0, Math.PI, 0); g.closePath(); g.fill();
          g.fillStyle = css(col, 0.9 * wt);
          for(let k = 0; k < 4; k++){ g.beginPath(); g.arc(cx + (hash(i * 5 + k) - 0.5) * cr * 1.4, cy - cr * (0.15 + hash(i * 7 + k) * 0.35), (2 + hash(k + i) * 3) * S * sc, 0, 7); g.fill(); }
        });
      }
    },
    fx(g, v, wt){
      const { sec, pal, gy } = v;
      g.globalCompositeOperation = "lighter"; g.fillStyle = css(pal.crystal2, 0.6 * wt);
      for(let i = 0; i < 50; i++){ const x = mod(hash(i) * W + Math.sin(sec * 0.6 + i) * 30 * S, W), y = gy - mod(hash(i + 3) * gy + sec * (10 + hash(i + 5) * 20) * S, gy); g.fillRect(x, y, 2 * S, 2 * S); }
      g.globalCompositeOperation = "source-over";
    }
  },

  /* ---------------- Caverns ---------------- */
  caverns: { mount: 0.95,
    sky(g, v, wt){
      const { gy, world, pal, pulse } = v;
      for(const [par, depth, unit, len] of [[0.05, 0.5, 40, 0.3], [0.14, 0.85, 56, 0.42]]){
        g.fillStyle = css(dc(pal, depth), wt); g.beginPath(); g.moveTo(-10, -10);
        rep(world, par, unit * S, (x, i) => { g.lineTo(x, -5); g.lineTo(x + unit * S * 0.5, gy * len * (0.3 + hash(i * 1.9 + depth) * 0.7)); g.lineTo(x + unit * S, -5); });
        g.lineTo(W + 10, -10); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(-10, gy);
        rep(world, par, unit * S * 1.3, (x, i) => { g.lineTo(x, gy); g.lineTo(x + unit * S * 0.65, gy - gy * len * 0.6 * hash(i * 2.9 + depth)); g.lineTo(x + unit * S * 1.3, gy); });
        g.lineTo(W + 10, gy); g.closePath(); g.fill();
      }
      g.globalCompositeOperation = "lighter";
      rep(world, 0.2, 210 * S, (x, i) => {
        if(hash(i * 4.4) < 0.4) return;
        const cx = x, cy = gy - 4 * S, col = i % 2 ? pal.crystal : pal.crystal2;
        const gl = g.createRadialGradient(cx, cy - 20 * S, 0, cx, cy - 20 * S, 70 * S); gl.addColorStop(0, css(col, (0.35 + 0.3 * pulse) * wt)); gl.addColorStop(1, css(col, 0));
        g.fillStyle = gl; g.fillRect(cx - 70 * S, cy - 90 * S, 140 * S, 140 * S);
        g.fillStyle = css(col, 0.8 * wt);
        for(let k = 0; k < 4; k++){ const h = (16 + hash(i * 3 + k) * 30) * S, ox = (k - 1.5) * 8 * S, lean = (k - 1.5) * 0.25; g.save(); g.translate(cx + ox, cy); g.rotate(lean); g.beginPath(); g.moveTo(-4 * S, 0); g.lineTo(0, -h); g.lineTo(4 * S, 0); g.closePath(); g.fill(); g.restore(); }
      });
      g.globalCompositeOperation = "source-over";
    }
  },

  /* ---------------- Festival (fireworks on the beat) ---------------- */
  festival: { mount: 0.6,
    sky(g, v, wt){
      const { gy, pal, beatIdx, sec } = v;
      const age = beatAge(v);
      g.globalCompositeOperation = "lighter";
      for(const back of [0, 1]){
        const bi = beatIdx - back, a = age + back * 0.48;
        if(hash(bi * 1.37) < 0.35 || a > 1.6) continue;
        const cx = W * (0.15 + hash(bi * 2.1) * 0.7), cy = gy * (0.18 + hash(bi * 3.3) * 0.25);
        const hue = Math.floor(hash(bi * 4.7) * 360), n = 36, r = (40 + 130 * (1 - Math.exp(-a * 3))) * S * (0.8 + hash(bi) * 0.5);
        const fade = Math.max(0, 1 - a / 1.6);
        for(let k = 0; k < n; k++){
          const ang = k / n * Math.PI * 2, x = cx + Math.cos(ang) * r, y = cy + Math.sin(ang) * r + a * a * 30 * S;
          g.strokeStyle = `hsla(${(hue + k * 3) % 360},100%,70%,${0.8 * fade * wt})`; g.lineWidth = 2 * S;
          g.beginPath(); g.moveTo(cx + Math.cos(ang) * r * 0.82, cy + Math.sin(ang) * r * 0.82 + a * a * 30 * S); g.lineTo(x, y); g.stroke();
        }
        const fl = g.createRadialGradient(cx, cy, 0, cx, cy, r); fl.addColorStop(0, `hsla(${hue},100%,70%,${0.18 * fade * wt})`); fl.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = fl; g.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      g.globalCompositeOperation = "source-over";
    },
    ground(g, v, wt){
      const { gy, world, pal } = v;
      rep(world, 0.12, 40 * S, (x, i) => { const h = gy * (0.05 + hash(i * 1.1) * 0.13); g.fillStyle = css(dc(pal, 0.9), wt); g.fillRect(x, gy - h, 38 * S, h);
        if(hash(i + 3) > 0.8){ g.fillRect(x + 16 * S, gy - h - 30 * S, 6 * S, 30 * S); } });
    }
  },

  /* ---------------- Karst ---------------- */
  karst: { mount: 0.95,
    ground(g, v, wt){
      const { gy, world, pal, sec } = v;
      for(const [par, depth, unit, hMin, hMax] of [[0.03, 0.35, 110, 0.35, 0.6], [0.08, 0.6, 140, 0.25, 0.5], [0.16, 0.85, 180, 0.15, 0.35]]){
        g.fillStyle = css(dc(pal, depth), wt);
        rep(world, par, unit * S, (x, i) => {
          if(hash(i * 1.3 + depth) < 0.2) return;
          const h = gy * (hMin + hash(i * 2.7 + depth) * (hMax - hMin)), w = unit * S * (0.5 + hash(i + 4) * 0.4), b = gy * 0.95;
          g.beginPath(); g.moveTo(x - w * 0.15, b); g.bezierCurveTo(x, b - h * 0.6, x + w * 0.05, b - h, x + w * 0.45, b - h); g.bezierCurveTo(x + w * 0.85, b - h, x + w, b - h * 0.6, x + w * 1.15, b); g.closePath(); g.fill();
        });
        const mg = g.createLinearGradient(0, gy * 0.75, 0, gy * 0.95); mg.addColorStop(0, css(pal.haze, 0)); mg.addColorStop(1, css(pal.haze, 0.35 * wt));
        g.fillStyle = mg; g.fillRect(0, gy * 0.75, W, gy * 0.2);
      }
      seaBand(g, v, wt, gy * 0.95);
      const bx = mod(W * 0.7 - sec * 12 * S, W + 60) - 30;
      g.fillStyle = css(dc(pal, 1.1), wt); g.beginPath(); g.moveTo(bx - 14 * S, gy - 6 * S); g.lineTo(bx + 14 * S, gy - 6 * S); g.lineTo(bx + 9 * S, gy - 2 * S); g.lineTo(bx - 9 * S, gy - 2 * S); g.closePath(); g.fill(); g.fillRect(bx - 1 * S, gy - 22 * S, 2 * S, 16 * S);
    }
  },

  /* ---------------- Night Train ---------------- */
  train: { mount: 0.4,
    ground(g, v, wt){
      const { gy, world, pal, sec } = v;
      const deck = gy * 0.72, col = css(dc(pal, 0.85), wt);
      g.fillStyle = col; g.fillRect(0, deck, W, 8 * S);
      rep(world, 0.12, 120 * S, (x) => { g.beginPath(); g.moveTo(x, gy); g.lineTo(x, deck + 8 * S); g.lineTo(x + 120 * S, deck + 8 * S); g.lineTo(x + 120 * S, gy); g.lineTo(x + 100 * S, gy); g.quadraticCurveTo(x + 60 * S, deck + 30 * S, x + 20 * S, gy); g.closePath(); g.fill(); });
      // the train crosses every ~14 s
      const cycle = 14, ph = mod(sec, cycle) / cycle, cars = 9, carW = 90 * S, len = cars * carW;
      const tx = W + 40 * S - ph * (W + len + 200 * S);
      for(let c = 0; c < cars; c++){
        const x = tx + c * carW; if(x > W || x + carW < 0) continue;
        g.fillStyle = css(mixRgb(dc(pal, 0.85), pal.sunA, 0.18), wt); g.beginPath(); g.roundRect(x + 2 * S, deck - 26 * S, carW - 4 * S, 24 * S, 4 * S); g.fill();
        g.fillStyle = css(pal.sunA, 0.35 * wt); g.fillRect(x + 4 * S, deck - 26 * S, carW - 8 * S, 2 * S);
        g.fillStyle = css(pal.sunB, 0.85 * wt);
        for(let k = 0; k < 5; k++) if(hash(c * 7 + k) > 0.2) g.fillRect(x + 10 * S + k * 15 * S, deck - 20 * S, 9 * S, 7 * S);
      }
      if(tx > -carW && tx < W){ const hl = g.createRadialGradient(tx, deck - 12 * S, 0, tx, deck - 12 * S, 80 * S); hl.addColorStop(0, css(pal.sunA, 0.5 * wt)); hl.addColorStop(1, css(pal.sunA, 0)); g.fillStyle = hl; g.fillRect(tx - 80 * S, deck - 92 * S, 160 * S, 160 * S); }
    }
  },

  /* ---------------- Orbital ---------------- */
  orbital: { mount: 1,
    sky(g, v, wt){
      const { gy, pal, sec, world } = v;
      const R = W * 1.6, cx = W * 0.5, cy = gy + R * 0.82;
      const at = g.createRadialGradient(cx, cy, R * 0.98, cx, cy, R * 1.06);
      at.addColorStop(0, css(pal.sunB, 0.6 * wt)); at.addColorStop(1, css(pal.sunB, 0));
      g.fillStyle = at; g.beginPath(); g.arc(cx, cy, R * 1.06, 0, Math.PI * 2); g.fill();
      const pl = g.createLinearGradient(0, cy - R, 0, gy);
      pl.addColorStop(0, css(mixRgb(pal.sunB, [20, 60, 120], 0.6), wt)); pl.addColorStop(1, css([6, 14, 30], wt));
      g.fillStyle = pl; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
      g.fillStyle = css([255, 210, 140], 0.6 * wt);
      for(let i = 0; i < 90; i++){ const a = -Math.PI / 2 + (hash(i) - 0.5) * 0.9 - world * 0.00002, rr = R * (0.985 - hash(i + 2) * 0.05); const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; if(y < gy) g.fillRect(x, y, 1.5 * S, 1.5 * S); }
      // station drifting by
      const sx = mod(W * 0.6 - sec * 6 * S, W + 400 * S) - 200 * S, sy = gy * 0.32 + Math.sin(sec * 0.3) * 6 * S;
      g.save(); g.translate(sx, sy); g.rotate(-0.12);
      g.fillStyle = css(dc(pal, 1), wt); g.strokeStyle = css(pal.accent, 0.6 * wt); g.lineWidth = 1 * S;
      g.fillRect(-90 * S, -2 * S, 180 * S, 4 * S);
      for(const k of [-1, 1]){ g.fillStyle = css([40, 70, 120], wt); g.fillRect(k * 60 * S - 22 * S, -26 * S, 44 * S, 20 * S); g.fillRect(k * 60 * S - 22 * S, 6 * S, 44 * S, 20 * S); g.strokeRect(k * 60 * S - 22 * S, -26 * S, 44 * S, 20 * S); g.strokeRect(k * 60 * S - 22 * S, 6 * S, 44 * S, 20 * S); }
      g.fillStyle = css(mixRgb(dc(pal, 1), pal.sunA, 0.4), wt); g.beginPath(); g.roundRect(-20 * S, -9 * S, 40 * S, 18 * S, 6 * S); g.fill();
      if(Math.sin(sec * 3) > 0.5){ g.fillStyle = `rgba(255,80,80,${wt})`; g.fillRect(-2 * S, -12 * S, 4 * S, 3 * S); }
      g.restore();
    }
  },

  /* ---------------- Event Horizon ---------------- */
  blackhole: { mount: 0.85,
    sky(g, v, wt){
      const { gy, pal, sec, pulse } = v;
      const cx = W * 0.68, cy = gy * 0.38, r = 54 * S * (1 + 0.04 * pulse);
      g.globalCompositeOperation = "lighter";
      const halo = g.createRadialGradient(cx, cy, r, cx, cy, r * 5); halo.addColorStop(0, css(pal.sunB, 0.35 * wt)); halo.addColorStop(1, css(pal.sunB, 0));
      g.fillStyle = halo; g.fillRect(cx - r * 5, cy - r * 5, r * 10, r * 10);
      // lensed arc over the top
      g.strokeStyle = css(pal.sunA, 0.7 * wt); g.lineWidth = 5 * S; g.beginPath(); g.ellipse(cx, cy, r * 1.25, r * 1.2, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
      // accretion disk with streaks
      for(let k = 0; k < 26; k++){
        const rr = r * (1.5 + k * 0.08), a0 = sec * (1.8 - k * 0.04) + k;
        g.strokeStyle = css(mixRgb(pal.sunA, pal.sunB, k / 26), (0.5 - k * 0.015) * wt); g.lineWidth = 2 * S;
        g.beginPath(); g.ellipse(cx, cy, rr, rr * 0.22, -0.12, a0, a0 + 1.6); g.stroke();
      }
      g.globalCompositeOperation = "source-over";
      g.fillStyle = `rgba(0,0,0,${wt})`; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = css(pal.sunA, 0.9 * wt); g.lineWidth = 1.5 * S; g.beginPath(); g.arc(cx, cy, r * 1.02, 0, Math.PI * 2); g.stroke();
      // front half of the disk
      g.globalCompositeOperation = "lighter";
      for(let k = 0; k < 10; k++){ const rr = r * (1.5 + k * 0.2); g.strokeStyle = css(pal.sunB, (0.35 - k * 0.03) * wt); g.lineWidth = 3 * S; g.beginPath(); g.ellipse(cx, cy, rr, rr * 0.22, -0.12, 0.1, Math.PI - 0.1); g.stroke(); }
      g.globalCompositeOperation = "source-over";
    }
  },

  /* ---------------- Taiga ---------------- */
  taiga: { mount: 0.3,
    ground(g, v, wt){
      const { gy, world, pal } = v;
      for(const [par, depth, unit, hMin, hMax] of [[0.08, 0.55, 26, 40, 80], [0.16, 0.8, 34, 60, 110], [0.3, 1, 48, 90, 160]]){
        const col = css(dc(pal, depth), wt), snow = css(mixRgb(pal.sunA, dc(pal, depth), 0.25), 0.8 * wt);
        rep(world, par, unit * S, (x, i) => {
          if(hash(i * 1.9 + depth) < 0.15) return;
          const h = (hMin + hash(i * 3.3 + depth) * (hMax - hMin)) * S, w = h * 0.36;
          for(let k = 0; k < 3; k++){
            const ty = gy - h + k * h * 0.26, bw = w * (0.5 + k * 0.28), by = ty + h * 0.42;
            g.fillStyle = col; g.beginPath(); g.moveTo(x, ty); g.lineTo(x + bw, by); g.lineTo(x - bw, by); g.closePath(); g.fill();
            g.fillStyle = snow; g.beginPath(); g.moveTo(x, ty); g.lineTo(x + bw * 0.4, ty + h * 0.15); g.lineTo(x - bw * 0.4, ty + h * 0.15); g.closePath(); g.fill();
          }
          g.fillStyle = col; g.fillRect(x - 2 * S, gy - h * 0.25, 4 * S, h * 0.25);
        });
      }
    },
    fx(g, v, wt){ drawSnow(g, v, wt); }
  },

  /* ---------------- Falls ---------------- */
  falls: { mount: 0.6,
    ground(g, v, wt){
      const { gy, world, pal, sec } = v;
      rep(world, 0.07, 520 * S, (x, i) => {
        const cw = (180 + hash(i) * 120) * S, top = gy * (0.32 + hash(i + 1) * 0.15), col = dc(pal, 0.7);
        g.fillStyle = css(col, wt); g.beginPath(); g.moveTo(x, gy); g.lineTo(x + 10 * S, top + 20 * S); g.lineTo(x + 30 * S, top); g.lineTo(x + cw - 20 * S, top - 6 * S); g.lineTo(x + cw, top + 30 * S); g.lineTo(x + cw + 20 * S, gy); g.closePath(); g.fill();
        g.fillStyle = css(mixRgb(col, pal.crystal, 0.4), wt); g.fillRect(x + 30 * S, top - 6 * S, cw - 50 * S, 6 * S);
        const fx = x + cw * 0.45, fw = 26 * S;
        const wf = g.createLinearGradient(fx, 0, fx + fw, 0); wf.addColorStop(0, css(pal.sunA, 0.2 * wt)); wf.addColorStop(0.5, css(pal.sunA, 0.8 * wt)); wf.addColorStop(1, css(pal.sunA, 0.2 * wt));
        g.fillStyle = wf; g.fillRect(fx, top, fw, gy - top);
        g.fillStyle = css(pal.crystal, 0.5 * wt);
        for(let k = 0; k < 12; k++){ const y = top + mod(sec * 160 * S + k * 47 * S, gy - top); g.fillRect(fx + hash(k) * fw, y, 2 * S, 14 * S); }
        const mist = g.createRadialGradient(fx + fw / 2, gy, 0, fx + fw / 2, gy, 90 * S); mist.addColorStop(0, css(pal.sunA, 0.5 * wt)); mist.addColorStop(1, css(pal.sunA, 0));
        g.fillStyle = mist; g.fillRect(fx - 80 * S, gy - 90 * S, fw + 160 * S, 120 * S);
      });
    }
  },

  /* ---------------- Autumn ---------------- */
  autumn: { mount: 0.3,
    ground(g, v, wt){
      const { gy, world, pal } = v;
      const leafCols = [[220, 90, 40], [240, 150, 50], [190, 60, 40], [250, 190, 80]];
      for(const [par, depth, unit, sc] of [[0.1, 0.65, 120, 0.7], [0.22, 1, 160, 1]]){
        rep(world, par, unit * S, (x, i) => {
          if(hash(i * 2.3 + depth) < 0.3) return;
          const h = (60 + hash(i) * 50) * S * sc;
          g.fillStyle = css(dc(pal, depth), wt); g.fillRect(x - 3 * S * sc, gy - h, 6 * S * sc, h);
          for(let k = 0; k < 6; k++){
            const c = mixRgb(leafCols[mod(i + k, 4)], dc(pal, depth), 1 - depth * 0.7);
            g.fillStyle = css(c, 0.95 * wt);
            g.beginPath(); g.arc(x + (hash(i * 7 + k) - 0.5) * 70 * S * sc, gy - h - (hash(i * 9 + k) - 0.3) * 40 * S * sc, (18 + hash(i * 3 + k) * 16) * S * sc, 0, 7); g.fill();
          }
        });
      }
    },
    fx(g, v, wt){
      const { sec, world } = v;
      for(let i = 0; i < 45; i++){
        const x = mod(hash(i) * W * 1.3 - sec * (40 + hash(i + 2) * 50) * S - world * 0.1, W + 40) - 20, y = mod(hash(i + 5) * H + sec * (30 + hash(i + 6) * 40) * S, H);
        g.fillStyle = `rgba(${200 + hash(i) * 55 | 0},${90 + hash(i + 1) * 100 | 0},40,${0.85 * wt})`;
        g.save(); g.translate(x, y); g.rotate(sec * 2 + i); g.beginPath(); g.ellipse(0, 0, 5 * S, 2.5 * S, 0, 0, 7); g.fill(); g.restore();
      }
    }
  },

  /* ---------------- Tropics ---------------- */
  tropics: { mount: 0.9,
    ground(g, v, wt){
      const { gy, world, pal, sec } = v;
      seaBand(g, v, wt, gy * 0.84);
      rep(world, 0.04, 900 * S, (x) => { g.fillStyle = css(dc(pal, 0.6), wt); g.beginPath(); g.ellipse(x + 300 * S, gy * 0.85, 160 * S, 26 * S, 0, Math.PI, 0); g.fill(); });
      rep(world, 0.3, 240 * S, (x, i) => {
        if(hash(i * 3.7) < 0.35) return;
        const h = (110 + hash(i) * 70) * S, lean = (hash(i + 1) - 0.3) * 60 * S, col = css(dc(pal, 1), wt);
        const tx = x + lean, ty = gy - h;
        g.strokeStyle = col; g.lineWidth = 6 * S; g.lineCap = "round";
        g.beginPath(); g.moveTo(x, gy); g.quadraticCurveTo(x + lean * 0.1, gy - h * 0.6, tx, ty); g.stroke();
        g.lineWidth = 3 * S;
        for(let k = 0; k < 7; k++){
          const a = -Math.PI / 2 + (k - 3) * 0.5 + Math.sin(sec * 1.2 + i + k) * 0.06, len = (50 + hash(i * 4 + k) * 20) * S;
          const ex = tx + Math.cos(a) * len, ey = ty + Math.sin(a) * len * 0.6 + len * 0.45;
          g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(tx + Math.cos(a) * len * 0.6, ty + Math.sin(a) * len * 0.6 - 10 * S, ex, ey); g.stroke();
        }
        g.lineCap = "butt";
      });
    }
  },

  /* ---------------- Lunar ---------------- */
  lunar: { mount: 1,
    sky(g, v, wt){
      const { gy, pal, sec } = v;
      const ex = W * 0.22, ey = gy * 0.24, er = 34 * S;
      const e = g.createRadialGradient(ex - er * 0.3, ey - er * 0.3, er * 0.1, ex, ey, er);
      e.addColorStop(0, `rgba(170,220,255,${wt})`); e.addColorStop(0.6, `rgba(40,110,200,${wt})`); e.addColorStop(1, `rgba(10,30,70,${wt})`);
      g.fillStyle = e; g.beginPath(); g.arc(ex, ey, er, 0, 7); g.fill();
      g.fillStyle = `rgba(90,170,90,${0.7 * wt})`; g.beginPath(); g.ellipse(ex - 6 * S, ey + 4 * S, 12 * S, 8 * S, 0.5, 0, 7); g.fill();
      g.fillStyle = `rgba(255,255,255,${0.5 * wt})`; g.beginPath(); g.ellipse(ex + 8 * S, ey - 10 * S + Math.sin(sec * 0.2) * 2 * S, 14 * S, 4 * S, -0.3, 0, 7); g.fill();
    },
    ground(g, v, wt){
      const { gy, world, pal } = v;
      for(const [par, depth, amp, base, seed] of [[0.04, 0.35, 40, 0.86, 1.1], [0.1, 0.6, 28, 0.92, 3.3], [0.2, 0.85, 16, 0.97, 5.1]]){
        const col = mixRgb(dc(pal, depth), [200, 200, 210], 0.35 * (1 - depth)), off = world * par;
        const yAt = x => { const xx = x + off; return gy * base - amp * S * (0.5 + 0.5 * Math.sin(xx * 0.0021 + seed)) - amp * S * 0.25 * Math.abs(Math.sin(xx * 0.009 + seed)); };
        g.fillStyle = css(col, wt); g.beginPath(); g.moveTo(-10, gy);
        for(let x = -10; x <= W + 16; x += 16) g.lineTo(x, yAt(x));
        g.lineTo(W + 16, gy); g.closePath(); g.fill();
        if(typeof Terrain !== "undefined") Terrain.detail(g, v, yAt, depth, col, wt, off, gy * base, amp * S);   // boulders, craters, strata
      }
      g.fillStyle = css(mixRgb(dc(pal, 1), [0, 0, 0], 0.3), 0.8 * wt);
      rep(world, 0.28, 150 * S, (x, i) => { if(hash(i * 2.2) < 0.4) return; const r = (12 + hash(i) * 26) * S; g.beginPath(); g.ellipse(x, gy - 5 * S, r, r * 0.18, 0, 0, 7); g.fill(); });
    }
  },

  /* ---------------- Foundry ---------------- */
  foundry: { mount: 0.8,
    ground(g, v, wt){
      const { gy, world, pal, sec, pulse } = v;
      for(const [par, depth, unit] of [[0.08, 0.6, 110], [0.2, 0.95, 150]]){
        const col = css(dc(pal, depth), wt);
        rep(world, par, unit * S, (x, i) => {
          const h = gy * (0.12 + hash(i * 1.7 + depth) * 0.12), w = unit * S * 0.95, y = gy - h;
          g.fillStyle = col; g.fillRect(x, y, w, h);
          g.beginPath(); for(let k = 0; k < 3; k++){ const sx = x + k * w / 3; g.moveTo(sx, y); g.lineTo(sx + w / 3, y - 18 * S); g.lineTo(sx + w / 3, y); } g.fill();
          if(depth > 0.9){
            g.fillStyle = css(pal.sunB, (0.55 + 0.35 * pulse) * wt);
            for(let k = 0; k < 4; k++) if(hash(i * 5 + k) > 0.4) g.fillRect(x + 10 * S + k * w / 4.5, y + h * 0.4, 10 * S, 8 * S);
          }
          if(hash(i * 3.1 + depth) > 0.45){
            const cx = x + w * 0.7, ch = h * (1.2 + hash(i) * 0.8);
            g.fillStyle = col; g.fillRect(cx, gy - ch - h * 0.3, 12 * S, ch);
            for(let j = 0; j < 7; j++){
              const a = mod(sec * 0.25 + j / 7 + hash(i), 1), r = (8 + a * 40) * S;
              g.fillStyle = `rgba(60,48,40,${0.45 * (1 - a) * wt})`;
              g.beginPath(); g.arc(cx + 6 * S + a * 90 * S, gy - ch - h * 0.3 - a * 110 * S, r, 0, 7); g.fill();
            }
          }
        });
      }
    },
    fx(g, v, wt){ drawEmbers(g, v, wt * 0.5); }
  },

  /* ---------------- Circuit ---------------- */
  circuit: { mount: 0.95,
    sky(g, v, wt){
      const { gy, world, pal, sec, pulse } = v;
      const cell = 46 * S, off = world * 0.06, c0 = Math.floor(off / cell) - 1, cols = Math.ceil(W / cell) + 2, rows = Math.ceil(gy / cell);
      g.lineWidth = 1.5 * S;
      for(let c = c0; c < c0 + cols; c++){
        const x = c * cell - off;
        for(let r = 0; r < rows; r++){
          const hsh = hash(c * 31.7 + r * 7.3);
          if(hsh < 0.55) continue;
          const y = r * cell, dir = hsh > 0.8, len = cell * (1 + Math.floor(hash(c + r) * 3));
          g.strokeStyle = css(dc(pal, 0.5), 0.9 * wt);
          g.beginPath(); g.moveTo(x, y); dir ? g.lineTo(x + len, y) : g.lineTo(x, y + len); g.lineTo(dir ? x + len : x + cell * 0.5, dir ? y + cell * 0.5 : y + len); g.stroke();
          g.fillStyle = css(dc(pal, 0.6), wt); g.beginPath(); g.arc(x, y, 3 * S, 0, 7); g.fill();
          // signal pulses race along on the beat
          if(hsh > 0.78){
            const p = mod(sec * 0.8 + hsh * 3, 1), px = dir ? x + len * p : x, py = dir ? y : y + len * p;
            g.fillStyle = css(pal.crystal, (0.5 + 0.5 * pulse) * wt); g.beginPath(); g.arc(px, py, (2 + 2 * pulse) * S, 0, 7); g.fill();
          }
        }
      }
      rep(world, 0.12, 260 * S, (x, i) => {
        if(hash(i * 2.9) < 0.4) return;
        const w = (60 + hash(i) * 50) * S, h = w * 0.6, y = gy * (0.55 + hash(i + 1) * 0.25);
        g.fillStyle = css(dc(pal, 0.9), wt); g.fillRect(x, y, w, h);
        g.fillStyle = css(pal.crystal, 0.5 * wt); for(let k = 0; k < 6; k++){ g.fillRect(x + 4 * S + k * (w - 8 * S) / 6, y - 5 * S, 3 * S, 5 * S); g.fillRect(x + 4 * S + k * (w - 8 * S) / 6, y + h, 3 * S, 5 * S); }
        g.fillStyle = css(pal.crystal, (0.3 + 0.5 * pulse) * wt); g.beginPath(); g.arc(x + w * 0.2, y + h * 0.3, 2.5 * S, 0, 7); g.fill();
      });
    }
  },
};
