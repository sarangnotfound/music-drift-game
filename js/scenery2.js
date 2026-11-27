"use strict";
/* Extra sceneries: Mirage, Canopy, Nightdrive, Abyss, Sky Isles. Same rules as
   scenery.js — silhouettes coloured by depth (haze → ridge), light used sparingly. */

const depthCol = (pal, d) => mixRgb(pal.haze, pal.ridge, d);

/* ---------- Mirage: rolling dunes, cacti, heat shimmer ---------- */
function drawDunes(g, v, wt){
  const { gy, world, pal, sec } = v;
  const layers = [[0.03, 0.35, 70, 1.1, 0.84], [0.08, 0.55, 54, 2.7, 0.89], [0.15, 0.78, 40, 4.3, 0.94], [0.26, 1, 28, 6.1, 0.985]];
  for(const [par, depth, amp, seed, base] of layers){
    g.fillStyle = css(depthCol(pal, depth), wt); g.beginPath(); g.moveTo(-10, gy);
    const a = amp * S;
    for(let x = -10; x <= W + 16; x += 14){
      const xx = x + world * par;
      g.lineTo(x, gy * base - a * (0.55 + 0.45 * Math.sin(xx * 0.0018 + seed)) - a * 0.3 * Math.sin(xx * 0.0047 + seed * 1.7));
    }
    g.lineTo(W + 16, gy); g.closePath(); g.fill();
    if(depth === 1){ // saguaro silhouettes on the nearest dune
      const unit = 340 * S, off = world * par, i0 = Math.floor(off / unit) - 1;
      g.fillStyle = css(depthCol(pal, 1.15), wt);
      for(let i = i0; i < i0 + Math.ceil(W / unit) + 3; i++){
        if(hash(i * 1.3) < 0.45) continue;
        const x = i * unit - off + hash(i) * 120 * S, h = (34 + hash(i + 2) * 26) * S, y = gy * base - 6 * S;
        g.fillRect(x - 3 * S, y - h, 6 * S, h);
        g.fillRect(x - 12 * S, y - h * 0.65, 4 * S, h * 0.35); g.fillRect(x - 12 * S, y - h * 0.65, 10 * S, 4 * S);
        g.fillRect(x + 8 * S, y - h * 0.8, 4 * S, h * 0.3); g.fillRect(x + 2 * S, y - h * 0.55, 10 * S, 4 * S);
      }
    }
  }
  // heat shimmer
  g.strokeStyle = css(pal.sunA, 0.1 * wt); g.lineWidth = 1;
  for(let j = 0; j < 4; j++){
    const y0 = gy * (0.8 + j * 0.035); g.beginPath();
    for(let x = 0; x <= W; x += 20){ const y = y0 + Math.sin(x * 0.03 + sec * 3 + j) * 1.5 * S; x ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
  }
}

/* ---------- Canopy: jungle trees, vines, fireflies ---------- */
function drawCanopy(g, v, wt){
  const { gy, world, pal, sec } = v;
  for(const [par, depth, unit0, hMin, hMax] of [[0.08, 0.55, 90, 0.35, 0.6], [0.2, 0.85, 120, 0.45, 0.8]]){
    const unit = unit0 * S, off = world * par, i0 = Math.floor(off / unit) - 2;
    const col = css(depthCol(pal, depth), wt);
    g.fillStyle = col; g.strokeStyle = col;
    for(let i = i0; i < i0 + Math.ceil(W / unit) + 4; i++){
      const x = i * unit - off + hash(i + depth) * 40 * S, h = gy * (hMin + hash(i * 2.1 + depth) * (hMax - hMin));
      g.lineWidth = (5 + hash(i + 3) * 5) * S;
      g.beginPath(); g.moveTo(x, gy); g.quadraticCurveTo(x + (hash(i + 5) - 0.5) * 30 * S, gy - h * 0.6, x + (hash(i + 6) - 0.5) * 20 * S, gy - h); g.stroke();
      for(let k = 0; k < 5; k++){
        const cx = x + (hash(i * 7 + k) - 0.5) * 90 * S, cy = gy - h + (hash(i * 9 + k) - 0.5) * 40 * S, r = (26 + hash(i * 3 + k) * 26) * S;
        g.beginPath(); g.ellipse(cx, cy, r * 1.3, r * 0.8, 0, 0, 7); g.fill();
      }
    }
  }
  // hanging vines from the top
  g.strokeStyle = css(depthCol(pal, 1.1), 0.9 * wt); g.lineWidth = 2 * S;
  const unit = 70 * S, off = world * 0.45, i0 = Math.floor(off / unit) - 1;
  for(let i = i0; i < i0 + Math.ceil(W / unit) + 2; i++){
    if(hash(i * 4.4) < 0.4) continue;
    const x = i * unit - off, len = (40 + hash(i) * 120) * S, sway = Math.sin(sec * 1.2 + i) * 8 * S;
    g.beginPath(); g.moveTo(x, -5); g.quadraticCurveTo(x + sway, len * 0.5, x + sway * 1.5, len); g.stroke();
    g.fillStyle = css(depthCol(pal, 1.1), 0.9 * wt); g.beginPath(); g.ellipse(x + sway * 1.5, len, 5 * S, 3 * S, 0.5, 0, 7); g.fill();
  }
}
function drawFireflies(g, v, wt){
  const { gy, sec, pal, pulse } = v;
  g.globalCompositeOperation = "lighter";
  for(let i = 0; i < 40; i++){
    const x = mod(hash(i) * W + Math.sin(sec * 0.4 + i) * 60 * S - sec * 14 * S, W);
    const y = gy * (0.45 + hash(i + 3) * 0.5) + Math.sin(sec * 0.9 + i * 2) * 16 * S;
    const blink = Math.max(0, Math.sin(sec * (1 + hash(i + 5) * 2) + i)) * (0.6 + 0.4 * pulse);
    if(blink < 0.05) continue;
    const r = 10 * S, gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, css(pal.accent, 0.8 * blink * wt)); gr.addColorStop(1, css(pal.accent, 0));
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.globalCompositeOperation = "source-over";
}

/* ---------- Nightdrive: highway lights + passing street lamps ---------- */
function drawDrive(g, v, wt){
  const { gy, world, pal, sec } = v;
  // far highway with streaming car lights
  const hy = gy - 8 * S;
  g.fillStyle = css(depthCol(pal, 0.7), wt); g.fillRect(0, hy - 2 * S, W, 5 * S);
  g.globalCompositeOperation = "lighter";
  for(let i = 0; i < 40; i++){
    const dir = i % 2 ? 1 : -1, sp = (60 + hash(i) * 80) * S;
    const x = mod(hash(i + 7) * W + dir * sec * sp - world * 0.05, W);
    g.fillStyle = dir > 0 ? `rgba(255,240,220,${0.8 * wt})` : `rgba(255,60,70,${0.8 * wt})`;
    g.fillRect(x, hy + (dir > 0 ? -1 : 1) * S, 3 * S, 1.5 * S);
  }
  g.globalCompositeOperation = "source-over";
  // street lamps rushing past in the foreground
  const unit = 300 * S, off = world * 0.85, i0 = Math.floor(off / unit) - 1;
  for(let i = i0; i < i0 + Math.ceil(W / unit) + 2; i++){
    const x = i * unit - off, top = gy - 190 * S;
    g.globalCompositeOperation = "lighter";
    const cone = g.createRadialGradient(x - 26 * S, top + 6 * S, 0, x - 26 * S, gy, 200 * S);
    cone.addColorStop(0, css(pal.sunB, 0.28 * wt)); cone.addColorStop(1, css(pal.sunB, 0));
    g.fillStyle = cone; g.beginPath(); g.moveTo(x - 30 * S, top + 6 * S); g.lineTo(x - 110 * S, gy); g.lineTo(x + 50 * S, gy); g.closePath(); g.fill();
    const halo = g.createRadialGradient(x - 26 * S, top + 4 * S, 0, x - 26 * S, top + 4 * S, 26 * S);
    halo.addColorStop(0, css(pal.sunA, 0.7 * wt)); halo.addColorStop(1, css(pal.sunB, 0));
    g.fillStyle = halo; g.fillRect(x - 52 * S, top - 22 * S, 52 * S, 52 * S);
    g.globalCompositeOperation = "source-over";
    g.fillStyle = css(depthCol(pal, 1.2), wt);
    g.fillRect(x - 2 * S, top, 4 * S, gy - top);
    g.fillRect(x - 30 * S, top, 30 * S, 3 * S);
    g.fillRect(x - 36 * S, top, 14 * S, 6 * S);
  }
}

/* ---------- Abyss: god rays, reef, jellyfish, bubbles ---------- */
function drawAbyssRays(g, v, wt){
  const { gy, sec, pal } = v;
  g.globalCompositeOperation = "lighter";
  for(let i = 0; i < 6; i++){
    const x = W * (0.1 + i * 0.17) + Math.sin(sec * 0.3 + i) * 40 * S, w0 = (30 + hash(i) * 40) * S, lean = 120 * S;
    const gr = g.createLinearGradient(0, 0, 0, gy);
    gr.addColorStop(0, css(pal.sunA, 0.16 * wt)); gr.addColorStop(1, css(pal.sunA, 0));
    g.fillStyle = gr; g.beginPath(); g.moveTo(x - w0 / 2, 0); g.lineTo(x + w0 / 2, 0); g.lineTo(x + lean + w0 * 1.5, gy); g.lineTo(x + lean - w0, gy); g.closePath(); g.fill();
  }
  // jellyfish
  for(let i = 0; i < 5; i++){
    const x = mod(hash(i) * W - sec * 10 * S, W + 100) - 50, y = gy * (0.25 + hash(i + 2) * 0.4) + Math.sin(sec * 0.8 + i) * 20 * S;
    const r = (14 + hash(i + 4) * 12) * S, squeeze = 1 + 0.15 * Math.sin(sec * 2.4 + i);
    const gr = g.createRadialGradient(x, y, 0, x, y, r * 2.5);
    gr.addColorStop(0, css(pal.crystal, 0.35 * wt)); gr.addColorStop(1, css(pal.crystal, 0));
    g.fillStyle = gr; g.fillRect(x - r * 2.5, y - r * 2.5, r * 5, r * 5);
    g.fillStyle = css(pal.accent, 0.5 * wt); g.beginPath(); g.ellipse(x, y, r * squeeze, r * 0.7 / squeeze, 0, Math.PI, 0); g.fill();
    g.strokeStyle = css(pal.accent, 0.35 * wt); g.lineWidth = 1 * S;
    for(let k = 0; k < 4; k++){
      const tx = x - r * 0.6 + k * r * 0.4; g.beginPath(); g.moveTo(tx, y);
      for(let s = 1; s <= 6; s++) g.lineTo(tx + Math.sin(sec * 2 + s + k) * 4 * S, y + s * 7 * S);
      g.stroke();
    }
  }
  g.globalCompositeOperation = "source-over";
}
function drawReef(g, v, wt){
  const { gy, world, pal } = v;
  for(const [par, depth, unit0, hMax] of [[0.1, 0.6, 60, 70], [0.22, 1, 46, 46]]){
    const unit = unit0 * S, off = world * par, i0 = Math.floor(off / unit) - 1;
    g.fillStyle = css(depthCol(pal, depth), wt);
    g.beginPath(); g.moveTo(-10, gy);
    for(let i = i0; i < i0 + Math.ceil(W / unit) + 3; i++){
      const x = i * unit - off, h = (10 + hash(i * 1.9 + depth) * hMax) * S;
      g.lineTo(x, gy - h * 0.4); g.quadraticCurveTo(x + unit * 0.25, gy - h * 1.2, x + unit * 0.5, gy - h);
    }
    g.lineTo(W + 10, gy); g.closePath(); g.fill();
    // kelp
    g.strokeStyle = css(depthCol(pal, depth * 1.1), wt); g.lineWidth = 3 * S;
    for(let i = i0; i < i0 + Math.ceil(W / unit) + 3; i++){
      if(hash(i * 5.5 + depth) < 0.6) continue;
      const x = i * unit - off, h = (40 + hash(i) * 80) * S;
      g.beginPath(); g.moveTo(x, gy);
      for(let s = 1; s <= 8; s++) g.lineTo(x + Math.sin(v.sec * 1.3 + s * 0.6 + i) * 6 * S, gy - h * s / 8);
      g.stroke();
    }
  }
}
function drawBubbles(g, v, wt){
  const { sec } = v;
  g.strokeStyle = `rgba(220,250,255,${0.35 * wt})`; g.lineWidth = 1 * S;
  for(let i = 0; i < 45; i++){
    const r = (2 + hash(i + 1) * 4) * S, y = H - mod(hash(i + 9) * H + sec * (40 + hash(i + 3) * 50) * S, H + 20);
    const x = mod(hash(i) * W + Math.sin(sec * 2 + i) * 8 * S, W);
    g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
  }
}

/* ---------- Sky Isles: cloud banks + floating islands ---------- */
function drawIsles(g, v, wt){
  const { gy, world, pal, sec } = v;
  const cloud = (x, y, s, a, col) => {
    g.fillStyle = css(col, a);
    for(let k = 0; k < 5; k++){ g.beginPath(); g.ellipse(x + (k - 2) * 34 * s, y - Math.sin(k * 1.3) * 10 * s, 46 * s, 22 * s, 0, 0, 7); g.fill(); }
  };
  // far cloud bank
  for(let i = -1; i < 8; i++){
    const x = mod(i * 260 * S - world * 0.02 - sec * 6 * S, W + 400) - 200;
    cloud(x, gy * (0.62 + hash(i) * 0.12), S * (1 + hash(i + 3)), 0.35 * wt, mixRgb(pal.haze, pal.sunA, 0.3));
  }
  // floating islands
  for(const [par, depth, unit0, yy, sc] of [[0.05, 0.55, 420, 0.38, 0.7], [0.12, 0.85, 520, 0.55, 1]]){
    const unit = unit0 * S, off = world * par, i0 = Math.floor(off / unit) - 1;
    for(let i = i0; i < i0 + Math.ceil(W / unit) + 2; i++){
      if(hash(i * 2.2 + depth) < 0.3) continue;
      const w = (120 + hash(i) * 120) * S * sc, x = i * unit - off + hash(i + 1) * 80 * S;
      const y = gy * (yy + (hash(i + 2) - 0.5) * 0.12) + Math.sin(sec * 0.5 + i) * 6 * S, d = w * (0.45 + hash(i + 4) * 0.3);
      const col = css(depthCol(pal, depth), wt);
      g.fillStyle = col; g.beginPath();
      g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(x + w * 0.78, y + d * 0.4); g.lineTo(x + w * 0.55, y + d); g.lineTo(x + w * 0.35, y + d * 0.55); g.lineTo(x + w * 0.15, y + d * 0.35); g.closePath(); g.fill();
      g.fillStyle = css(mixRgb(depthCol(pal, depth), pal.crystal, 0.35), wt); g.fillRect(x - 2 * S, y - 4 * S, w + 4 * S, 5 * S); // grass lip
      g.fillStyle = col;
      for(let k = 0; k < 3; k++){ const tx = x + w * (0.2 + k * 0.28), th = (18 + hash(i * 3 + k) * 22) * S * sc; g.fillRect(tx - 1.5 * S, y - th, 3 * S, th); g.beginPath(); g.arc(tx, y - th, 9 * S * sc, 0, 7); g.fill(); }
      g.strokeStyle = col; g.lineWidth = 1 * S;
      for(let k = 0; k < 4; k++){ const rx = x + w * (0.3 + k * 0.1); g.beginPath(); g.moveTo(rx, y + d * 0.5); g.lineTo(rx + Math.sin(sec + k) * 3 * S, y + d * 0.5 + (20 + k * 8) * S); g.stroke(); }
    }
  }
  // near cloud floor hiding the horizon
  for(let i = -1; i < 10; i++){
    const x = mod(i * 200 * S - world * 0.25, W + 300) - 150;
    cloud(x, gy - 10 * S + hash(i) * 14 * S, S * (1.2 + hash(i + 5) * 0.6), 0.85 * wt, mixRgb(pal.haze, pal.sunA, 0.5));
  }
  // birds
  g.strokeStyle = css(depthCol(pal, 1), 0.8 * wt); g.lineWidth = 1.5 * S;
  for(let i = 0; i < 5; i++){
    const x = mod(hash(i) * W - sec * (30 + hash(i + 1) * 20) * S, W + 40) - 20, y = gy * (0.2 + hash(i + 2) * 0.2), f = Math.sin(sec * 8 + i) * 4 * S;
    g.beginPath(); g.moveTo(x - 7 * S, y - f); g.lineTo(x, y); g.lineTo(x + 7 * S, y - f); g.stroke();
  }
}
