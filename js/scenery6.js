"use strict";
/* City worlds (2026-11-24): sun-soaked crime-city sceneries for GTA songs.
   · A song whose title / artist says GTA (or one of the GTA VI trailer songs) plays ONLY these worlds,
     and the song-select background switches to them too (CityWorlds.only, scenery.js makeWorlds).
   · Other songs never get them, so they stay special.
   · Billboards, the poster collage and the marina screen show the images in assets/gta/ (the player's
     own images; Settings → Worlds → "City images" adds more). Without images they show drawn posters.
   Same registry as scenery3-5: palettes into THEMES, drawing into EXTRA (sky / ground / fx). */

/* ---------------- detection ---------------- */
const CityWorlds = {
  RE: /\bgta\s*(vi|6|v|5|iv|4)?\b|grand\s*theft\s*auto|vice\s*city|leonida|rockstar\s*games/i,
  // the GTA VI trailer songs + the soundtrack (incl. deluxe bonus tracks): "title|artist" — a song
  // counts when both its title and its main artist appear (so short titles like "X" can't misfire)
  SONGS: `Love Is a Long Road|Tom Petty;Hot Together|Pointer Sisters;
Starting from Zero|Justice;That's It|Yung Lean;AHH YEA|Playboi Carti;RHYNO|Travis Scott;Sexy Magic|CA7RIEL;Sexy Magic|Paco Amoroso;
Flower in a Hurricane|Justice;Go Easy|Dua Lipa;Last Thing You Need|Morgan Wallen;X|JHAYCO;Suzuki|Fuerza Regida;Macacoa 2000|Rauw Alejandro;
Dance with Me|A Boogie;Bigger|Burna Boy;COUNT UP|Gunna;Let's Rock|Kodak Black;WAKIN UP FLEX|Young Thug;IKYFL|Tee Grizzley;TF|Don Toliver;
Don't Chart|Cardi B;GMA|JT;Power Trip|JENNIE;Blood In Your Eyes|Tove Lo;Fast Emotion|Zara Larsson;Sweet Like Candy|Camila Cabello;
Only One|Fcukers;Sandunguea|Arca;TRDWFE|Rina Sawayama;All Again|Rose Gray;Crazy for You|Lana Del Rey;Largate|Kali Uchis;NO ME BUSQUES|Omar Apollo;
Bright Lights Big City|Keith Richards;Stone Kold Krazy Luuv|Jesse Johnson;Overtown Lights|Stanley Clarke;
Burn This Shit Down|Travis Scott;INTERNET $TAR|Slayyyter;Interesting|The Dare;Touch & Go|Anitta;I JUST CAME TO POP IT|Offset;
RCKSTRL!VING|HXG;RCKSTRLIVING|HXG;Cookin|21 Savage;Got Dat|Pooh Shiesty;Don Da Da|Young Nudy;CASHOUT|SoFaygo;Cooties|Real Dimez;
50 Bands|Latto;Tet Kale Bobis|Kodak Black;FLA Flow|Denzel Curry;You Move Me|NEIL FRANCES;Don't Play Around|CHRIS STASSY;
NIGHTMARE|HEALTH;Mutual Death Warrant|Power Trip;Granforma|Overmono;Windsor Drop|Overmono;Eighty Eight Comet|Overmono;Banshee|Overmono;
Welcome to Leonida|Overmono`.split(";").map(x => x.trim().split("|")),
  norm(s){ return " " + String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\$/g, "s").replace(/['’!?.]/g, "").replace(/[^a-z0-9]+/g, " ").trim() + " "; },
  match(trk){
    if(!trk) return false;
    const m = trk.meta || {}, text = [trk.title, m.track, m.artist, m.album, trk.album].filter(Boolean).join(" · ");
    if(this.RE.test(text)) return true;
    const n = this.norm(text);
    return this.SONGS.some(([t, a]) => n.includes(this.norm(t)) && n.includes(this.norm(a)));
  },
  on: store.get("cityWorlds", true),   // the badge on the song panel turns them off / on for GTA songs
  only(trk){ return this.on && this.match(trk) ? "city" : null; },
  toggle(){ this.on = !this.on; store.set("cityWorlds", this.on); },
};

/* ---------------- images (assets/gta) ---------------- */
const CityArt = {
  BUNDLED: ["assets/gta/gta6-1.webp", "assets/gta/gta6-2.jpg", "assets/gta/gta6-3.jpg", "assets/gta/gta6-4.png", "assets/gta/gta6-5.jpg"],
  list: [], wide: [], tall: [], count: 0,
  load(){
    return fetch("/api/gtaimages", { cache: "no-store" }).then(r => r.ok ? r.json() : null).catch(() => null)
      .then(d => this.set(d && d.images ? d.images : this.BUNDLED));
  },
  set(urls){
    this.list = []; this.wide = []; this.tall = []; this.count = urls.length; const gen = this.gen = (this.gen || 0) + 1;
    urls.forEach(u => {
      const im = new Image(); im.decoding = "async";
      im.onload = () => {
        if(gen !== this.gen) return;   // a newer load replaced this list
        // keep a ≤640 px copy: drawing the 2000 px originals every frame is wasteful
        const k = Math.min(1, 640 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
        c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
        this.list.push(c); (c.width / c.height > 1.15 ? this.wide : this.tall).push(c);
      };
      im.src = u;
    });
  },
  /** image for slot i, preferring the given shape */
  pick(i, shape){ const a = shape === "wide" && this.wide.length ? this.wide : shape === "tall" && this.tall.length ? this.tall : this.list; return a.length ? a[mod(i, a.length)] : null; },
};

/* ---------------- drawing helpers ---------------- */
/** draw img cropped to fill x,y,w,h; fy = vertical focus (0 top .. 1 bottom) */
function coverImg(g, img, x, y, w, h, fy = 0.3){
  const s = Math.max(w / img.width, h / img.height), sw = w / s, sh = h / s;
  g.drawImage(img, (img.width - sw) / 2, (img.height - sh) * fy, sw, sh, x, y, w, h);
}
const CITY_WORDS = ["SUNSHINE STATE", "STAY GOLDEN", "BIG DREAMS", "OCEAN DRIVE", "NO SLEEP", "PARADISE", "HEAT WAVE", "LIVE FAST"];
/** drawn fallback poster: gradient, striped sun, palm, a word */
function cityPoster(g, v, x, y, w, h, i){
  const { pal } = v, gr = g.createLinearGradient(0, y, 0, y + h);
  gr.addColorStop(0, css(pal.accent)); gr.addColorStop(0.65, css(pal.sunB)); gr.addColorStop(1, css(pal.sunA));
  g.fillStyle = gr; g.fillRect(x, y, w, h);
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  retroSun(g, x + w * 0.62, y + h * 0.62, h * 0.38, pal.sunA, mixRgb(pal.sunB, pal.accent, 0.3), mixRgb(pal.sunB, pal.accent, 0.6), 1);
  g.fillStyle = css(mixRgb(pal.ridge, [0, 0, 0], 0.2)); g.strokeStyle = g.fillStyle; palm(g, x + w * 0.2, y + h * 1.02, h * 0.9, 0);
  g.fillStyle = "rgba(255,255,255,.95)"; g.font = `800 ${Math.round(h * 0.15)}px Unbounded, Inter, sans-serif`; g.textAlign = "left"; g.textBaseline = "top";
  g.fillText(CITY_WORDS[mod(i, CITY_WORDS.length)], x + w * 0.06, y + h * 0.08, w * 0.88);
  g.restore();
}
/** striped synthwave sun */
function retroSun(g, cx, cy, r, colA, colB, gapCol, wt){
  const gr = g.createLinearGradient(0, cy - r, 0, cy + r); gr.addColorStop(0, css(colA, wt)); gr.addColorStop(1, css(colB, wt));
  g.save(); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.clip();
  g.fillStyle = gr; g.fillRect(cx - r, cy - r, 2 * r, 2 * r);
  g.fillStyle = css(gapCol, wt);
  for(let k = 0; k < 7; k++){ const t = k / 7, yy = cy + r * (0.05 + t * 0.95), hh = r * (0.02 + t * 0.07); g.fillRect(cx - r, yy, 2 * r, hh); }
  g.restore();
}
/** palm tree, base at (x, y), height h; uses the current fillStyle / strokeStyle */
function palm(g, x, y, h, sway){
  const tx = x + h * 0.16 + sway, ty = y - h;
  g.lineCap = "round"; g.lineWidth = h * 0.045; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + h * 0.02, y - h * 0.55, tx, ty); g.stroke();
  g.lineWidth = h * 0.03; g.beginPath(); g.moveTo(x + h * 0.01, y); g.quadraticCurveTo(x + h * 0.03, y - h * 0.5, tx, ty); g.stroke();
  g.beginPath();
  for(let k = 0; k < 8; k++){
    const a = -Math.PI / 2 + (k - 3.5) * 0.48 + sway * 0.002, L = h * (0.36 + 0.07 * Math.cos(k * 2.1));
    const ex = tx + Math.cos(a) * L, ey = ty + Math.sin(a) * L * 0.4 + L * 0.5 * Math.abs(Math.cos(a));
    const mx = (tx + ex) / 2, my = (ty + ey) / 2;
    g.moveTo(tx, ty); g.quadraticCurveTo(mx, my - L * 0.3, ex, ey); g.quadraticCurveTo(mx, my - L * 0.08, tx, ty);
  }
  g.fill();
}
/** sports car silhouette facing right, rear at x, wheels on y, length L */
function car(g, x, y, L, body, o = {}){
  const h = L * 0.27;
  g.fillStyle = body; g.beginPath();
  g.moveTo(x, y - h * 0.3); g.lineTo(x + L * 0.02, y - h * 0.72); g.lineTo(x + L * 0.3, y - h * 0.8);
  g.lineTo(x + L * 0.42, y - h * 1.22); g.lineTo(x + L * 0.64, y - h * 1.22); g.lineTo(x + L * 0.78, y - h * 0.82);
  g.lineTo(x + L * 0.98, y - h * 0.66); g.lineTo(x + L, y - h * 0.3); g.lineTo(x + L * 0.98, y - h * 0.12); g.lineTo(x + L * 0.02, y - h * 0.12); g.closePath(); g.fill();
  g.fillStyle = "rgba(0,0,0,.55)"; g.beginPath(); g.arc(x + L * 0.2, y - h * 0.22, h * 0.26, 0, 7); g.arc(x + L * 0.8, y - h * 0.22, h * 0.26, 0, 7); g.fill();
  if(o.glass){ g.fillStyle = o.glass; g.beginPath(); g.moveTo(x + L * 0.44, y - h * 1.12); g.lineTo(x + L * 0.62, y - h * 1.12); g.lineTo(x + L * 0.72, y - h * 0.84); g.lineTo(x + L * 0.36, y - h * 0.84); g.closePath(); g.fill(); }
  if(o.lights){
    g.globalCompositeOperation = "lighter";
    glow(g, x + L, y - h * 0.5, L * 0.22, [255, 240, 200], 0.55 * o.lights);
    glow(g, x, y - h * 0.5, L * 0.12, [255, 40, 60], 0.6 * o.lights);
    if(o.police !== undefined){
      const red = o.police % 2 === 0;
      glow(g, x + L * 0.47, y - h * 1.3, L * 0.5, red ? [255, 40, 60] : [50, 110, 255], 0.75 * o.lights);
      glow(g, x + L * 0.59, y - h * 1.3, L * 0.3, red ? [50, 110, 255] : [255, 40, 60], 0.35 * o.lights);
    }
    g.globalCompositeOperation = "source-over";
  }
  if(o.police !== undefined){ g.fillStyle = body; g.fillRect(x + L * 0.44, y - h * 1.36, L * 0.18, h * 0.14); }
}
/** a row of towers with window grids (batched) */
function cityTowers(g, v, wt, par, depth, unit, hMin, hMax, lit, seed, top = 0){
  const { gy, world, pal, sec } = v, boxes = [], base = gy - top;
  rep(world, par, unit * S, (x, i) => {
    const hs = hash(i * 1.31 + seed), w = unit * S * (0.66 + hash(i * 2.1 + seed) * 0.3), h = (hMin + hs * (hMax - hMin)) * S;
    boxes.push([x, w, h, i]);
  });
  g.fillStyle = css(dc(pal, depth), wt); g.beginPath();
  for(const [x, w, h, i] of boxes){ g.rect(x, base - h, w, h + top); if(hash(i * 4.4 + seed) > 0.6) g.rect(x + w * 0.42, base - h - 18 * S, 2 * S, 18 * S); }
  g.fill();
  if(lit <= 0) return;
  for(const [col, thr] of [[pal.sunB, 0.66], [mixRgb(pal.crystal, [255, 255, 255], 0.4), 0.9]]){
    g.fillStyle = css(col, lit * wt * (0.55 + 0.3 * depth)); g.beginPath();
    for(const [x, w, h, i] of boxes){
      const cs = 7 * S, rs = 11 * S, nc = Math.floor((w - 6 * S) / cs), nr = Math.min(28, Math.floor((h - 10 * S) / rs));
      for(let r = 0; r < nr; r++) for(let c = 0; c < nc; c++){
        const hv = hash(i * 97.1 + r * 13.3 + c * 7.7 + seed + Math.floor(sec * 0.05 + hash(i + r) * 3) * 0.1);
        if(hv > thr && hv < thr + (thr > 0.8 ? 0.1 : 0.24)) g.rect(x + 4 * S + c * cs, base - h + 8 * S + r * rs, cs * 0.55, rs * 0.5);
      }
    }
    g.fill();
  }
  // red aviation lights on the tallest
  g.globalCompositeOperation = "lighter";
  for(const [x, w, h, i] of boxes) if(h > hMax * S * 0.75 && Math.sin(sec * 3 + i) > 0.3) glow(g, x + w * 0.43, base - h - 18 * S, 7 * S, [255, 50, 60], 0.8 * wt);
  g.globalCompositeOperation = "source-over";
}
/** neon stroke: wide soft pass + bright core */
function neonStroke(g, col, wt, lw, on = 1){
  g.save(); g.globalCompositeOperation = "lighter";
  g.strokeStyle = css(col, 0.22 * on * wt); g.lineWidth = lw * 4; g.stroke();
  g.strokeStyle = css(mixRgb(col, [255, 255, 255], 0.45), 0.95 * on * wt); g.lineWidth = lw; g.stroke();
  g.restore();
}
function neonText(g, text, x, y, size, col, wt, on = 1, align = "center"){
  g.save(); g.font = `800 ${Math.round(size)}px Unbounded, Inter, sans-serif`; g.textAlign = align; g.textBaseline = "middle";
  g.globalCompositeOperation = "lighter";
  g.lineWidth = size * 0.18; g.strokeStyle = css(col, 0.25 * on * wt); g.strokeText(text, x, y);
  g.fillStyle = css(mixRgb(col, [255, 255, 255], 0.5), 0.95 * on * wt); g.fillText(text, x, y);
  g.restore();
}
/** art-deco hotel: stepped top, ledges, a neon edge strip and a sign */
function decoHotel(g, v, wt, x, base, w, h, i, col){
  const { pal, pulse } = v, body = css(dc(pal, 0.9), wt);
  g.fillStyle = body; g.beginPath();
  g.rect(x, base - h, w, h); g.rect(x + w * 0.3, base - h - h * 0.12, w * 0.4, h * 0.12);
  g.arc(x + w * 0.5, base - h - h * 0.12, w * 0.2, Math.PI, 0); g.fill();
  g.fillStyle = css(mixRgb(dc(pal, 0.9), pal.sunA, 0.18), wt); g.beginPath();
  for(let k = 1; k < 6; k++) g.rect(x - 3 * S, base - h + k * h / 6, w + 6 * S, 3 * S);
  g.fill();
  g.fillStyle = css(pal.sunB, 0.55 * wt); g.beginPath();
  for(let k = 1; k < 6; k++) for(let c = 0; c < 4; c++) if(hash(i * 31 + k * 5 + c) > 0.45) g.rect(x + w * (0.1 + c * 0.22), base - h + k * h / 6 - h / 12 - 4 * S, w * 0.12, 9 * S);
  g.fill();
  const on = 0.75 + 0.25 * pulse;
  g.beginPath(); g.moveTo(x + 4 * S, base - h + 6 * S); g.lineTo(x + 4 * S, base - 8 * S); neonStroke(g, col, wt, 2.2 * S, on);
  g.beginPath(); g.moveTo(x + w * 0.3, base - h); g.lineTo(x + w * 0.7, base - h); neonStroke(g, col, wt, 2 * S, on);
  if(hash(i * 2.7) > 0.4) neonText(g, ["HOTEL", "DELUXE", "PALMS", "OCEAN", "TROPIC"][mod(i, 5)], x + w * 0.5, base - h * 0.08, Math.min(18 * S, w * 0.14), col, wt, on);
}
/** billboard on two posts; image (wide) or a drawn poster */
function billboard(g, v, wt, x, base, w, h, i, lift){
  const { pal, pulse } = v, y = base - lift - h;
  g.fillStyle = css(dc(pal, 0.95), wt); g.fillRect(x + w * 0.22, y + h, 6 * S, lift); g.fillRect(x + w * 0.74, y + h, 6 * S, lift);
  g.fillRect(x - 6 * S, y - 6 * S, w + 12 * S, h + 12 * S);
  g.fillRect(x + w * 0.1, y + h + 6 * S, w * 0.8, 3 * S);   // catwalk
  const img = CityArt.pick(i, "wide");
  g.save(); g.globalAlpha = wt;
  if(img) coverImg(g, img, x, y, w, h, 0.3); else cityPoster(g, v, x, y, w, h, i);
  // grade into the scene: a little haze, darker bottom
  const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, css(pal.haze, 0.12)); gr.addColorStop(1, "rgba(0,0,0,.28)");
  g.fillStyle = gr; g.fillRect(x, y, w, h);
  g.restore();
  // lamps
  g.globalCompositeOperation = "lighter";
  for(let k = 0; k < 3; k++){ const lx = x + w * (0.2 + k * 0.3); glow(g, lx, y - 2 * S, 26 * S, pal.sunA, (0.4 + 0.2 * pulse) * wt); }
  g.globalCompositeOperation = "source-over";
}
/** helicopter with a sweeping searchlight */
function heli(g, v, wt, x, y, sc){
  const { pal, sec } = v, col = css(dc(pal, 0.98), wt);
  const aim = x + Math.sin(sec * 0.6) * 160 * S;
  g.save(); g.globalCompositeOperation = "lighter";
  const gr = g.createLinearGradient(x, y, aim, v.gy); gr.addColorStop(0, css(pal.sunA, 0.32 * wt)); gr.addColorStop(1, css(pal.sunA, 0));
  g.fillStyle = gr; g.beginPath(); g.moveTo(x, y + 6 * S); g.lineTo(aim - 70 * S, v.gy); g.lineTo(aim + 70 * S, v.gy); g.closePath(); g.fill();
  glow(g, aim, v.gy - 4 * S, 90 * S, pal.sunA, 0.25 * wt);
  g.restore();
  g.fillStyle = col; g.beginPath(); g.ellipse(x, y, 20 * S * sc, 10 * S * sc, 0, 0, 7); g.fill();
  g.fillRect(x + 14 * S * sc, y - 3 * S * sc, 34 * S * sc, 4 * S * sc); g.fillRect(x + 44 * S * sc, y - 11 * S * sc, 4 * S * sc, 12 * S * sc);
  g.fillRect(x - 14 * S * sc, y + 12 * S * sc, 30 * S * sc, 2 * S * sc);
  const rw = 46 * S * sc * Math.abs(Math.sin(sec * 30));
  g.fillRect(x - rw, y - 13 * S * sc, rw * 2, 2 * S * sc);
  if(Math.sin(sec * 5) > 0.5){ g.globalCompositeOperation = "lighter"; glow(g, x + 47 * S * sc, y - 12 * S * sc, 8 * S, [255, 60, 70], 0.9 * wt); g.globalCompositeOperation = "source-over"; }
}
function searchBeams(g, v, wt, n, col){
  const { gy, sec } = v, L = gy * 1.2;
  g.save(); g.globalCompositeOperation = "lighter";
  for(let k = 0; k < n; k++){
    const bx = W * (0.15 + k * 0.7 / Math.max(1, n - 1)), a = -Math.PI / 2 + Math.sin(sec * (0.4 + k * 0.13) + k * 2) * 0.55, w = 0.045;
    const gr = g.createLinearGradient(bx, gy, bx + Math.cos(a) * L, gy + Math.sin(a) * L); gr.addColorStop(0, css(col, 0.3 * wt)); gr.addColorStop(1, css(col, 0));
    g.fillStyle = gr; g.beginPath(); g.moveTo(bx, gy); g.lineTo(bx + Math.cos(a - w) * L, gy + Math.sin(a - w) * L); g.lineTo(bx + Math.cos(a + w) * L, gy + Math.sin(a + w) * L); g.closePath(); g.fill();
  }
  g.restore();
}
/** moving traffic on a road at y (screen-space drift, world-anchored spacing) */
function traffic(g, v, wt, y, n, L, speed, o = {}){
  const { world, pal, sec, beatIdx } = v, span = W + 4 * L;
  for(let k = 0; k < n; k++){
    const x = mod(hash(k * 7.3) * span * 3 - world * (o.par || 0.5) + sec * speed * S * (0.8 + hash(k) * 0.4), span) - 2 * L;
    const body = css(mixRgb(dc(pal, 1), [[255, 70, 140], [60, 220, 220], [255, 200, 80], [240, 240, 255]][k % 4], o.paint || 0.35), wt);
    car(g, x, y, L * (0.9 + hash(k + 3) * 0.2), body, { lights: wt, glass: css(pal.haze, 0.5 * wt), police: o.police && k % 2 === 0 ? (beatIdx || 0) + k : undefined });
  }
}
function cypress(g, x, y, h, col, moss){
  // bald cypress: flared base, tall trunk, short crooked branches with flat needle clumps, hanging moss
  g.fillStyle = col; g.strokeStyle = col; g.lineCap = "round";
  g.beginPath(); g.moveTo(x - h * 0.1, y); g.quadraticCurveTo(x - h * 0.02, y - h * 0.16, x - h * 0.018, y - h * 0.96);
  g.lineTo(x + h * 0.012, y - h); g.quadraticCurveTo(x + h * 0.02, y - h * 0.16, x + h * 0.1, y); g.closePath(); g.fill();
  const br = [[0.5, -1, 0.2], [0.62, 1, 0.24], [0.74, -1, 0.18], [0.84, 1, 0.16], [0.95, -1, 0.1]];
  g.lineWidth = Math.max(1, h * 0.014); g.beginPath();
  for(const [hy, d, L] of br){ const sy = y - h * hy; g.moveTo(x, sy); g.quadraticCurveTo(x + d * L * h * 0.5, sy - h * 0.06, x + d * L * h, sy - h * 0.03); }
  g.stroke();
  g.beginPath();
  for(const [hy, d, L] of br){
    const ex = x + d * L * h, ey = y - h * hy - h * 0.03;
    for(let k = 0; k < 3; k++){ const cx = ex - d * k * L * h * 0.32, cy = ey - h * 0.015 * k, rx = h * (0.07 + 0.03 * (2 - k)); g.moveTo(cx + rx, cy); g.ellipse(cx, cy, rx, h * 0.03, 0, 0, 7); }
  }
  g.fill();
  g.strokeStyle = moss; g.lineWidth = Math.max(1, h * 0.008); g.beginPath();
  for(const [hy, d, L] of br) for(let k = 0; k < 4; k++){ const mx = x + d * L * h * (0.25 + k * 0.22), my = y - h * hy - h * 0.01, len = h * (0.06 + hash(k + hy * 9 + x * 0.003) * 0.1); g.moveTo(mx, my); g.quadraticCurveTo(mx + 2, my + len * 0.6, mx, my + len); }
  g.stroke();
}
function cash(g, v, wt, n){
  const { sec, gy } = v;
  for(let k = 0; k < n; k++){
    const x = mod(hash(k * 2.1) * W * 1.2 + Math.sin(sec + k) * 30 * S, W + 40) - 20, y = mod(hash(k * 5.3) * gy + sec * (50 + hash(k) * 40) * S, gy + 40) - 20;
    g.save(); g.translate(x, y); g.rotate(sec * (1 + hash(k + 2) * 2) + k); g.scale(1, Math.cos(sec * 3 + k));
    g.fillStyle = css([110, 200, 120], 0.85 * wt); g.fillRect(-9 * S, -4.5 * S, 18 * S, 9 * S);
    g.strokeStyle = css([40, 110, 60], 0.9 * wt); g.lineWidth = 1 * S; g.strokeRect(-7 * S, -3 * S, 14 * S, 6 * S);
    g.restore();
  }
}

/* ---------------- palettes ---------------- */
// name, layer, sky[top..horizon], haze, sunA, sunB, ridge, floor, line, accent, crystal, crystal2, lyric, sun[x,y,r], stars
const CITY_THEMES = [
  ["Ocean Boulevard", "gt_coast",    ["#180616", "#8a1e48", "#ff8a4a"], "#e0606a", "#ffe6a0", "#ff4f8a", "#24081a", "#12050c", "#3ae6d8", "#ff4a9a", "#30f0e0", "#ffd0e8", "#ffe6f0", [0.5, 0.5, 0], 0.1],
  ["Sunset Palms",    "gt_sunset",   ["#2a0c22", "#c04a5a", "#ffb060"], "#f08070", "#fff0b0", "#ff7a50", "#2e0e1c", "#180810", "#ffd060", "#ff5a7a", "#ffb040", "#fff0c0", "#fff4d8", [0.5, 0.5, 0], 0],
  ["Downtown Lights", "gt_downtown", ["#02060e", "#0a1a30", "#2a3050"], "#3a4a6a", "#e8f4ff", "#ffb040", "#060c16", "#04070c", "#40c8ff", "#ff4a9a", "#40c8ff", "#d8f0ff", "#e8f4ff", [0.5, 0.2, 0], 0.3],
  ["Hot Pursuit",     "gt_chase",    ["#020308", "#0c0e1c", "#2a1620"], "#3a2a34", "#ffffff", "#ff3040", "#08080c", "#050508", "#ff3a4a", "#3a7aff", "#3a7aff", "#ffd0d0", "#ffffff", [0.5, 0.2, 0], 0.2],
  ["Gator Swamp",     "gt_swamp",    ["#02080a", "#0a2220", "#2e5040"], "#4a6a54", "#f0ffe0", "#c8e070", "#06120e", "#040a08", "#a0ff70", "#ffd040", "#a0ff70", "#e0ffd0", "#efffe0", [0.72, 0.25, 36], 0.6],
  ["Marina Nights",   "gt_marina",   ["#050814", "#1a2448", "#c0506a"], "#6a5a80", "#ffffff", "#ff7ab0", "#0a1022", "#060a14", "#60e0ff", "#ff7ab0", "#60e0ff", "#e0faff", "#eafcff", [0.2, 0.25, 0], 0.5],
  ["Pink Motel",      "gt_motel",    ["#140612", "#4a1430", "#ff6a6a"], "#c04a5a", "#ffe0c0", "#ff3a7a", "#200814", "#10040a", "#40ffd0", "#ff3a7a", "#40ffd0", "#ffd0e0", "#fff0f4", [0.68, 0.66, 0], 0.2],
  ["The Heist",       "gt_heist",    ["#04040a", "#10141e", "#2e2618"], "#4a4030", "#fff0c0", "#ffcc40", "#08080a", "#050505", "#ffcc40", "#40ff90", "#ffcc40", "#fff4d0", "#fff8e0", [0.5, 0.2, 0], 0.3],
  ["Beach Day",       "gt_beach",    ["#0a4a7a", "#2aa0d0", "#a8ecf0"], "#a0e0e0", "#ffffff", "#fff0a0", "#0a3a48", "#082a30", "#ff5a8a", "#ffd040", "#ff5a8a", "#fff0f4", "#ffffff", [0.8, 0.2, 54], 0],
  ["Cover Art",       "gt_poster",   ["#1a0814", "#6a1e3a", "#ff8a5a"], "#c0605a", "#fff0d0", "#ff6a8a", "#1c0a10", "#0e0408", "#ffd060", "#ff4a8a", "#40e0e0", "#fff4e0", "#fff8ee", [0.5, 0.4, 0], 0.1],
  ["Billboard Row",   "gt_billboard",["#200a10", "#a0302a", "#ffa050"], "#e0704a", "#ffe8a0", "#ff6030", "#240c10", "#120608", "#ffb040", "#ff4060", "#ffb040", "#fff0c0", "#fff4e0", [0.5, 0.5, 0], 0],
];
const CITY_LAYERS = CITY_THEMES.map(t => t[1]);
{
  const made = CITY_THEMES.map(([name, layer, sky, haze, sunA, sunB, ridge, floor, line, accent, crystal, crystal2, lyric, sun, stars]) => {
    const th = { name, layer, sky: sky.map(hexRgb), sun, stars, gta: true };
    Object.assign(th, { haze, sunA, sunB, ridge, floor, line, accent, crystal, crystal2, lyric });
    for(const k of COLOR_KEYS) th[k] = hexRgb(th[k]);
    th.wts = { [layer]: 1 };
    return th;
  });
  THEMES.splice(THEMES.length - 1, 0, ...made);   // Ember stays last
  LAYERS.push(...CITY_LAYERS);
  const off = store.get("worldsOff", []);
  for(const l of CITY_LAYERS) if(!off.includes(l) && !WorldOpts.enabled.includes(l)) WorldOpts.enabled.push(l);
}

/* ---------------- worlds ---------------- */
const palmRow = (g, v, wt, par, depth, unit, hMin, hMax, base) => {
  const { gy, world, pal, sec } = v, col = css(dc(pal, depth), wt);
  g.fillStyle = col; g.strokeStyle = col;
  rep(world, par, unit * S, (x, i) => { if(hash(i * 1.9 + depth) < 0.2) return; const h = (hMin + hash(i * 3.1 + depth) * (hMax - hMin)) * S; palm(g, x + hash(i) * unit * S * 0.4, (base || gy) + 2 * S, h, Math.sin(sec * 0.9 + i) * 4 * S); });
};
Object.assign(EXTRA, {
  gt_coast: { mount: 1,
    sky(g, v, wt){ const { gy, pal, pulse } = v; retroSun(g, W * 0.5, gy * 0.58, Math.min(W, gy) * (0.22 + 0.01 * pulse), pal.sunA, pal.sunB, pal.sky[2], wt); },
    ground(g, v, wt){
      const { gy, world, pal } = v;
      seaBand(g, v, wt, gy * 0.8);
      rep(world, 0.12, 230 * S, (x, i) => { const w = (120 + hash(i * 2.2) * 50) * S, h = (110 + hash(i * 1.4) * 90) * S; decoHotel(g, v, wt, x, gy * 0.84, w, h, i, i % 2 ? pal.crystal : pal.accent); });
      rep(world, 0.2, 1500 * S, (x, i) => billboard(g, v, wt, x + 500 * S, gy, 300 * S, 160 * S, i, 60 * S));
      palmRow(g, v, wt, 0.32, 1, 300, 170, 250);
    }
  },
  gt_sunset: { mount: 1,
    sky(g, v, wt){
      const { gy, pal, pulse } = v, cx = W * 0.5, cy = gy * 0.72, r = Math.min(W, gy) * 0.3;
      g.globalCompositeOperation = "lighter"; glow(g, cx, cy, r * 2.4, pal.sunB, (0.35 + 0.15 * pulse) * wt); g.globalCompositeOperation = "source-over";
      g.fillStyle = css(pal.sunA, 0.95 * wt); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    },
    ground(g, v, wt){
      const { gy, pal } = v;
      seaBand(g, v, wt, gy * 0.78);
      cityTowers(g, v, wt * 0.8, 0.03, 0.55, 46, 40, 120, 0.4, 3, gy * 0.22);
      g.fillStyle = css(dc(pal, 0.85), wt); g.fillRect(0, gy * 0.86, W, 5 * S);   // causeway
      traffic(g, v, wt, gy * 0.86, 5, 44 * S, 60, { par: 0.15 });
      palmRow(g, v, wt, 0.18, 0.9, 150, 90, 140);
      palmRow(g, v, wt, 0.34, 1, 330, 170, 240);
    }
  },
  gt_downtown: { mount: 1,
    sky(g, v, wt){ const { gy, sec } = v; heli(g, v, wt, mod(W * 0.2 + sec * 18 * S, W + 200 * S) - 100 * S, gy * 0.22, 1.1); },
    ground(g, v, wt){
      const { gy, world } = v;
      cityTowers(g, v, wt, 0.04, 0.5, 60, 140, 330, 0.9, 1);
      cityTowers(g, v, wt, 0.1, 0.78, 90, 90, 220, 0.8, 2);
      rep(world, 0.1, 1300 * S, (x, i) => billboard(g, v, wt, x + 200 * S, gy, 260 * S, 140 * S, i + 1, 120 * S));
      traffic(g, v, wt, gy, 4, 70 * S, 90, { par: 0.3 });
    }
  },
  gt_chase: { mount: 1,
    ground(g, v, wt){
      const { gy, pal, world } = v;
      cityTowers(g, v, wt, 0.04, 0.55, 70, 80, 220, 0.6, 4);
      searchBeams(g, v, wt, 3, pal.sunA);
      g.fillStyle = css(dc(pal, 0.9), wt); g.fillRect(0, gy - 30 * S, W, 6 * S);
      rep(world, 0.25, 90 * S, x => g.fillRect(x, gy - 30 * S, 5 * S, 30 * S));
      traffic(g, v, wt, gy - 2 * S, 5, 120 * S, 140, { par: 0.25, police: true, paint: 0.2 });
    },
    sky(g, v, wt){ const { gy, sec } = v; heli(g, v, wt, W * 0.6 + Math.sin(sec * 0.3) * W * 0.25, gy * 0.18, 1); }
  },
  gt_swamp: { mount: 1,
    sky(g, v, wt){ moon(g, v, wt, W * 0.72, v.gy * 0.25, 34 * S); },
    ground(g, v, wt){
      const { gy, world, pal, sec, pulse } = v;
      seaBand(g, v, wt, gy * 0.82);
      for(const [par, depth, unit, sc] of [[0.06, 0.6, 140, 0.7], [0.14, 0.85, 200, 1], [0.3, 1, 340, 1.4]]){
        const col = css(dc(pal, depth), wt), moss = css(mixRgb(dc(pal, depth), pal.crystal, 0.25), 0.8 * wt);
        rep(world, par, unit * S, (x, i) => { if(hash(i * 2.9 + depth) < 0.25) return; cypress(g, x, gy * (0.84 + depth * 0.16), (120 + hash(i * 1.7) * 90) * S * sc, col, moss); });
      }
      // gator eyes in the water, glowing on the beat
      g.globalCompositeOperation = "lighter";
      rep(world, 0.22, 520 * S, (x, i) => { if(hash(i * 4.1) < 0.4) return; const y = gy * 0.9 + hash(i) * gy * 0.05, a = (0.35 + 0.5 * pulse) * wt; glow(g, x, y, 7 * S, pal.accent, a); glow(g, x + 14 * S, y, 7 * S, pal.accent, a); });
      g.globalCompositeOperation = "source-over";
      // airboat skimming past
      const bx = mod(sec * 120 * S - world * 0.2, W + 400 * S) - 200 * S, by = gy * 0.94;
      g.fillStyle = css(dc(pal, 1), wt); g.fillRect(bx, by - 8 * S, 70 * S, 8 * S); g.beginPath(); g.arc(bx + 12 * S, by - 26 * S, 16 * S, 0, 7); g.lineWidth = 3 * S; g.strokeStyle = g.fillStyle; g.stroke();
      g.fillRect(bx + 30 * S, by - 30 * S, 6 * S, 22 * S);
    },
    fx(g, v, wt){ // low mist
      const { gy, sec, pal } = v;
      for(let k = 0; k < 3; k++){ const y = gy * (0.8 + k * 0.06); const gr = g.createLinearGradient(0, y - 30 * S, 0, y + 30 * S); gr.addColorStop(0, css(pal.haze, 0)); gr.addColorStop(0.5, css(pal.haze, (0.12 + 0.05 * Math.sin(sec + k)) * wt)); gr.addColorStop(1, css(pal.haze, 0)); g.fillStyle = gr; g.fillRect(0, y - 30 * S, W, 60 * S); }
    }
  },
  gt_marina: { mount: 1,
    ground(g, v, wt){
      const { gy, world, pal, sec, pulse } = v;
      cityTowers(g, v, wt, 0.03, 0.55, 54, 90, 260, 1, 5, gy * 0.2);
      // big screen on the skyline showing the city art
      rep(world, 0.03, 1100 * S, (x, i) => {
        const w = 200 * S, h = 120 * S, y = gy * 0.8 - 300 * S;
        g.fillStyle = css(dc(pal, 0.6), wt); g.fillRect(x - 8 * S, y - 8 * S, w + 16 * S, gy * 0.8 - y + 8 * S);
        const img = CityArt.pick(i + 2, "wide"); g.save(); g.globalAlpha = wt * (0.85 + 0.15 * pulse);
        if(img) coverImg(g, img, x, y, w, h); else cityPoster(g, v, x, y, w, h, i);
        g.restore(); g.globalCompositeOperation = "lighter"; glow(g, x + w / 2, y + h / 2, w * 0.8, pal.accent, 0.15 * wt); g.globalCompositeOperation = "source-over";
      });
      seaBand(g, v, wt, gy * 0.8);
      // skyline reflections
      g.globalCompositeOperation = "lighter";
      for(let k = 0; k < 40; k++){ const x = hash(k * 3.3) * W, y = gy * (0.82 + hash(k * 1.1) * 0.16); g.fillStyle = css(k % 3 ? pal.sunB : pal.crystal, (0.15 + 0.15 * Math.sin(sec * 2 + k)) * wt); g.fillRect(x, y, (10 + hash(k) * 30) * S, 1.5 * S); }
      g.globalCompositeOperation = "source-over";
      // yachts
      rep(world, 0.2, 640 * S, (x, i) => {
        if(hash(i * 2.2) < 0.3) return;
        const L = (140 + hash(i) * 80) * S, y = gy * 0.93, bob = Math.sin(sec * 1.4 + i) * 2 * S;
        g.fillStyle = css(mixRgb(dc(pal, 1), [255, 255, 255], 0.12), wt); g.beginPath();
        g.moveTo(x, y - 14 * S + bob); g.lineTo(x + L, y - 18 * S + bob); g.lineTo(x + L * 0.9, y + bob); g.lineTo(x + L * 0.08, y + bob); g.closePath(); g.fill();
        g.fillRect(x + L * 0.25, y - 30 * S + bob, L * 0.45, 14 * S);
        g.fillStyle = css(pal.crystal, 0.7 * wt); for(let k = 0; k < 5; k++) g.fillRect(x + L * (0.28 + k * 0.08), y - 25 * S + bob, L * 0.05, 4 * S);
      });
    }
  },
  gt_motel: { mount: 1,
    sky(g, v, wt){ const { gy, pal } = v; retroSun(g, W * 0.68, gy * 0.7, Math.min(W, gy) * 0.2, pal.sunA, pal.sunB, pal.sky[2], wt); },
    ground(g, v, wt){
      const { gy, world, pal, pulse, beatIdx } = v;
      palmRow(g, v, wt, 0.08, 0.7, 120, 80, 130);
      rep(world, 0.18, 900 * S, (x, i) => {
        const w = 520 * S, h = 90 * S, y = gy - h;
        g.fillStyle = css(dc(pal, 0.92), wt); g.fillRect(x, y, w, h); g.fillRect(x - 10 * S, y - 10 * S, w + 20 * S, 12 * S);
        g.fillStyle = css(mixRgb(dc(pal, 0.92), pal.crystal, 0.3), wt);
        for(let k = 0; k < 8; k++) g.fillRect(x + 20 * S + k * 62 * S, y + 30 * S, 22 * S, 60 * S);
        g.fillStyle = css(pal.sunA, 0.6 * wt);
        for(let k = 0; k < 8; k++) if(hash(i * 9 + k) > 0.5) g.fillRect(x + 48 * S + k * 62 * S, y + 32 * S, 10 * S, 12 * S);
        // sign
        const sx = x + w + 40 * S, sy = gy - 230 * S;
        g.fillStyle = css(dc(pal, 1), wt); g.fillRect(sx - 4 * S, sy, 8 * S, 230 * S);
        g.fillRect(sx - 70 * S, sy - 10 * S, 140 * S, 56 * S);
        neonText(g, "MOTEL", sx, sy + 18 * S, 26 * S, pal.accent, wt, 0.8 + 0.2 * pulse);
        neonText(g, "VACANCY", sx, sy + 70 * S, 13 * S, pal.crystal, wt, ((beatIdx || 0) + i) % 2 ? 1 : 0.15);
        g.beginPath(); g.moveTo(sx - 70 * S, sy - 10 * S); g.lineTo(sx + 70 * S, sy - 10 * S); g.lineTo(sx + 70 * S, sy + 46 * S); g.lineTo(sx - 70 * S, sy + 46 * S); g.closePath(); neonStroke(g, pal.accent, wt, 1.6 * S, 0.8);
        car(g, x + 80 * S, gy, 110 * S, css(mixRgb(dc(pal, 1), pal.crystal, 0.3), wt), { glass: css(pal.haze, 0.5 * wt) });
      });
      palmRow(g, v, wt, 0.34, 1, 420, 170, 230);
    }
  },
  gt_heist: { mount: 1,
    ground(g, v, wt){
      const { gy, pal, world } = v;
      cityTowers(g, v, wt, 0.04, 0.5, 70, 160, 340, 0.7, 6);
      searchBeams(g, v, wt, 4, pal.sunA);
      cityTowers(g, v, wt, 0.16, 0.92, 260, 40, 90, 0.5, 7);
      rep(world, 0.16, 1200 * S, (x, i) => billboard(g, v, wt, x + 300 * S, gy - 60 * S, 240 * S, 130 * S, i + 3, 30 * S));
    },
    fx(g, v, wt){ if(v.hyper > 0.05) cash(g, v, wt * Math.min(1, v.hyper * 2), 26); }
  },
  gt_beach: { mount: 1,
    ground(g, v, wt){
      const { gy, world, pal, pulse, sec } = v;
      seaBand(g, v, wt, gy * 0.74);
      g.fillStyle = css(mixRgb(pal.sunB, pal.haze, 0.3), wt); g.fillRect(0, gy * 0.9, W, gy * 0.1);   // sand
      rep(world, 0.2, 800 * S, (x, i) => {
        // lifeguard tower
        const c = css(dc(pal, 0.95), wt);
        g.strokeStyle = c; g.lineWidth = 4 * S; g.beginPath(); g.moveTo(x, gy); g.lineTo(x + 20 * S, gy - 70 * S); g.moveTo(x + 70 * S, gy); g.lineTo(x + 50 * S, gy - 70 * S); g.stroke();
        g.fillStyle = css(pal.crystal, wt); g.fillRect(x + 10 * S, gy - 110 * S, 50 * S, 40 * S);
        g.fillStyle = css(pal.accent, wt); g.beginPath(); g.moveTo(x + 4 * S, gy - 110 * S); g.lineTo(x + 35 * S, gy - 128 * S); g.lineTo(x + 66 * S, gy - 110 * S); g.closePath(); g.fill();
        // umbrellas
        for(let k = 0; k < 3; k++){
          const ux = x + 200 * S + k * 150 * S, uy = gy - 64 * S, r = 42 * S, cols = [pal.accent, pal.crystal, pal.sunA];
          g.strokeStyle = c; g.lineWidth = 3 * S; g.beginPath(); g.moveTo(ux, uy); g.lineTo(ux + 4 * S, gy); g.stroke();
          for(let s = 0; s < 4; s++){ g.fillStyle = css(cols[(s + k) % 3], wt); g.beginPath(); g.moveTo(ux, uy); g.arc(ux, uy, r, Math.PI + s * Math.PI / 4, Math.PI + (s + 1) * Math.PI / 4); g.closePath(); g.fill(); }
        }
        // speaker stack pumping on the beat
        const sx = x + 650 * S, bump = 1 + 0.08 * pulse;
        g.fillStyle = c; g.fillRect(sx, gy - 90 * S, 50 * S, 90 * S);
        g.fillStyle = css(pal.accent, 0.8 * wt); for(const yy of [-66, -28]){ g.beginPath(); g.arc(sx + 25 * S, gy + yy * S, 13 * S * bump, 0, 7); g.fill(); }
      });
      palmRow(g, v, wt, 0.34, 1, 380, 200, 280);
      // gulls
      g.strokeStyle = css(dc(pal, 0.9), 0.8 * wt); g.lineWidth = 2 * S; g.beginPath();
      for(let k = 0; k < 5; k++){ const x = mod(hash(k) * W + sec * 30 * S, W + 60) - 30, y = gy * (0.15 + hash(k + 2) * 0.3), f = Math.sin(sec * 6 + k) * 5 * S; g.moveTo(x - 10 * S, y - f); g.quadraticCurveTo(x - 4 * S, y - 6 * S, x, y); g.quadraticCurveTo(x + 4 * S, y - 6 * S, x + 10 * S, y - f); }
      g.stroke();
    }
  },
  gt_poster: { mount: 1,
    sky(g, v, wt){
      // loading-screen style collage of tilted panels
      const { gy, world, pal, pulse } = v;
      rep(world, 0.03, 300 * S, (x, i) => {
        const tall = i % 3 !== 1, w = (tall ? 170 : 260) * S, h = (tall ? 230 : 150) * S, y = gy * 0.08 + hash(i * 3.3) * gy * 0.3;
        const rot = (hash(i * 5.1) - 0.5) * 0.1, s = 1 + 0.025 * pulse;
        g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(rot); g.scale(s, s); g.globalAlpha = wt;
        g.fillStyle = "#0c0a0c"; g.fillRect(-w / 2 - 7 * S, -h / 2 - 7 * S, w + 14 * S, h + 14 * S);
        g.fillStyle = "#fff4e6"; g.fillRect(-w / 2 - 3 * S, -h / 2 - 3 * S, w + 6 * S, h + 6 * S);
        const img = CityArt.pick(i, tall ? "tall" : "wide");
        if(img) coverImg(g, img, -w / 2, -h / 2, w, h, 0.2); else cityPoster(g, v, -w / 2, -h / 2, w, h, i);
        g.restore();
      });
    },
    ground(g, v, wt){ cityTowers(g, v, wt, 0.06, 0.8, 70, 50, 130, 0.5, 8); palmRow(g, v, wt, 0.3, 1, 300, 150, 220); }
  },
  gt_billboard: { mount: 1,
    sky(g, v, wt){ const { gy, pal, pulse } = v; retroSun(g, W * 0.55, gy * 0.62, Math.min(W, gy) * (0.26 + 0.01 * pulse), pal.sunA, pal.sunB, pal.sky[2], wt); },
    ground(g, v, wt){
      const { gy, world, pal } = v;
      cityTowers(g, v, wt * 0.9, 0.03, 0.55, 56, 50, 150, 0.3, 9);
      // overpass
      g.fillStyle = css(dc(pal, 0.85), wt); g.fillRect(0, gy * 0.8, W, 12 * S);
      rep(world, 0.12, 260 * S, x => g.fillRect(x, gy * 0.8, 12 * S, gy * 0.2));
      traffic(g, v, wt, gy * 0.8, 6, 50 * S, 120, { par: 0.12 });
      rep(world, 0.22, 620 * S, (x, i) => billboard(g, v, wt, x, gy, 380 * S, 200 * S, i, 70 * S));
      palmRow(g, v, wt, 0.36, 1, 520, 170, 230);
    }
  },
});

refreshMenuWorlds();

/* Settings → Worlds → City images: add your own pictures (saved into assets/gta by the server) */
{
  const info = () => { const el = $("cityImgInfo"); if(el) el.innerHTML = `GTA songs play the ★ city worlds. Billboards and posters show the ${CityArt.count} image${CityArt.count === 1 ? "" : "s"} in <code>assets/gta</code>`; };
  CityArt.load = (orig => function(){ return orig.call(this).then(info); })(CityArt.load);
  CityArt.load();
  const btn = $("cityImgAdd"), file = $("cityImgFile");
  if(btn && file){
    btn.onclick = () => file.click();
    file.onchange = async () => {
      const files = [...file.files]; file.value = ""; if(!files.length) return;
      btn.disabled = true; btn.textContent = "Adding…"; let bad = 0;
      for(const f of files){
        try{ const r = await fetch("/api/gtaimages?name=" + encodeURIComponent(f.name), { method: "POST", body: f }); if(!r.ok) bad++; }catch(e){ bad++; }
      }
      btn.disabled = false; btn.textContent = "Add images";
      await CityArt.load();
      if(bad) $("cityImgInfo").textContent = `${bad} image${bad > 1 ? "s" : ""} couldn't be added (is the game server running?)`;
    };
  }
}
