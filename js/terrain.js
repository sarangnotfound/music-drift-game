"use strict";
/* Terrain detail (2026-11-23): the shared hills (default ridges in drawBackdrop, and hills() used by
   most hand-made worlds) were smooth flat waves. Each world now gets terrain that fits it, weighted by
   the world mix (pal.w), so blends between worlds blend their terrain too:
     strata  jagged peaks + lit rock strata lines (default)
     snow    snow caps on the high parts
     forest  pine tree lines on the near hills
     meadow  round bushes and little flowers (love worlds, meadows)
     rock    boulders and craters (moons, planets, space)
     dune    wind ripples (deserts)
   Everything is anchored to world x (scroll-stable) and batched into a few paths per layer. Detail
   follows Settings → Effects (off on low). */
const Terrain = {
  MAP: {
    rock: ["lunar", "redplanet", "asteroids", "cosmos", "blackhole", "rings", "orbital"],
    dune: ["mirage", "savanna", "canyon"],
    snow: ["glacier", "taiga", "summit", "aurora"],
    forest: ["storm", "hamlet", "haunted", "bayou", "temple", "autumn", "turbines", "beacon"],
    meadow: ["meadow", "sakura", "festival", "polder", "balloons", "lanterns", "twister", "tropics"],
  },
  _lookup: null, _cache: null, _cacheKey: null,
  styleOf(layer){
    if(!this._lookup){ this._lookup = {}; for(const [st, ls] of Object.entries(this.MAP)) for(const l of ls) this._lookup[l] = st; }
    if(layer.startsWith("lv_")) return "meadow";
    return this._lookup[layer] || "strata";
  },
  /** style weights for this palette mix, normalised (cached per palette object) */
  styles(pal){
    if(this._cacheKey === pal) return this._cache;
    const s = { strata: 0, snow: 0, forest: 0, meadow: 0, rock: 0, dune: 0 }; let tot = 0;
    for(const l in pal.w){ const w = pal.w[l]; if(w > 0.01){ s[this.styleOf(l)] += w; tot += w; } }
    if(tot > 0) for(const k in s) s[k] /= tot; else s.strata = 1;
    this._cacheKey = pal; this._cache = s; return s;
  },
  on(){ return typeof Look === "undefined" || Look.q() > 0; },
  /** value noise with linear interpolation: sharp, scroll-stable peaks */
  jag(u){ const i = Math.floor(u), f = u - i; return lerp(hash(i * 1.37), hash(i * 1.37 + 1.37), f) * 2 - 1; },
  /** extra peakiness for the default ridges and hills (0 = smooth) */
  jagAmount(pal){ const s = this.styles(pal); return s.strata + s.snow * 0.9 + s.rock * 0.6; },

  /** Draw the detail for one terrain layer.
      yAt(x) = top edge at screen x · off = world*par (px) · depth 0..1 (far..near) · col = layer colour
      alpha = layer alpha · ref = baseline y · amp = height range (px) */
  detail(g, v, yAt, depth, col, alpha, off, ref, amp){
    if(!this.on() || alpha < 0.03) return;
    const st = this.styles(v.pal), pal = v.pal, xs = [];
    for(let x = -10; x <= W + 16; x += 12) xs.push(x);
    g.save();
    // lit rock strata following the ridge (mountains, rocky and snowy worlds)
    const strata = (st.strata + st.rock * 0.6 + st.snow * 0.5) * alpha;
    if(strata > 0.03){
      g.strokeStyle = css(mixRgb(col, pal.sunA, 0.3), 0.2 * strata); g.lineWidth = Math.max(1, 1.1 * S);
      g.beginPath();
      for(const dy of [8, 19, 34]){ const d = dy * S * (0.55 + depth * 0.7); xs.forEach((x, i) => { const y = yAt(x) + d + this.jag((x + off) / 55 + dy) * 3 * S; i ? g.lineTo(x, y) : g.moveTo(x, y); }); }
      g.stroke();
    }
    // snow caps on the high parts
    if(st.snow > 0.05 && depth < 0.9 && amp > 0){
      g.fillStyle = css(mixRgb(pal.sunA, [255, 255, 255], 0.5), 0.85 * st.snow * alpha); g.beginPath();
      xs.forEach((x, i) => { const y = yAt(x); i ? g.lineTo(x, y) : g.moveTo(x, y); });
      for(let i = xs.length - 1; i >= 0; i--){ const x = xs[i], y = yAt(x), hgt = clamp((ref - y) / amp - 0.35, 0, 1); g.lineTo(x, y + (2 + 18 * hgt * hgt) * S * (0.6 + depth * 0.6) + this.jag((x + off) / 18) * 2.5 * S * hgt); }
      g.closePath(); g.fill();
    }
    // dune ripples
    if(st.dune > 0.05){
      g.strokeStyle = css(mixRgb(col, pal.sunA, 0.4), 0.5 * st.dune * alpha); g.lineWidth = Math.max(1, 1.3 * S); g.beginPath();
      for(const dy of [6, 14, 24, 38]){ const d = dy * S * (0.6 + depth * 0.6); xs.forEach((x, i) => { const y = yAt(x) + d + Math.sin((x + off) * 0.035 + dy) * 2.2 * S; i ? g.lineTo(x, y) : g.moveTo(x, y); }); }
      g.stroke();
    }
    if(depth >= 0.6){
      // pine tree lines
      if(st.forest > 0.05){
        const step = 9 * S * (0.7 + depth * 0.4), k0 = Math.floor((off - 20) / step), k1 = Math.ceil((off + W + 20) / step);
        g.fillStyle = css(col, alpha * st.forest); g.beginPath();
        for(let k = k0; k <= k1; k++){
          const hs = hash(k * 0.71 + depth * 13); if(hs < 0.18) continue;
          const x = k * step - off + (hs - 0.5) * step * 0.6, y = yAt(x) + 3 * S, h = (8 + hs * 18) * S * depth, w = h * 0.3;
          g.moveTo(x - w, y); g.lineTo(x - w * 0.45, y - h * 0.45); g.lineTo(x - w * 0.75, y - h * 0.45); g.lineTo(x, y - h); g.lineTo(x + w * 0.75, y - h * 0.45); g.lineTo(x + w * 0.45, y - h * 0.45); g.lineTo(x + w, y); g.closePath();
        }
        g.fill();
      }
      // round bushes + little flowers
      if(st.meadow > 0.05){
        const step = 15 * S * (0.7 + depth * 0.4), k0 = Math.floor((off - 30) / step), k1 = Math.ceil((off + W + 30) / step);
        g.fillStyle = css(col, alpha * st.meadow); g.beginPath();
        for(let k = k0; k <= k1; k++){
          const hs = hash(k * 0.53 + depth * 7); if(hs < 0.3) continue;
          const x = k * step - off, y = yAt(x) + 4 * S, r = (4 + hs * 8) * S * depth;
          g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); g.moveTo(x + r * 1.5, y + r * 0.3); g.arc(x + r * 0.8, y + r * 0.3, r * 0.7, 0, 7);
        }
        g.fill();
        if(depth >= 0.9){
          const fl = [pal.crystal, pal.accent, pal.sunA];
          for(let c = 0; c < 3; c++){
            g.fillStyle = css(fl[c], 0.85 * alpha * st.meadow); g.beginPath();
            for(let k = k0 * 2; k <= k1 * 2; k++){
              const hs = hash(k * 0.91 + c * 3.3); if(hs < 0.72) continue;
              const x = k * step / 2 - off + hs * 6 * S, y = yAt(x) + (6 + hash(k + c) * 10) * S, r = (1.3 + hs) * S;
              g.moveTo(x + r, y); g.arc(x, y, r, 0, 7);
            }
            g.fill();
          }
        }
      }
      // boulders and craters
      if(st.rock > 0.05){
        const step = 38 * S, k0 = Math.floor((off - 60) / step), k1 = Math.ceil((off + W + 60) / step);
        g.fillStyle = css(col, alpha * st.rock); g.beginPath();
        for(let k = k0; k <= k1; k++){
          const hs = hash(k * 0.37 + depth * 5); if(hs < 0.45) continue;
          const x = k * step - off, y = yAt(x) + 2 * S, r = (5 + hs * 13) * S * depth;
          for(let p = 0; p < 6; p++){ const a = Math.PI + p / 5 * Math.PI, rr = r * (0.75 + hash(k * 6 + p) * 0.4); p ? g.lineTo(x + Math.cos(a) * rr * 1.3, y + Math.sin(a) * rr) : g.moveTo(x + Math.cos(a) * rr * 1.3, y + Math.sin(a) * rr); }
          g.closePath();
        }
        g.fill();
        for(let k = k0; k <= k1; k++){
          const hs = hash(k * 0.61 + depth * 9); if(hs < 0.62) continue;
          const x = k * step - off + 20 * S, y = yAt(x) + (14 + hs * 30) * S * depth, rx = (14 + hs * 30) * S * depth, ry = rx * 0.3;
          g.fillStyle = css(mixRgb(col, [0, 0, 0], 0.35), 0.75 * alpha * st.rock); g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill();
          g.strokeStyle = css(mixRgb(col, pal.sunA, 0.4), 0.65 * alpha * st.rock); g.lineWidth = Math.max(1, 1.2 * S); g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0.15, Math.PI - 0.15); g.stroke();
        }
      }
    }
    g.restore();
  },
};
