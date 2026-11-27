"use strict";
/* Effects. Tuned, not piled on: every effect scales with Settings.fx, flashes
   respect "Reduce flashing", camera shake can be turned off. */

const FX = {
  parts: [], waves: [],
  shake: 0, flash: 0, flashCol: [255, 255, 255], zoom: 0, missVig: 0, chroma: 0,
  banner: null,   // {title, sub, age, col}
  card: null,     // world chapter card {index, name, age}
  beams: [], rings: [], warning: null, slam: null, warp: 0,
  punch: null,    // camera slam {age, amp}: drops and overdrive beats (motion instead of on-screen text)
  streaks: null,  // radial speed lines {age}
  reset(){
    this.parts.length = 0; this.waves.length = 0; this.beams.length = 0; this.rings.length = 0;
    this.shake = this.flash = this.zoom = this.missVig = this.chroma = this.warp = 0; this.banner = this.card = this.warning = this.slam = this.punch = this.streaks = null;
  }
};

function burst(x, y, col, n, power = 1, shards = false){
  n = Math.round(n * (0.4 + 0.6 * Settings.k));
  for(let i = 0; i < n; i++){
    const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.6, v = (90 + Math.random() * 240) * S * power;
    FX.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, decay: 1.6 + Math.random() * 1.2,
      col, r: (shards ? 4 + Math.random() * 5 : 1.5 + Math.random() * 1.8) * S, shard: shards, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14 });
  }
  if(FX.parts.length > 500) FX.parts.splice(0, FX.parts.length - 500);
}
function dust(x, y, col){
  for(let i = 0; i < 6; i++){
    const dir = i < 3 ? -1 : 1;
    FX.parts.push({ x, y: y - 2 * S, vx: dir * (30 + Math.random() * 70) * S, vy: -Math.random() * 40 * S, life: 0.6, decay: 2.4, col, r: 1.6 * S, shard: false, rot: 0, vr: 0 });
  }
}
function shockwave(x, y, col, max = 110, width = 2){ FX.waves.push({ x, y, col, max: max * S, w: width, life: 1 }); }
/* Effects tied to a musical moment take `late` = (song time now − the moment's song time).
   Each fade is advanced by that much, so its phase matches the music exactly, whatever frame
   happened to notice the moment first. (Fades below run on song time while playing.) */
const FADE = { shake: 6, flash: 4.5, zoom: 7, chroma: 5, rings: 1.4, waves: 2.4, warp: 0.7, lpulse: 1.6 };
const aged = (v, k, late) => v * Math.exp(-k * Math.max(0, late || 0));
function flash(col, amt, late){ FX.flashCol = col; FX.flash = Math.max(FX.flash, aged(amt, FADE.flash, late) * (Settings.reduceFlash ? 0.25 : 1) * (0.5 + 0.5 * Settings.k)); }
function shake(amt, late){ if(Settings.shake) FX.shake = Math.max(FX.shake, aged(amt, FADE.shake, late) * Settings.k); }
function kickZoom(v, late){ FX.zoom = Math.max(FX.zoom, aged(v, FADE.zoom, late)); }

