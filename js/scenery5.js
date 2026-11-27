"use strict";
/* 30 love worlds (2026-11-23). Same registry and art rules as scenery3/4.js: palettes go into THEMES
   (before Ember, which stays the finale), drawing into EXTRA (sky / ground / fx passes).
   Settings → Worlds → "Love worlds only" restricts the rotation to these (WorldOpts.loveOnly). */

/** Heart centred at (x, y), size s (≈ half-width). Caller fills / strokes. */
function heartPath(g, x, y, s){
  g.beginPath(); g.moveTo(x, y + 0.75 * s);
  g.bezierCurveTo(x - 1.15 * s, y - 0.05 * s, x - 0.62 * s, y - 0.98 * s, x, y - 0.38 * s);
  g.bezierCurveTo(x + 0.62 * s, y - 0.98 * s, x + 1.15 * s, y - 0.05 * s, x, y + 0.75 * s);
  g.closePath();
}
function glow(g, x, y, r, col, a){
  if(a <= 0.004) return;
  const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, css(col, a)); gr.addColorStop(1, css(col, 0));
  g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
}
/** Hearts drifting upward, beat-reactive. */
function floatHearts(g, v, wt, n = 26, col = null){
  const { sec, pal, world, gy, pulse } = v;
  g.fillStyle = css(col || pal.crystal, 0.55 * wt);
  for(let i = 0; i < n; i++){
    const x = mod(hash(i * 3.1) * W * 1.3 - world * 0.06 + Math.sin(sec * 0.8 + i) * 18 * S, W + 40) - 20;
    const y = gy - mod(hash(i + 1.7) * gy + sec * (22 + hash(i + 4) * 30) * S, gy + 30);
    heartPath(g, x, y, (4 + hash(i + 8) * 7) * S * (1 + 0.25 * pulse)); g.fill();
  }
}
function bokeh(g, v, wt, n = 22){
  const { sec, pal, world, gy } = v;
  g.globalCompositeOperation = "lighter";
  for(let i = 0; i < n; i++){
    const x = mod(hash(i * 1.3) * W * 1.4 - world * 0.03 - sec * 6 * S, W + 120) - 60, y = gy * (0.1 + hash(i + 2) * 0.75) + Math.sin(sec * 0.5 + i) * 10 * S;
    glow(g, x, y, (16 + hash(i + 5) * 34) * S, i % 3 ? pal.crystal : pal.sunA, (0.12 + 0.1 * Math.sin(sec + i)) * wt);
  }
  g.globalCompositeOperation = "source-over";
}
/** Catenary string of small lights between (x0,y0) and (x1,y1). */
function stringLights(g, v, wt, x0, y0, x1, y1, sag, n, col){
  const { sec, pulse } = v;
  g.strokeStyle = css(v.pal.ridge, 0.8 * wt); g.lineWidth = 1 * S; g.beginPath();
  for(let k = 0; k <= 16; k++){ const t = k / 16, x = lerp(x0, x1, t), y = lerp(y0, y1, t) + sag * 4 * t * (1 - t); k ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.stroke();
  g.globalCompositeOperation = "lighter";
  for(let k = 1; k < n; k++){
    const t = k / n, x = lerp(x0, x1, t), y = lerp(y0, y1, t) + sag * 4 * t * (1 - t) + 3 * S;
    glow(g, x, y, 11 * S, col, (0.55 + 0.25 * Math.sin(sec * 3 + k * 1.7) + 0.3 * pulse) * wt);
  }
  g.globalCompositeOperation = "source-over";
}
function rose(g, x, y, r, col, dark, wt){
  g.fillStyle = css(col, wt); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  g.strokeStyle = css(dark, 0.8 * wt); g.lineWidth = Math.max(1, r * 0.18); g.beginPath();
  for(let a = 0; a < 9; a += 0.4){ const rr = r * 0.85 * a / 9; g.lineTo(x + Math.cos(a * 2.2) * rr, y + Math.sin(a * 2.2) * rr); }
  g.stroke();
}
function moon(g, v, wt, x, y, r, heart = false){
  const { pal, pulse } = v;
  g.globalCompositeOperation = "lighter"; glow(g, x, y, r * 3, pal.sunB, (0.25 + 0.15 * pulse) * wt); g.globalCompositeOperation = "source-over";
  g.fillStyle = css(pal.sunA, 0.95 * wt);
  if(heart){ heartPath(g, x, y, r); g.fill(); } else { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
}
function couple(g, x, y, h, col){
  // two simple figures leaning in, holding hands
  g.fillStyle = col;
  for(const [dx, lean, hh] of [[-0.17, 0.08, 1], [0.17, -0.08, 0.93]]){
    const cx = x + dx * h, top = y - h * hh;
    g.beginPath(); g.arc(cx + lean * h * 0.6, top + h * 0.1, h * 0.09, 0, 7); g.fill();
    g.beginPath(); g.moveTo(cx - h * 0.1, y); g.lineTo(cx - h * 0.07 + lean * h * 0.4, top + h * 0.22); g.lineTo(cx + h * 0.07 + lean * h * 0.4, top + h * 0.22); g.lineTo(cx + h * 0.1, y); g.closePath(); g.fill();
  }
  g.fillRect(x - h * 0.1, y - h * 0.5, h * 0.2, h * 0.03);
}

/* ---------------- palettes ---------------- */
const LOVE_THEMES = [
  // 2026-11-23 taste pass: no violet; each world has its own colour identity (wine, navy, peach, teal...)
  ["Rose Garden",   "lv_rose",     ["#14040a", "#46101f", "#a3324a"], "#c8506a", "#ffe6e0", "#ff6a6a", "#25070f", "#14050a", "#ff6b7e", "#ffc8c8", "#ff2e4d", "#ffd6d6", "#ffd8d8", [0.7, 0.62, 46], 0.3],
  ["Heart Moon",    "lv_moon",     ["#03060f", "#0c1a33", "#23344f"], "#4a5e80", "#fff3f0", "#ffb0b8", "#070d1a", "#04080f", "#ffb0b8", "#ffe0e4", "#ff7a90", "#ffffff", "#ffe4e8", [0.72, 0.25, 0], 0.95],
  ["Sakura Kiss",   "lv_sakura",   ["#241418", "#6a3a44", "#eab0b0"], "#f0c0bc", "#fff7f2", "#ffb8b0", "#3e2228", "#1c1012", "#ffb8b8", "#ffffff", "#ff92a8", "#ffe8ec", "#ffffff", [0.3, 0.55, 40], 0.2],
  ["Lantern Vows",  "lv_lantern",  ["#050812", "#121a2e", "#3a2a2a"], "#7a4a3a", "#fff0c8", "#ffb35c", "#0c0e18", "#07080e", "#ffb35c", "#ffe1a0", "#ff8a4c", "#ffe8b8", "#ffe1a0", [0.5, 0.2, 0], 0.7],
  ["Love Locks",    "lv_locks",    ["#0a0e18", "#22324a", "#8a6a6a"], "#a08080", "#fff4e8", "#ffc4a0", "#121a26", "#0a0e14", "#ffc4a0", "#ffd9c0", "#ff6a7a", "#fff0e0", "#ffe6d6", [0.2, 0.5, 34], 0.5],
  ["Candlelight",   "lv_candle",   ["#0a0404", "#2a0e0a", "#5c2414"], "#9a4a2a", "#fff1c2", "#ffa040", "#160806", "#0c0504", "#ffb060", "#ffe2a0", "#ff7a3a", "#fff0c8", "#ffe2b0", [0.5, 0.9, 0], 0.1],
  ["Balloon Sky",   "lv_balloon",  ["#4a2028", "#d0706a", "#ffd0a8"], "#ffb8a0", "#fffaf0", "#ff8a7a", "#6a3034", "#2a1416", "#ff7a8a", "#ffffff", "#ff3e6a", "#ffe8ee", "#ffffff", [0.8, 0.6, 50], 0.05],
  ["Sweetheart",    "lv_clouds",   ["#3a1a24", "#c06a80", "#ffc8c8"], "#f8b0b8", "#fff8f6", "#ff9aa8", "#5a2a34", "#24101a", "#ff8fa0", "#ffffff", "#ff4f78", "#ffe6ec", "#ffffff", [0.25, 0.45, 56], 0.1],
  ["Paper Hearts",  "lv_paper",    ["#20140e", "#6a3a2a", "#e0a080"], "#e8b090", "#fff8ec", "#ffa080", "#3a2218", "#1c100a", "#ff9a80", "#ffffff", "#e8504a", "#fff0e0", "#ffffff", [0.6, 0.45, 38], 0.1],
  ["Fairy Lights",  "lv_fairy",    ["#030a0c", "#0a1e22", "#18363a"], "#2e5a5a", "#fff7e0", "#ffd890", "#061214", "#040a0c", "#ffd890", "#fff0c8", "#ffb870", "#fff4d8", "#fff0c8", [0.5, 0.2, 0], 0.8],
  ["Lovebirds",     "lv_birds",    ["#1a0c14", "#6a2c3c", "#f0907a"], "#e88a80", "#fff2e0", "#ffa07a", "#381820", "#1c0c10", "#ffa07a", "#ffe0c8", "#ff6a6a", "#fff0e4", "#ffeedd", [0.55, 0.7, 64], 0.1],
  ["Swan Lake",     "lv_swan",     ["#050a14", "#14284a", "#6a8ab0"], "#8aa8c8", "#ffffff", "#ffe0e8", "#0c1828", "#060c16", "#ffd0dc", "#ffffff", "#ff9ab0", "#ffffff", "#fff0f4", [0.65, 0.35, 30], 0.6],
  ["Sunset Promise","lv_beach",    ["#300a18", "#b8404e", "#ffb070"], "#ff9a78", "#fff4d0", "#ff7048", "#4a1830", "#200a14", "#ff8a5c", "#ffe4b0", "#ff5a5a", "#fff0d8", "#ffeacc", [0.5, 0.8, 80], 0.05],
  ["Rainy Kiss",    "lv_rain",     ["#06080e", "#161e2e", "#2e3a50"], "#4a5a78", "#e8f0ff", "#ff8aa8", "#0c1018", "#070a10", "#ff8aa8", "#ffd0dc", "#ff5c84", "#e8f0ff", "#ffe0e8", [0.5, 0.2, 0], 0.05],
  ["Ferris Night",  "lv_ferris",   ["#03050f", "#0e1630", "#4a1e2a"], "#7a3a48", "#fff6ea", "#ff8aa8", "#0a0e1c", "#06080f", "#ff8aa8", "#ffe0e8", "#ff5c8a", "#fff0f4", "#ffe0e8", [0.8, 0.22, 0], 0.7],
  ["Carousel",      "lv_carousel", ["#1a0a0e", "#4a1c2c", "#b8607a"], "#d0808e", "#fff4dc", "#ffc070", "#2a1018", "#14080c", "#ffc070", "#ffe8c0", "#ff7a8a", "#fff2dc", "#ffe8c8", [0.3, 0.3, 0], 0.4],
  ["Gondola",       "lv_canal",    ["#0c0810", "#3a1e22", "#a05a5a"], "#c07a70", "#fff0d8", "#ffb070", "#1e1014", "#0e080a", "#ffb070", "#ffe4c0", "#ff7a6a", "#fff0e0", "#ffe6cc", [0.75, 0.6, 50], 0.35],
  ["Rooftop Date",  "lv_rooftop",  ["#04060c", "#121a2c", "#4a2a34"], "#7a4a52", "#fff8ee", "#ffb0c0", "#0a0c16", "#06070c", "#ffb0c0", "#ffe4ea", "#ff7a98", "#fff4f6", "#ffe4ea", [0.78, 0.22, 26], 0.6],
  ["Tulip Fields",  "lv_tulip",    ["#3a1a20", "#c0606a", "#ffd0b0"], "#f0a8a0", "#fffaf0", "#ff8a8a", "#4a2a2c", "#20121a", "#ff8a8a", "#ffffff", "#ff4f6a", "#fff0e8", "#ffffff", [0.3, 0.65, 52], 0.05],
  ["Peony Field",   "lv_lavender", ["#2a0e14", "#8a3a48", "#ffb0a0"], "#ffa8a0", "#fffaf4", "#ff9a9a", "#4a1a24", "#200a10", "#ff8a9a", "#ffffff", "#ff6a88", "#ffe8ec", "#ffffff", [0.65, 0.6, 48], 0.25],
  ["Cupid's Aim",   "lv_cupid",    ["#1a080c", "#5a1828", "#e06a6a"], "#f08a90", "#fff4f0", "#ff6a7a", "#30101a", "#16080c", "#ff6a7a", "#ffe0e4", "#ff3a5a", "#fff0f2", "#ffe4e8", [0.4, 0.35, 44], 0.15],
  ["Love Letters",  "lv_letters",  ["#1a1014", "#4a2a2e", "#c08a7a"], "#d0a090", "#fff8ec", "#ff9a8a", "#2e1c1e", "#160e10", "#ff9a8a", "#fff0e0", "#e84a5a", "#fff6ea", "#fff0e0", [0.6, 0.5, 40], 0.1],
  ["Rose Window",   "lv_window",   ["#060406", "#1c0a10", "#3a141e"], "#6a2a3a", "#fff0f0", "#ff5c7a", "#0e0608", "#080406", "#ff5c7a", "#ffd0d8", "#e03a5a", "#ffe8ec", "#ffd8e0", [0.5, 0.3, 0], 0.3],
  ["Starry Pair",   "lv_stars",    ["#02040a", "#08142a", "#16284a"], "#2a4470", "#ffffff", "#ffc0d0", "#050a18", "#03060c", "#ffc0d0", "#ffffff", "#ff8aa8", "#ffffff", "#ffe8f0", [0.5, 0.2, 0], 1.0],
  ["Sky Hearts",    "lv_hotair",   ["#2a1620", "#a0586a", "#ffc8a8"], "#f0b0a8", "#fffaf0", "#ff8a7a", "#4a2a32", "#20120f", "#ff8a7a", "#ffffff", "#ff5a6a", "#fff4ec", "#ffffff", [0.7, 0.7, 56], 0.05],
  ["Forever Arch",  "lv_arch",     ["#1c1214", "#6a3e48", "#e8b8c0"], "#f0c8d0", "#ffffff", "#ffc0d0", "#3a2830", "#1a1216", "#ffc0d0", "#ffffff", "#ff8aa8", "#fff8fa", "#ffffff", [0.5, 0.4, 44], 0.1],
  ["Candy Hearts",  "lv_candy",    ["#0e2a2a", "#3a8a8a", "#b8f0e0"], "#a0e0d0", "#ffffff", "#ff9ac0", "#1a4a48", "#0c2020", "#ff7ab0", "#ffffff", "#ff5a9a", "#fff0f8", "#ffffff", [0.25, 0.3, 40], 0.1],
  ["Firefly Vow",   "lv_meadow",   ["#03060a", "#0c1a1e", "#1e3a3a"], "#3a6058", "#fffbe0", "#ffe08a", "#06100e", "#040a08", "#ffe08a", "#fff6c8", "#ffc060", "#fff8e0", "#fff2c8", [0.25, 0.2, 18], 0.8],
  ["Neon Love",     "lv_neon",     ["#05020a", "#160612", "#34101e"], "#5a1a30", "#ffffff", "#ff3a7a", "#0a0408", "#060206", "#ff3a7a", "#ff9ab8", "#ff2a6a", "#ffd0dc", "#ffc0d0", [0.5, 0.2, 0], 0.2],
  ["Eternal Bloom", "lv_bloom",    ["#12060a", "#44121e", "#a03a4a"], "#c8606a", "#fff0f0", "#ff7a8a", "#240a10", "#12060a", "#ff7a8a", "#ffd8e0", "#ff4a6a", "#ffeaee", "#ffe0e6", [0.5, 0.42, 0], 0.4],
];
const LOVE_LAYERS = LOVE_THEMES.map(t => t[1]);
{
  const made = LOVE_THEMES.map(([name, layer, sky, haze, sunA, sunB, ridge, floor, line, accent, crystal, crystal2, lyric, sun, stars]) => {
    const th = { name, layer, sky: sky.map(hexRgb), sun, stars, love: true };
    Object.assign(th, { haze, sunA, sunB, ridge, floor, line, accent, crystal, crystal2, lyric });
    for(const k of COLOR_KEYS) th[k] = hexRgb(th[k]);
    th.wts = { [layer]: 1 };
    return th;
  });
  THEMES.splice(THEMES.length - 1, 0, ...made);   // Ember stays last (the finale)
  LAYERS.push(...LOVE_LAYERS);
  const off = store.get("worldsOff", []);
  for(const l of LOVE_LAYERS) if(!off.includes(l) && !WorldOpts.enabled.includes(l)) WorldOpts.enabled.push(l);
  WorldOpts.loveOnly = !!store.get("loveOnly", false);
}

/* ---------------- drawing ---------------- */
Object.assign(EXTRA, {
  lv_rose: { mount: 0.55,
    ground(g, v, wt){
      const { gy, world, pal } = v;
      hills(g, v, 0.05, 0.6, 26, 0.94, 2.1, wt, 0.0012);
      for(const [par, depth, unit, sc] of [[0.12, 0.75, 120, 0.75], [0.26, 1, 170, 1]]){
        rep(world, par, unit * S, (x, i) => {
          const h = (46 + hash(i * 2.3 + depth) * 40) * S * sc;
          g.fillStyle = css(dc(pal, depth), wt); g.beginPath(); g.ellipse(x, gy - h * 0.4, unit * S * 0.62, h * 0.7, 0, Math.PI, 0); g.fill();
          for(let k = 0; k < 3; k++) rose(g, x + (k - 1) * unit * S * 0.32, gy - h * (0.7 + hash(i + k) * 0.4), (9 + hash(i * 5 + k) * 5) * S * sc, mixRgb(pal.crystal, dc(pal, depth), 1 - depth * 0.7), dc(pal, 1), wt);
        });
      }
    },
    fx(g, v, wt){ drawPetals(g, v, wt * 0.8); }
  },
  lv_moon: { mount: 0.3,
    sky(g, v, wt){ const { gy } = v; moon(g, v, wt, W * 0.72, gy * 0.3, Math.min(W, gy) * 0.15 * (1 + 0.05 * v.pulse), true); },
    ground(g, v, wt){ hills(g, v, 0.06, 0.8, 34, 0.95, 4.2, wt, 0.0014); const { gy, world, pal } = v; rep(world, 0.06, 1400 * S, (x) => couple(g, x + 600 * S, gy * 0.93, 92 * S, css(dc(v.pal, 0.95), wt))); },
    fx(g, v, wt){ floatHearts(g, v, wt * 0.4, 14, v.pal.sunA); }
  },
  lv_sakura: { mount: 0.5,
    ground(g, v, wt){
      const { gy, world, pal, pulse } = v;
      for(const [par, depth, unit, sc] of [[0.1, 0.6, 260, 0.75], [0.22, 0.95, 380, 1]]){
        rep(world, par, unit * S, (x, i) => {
          const h = (110 + hash(i) * 50) * S * sc;
          g.strokeStyle = css(dc(pal, depth), wt); g.lineWidth = 7 * S * sc; g.beginPath(); g.moveTo(x, gy); g.quadraticCurveTo(x + 14 * S, gy - h * 0.5, x - 6 * S, gy - h); g.stroke();
          g.fillStyle = css(mixRgb(pal.crystal, pal.sunA, 0.3 + 0.2 * (1 - depth)), (0.75 + 0.2 * pulse) * wt);
          for(let k = 0; k < 7; k++){ g.beginPath(); g.arc(x - 6 * S + (hash(i * 7 + k) - 0.5) * 120 * S * sc, gy - h + (hash(i * 3 + k) - 0.6) * 60 * S * sc, (22 + hash(i + k) * 18) * S * sc, 0, 7); g.fill(); }
        });
      }
    },
    fx(g, v, wt){ drawPetals(g, v, wt); }
  },
  lv_lantern: { mount: 0.3,
    fx(g, v, wt){
      const { gy, sec, pal, world, pulse } = v;
      for(let i = 0; i < 26; i++){
        const x = mod(hash(i * 2.1) * W * 1.3 - world * (0.02 + hash(i) * 0.04) + Math.sin(sec * 0.3 + i) * 20 * S, W + 60) - 30;
        const y = gy - mod(hash(i + 3) * gy * 1.2 + sec * (12 + hash(i + 7) * 14) * S, gy * 1.2), s = (5 + hash(i + 9) * 9) * S;
        g.globalCompositeOperation = "lighter"; glow(g, x, y, s * 3.5, pal.sunB, (0.35 + 0.2 * pulse) * wt); g.globalCompositeOperation = "source-over";
        g.fillStyle = css(mixRgb(pal.sunB, pal.sunA, 0.4), 0.9 * wt); g.beginPath(); g.moveTo(x - s * 0.7, y - s); g.lineTo(x + s * 0.7, y - s); g.lineTo(x + s * 0.5, y + s); g.lineTo(x - s * 0.5, y + s); g.closePath(); g.fill();
      }
    }
  },
  lv_locks: { mount: 0.6,
    ground(g, v, wt){
      const { gy, world, pal, sec, pulse } = v;
      seaBand(g, v, wt, gy * 0.82);
      const deck = gy * 0.8;
      g.fillStyle = css(dc(pal, 0.85), wt); g.fillRect(0, deck, W, 8 * S);
      rep(world, 0.18, 360 * S, (x) => { g.beginPath(); g.moveTo(x, gy); g.quadraticCurveTo(x + 180 * S, deck - 4 * S, x + 360 * S, gy); g.lineTo(x + 340 * S, gy); g.quadraticCurveTo(x + 180 * S, deck + 26 * S, x + 20 * S, gy); g.closePath(); g.fill(); });
      g.strokeStyle = css(dc(pal, 0.95), wt); g.lineWidth = 2 * S; g.beginPath(); g.moveTo(0, deck - 26 * S); g.lineTo(W, deck - 26 * S); g.stroke();
      rep(world, 0.18, 22 * S, (x, i) => {
        g.fillStyle = css(dc(pal, 0.95), wt); g.fillRect(x, deck - 26 * S, 1.5 * S, 26 * S);
        if(hash(i * 1.7) < 0.55) return;
        const c = [pal.crystal, pal.sunB, pal.accent][mod(i, 3)]; g.fillStyle = css(c, wt); heartPath(g, x + 11 * S, deck - (9 + hash(i) * 12) * S, (6.5 + 1.5 * pulse) * S); g.fill();
      });
    }
  },
  lv_candle: { mount: 0.75,
    ground(g, v, wt){
      const { gy, world, sec, pal, pulse } = v;
      for(const [par, depth, unit, sc] of [[0.1, 0.7, 70, 0.9], [0.24, 1, 110, 1.6]]){
        rep(world, par, unit * S, (x, i) => {
          const h = (22 + hash(i * 3.3 + depth) * 50) * S * sc, w = 10 * S * sc, top = gy - h;
          g.fillStyle = css(mixRgb(dc(pal, depth), pal.sunA, 0.25), wt); g.fillRect(x - w / 2, top, w, h);
          const fl = 1 + 0.15 * Math.sin(sec * 13 + i * 3) + 0.25 * pulse;
          g.globalCompositeOperation = "lighter"; glow(g, x, top - 6 * S * sc, 22 * S * sc * fl, pal.sunB, 0.5 * wt); g.globalCompositeOperation = "source-over";
          g.fillStyle = css(pal.sunA, 0.95 * wt); g.beginPath(); g.ellipse(x, top - 6 * S * sc, 2.6 * S * sc, 6 * S * sc * fl, Math.sin(sec * 7 + i) * 0.1, 0, 7); g.fill();
        });
      }
    },
    fx(g, v, wt){ bokeh(g, v, wt * 0.8); }
  },
  lv_balloon: { mount: 0.3,
    sky(g, v, wt){
      const { gy, sec, pal, world, pulse } = v;
      for(let i = 0; i < 12; i++){
        const x = mod(hash(i * 4.7) * W * 1.3 - world * (0.03 + hash(i) * 0.05), W + 80) - 40;
        const y = gy * 0.95 - mod(hash(i + 2) * gy + sec * (16 + hash(i + 5) * 16) * S, gy * 1.15), s = (18 + hash(i + 3) * 20) * S;
        g.strokeStyle = css(pal.sunA, 0.4 * wt); g.lineWidth = 1 * S; g.beginPath(); g.moveTo(x, y + s * 0.75); g.quadraticCurveTo(x + 6 * S, y + s * 2, x, y + s * 3); g.stroke();
        g.fillStyle = css([pal.crystal, pal.sunB, pal.line][mod(i, 3)], 0.9 * wt); heartPath(g, x, y, s * (1 + 0.08 * pulse)); g.fill();
        g.fillStyle = css(pal.sunA, 0.35 * wt); g.beginPath(); g.ellipse(x - s * 0.4, y - s * 0.25, s * 0.15, s * 0.25, -0.5, 0, 7); g.fill();
      }
    },
    ground(g, v, wt){ hills(g, v, 0.05, 0.65, 28, 0.95, 0.7, wt); }
  },
  lv_clouds: { mount: 0.4,
    sky(g, v, wt){
      const { gy, world, pal, pulse } = v;
      rep(world, 0.03, 520 * S, (x, i) => {
        const y = gy * (0.2 + hash(i) * 0.3), s = (40 + hash(i + 2) * 36) * S * (1 + 0.04 * pulse);
        g.fillStyle = css(mixRgb(pal.sunA, pal.crystal, 0.25), 0.75 * wt); heartPath(g, x + 200 * S, y, s); g.fill();
        g.fillStyle = css(pal.sunA, 0.5 * wt); g.beginPath(); g.ellipse(x + 200 * S - s * 0.3, y + s * 0.55, s * 0.9, s * 0.22, 0, 0, 7); g.fill();
      });
    },
    ground(g, v, wt){ hills(g, v, 0.07, 0.6, 30, 0.95, 1.6, wt); },
    fx(g, v, wt){ floatHearts(g, v, wt * 0.6, 18); }
  },
  lv_paper: { mount: 0.3,
    sky(g, v, wt){
      const { gy, world, sec, pal, pulse } = v;
      for(const [par, y0, sag] of [[0.08, 0.06, 40], [0.16, 0.0, 70]]){
        rep(world, par, 420 * S, (x, i) => {
          const a = [x, gy * y0], b = [x + 420 * S, gy * y0];
          g.strokeStyle = css(pal.sunA, 0.5 * wt); g.lineWidth = 1 * S; g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(x + 210 * S, gy * y0 + sag * 2 * S, b[0], b[1]); g.stroke();
          for(let k = 1; k < 8; k++){
            const t = k / 8, px = lerp(a[0], b[0], t), py = gy * y0 + sag * S * 4 * t * (1 - t) + 12 * S, sw = Math.sin(sec * 2 + k + i) * 0.25;
            g.save(); g.translate(px, py); g.rotate(sw); g.fillStyle = css([pal.crystal, pal.sunA, pal.line][k % 3], 0.9 * wt); heartPath(g, 0, 0, (13 + 2 * pulse) * S); g.fill(); g.restore();
          }
        });
      }
    },
    ground(g, v, wt){ hills(g, v, 0.06, 0.7, 24, 0.95, 3.3, wt); }
  },
  lv_fairy: { mount: 0.4,
    sky(g, v, wt){
      const { gy, world } = v;
      rep(world, 0.1, 380 * S, (x, i) => stringLights(g, v, wt, x, gy * (0.12 + hash(i) * 0.1), x + 380 * S, gy * (0.12 + hash(i + 1) * 0.1), 50 * S, 12, v.pal.sunB));
    },
    ground(g, v, wt){ hills(g, v, 0.06, 0.8, 30, 0.95, 5.1, wt); },
    fx(g, v, wt){ bokeh(g, v, wt * 0.7, 16); }
  },
  lv_birds: { mount: 0.5,
    sky(g, v, wt){
      const { gy, sec, pal, world } = v;
      g.strokeStyle = css(dc(pal, 0.95), wt); g.lineWidth = 2 * S;
      for(let i = 0; i < 7; i++){
        const bx = mod(hash(i * 3) * W * 1.4 - sec * (40 + hash(i) * 20) * S - world * 0.05, W + 200) - 100, by = gy * (0.2 + hash(i + 1) * 0.35) + Math.sin(sec + i) * 12 * S;
        g.save(); g.translate(bx, by); g.scale(1.9, 1.9); g.translate(-bx, -by); g.lineWidth = 1.6 * S;
        for(const d of [0, 1]){
          const x = bx + d * 24 * S, y = by + d * 6 * S + Math.sin(sec * 3 + d) * 3 * S, f = Math.sin(sec * 9 + i + d * 0.6) * 6 * S;
          g.beginPath(); g.moveTo(x - 10 * S, y - f); g.quadraticCurveTo(x - 4 * S, y - 3 * S, x, y); g.quadraticCurveTo(x + 4 * S, y - 3 * S, x + 10 * S, y - f); g.stroke();
        }
        if(i % 2 === 0){ g.fillStyle = css(pal.crystal, 0.8 * wt); heartPath(g, bx + 12 * S, by - 16 * S, 5 * S); g.fill(); }
        g.restore();
      }
    },
    ground(g, v, wt){
      const { gy, world, pal } = v;
      hills(g, v, 0.06, 0.7, 30, 0.95, 2.4, wt);
      g.strokeStyle = css(dc(pal, 1), wt); g.lineWidth = 1.5 * S;
      rep(world, 0.25, 300 * S, (x) => { g.beginPath(); g.moveTo(x, gy * 0.62); g.quadraticCurveTo(x + 150 * S, gy * 0.68, x + 300 * S, gy * 0.62); g.stroke(); g.fillStyle = css(dc(pal, 1), wt); g.fillRect(x - 3 * S, gy * 0.6, 6 * S, gy * 0.4); });
    }
  },
  lv_swan: { mount: 0.7,
    ground(g, v, wt){
      const { gy, world, sec, pal } = v;
      seaBand(g, v, wt, gy * 0.8);
      rep(world, 0.2, 700 * S, (x, i) => {
        const cx = x + 300 * S, y = gy * 0.9 + Math.sin(sec + i) * 2 * S;
        g.save(); g.translate(cx, y); g.scale(1.6, 1.6); g.translate(-cx, -y);
        g.fillStyle = css(pal.sunA, 0.92 * wt);
        for(const d of [-1, 1]){
          const sx = cx + d * 26 * S;
          g.beginPath(); g.ellipse(sx + d * 14 * S, y, 24 * S, 10 * S, 0, Math.PI, 0); g.fill();
          g.lineWidth = 5 * S; g.strokeStyle = css(pal.sunA, 0.92 * wt); g.beginPath(); g.moveTo(sx + d * 2 * S, y - 4 * S); g.bezierCurveTo(sx - d * 2 * S, y - 40 * S, sx - d * 30 * S, y - 46 * S, sx - d * 22 * S, y - 26 * S); g.stroke();
        }
        g.fillStyle = css(pal.crystal, 0.75 * wt); heartPath(g, cx, y - 62 * S, (7 + 2 * v.pulse) * S); g.fill();
        g.restore();
      });
    },
    fx(g, v, wt){ bokeh(g, v, wt * 0.4, 10); }
  },
  lv_beach: { mount: 0.85,
    ground(g, v, wt){
      const { gy, world, pal, sec } = v;
      seaBand(g, v, wt, gy * 0.78);
      g.fillStyle = css(mixRgb(pal.sunB, pal.floor, 0.55), wt); g.fillRect(0, gy * 0.94, W, gy * 0.06);
      g.strokeStyle = css(pal.sunA, 0.5 * wt); g.lineWidth = 2 * S;
      rep(world, 0.32, 640 * S, (x) => { heartPath(g, x + 300 * S, gy * 0.975, 10 * S); g.stroke(); });
      rep(world, 0.22, 560 * S, (x, i) => {
        g.strokeStyle = css(dc(pal, 1), wt); g.lineWidth = 6 * S; g.beginPath(); g.moveTo(x, gy); g.quadraticCurveTo(x + 22 * S, gy - 70 * S, x + 12 * S, gy - 130 * S); g.stroke();
        g.fillStyle = css(dc(pal, 1), wt);
        for(let k = 0; k < 6; k++){ const a = -Math.PI / 2 + (k - 2.5) * 0.55 + Math.sin(sec + k) * 0.05; g.beginPath(); g.ellipse(x + 12 * S + Math.cos(a) * 34 * S, gy - 130 * S + Math.sin(a) * 18 * S + 10 * S, 38 * S, 6 * S, a, 0, 7); g.fill(); }
      });
    }
  },
  lv_rain: { mount: 0.5,
    ground(g, v, wt){
      const { gy, world, pal, pulse } = v;
      rep(world, 0.12, 120 * S, (x, i) => { const h = (60 + hash(i) * 120) * S; g.fillStyle = css(dc(pal, 0.7), wt); g.fillRect(x, gy - h, 100 * S, h); });
      rep(world, 0.2, 900 * S, (x) => {
        const cx = x + 400 * S, y = gy;
        g.globalCompositeOperation = "lighter"; glow(g, cx, y - 110 * S, 50 * S, pal.sunA, 0.25 * wt); g.globalCompositeOperation = "source-over";
        g.fillStyle = css(dc(pal, 1), wt); g.fillRect(cx - 2 * S, y - 120 * S, 4 * S, 120 * S);
        couple(g, cx + 90 * S, y, 84 * S, css(dc(pal, 1), wt));
        g.fillStyle = css(pal.crystal, (0.9 + 0.1 * pulse) * wt); g.beginPath(); g.arc(cx + 90 * S, y - 88 * S, 52 * S, Math.PI, 0); g.fill();
        g.strokeStyle = css(dc(pal, 1), wt); g.lineWidth = 2.5 * S; g.beginPath(); g.moveTo(cx + 90 * S, y - 88 * S); g.lineTo(cx + 90 * S, y - 48 * S); g.stroke();
      });
    },
    fx(g, v, wt){ drawRain(g, v, wt); }
  },
  lv_ferris: { mount: 0.35,
    ground(g, v, wt){
      const { gy, world, sec, pal, pulse } = v;
      rep(world, 0.07, 1300 * S, (x) => {
        const cx = x + 600 * S, R = gy * 0.34, cy = gy * 0.95 - R - 14 * S, rot = sec * 0.15;
        g.strokeStyle = css(mixRgb(dc(pal, 0.6), pal.line, 0.45), wt); g.lineWidth = 3.5 * S;
        g.beginPath(); g.moveTo(cx - R * 0.5, gy); g.lineTo(cx, cy); g.lineTo(cx + R * 0.5, gy); g.stroke();
        g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
        g.lineWidth = 1 * S;
        for(let k = 0; k < 12; k++){
          const a = rot + k / 12 * Math.PI * 2, px = cx + Math.cos(a) * R, py = cy + Math.sin(a) * R;
          g.strokeStyle = css(mixRgb(dc(pal, 0.6), pal.line, 0.3), 0.8 * wt); g.beginPath(); g.moveTo(cx, cy); g.lineTo(px, py); g.stroke();
          g.globalCompositeOperation = "lighter"; glow(g, px, py, 12 * S, k % 2 ? pal.crystal : pal.sunA, (0.5 + 0.4 * pulse) * wt); g.globalCompositeOperation = "source-over";
          g.fillStyle = css(dc(pal, 0.9), wt); g.fillRect(px - 5 * S, py + 2 * S, 10 * S, 8 * S);
        }
      });
      hills(g, v, 0.14, 0.95, 14, 0.97, 3.1, wt);
    }
  },
  lv_carousel: { mount: 0.5,
    ground(g, v, wt){
      const { gy, world, sec, pal, pulse } = v;
      rep(world, 0.12, 900 * S, (x) => {
        const cx = x + 420 * S, r = 120 * S, top = gy - 150 * S;
        for(let k = 0; k < 10; k++){ g.fillStyle = css(k % 2 ? pal.crystal : pal.sunA, 0.85 * wt); g.beginPath(); g.moveTo(cx, top - 50 * S); g.lineTo(cx - r + k * r / 5, top); g.lineTo(cx - r + (k + 1) * r / 5, top); g.closePath(); g.fill(); }
        g.fillStyle = css(dc(pal, 0.9), wt); g.fillRect(cx - r, top, r * 2, 10 * S); g.fillRect(cx - r, gy - 12 * S, r * 2, 12 * S);
        for(let k = 0; k < 6; k++){
          const ph = sec * 0.8 + k / 6 * Math.PI * 2, px = cx + Math.cos(ph) * r * 0.85, bob = Math.sin(sec * 3 + k) * 10 * S;
          if(Math.sin(ph) < 0) continue;
          g.fillStyle = css(dc(pal, 0.95), wt); g.fillRect(px - 1 * S, top + 10 * S, 2 * S, 120 * S);
          g.beginPath(); g.ellipse(px, gy - 70 * S + bob, 18 * S, 9 * S, 0, 0, 7); g.fill();
        }
        g.globalCompositeOperation = "lighter";
        for(let k = 0; k < 10; k++) glow(g, cx - r + k * r / 4.5, top + 5 * S, 10 * S, pal.sunA, (0.4 + 0.4 * pulse * (k % 2)) * wt);
        g.globalCompositeOperation = "source-over";
      });
    }
  },
  lv_canal: { mount: 0.8,
    ground(g, v, wt){
      const { gy, world, sec, pal } = v;
      seaBand(g, v, wt, gy * 0.86);
      rep(world, 0.1, 150 * S, (x, i) => {
        const h = (110 + hash(i) * 90) * S, w = 140 * S; g.fillStyle = css(dc(pal, 0.75), wt); g.fillRect(x, gy * 0.86 - h, w, h);
        g.fillStyle = css(pal.sunB, 0.6 * wt);
        for(let k = 0; k < 3; k++){ const wx = x + 18 * S + k * 42 * S, wy = gy * 0.86 - h + 24 * S; g.beginPath(); g.arc(wx + 8 * S, wy, 8 * S, Math.PI, 0); g.fill(); g.fillRect(wx, wy, 16 * S, 18 * S); }
      });
      rep(world, 0.28, 820 * S, (x, i) => {
        const cx = x + 400 * S, y = gy * 0.95 + Math.sin(sec * 1.2 + i) * 2 * S;
        g.fillStyle = css(dc(pal, 1), wt); g.beginPath(); g.moveTo(cx - 70 * S, y - 14 * S); g.quadraticCurveTo(cx, y + 6 * S, cx + 70 * S, y - 16 * S); g.lineTo(cx + 60 * S, y - 4 * S); g.lineTo(cx - 60 * S, y - 4 * S); g.closePath(); g.fill();
        couple(g, cx, y - 6 * S, 46 * S, css(dc(pal, 1), wt));
        g.strokeStyle = css(dc(pal, 1), wt); g.lineWidth = 2 * S; g.beginPath(); g.moveTo(cx + 50 * S, y - 50 * S); g.lineTo(cx + 66 * S, y + 4 * S); g.stroke();
      });
    }
  },
  lv_rooftop: { mount: 0.8,
    sky(g, v, wt){ moon(g, v, wt, W * 0.78, v.gy * 0.22, 26 * S); },
    ground(g, v, wt){
      const { gy, world, pal, sec } = v;
      rep(world, 0.05, 60 * S, (x, i) => {
        const h = (60 + hash(i * 1.3) * 140) * S; g.fillStyle = css(dc(pal, 0.65), wt); g.fillRect(x, gy * 0.86 - h, 52 * S, h + gy * 0.14);
        g.fillStyle = css(pal.sunB, 0.35 * wt);
        for(let k = 0; k < 6; k++) if(hash(i * 11 + k + Math.floor(sec * 0.2)) > 0.55) g.fillRect(x + 8 * S + (k % 3) * 14 * S, gy * 0.86 - h + 12 * S + Math.floor(k / 3) * 20 * S, 6 * S, 8 * S);
      });
      g.fillStyle = css(dc(pal, 1), wt); g.fillRect(0, gy * 0.92, W, gy * 0.08);
      rep(world, 0.3, 700 * S, (x) => { stringLights(g, v, wt, x, gy * 0.72, x + 700 * S, gy * 0.72, 34 * S, 14, pal.sunA); g.fillStyle = css(dc(pal, 1), wt); g.fillRect(x - 2 * S, gy * 0.72, 4 * S, gy * 0.2); couple(g, x + 350 * S, gy * 0.92, 66 * S, css(dc(pal, 1), wt)); });
    }
  },
  lv_tulip: { mount: 0.7,
    ground(g, v, wt){
      const { gy, world, sec, pal } = v;
      hills(g, v, 0.04, 0.5, 20, 0.9, 0.4, wt, 0.0009);
      rep(world, 0.05, 1100 * S, (x) => {
        const cx = x + 500 * S, by = gy * 0.88; g.fillStyle = css(dc(pal, 0.7), wt);
        g.beginPath(); g.moveTo(cx - 18 * S, by); g.lineTo(cx - 12 * S, by - 90 * S); g.lineTo(cx + 12 * S, by - 90 * S); g.lineTo(cx + 18 * S, by); g.closePath(); g.fill();
        g.strokeStyle = css(dc(pal, 0.7), wt); g.lineWidth = 5 * S;
        for(let k = 0; k < 4; k++){ const a = sec * 0.6 + k * Math.PI / 2; g.beginPath(); g.moveTo(cx, by - 86 * S); g.lineTo(cx + Math.cos(a) * 60 * S, by - 86 * S + Math.sin(a) * 60 * S); g.stroke(); }
      });
      for(const [par, depth, unit, sc] of [[0.14, 0.8, 22, 1], [0.3, 1, 32, 1.7]]){
        rep(world, par, unit * S, (x, i) => {
          const h = (16 + hash(i) * 10) * S * sc, row = mod(Math.floor(i / 9), 3);
          g.strokeStyle = css(dc(pal, depth), wt); g.lineWidth = 1.5 * S; g.beginPath(); g.moveTo(x, gy); g.lineTo(x, gy - h); g.stroke();
          g.fillStyle = css(mixRgb([pal.crystal, pal.sunB, pal.sunA][row], dc(pal, depth), 0.35 * (1 - depth) + 0.1), wt);
          g.beginPath(); g.moveTo(x - 4 * S * sc, gy - h); g.lineTo(x - 4 * S * sc, gy - h - 7 * S * sc); g.lineTo(x - 1.3 * S * sc, gy - h - 4 * S * sc); g.lineTo(x, gy - h - 8 * S * sc); g.lineTo(x + 1.3 * S * sc, gy - h - 4 * S * sc); g.lineTo(x + 4 * S * sc, gy - h - 7 * S * sc); g.lineTo(x + 4 * S * sc, gy - h); g.closePath(); g.fill();
        });
      }
    }
  },
  lv_lavender: { mount: 0.6,
    ground(g, v, wt){
      const { gy, world, sec, pal } = v;
      hills(g, v, 0.05, 0.55, 40, 0.88, 1.1, wt, 0.0008);
      for(const [par, depth, unit] of [[0.12, 0.75, 10], [0.24, 1, 14]]){
        g.strokeStyle = css(mixRgb(pal.crystal, dc(pal, depth), 0.4), wt); g.lineWidth = 2.5 * S; g.beginPath();
        const tops = [];
        rep(world, par, unit * 2.6 * S, (x, i) => { const h = (24 + hash(i) * 26) * S * (depth + 0.2), sw = Math.sin(sec * 1.4 + i * 0.3) * 3 * S; g.moveTo(x, gy); g.quadraticCurveTo(x, gy - h * 0.5, x + sw, gy - h); tops.push([x + sw, gy - h, i]); });
        g.stroke();
        for(const [x, y, i] of tops){ const r = (7 + hash(i * 3) * 6) * S * depth * (1 + 0.08 * v.pulse); g.fillStyle = css(mixRgb(pal.crystal, pal.sunA, 0.25 * mod(i, 3)), wt); for(let k = 0; k < 5; k++){ const a = k / 5 * Math.PI * 2 + i; g.beginPath(); g.arc(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * 0.6, 0, 7); g.fill(); } g.fillStyle = css(pal.sunA, wt); g.beginPath(); g.arc(x, y, r * 0.3, 0, 7); g.fill(); }
      }
    },
    fx(g, v, wt){ drawPetals(g, v, wt * 0.5); }
  },
  lv_cupid: { mount: 0.4,
    sky(g, v, wt){
      const { gy, sec, pal } = v;
      for(let i = 0; i < 6; i++){
        const T = 3 + hash(i) * 2, t = mod(sec + hash(i + 2) * T, T) / T, x = lerp(-80 * S, W + 80 * S, t), y = gy * (0.15 + hash(i + 4) * 0.4) + Math.sin(t * Math.PI) * -30 * S;
        g.save(); g.translate(x, y); g.rotate(-0.12); g.scale(1.9, 1.9);
        g.strokeStyle = css(pal.sunA, 0.9 * wt); g.lineWidth = 2 * S; g.beginPath(); g.moveTo(-40 * S, 0); g.lineTo(18 * S, 0); g.stroke();
        g.fillStyle = css(pal.crystal, wt); heartPath(g, 22 * S, 0, 6 * S); g.fill();
        g.fillStyle = css(pal.sunA, 0.8 * wt); g.beginPath(); g.moveTo(-40 * S, 0); g.lineTo(-48 * S, -6 * S); g.lineTo(-34 * S, 0); g.lineTo(-48 * S, 6 * S); g.closePath(); g.fill();
        g.restore();
      }
    },
    ground(g, v, wt){ hills(g, v, 0.06, 0.7, 28, 0.95, 2.9, wt); hills(g, v, 0.14, 0.95, 16, 0.98, 1.4, wt); },
    fx(g, v, wt){ floatHearts(g, v, wt * 0.4, 12); }
  },
  lv_letters: { mount: 0.4,
    sky(g, v, wt){
      const { gy, sec, pal, world } = v;
      for(let i = 0; i < 14; i++){
        const x = mod(hash(i * 2.9) * W * 1.3 - sec * (20 + hash(i) * 20) * S - world * 0.04, W + 80) - 40, y = gy * (0.1 + hash(i + 3) * 0.6) + Math.sin(sec * 0.9 + i) * 14 * S, s = (10 + hash(i + 6) * 8) * S;
        g.save(); g.translate(x, y); g.rotate(Math.sin(sec * 0.7 + i) * 0.3);
        g.fillStyle = css(pal.sunA, 0.92 * wt); g.fillRect(-s, -s * 0.65, s * 2, s * 1.3);
        g.strokeStyle = css(dc(pal, 0.5), 0.6 * wt); g.lineWidth = 1 * S; g.beginPath(); g.moveTo(-s, -s * 0.65); g.lineTo(0, s * 0.1); g.lineTo(s, -s * 0.65); g.stroke();
        g.fillStyle = css(pal.crystal, wt); heartPath(g, 0, s * 0.05, s * 0.28); g.fill();
        g.restore();
      }
    },
    ground(g, v, wt){ hills(g, v, 0.06, 0.7, 26, 0.95, 0.9, wt); }
  },
  lv_window: { mount: 0.6,
    sky(g, v, wt){
      const { gy, world, pal, pulse, sec } = v;
      rep(world, 0.02, 1500 * S, (x) => {
        const cx = x + 700 * S, cy = gy * 0.42, R = gy * 0.26;
        g.fillStyle = css(dc(pal, 0.8), wt); g.beginPath(); g.moveTo(cx - R * 1.2, gy); g.lineTo(cx - R * 1.2, cy); g.arc(cx, cy, R * 1.2, Math.PI, 0); g.lineTo(cx + R * 1.2, gy); g.closePath(); g.fill();
        g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip();
        for(let k = 0; k < 12; k++){ const a0 = k / 12 * Math.PI * 2 + sec * 0.05; g.fillStyle = css([pal.crystal, pal.sunB, pal.accent, pal.line][k % 4], (0.55 + 0.3 * pulse) * wt); g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, a0, a0 + Math.PI / 6); g.closePath(); g.fill(); }
        g.restore();
        g.strokeStyle = css(dc(pal, 0.9), wt); g.lineWidth = 4 * S; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
        g.fillStyle = css(pal.sunA, 0.95 * wt); heartPath(g, cx, cy, R * 0.3); g.fill();
        g.globalCompositeOperation = "lighter"; glow(g, cx, cy + R * 1.4, R * 1.4, pal.crystal, 0.18 * wt); g.globalCompositeOperation = "source-over";
      });
    }
  },
  lv_stars: { mount: 0.4,
    sky(g, v, wt){
      const { gy, world, pal, sec, pulse } = v;
      rep(world, 0.015, 900 * S, (x, i) => {
        const cx = x + 400 * S, cy = gy * (0.3 + hash(i) * 0.1), s = 150 * S, pts = [];
        for(let k = 0; k < 14; k++){ const t = k / 14 * Math.PI * 2; pts.push([cx + 16 * Math.pow(Math.sin(t), 3) * s / 16, cy - (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * s / 16]); }
        g.strokeStyle = css(pal.sunA, 0.35 * wt); g.lineWidth = 1.5 * S; g.beginPath(); pts.forEach(([px, py], k) => k ? g.lineTo(px, py) : g.moveTo(px, py)); g.closePath(); g.stroke();
        g.globalCompositeOperation = "lighter"; for(const [px, py] of pts) glow(g, px, py, 12 * S, pal.sunA, (0.7 + 0.3 * pulse) * wt); g.globalCompositeOperation = "source-over";
      });
      for(let j = 0; j < 2; j++){
        const t = mod(sec * 0.25 + j * 0.5, 1); if(t > 0.25) continue;
        const k = t / 0.25, x = lerp(W * (0.2 + j * 0.3), W * (0.45 + j * 0.3), k), y = lerp(gy * 0.08, gy * 0.3, k);
        g.strokeStyle = css(pal.crystal, (1 - k) * wt); g.lineWidth = 2 * S; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 60 * S, y - 26 * S); g.stroke();
      }
    },
    ground(g, v, wt){ hills(g, v, 0.05, 0.85, 30, 0.95, 3.7, wt); }
  },
  lv_hotair: { mount: 0.4,
    sky(g, v, wt){
      const { gy, sec, pal, world } = v;
      for(let i = 0; i < 7; i++){
        const x = mod(hash(i * 5.3) * W * 1.4 - world * (0.02 + hash(i) * 0.03) - sec * 6 * S, W + 200) - 100, y = gy * (0.18 + hash(i + 1) * 0.45) + Math.sin(sec * 0.5 + i) * 12 * S, s = (18 + hash(i + 2) * 26) * S;
        g.fillStyle = css([pal.crystal, pal.sunB, pal.line][mod(i, 3)], 0.92 * wt); heartPath(g, x, y, s); g.fill();
        g.strokeStyle = css(pal.sunA, 0.4 * wt); g.lineWidth = 1 * S; g.beginPath(); g.moveTo(x - s * 0.3, y + s * 0.6); g.lineTo(x - s * 0.2, y + s * 1.2); g.moveTo(x + s * 0.3, y + s * 0.6); g.lineTo(x + s * 0.2, y + s * 1.2); g.stroke();
        g.fillStyle = css(dc(pal, 0.8), wt); g.fillRect(x - s * 0.22, y + s * 1.2, s * 0.44, s * 0.3);
      }
    },
    ground(g, v, wt){ hills(g, v, 0.05, 0.6, 34, 0.94, 2.2, wt); hills(g, v, 0.12, 0.9, 20, 0.98, 0.6, wt); }
  },
  lv_arch: { mount: 0.55,
    ground(g, v, wt){
      const { gy, world, pal, pulse } = v;
      hills(g, v, 0.05, 0.6, 22, 0.94, 1.9, wt);
      rep(world, 0.18, 1000 * S, (x, i) => {
        const cx = x + 460 * S, R = 140 * S, top = gy - 270 * S;
        g.strokeStyle = css(dc(pal, 0.9), wt); g.lineWidth = 6 * S; g.beginPath(); g.moveTo(cx - R, gy); g.lineTo(cx - R, top + R); g.arc(cx, top + R, R, Math.PI, 0); g.lineTo(cx + R, gy); g.stroke();
        for(let k = 0; k <= 20; k++){ const a = Math.PI + k / 20 * Math.PI, px = cx + Math.cos(a) * R, py = top + R + Math.sin(a) * R; rose(g, px, py, (9 + hash(i + k) * 3 + pulse * 1.5) * S, k % 2 ? pal.sunA : pal.crystal, dc(pal, 0.9), wt); }
        for(let k = 0; k < 7; k++){ rose(g, cx - R, gy - k * 30 * S - 20 * S, 8 * S, pal.crystal, dc(pal, 0.9), wt); rose(g, cx + R, gy - k * 30 * S - 20 * S, 8 * S, pal.crystal, dc(pal, 0.9), wt); }
      });
    },
    fx(g, v, wt){ drawPetals(g, v, wt * 0.7); }
  },
  lv_candy: { mount: 0.7,
    ground(g, v, wt){
      const { gy, world, pal, sec, pulse } = v;
      hills(g, v, 0.05, 0.5, 30, 0.92, 1.3, wt);
      g.font = `700 ${Math.round(11 * S)}px Inter, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
      const words = ["BE MINE", "LOVE", "XOXO", "HUG ME", "MY LOVE", "TRUE", "CUTIE", "KISS"];
      for(const [par, unit, sc] of [[0.14, 120, 1.1], [0.28, 190, 1.6]]){
        rep(world, par, unit * S, (x, i) => {
          const s = (24 + hash(i) * 10) * S * sc, y = gy - s * 0.55, rot = (hash(i + 3) - 0.5) * 0.6;
          g.save(); g.translate(x, y); g.rotate(rot);
          g.fillStyle = css(mixRgb([pal.crystal, pal.sunA, pal.line, pal.accent][mod(i, 4)], [255, 255, 255], 0.35), wt); heartPath(g, 0, 0, s * (1 + 0.05 * pulse)); g.fill();
          g.fillStyle = css(dc(pal, 0.4), 0.85 * wt); g.fillText(words[(i % words.length + words.length) % words.length], 0, 0);
          g.restore();
        });
      }
    },
    fx(g, v, wt){ floatHearts(g, v, wt * 0.5, 14, v.pal.sunA); }
  },
  lv_meadow: { mount: 0.5,
    ground(g, v, wt){
      const { gy, world, sec, pal } = v;
      hills(g, v, 0.05, 0.7, 26, 0.94, 2.6, wt);
      g.strokeStyle = css(dc(pal, 1), 0.9 * wt); g.lineWidth = 1.2 * S; g.beginPath();
      rep(world, 0.3, 7 * S, (x, i) => { const h = (10 + hash(i) * 18) * S; g.moveTo(x, gy); g.lineTo(x + Math.sin(sec * 1.3 + i * 0.4) * 3 * S, gy - h); });
      g.stroke();
      rep(world, 0.12, 1200 * S, (x) => couple(g, x + 500 * S, gy * 0.95, 72 * S, css(dc(pal, 0.95), wt)));
    },
    fx(g, v, wt){
      drawFireflies(g, v, wt);
      const { gy, sec, pal, pulse } = v, t = mod(sec, 12);
      if(t < 3){   // every 12 s the fireflies gather into a heart for a moment
        const a = Math.sin(t / 3 * Math.PI) * wt; g.globalCompositeOperation = "lighter";
        for(let k = 0; k < 24; k++){ const th = k / 24 * Math.PI * 2; glow(g, W * 0.5 + 16 * Math.pow(Math.sin(th), 3) * 4 * S, gy * 0.35 - (13 * Math.cos(th) - 5 * Math.cos(2 * th) - 2 * Math.cos(3 * th) - Math.cos(4 * th)) * 4 * S, 9 * S, pal.accent, (0.7 + 0.3 * pulse) * a); }
        g.globalCompositeOperation = "source-over";
      }
    }
  },
  lv_neon: { mount: 0.8,
    ground(g, v, wt){
      const { gy, world, pal, pulse, sec } = v;
      rep(world, 0.1, 140 * S, (x, i) => {
        const h = (100 + hash(i * 1.7) * 160) * S; g.fillStyle = css(dc(pal, 0.85), wt); g.fillRect(x, gy - h, 120 * S, h);
        if(hash(i * 3.3) < 0.45) return;
        const on = hash(i * 7 + Math.floor(sec * 2)) > 0.08 ? 1 : 0.2, cx = x + 60 * S, cy = gy - h + 48 * S;
        g.globalCompositeOperation = "lighter"; glow(g, cx, cy, 80 * S, pal.crystal, (0.4 + 0.4 * pulse) * on * wt); g.globalCompositeOperation = "source-over";
        g.strokeStyle = css(mixRgb(pal.crystal, [255, 255, 255], 0.45), on * wt); g.lineWidth = 4 * S; heartPath(g, cx, cy, 32 * S); g.stroke();
      });
      g.strokeStyle = css(pal.crystal, 0.35 * wt); g.lineWidth = 1 * S; g.beginPath();
      for(let k = 0; k < 6; k++){ const y = gy - k * k * 2 * S; g.moveTo(0, y); g.lineTo(W, y); }
      g.stroke();
    }
  },
  lv_bloom: { mount: 0.4,
    sky(g, v, wt){
      const { gy, pal, pulse, sec, hyper } = v, cx = W * 0.5, cy = gy * 0.42, R = Math.min(W, gy) * (0.17 + 0.02 * pulse + 0.03 * (hyper || 0));
      g.globalCompositeOperation = "lighter"; glow(g, cx, cy, R * 2.6, pal.crystal, (0.25 + 0.2 * pulse) * wt); g.globalCompositeOperation = "source-over";
      for(const [n, rr, col, sp] of [[10, 1, pal.crystal, 0.05], [8, 0.72, pal.sunB, -0.08], [6, 0.45, pal.sunA, 0.12]]){
        g.fillStyle = css(col, 0.8 * wt);
        for(let k = 0; k < n; k++){ const a = sec * sp + k / n * Math.PI * 2; g.save(); g.translate(cx, cy); g.rotate(a); g.beginPath(); g.ellipse(0, -R * rr * 0.55, R * rr * 0.22, R * rr * 0.55, 0, 0, 7); g.fill(); g.restore(); }
      }
      g.fillStyle = css(pal.sunA, wt); heartPath(g, cx, cy, R * 0.14); g.fill();
    },
    ground(g, v, wt){ hills(g, v, 0.06, 0.75, 24, 0.95, 4.4, wt); },
    fx(g, v, wt){ drawPetals(g, v, wt * 0.6); }
  },
});

refreshMenuWorlds();