function updateFX(dt, scroll){
  for(const p of FX.parts){ p.x += p.vx * dt - scroll * 0.7; p.y += p.vy * dt; p.vy += 900 * S * dt; p.life -= dt * p.decay; p.rot += p.vr * dt; }
  FX.parts = FX.parts.filter(p => p.life > 0);
  for(const w of FX.waves) w.life -= dt * 2.4;
  FX.waves = FX.waves.filter(w => w.life > 0);
  // exponential fades: big moments settle naturally instead of cutting off linearly
  FX.shake *= Math.exp(-dt * FADE.shake); FX.flash *= Math.exp(-dt * FADE.flash); if(FX.flash < 0.004) FX.flash = 0;
  FX.zoom *= Math.exp(-dt * FADE.zoom); FX.missVig = Math.max(0, FX.missVig - dt * 2.5); FX.chroma *= Math.exp(-dt * FADE.chroma);
  if(FX.banner){ FX.banner.age += dt; if(FX.banner.age > 2) FX.banner = null; }
  if(FX.card){ FX.card.age += dt; if(FX.card.age > 3.2) FX.card = null; }
  for(const b of FX.beams) b.life -= dt * 5;
  FX.beams = FX.beams.filter(b => b.life > 0);
  for(const r of FX.rings) r.life -= dt * 1.4;
  FX.rings = FX.rings.filter(r => r.life > 0);
  if(FX.warning){ FX.warning.age += dt; if(FX.warning.age > 2.4) FX.warning = null; }
  if(FX.slam){ FX.slam.age += dt; if(FX.slam.age > 1.3) FX.slam = null; }
  if(FX.punch){ FX.punch.age += dt; if(FX.punch.age > 0.9) FX.punch = null; }
  if(FX.streaks){ FX.streaks.age += dt; if(FX.streaks.age > 0.55) FX.streaks = null; }
  FX.warp = Math.max(0, FX.warp - dt * 0.7);
  FX.lpulse = Math.max(0, (FX.lpulse || 0) - dt * 1.6);
}

/** Full-circle shockwave rings (boss death, drop). World space. */
function drawRings(g){
  g.globalCompositeOperation = "lighter";
  for(const r of FX.rings){
    const life = Math.min(1, r.life), k = 1 - life, rad = r.max * easeOutCubic(k);
    g.strokeStyle = r.col; g.globalAlpha = life * 0.9; g.lineWidth = (2 + 14 * life) * S;
    g.beginPath(); g.arc(r.x, r.y, rad, 0, Math.PI * 2); g.stroke();
  }
  g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
}

/** Hazard-tape WARNING before a boss. Screen space. */
function drawWarning(g){
  const w = FX.warning; if(!w) return;
  const a = Math.min(1, w.age / 0.2) * (1 - clamp((w.age - 2) / 0.4, 0, 1));
  const bandH = 30 * S, sec = performance.now() / 1000;
  g.save(); g.globalAlpha = a;
  g.fillStyle = `rgba(255,40,70,${0.12 + 0.08 * Math.sin(sec * 12)})`; g.fillRect(0, 0, W, H);
  for(const y of [0, H - bandH]){
    g.save(); g.beginPath(); g.rect(0, y, W, bandH); g.clip();
    g.fillStyle = "#14080c"; g.fillRect(0, y, W, bandH);
    g.fillStyle = "#ff4664";
    const off = mod(sec * 120 * S * (y ? -1 : 1), 40 * S);
    for(let x = -60 * S + off; x < W + 60 * S; x += 40 * S){ g.beginPath(); g.moveTo(x, y + bandH); g.lineTo(x + 20 * S, y); g.lineTo(x + 34 * S, y); g.lineTo(x + 14 * S, y + bandH); g.closePath(); g.fill(); }
    g.restore();
  }
  const blink = Math.sin(w.age * 14) > -0.3 ? 1 : 0.35;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = `rgba(255,70,100,${blink})`; g.font = `700 ${Math.round(46 * S)}px Unbounded, Inter, sans-serif`; g.letterSpacing = `${Math.round(14 * S)}px`;
  g.fillText("WARNING", W / 2, H * 0.42);
  g.fillStyle = "#fff"; g.font = `600 ${Math.round(12 * S)}px Inter, sans-serif`; g.letterSpacing = `${Math.round(5 * S)}px`;
  g.fillText(`${w.name} APPROACHES — JUMP ITS SHARDS TO STRIKE BACK`, W / 2, H * 0.42 + 44 * S);
  g.letterSpacing = "0px"; g.restore();
}

/** Giant DROP slam with an RGB split. Screen space. */
function drawSlam(g){
  const s = FX.slam; if(!s) return;
  // the word slams in from big to normal with a smooth settle (no jitter), then drifts and fades
  const e = clamp(s.age / 0.16, 0, 1), out = easeInCubic(clamp((s.age - 0.75) / 0.55, 0, 1));
  const settle = 1 + 1.6 * Math.exp(-s.age * 11) - 0.06 * Math.sin(s.age * 18) * Math.exp(-s.age * 6);
  const scale = settle * (1 + out * 0.25), a = Math.min(1, s.age / 0.06) * (1 - out);
  const size = Math.round(Math.min(170 * S, W / 3.4));
  g.save(); g.translate(W / 2, H * 0.42 - out * 20 * S); g.scale(scale, scale);
  g.font = `700 ${size}px Unbounded, Inter, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  g.globalAlpha = a; g.globalCompositeOperation = "lighter";
  const off = (3 + 16 * Math.exp(-s.age * 8)) * S;
  g.fillStyle = "#ff2850"; g.fillText(s.text, -off, 0);
  g.fillStyle = "#28d8ff"; g.fillText(s.text, off, 0);
  g.globalCompositeOperation = "source-over"; g.fillStyle = "#fff"; g.fillText(s.text, 0, 0);
  g.restore();
}

function drawParticles(g){
  g.globalCompositeOperation = "lighter";
  for(const p of FX.parts){
    g.globalAlpha = clamp(p.life, 0, 1); g.fillStyle = p.col;
    if(p.shard){
      g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
      g.beginPath(); g.moveTo(0, -p.r); g.lineTo(p.r * 0.4, p.r * 0.5); g.lineTo(-p.r * 0.4, p.r * 0.5); g.closePath(); g.fill();
      g.restore();
    } else g.fillRect(p.x - p.r / 2, p.y - p.r / 2, p.r, p.r);
  }
  for(const w of FX.waves){
    const k = 1 - w.life * w.life;
    g.globalAlpha = w.life * 0.8; g.strokeStyle = w.col; g.lineWidth = w.w * S;
    g.beginPath(); g.ellipse(w.x, w.y, w.max * k, w.max * k * 0.32, 0, 0, Math.PI * 2); g.stroke();
  }
  g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
}

/** Speed streaks at high energy. */
function drawSpeed(g, v){
  const a = clamp((v.inten - 0.6) / 0.4, 0, 1) * Settings.k;
  if(a <= 0.01) return;
  const { pal, sec, gy } = v;
  g.globalCompositeOperation = "lighter"; g.lineWidth = 1 * S;
  for(let i = 0; i < 18; i++){
    const len = (60 + hash(i) * 160) * S, sp = (1600 + hash(i + 1) * 1400) * S;
    const x = W - mod(hash(i + 2) * W * 2 + sec * sp, W * 2 + len), y = gy * (0.35 + hash(i + 3) * 0.6);
    g.strokeStyle = css(pal.sunA, 0.14 * a);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y); g.stroke();
  }
  g.globalCompositeOperation = "source-over";
}

/* ---------------- Overdrive (beat drops) ---------------- */
/** Soft volumetric beams from below the horizon, in the world's own colours. */
/* The overdrive glow is drawn into a quarter-size layer (half width, half height) and blended
   onto the scene once. Soft light doesn't need full resolution, and this cuts its GPU cost ~4x. */
let odCanvas = null, odCtx = null;
function drawOverdrive(g, v){
  const k = Math.max(v.hyper, FX.warp) * Settings.k; if(k < 0.01) return;
  const sc = 0.5, w = Math.max(1, Math.ceil(W * sc)), h = Math.max(1, Math.ceil(H * sc));
  if(!odCanvas){ odCanvas = document.createElement("canvas"); odCtx = odCanvas.getContext("2d"); }
  if(odCanvas.width !== w || odCanvas.height !== h){ odCanvas.width = w; odCanvas.height = h; }
  odCtx.setTransform(1, 0, 0, 1, 0, 0); odCtx.clearRect(0, 0, w, h); odCtx.setTransform(sc, 0, 0, sc, 0, 0);
  drawOverdriveLayer(odCtx, v, k);
  g.save(); g.globalCompositeOperation = "lighter"; g.drawImage(odCanvas, 0, 0, W, H); g.restore();
}
function drawOverdriveLayer(g, v, k){
  const { gy, sec, pulse, pal } = v, cx = W / 2, cy = gy * 0.62;
  g.globalCompositeOperation = "lighter";

  // warp: streaks rushing out of the horizon
  const nW = Math.round(40 * Settings.k), R = Math.max(W, H) * 0.8;
  for(let band = 0; band < 3; band++){
    for(let c = 0; c < 2; c++){
      g.strokeStyle = css(c ? pal.accent : pal.sunA, 0.5 * k * (band + 0.5) / 3); g.lineWidth = (1 + band) * S;
      g.beginPath();
      for(let i = c; i < nW; i += 2){
        const d = mod(hash(i + 7) + sec * (0.6 + hash(i + 3)) * (0.8 + 1.2 * k), 1);
        if(Math.min(2, Math.floor(d * 3)) !== band) continue;
        const ang = hash(i) * Math.PI * 2, r0 = d * d * R, len = (20 + 160 * d) * S * (0.5 + pulse), ca = Math.cos(ang), sa = Math.sin(ang) * 0.7;
        g.moveTo(cx + ca * r0, cy + sa * r0); g.lineTo(cx + ca * (r0 + len), cy + sa * (r0 + len));
      }
      g.stroke();
    }
  }

  // sweeping stage beams, brighter on the beat
  const nb = 3, beamLen = Math.max(W, H) * 0.8;
  for(let i = 0; i < nb; i++){
    const ox = W * (0.1 + i * 0.8 / (nb - 1)), ang = -Math.PI / 2 + Math.sin(sec * (0.6 + i * 0.13) + i * 1.9) * 0.7;
    const spr = beamSprite(i % 2 ? pal.accent : pal.sunB), wid = beamLen * (0.1 + 0.05 * pulse);
    g.save(); g.translate(ox, gy); g.rotate(ang);
    g.globalAlpha = Math.min(1, 0.5 * k * (0.5 + 0.5 * pulse));
    g.drawImage(spr, 0, -wid / 2, beamLen, wid);
    g.restore();
  }
  // horizon glow swell
  const hg = g.createLinearGradient(0, gy - 160 * S, 0, gy);
  hg.addColorStop(0, css(pal.line, 0)); hg.addColorStop(1, css(pal.line, 0.22 * k * (0.6 + 0.4 * pulse)));
  g.fillStyle = hg; g.fillRect(0, gy - 160 * S, W, 160 * S);
  g.globalCompositeOperation = "source-over";
}

/** Soft wedge of light, rendered once per colour and reused (cheap to draw rotated). */
const beamCache = new Map();
function beamSprite(col){
  const key = col.map(c => Math.round(c / 16)).join(",");
  let c = beamCache.get(key);
  if(c) return c;
  if(beamCache.size > 40) beamCache.clear();
  c = document.createElement("canvas"); c.width = 256; c.height = 64;
  const x = c.getContext("2d");
  const along = x.createLinearGradient(0, 0, 256, 0);
  along.addColorStop(0, css(col, 0.9)); along.addColorStop(0.5, css(col, 0.35)); along.addColorStop(1, css(col, 0));
  x.fillStyle = along; x.beginPath(); x.moveTo(0, 30); x.lineTo(256, 0); x.lineTo(256, 64); x.lineTo(0, 34); x.closePath(); x.fill();
  // soften the edges
  x.globalCompositeOperation = "destination-in";
  const across = x.createLinearGradient(0, 0, 0, 64);
  across.addColorStop(0, "rgba(0,0,0,0)"); across.addColorStop(0.5, "rgba(0,0,0,1)"); across.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = across; x.fillRect(0, 0, 256, 64);
  beamCache.set(key, c);
  return c;
}

function dropMoment(pal, bossDown, late = 0){
  late = Math.max(0, late);
  // 2026-11-23: no "DROP" word or OVERDRIVE band in the middle of the screen — the drop is carried by
  // motion: a snap zoom (spring impulse), a camera slam that bounces back, speed lines, colour split
  flash([255, 255, 255], 0.85, late);
  shake(1.4, late); FX.zoom = aged(2.2, FADE.zoom, late); FX.chroma = aged(1.5, FADE.chroma, late); FX.warp = Math.max(0, 1 - FADE.warp * late);
  camKick(3.2, late);
  FX.punch = { age: late, amp: 1 };
  FX.streaks = { age: late };
  const gy = H * 0.74;
  for(let k = 0; k < 3; k++) FX.rings.push({ x: W / 2, y: gy * 0.62, life: 1 + k * 0.2 - FADE.rings * late, max: Math.max(W, H) * (0.5 + k * 0.35), col: k === 1 ? css(pal.accent) : "#ffffff" });
  shockwave(W / 2, gy, css(pal.sunA), Math.max(W, H) / S * 0.7, 4);
  for(let i = 0; i < 60 * Settings.k; i++){
    const a = Math.random() * Math.PI * 2, v = (420 + Math.random() * 1100) * S;
    FX.parts.push({ x: W / 2, y: gy * 0.62, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6, life: 1.1, decay: 1.1 + Math.random() * 0.7,
      col: i % 2 ? css(pal.accent) : "#ffffff", r: (2 + Math.random() * 4) * S, shard: i % 3 === 0, rot: 0, vr: 8 });
  }
}

/** Snap-zoom: an impulse into the camera's zoom spring (game.js render) — a punch, not a slow swell. */
function camKick(v, late = 0){
  if(late > 0.2) return;
  FX.camZV = (FX.camZV || 0) + v * Math.exp(-10 * late) * Settings.k;
}

/** Per-beat kick during overdrive: a small slam + snap zoom on every beat. */
function overdriveBeat(pal, late = 0){
  shake(0.5, late); kickZoom(1.1, late); camKick(0.7, late);
  if(!FX.punch || FX.punch.age > 0.25) FX.punch = { age: Math.max(0, late), amp: 0.32 };
  if(!Settings.reduceFlash) flash(pal.accent, 0.12, late);
}

/** Camera slam offset for the frame (px): drops hard, bounces back twice. */
function punchOffset(){
  const p = FX.punch; if(!p || !Settings.shake) return 0;
  return 38 * S * p.amp * Settings.k * Math.exp(-p.age * 9) * Math.cos(p.age * 30);
}

/** Radial speed lines bursting out from the centre at the drop. Screen space. */
function drawStreaks(g){
  const s = FX.streaks; if(!s || Settings.k < 0.3) return;
  const k = s.age / 0.55, a = (1 - k) * (1 - k), cx = W / 2, cy = H * 0.42, R = Math.hypot(W, H) * 0.6;
  g.save(); g.globalCompositeOperation = "lighter"; g.strokeStyle = "#ffffff";
  for(let i = 0; i < 48; i++){
    const ang = i / 48 * Math.PI * 2 + hash(i) * 0.12, r0 = R * (0.18 + 0.9 * easeOutCubic(k) + hash(i + 9) * 0.15), len = R * (0.12 + hash(i + 3) * 0.2) * (1 - k * 0.6);
    g.globalAlpha = a * (0.25 + 0.35 * hash(i + 5)); g.lineWidth = (1 + 2.5 * hash(i + 7)) * S;
    g.beginPath(); g.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0); g.lineTo(cx + Math.cos(ang) * (r0 + len), cy + Math.sin(ang) * (r0 + len)); g.stroke();
  }
  g.restore();
}

/* ---------------- screen-space ---------------- */
let vignette = null, missVignette = null, vigKey = "";
function drawPost(g, cv, hyper, pulse){
  const key = W + "x" + H;
  if(key !== vigKey){
    vigKey = key;
    vignette = g.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.4, W / 2, H * 0.55, Math.max(W, H) * 0.8);
    vignette.addColorStop(0, "rgba(0,0,0,0)"); vignette.addColorStop(1, "rgba(0,0,0,0.5)");
    missVignette = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
    missVignette.addColorStop(0, "rgba(255,40,70,0)"); missVignette.addColorStop(1, "rgba(255,40,70,0.55)");
  }
  if(FX.chroma > 0.08 && Settings.k > 0.5){
    // one shifted copy of the frame, only during the first moments of a drop (full-frame copies are expensive)
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "screen";
    g.globalAlpha = 0.25 * Math.min(1, FX.chroma); g.drawImage(cv, 7 * DPR * FX.chroma, 0);
    g.restore();
  }
  if(typeof Look !== "undefined") Look.post(g, cv);   // bloom + film grain (js/look.js)
  // (2026-11-23) no full-screen colour flashes or red miss vignette: only the soft constant vignette
  g.fillStyle = vignette; g.fillRect(0, 0, W, H);
}

const easeOutCubic = x => 1 - Math.pow(1 - x, 3);
const easeInCubic = x => x * x * x;

/** Overdrive banner: a thin band sweeps across with tracked-out type. */
function drawBanner(g){
  const b = FX.banner; if(!b || b.age < 0) return;
  const inn = easeOutCubic(clamp(b.age / 0.35, 0, 1)), out = easeInCubic(clamp((b.age - 1.4) / 0.5, 0, 1));
  const y = H * 0.4, bandH = 64 * S * (1 - out);
  g.save();
  g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(W * (1 - inn) - W * out, y - bandH / 2, W, bandH);
  g.fillStyle = b.col; g.fillRect(W * (1 - inn) - W * out, y - bandH / 2, W, 2 * S); g.fillRect(W * (1 - inn) - W * out, y + bandH / 2 - 2 * S, W, 2 * S);
  g.globalAlpha = 1 - out;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.font = `700 ${Math.round(30 * S)}px Unbounded, Inter, sans-serif`;
  g.letterSpacing = `${Math.round(10 * S * (1 - inn) + 6 * S)}px`;
  g.fillStyle = "#fff"; g.fillText(b.title, W / 2 + (1 - inn) * 120 * S, y - 4 * S);
  g.font = `600 ${Math.round(11 * S)}px Inter, sans-serif`; g.letterSpacing = `${Math.round(4 * S)}px`;
  g.fillStyle = b.col; g.fillText(b.sub, W / 2, y + 20 * S);
  g.letterSpacing = "0px";
  g.restore();
}

/** World chapter card, bottom-left. */
function drawCard(g){
  const c = FX.card; if(!c) return;
  const a = Math.min(easeOutCubic(clamp(c.age / 0.4, 0, 1)), 1 - clamp((c.age - 2.6) / 0.6, 0, 1));
  const x = 28 * S + (1 - a) * -20 * S, y = H - 64 * S;
  g.save(); g.globalAlpha = a; g.textAlign = "left"; g.textBaseline = "alphabetic";
  g.fillStyle = "rgba(255,255,255,.55)"; g.font = `600 ${Math.round(10 * S)}px Inter, sans-serif`; g.letterSpacing = `${Math.round(3 * S)}px`;
  g.fillText(`WORLD ${String(c.index).padStart(2, "0")}`, x, y);
  g.fillStyle = "#fff"; g.font = `700 ${Math.round(18 * S)}px Unbounded, Inter, sans-serif`; g.letterSpacing = "0px";
  g.fillText(c.name, x, y + 26 * S);
  g.fillStyle = "rgba(255,255,255,.7)"; g.fillRect(x, y + 36 * S, 40 * S * a, 2 * S);
  g.restore();
}
