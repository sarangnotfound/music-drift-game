"use strict";
/* The look (2026-11-23): one lighting + post pipeline that every world goes through, so simple
   silhouettes read as a lit, atmospheric scene instead of flat shapes.
     ground layer  all ridges / scenery are drawn offscreen, then
                   · shaded: lit tops, darker bases, warm side-light from the sun/moon
                   · depth fog rising from the horizon
                   · rim light: a thin lit edge along every skyline, facing the light
     sky           soft light rays from the sun/moon, drifting soft clouds
     post          bloom (bright things glow), fine film grain (no gradient banding)
   Quality follows Settings → Visuals → Effects: low = off (the old direct drawing), medium = all
   but bloom, high = everything. If the game keeps running under ~40 fps, the look steps down a level
   for the session by itself (Look.cap). Costs are kept low: rim light at half resolution, rays at a
   quarter, grain without a blend mode, one bloom upscale. */
const Look = {
  M: 60,            // margin (CSS px) around the screen, so camera shake / zoom never shows an edge
  gc: null, gx: null, rc: null, rx: null, b1: null, b2: null, grain: null, cloud: null, ray: null,
  cap: 2, slow: 0, lastPost: 0,
  q(){ return Math.min(this.cap, Settings.fx === "low" ? 0 : Settings.fx === "medium" ? 1 : 2); },
  size(c, w, h){ if(c.width !== w || c.height !== h){ c.width = w; c.height = h; } },

  /** Start the ground layer: returns the context to draw ridges / scenery into (or g itself when off). */
  begin(g){
    if(this.q() === 0) return g;
    if(!this.gc){ this.gc = document.createElement("canvas"); this.gx = this.gc.getContext("2d"); this.rc = document.createElement("canvas"); this.rx = this.rc.getContext("2d"); }
    const M = this.M, w = Math.ceil((W + 2 * M) * DPR), h = Math.ceil((H + 2 * M) * DPR);
    this.size(this.gc, w, h); this.size(this.rc, Math.ceil(w / 2), Math.ceil(h / 2));
    const x = this.gx; x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "source-over"; x.globalAlpha = 1; x.clearRect(0, 0, w, h);
    x.setTransform(DPR, 0, 0, DPR, M * DPR, M * DPR);
    return x;
  },

  /** Light the ground layer and put it on the screen (under g's camera transform). */
  end(g, v, lg){
    if(lg === g) return;
    const { pal, gy } = v, M = this.M, x = this.gx, vibe = v.vibe || 0;
    const [sfx, sfy, sr] = pal.sun, sx = W * sfx, sy = gy * sfy, hasSun = sr >= 1;
    x.save(); x.globalCompositeOperation = "source-atop";
    // lit tops → clear middle → fog at the base (atmospheric depth)
    const sh = x.createLinearGradient(0, gy * 0.22, 0, gy);
    sh.addColorStop(0, css(mixRgb(pal.haze, pal.sunA, 0.3), 0.07));
    sh.addColorStop(0.55, css(pal.haze, 0));
    sh.addColorStop(0.86, css(pal.haze, 0.1));
    sh.addColorStop(1, css(pal.haze, 0.42 + 0.15 * vibe));
    x.fillStyle = sh; x.fillRect(-M, -M, W + 2 * M, gy + M);
    // warm side light from the sun / moon
    const rg = x.createRadialGradient(sx, sy, 0, sx, sy, Math.max(W, gy) * 0.8);
    rg.addColorStop(0, css(pal.sunB, hasSun ? 0.12 : 0.05)); rg.addColorStop(1, css(pal.sunB, 0));
    x.fillStyle = rg; x.fillRect(-M, -M, W + 2 * M, gy + M);
    x.restore();
    // rim light: the layer minus itself shifted away from the light = a thin edge facing the light
    const r = this.rx, w = this.rc.width, h = this.rc.height, d = 1.5 * S * DPR, side = clamp((sx - W / 2) / (W / 2), -1, 1);
    r.setTransform(1, 0, 0, 1, 0, 0); r.globalAlpha = 1;
    r.globalCompositeOperation = "source-over"; r.clearRect(0, 0, w, h); r.drawImage(this.gc, 0, 0, w, h);
    r.globalCompositeOperation = "source-in"; r.fillStyle = css(mixRgb(pal.sunA, pal.sunB, 0.35)); r.fillRect(0, 0, w, h);
    r.globalCompositeOperation = "destination-out"; r.drawImage(this.gc, -side * d * 0.8, d, w, h);
    r.globalCompositeOperation = "source-over";
    g.drawImage(this.gc, -M, -M, W + 2 * M, H + 2 * M);
    g.save(); g.globalCompositeOperation = "lighter"; g.globalAlpha = (hasSun ? 0.55 : 0.32) * (1 + 0.4 * vibe);
    g.drawImage(this.rc, -M, -M, W + 2 * M, H + 2 * M); g.restore();
  },

  /** Soft light rays fanning out from the sun / moon (sky, behind the ground). */
  rays(g, v, vis){
    if(this.q() === 0 || vis < 0.05) return;
    const { pal, gy, sec } = v, [fx, fy, r0] = pal.sun; if(r0 < 1) return;
    const sx = W * fx, sy = gy * fy, R = Math.hypot(W, gy) * 1.1, k = 0.25;
    if(!this.ray) this.ray = document.createElement("canvas");
    const rw = Math.max(2, Math.ceil(W * k)), rh = Math.max(2, Math.ceil(gy * k)); this.size(this.ray, rw, rh);
    const x = this.ray.getContext("2d"); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, rw, rh); x.setTransform(k, 0, 0, k, 0, 0);
    const gr = x.createRadialGradient(sx, sy, r0 * S, sx, sy, R);
    gr.addColorStop(0, css(pal.sunA, 0.07 * vis)); gr.addColorStop(0.3, css(pal.sunB, 0.025 * vis)); gr.addColorStop(1, css(pal.sunB, 0));
    x.fillStyle = gr; x.beginPath();
    for(let i = 0; i < 16; i++){
      const a = i / 16 * Math.PI * 2 + sec * 0.02 + Math.sin(i * 7.3) * 0.15, wdt = 0.09 + 0.05 * Math.sin(i * 3.1 + sec * 0.3);
      x.moveTo(sx, sy); x.lineTo(sx + Math.cos(a - wdt) * R, sy + Math.sin(a - wdt) * R); x.lineTo(sx + Math.cos(a + wdt) * R, sy + Math.sin(a + wdt) * R); x.closePath();
    }
    x.fill();
    g.save(); g.globalCompositeOperation = "lighter"; g.drawImage(this.ray, 0, 0, W, gy); g.restore();
  },

  /** Drifting soft clouds (one blurred sprite, made once; lit by the sky with "screen"). */
  clouds(g, v){
    if(this.q() === 0) return;
    if(!this.cloud){
      // padded so the blurred blobs fade out well inside the sprite (no visible rectangle edges)
      const c = document.createElement("canvas"); c.width = 900; c.height = 360; const x = c.getContext("2d");
      x.filter = "blur(22px)"; x.fillStyle = "#fff";
      for(let i = 0; i < 9; i++){ x.globalAlpha = 0.35 + 0.4 * hash(i * 3.3); x.beginPath(); x.ellipse(250 + i * 50 + hash(i) * 20, 185 - Math.sin(i * 0.9) * 20 - hash(i + 2) * 14, 60 + hash(i + 5) * 45, 28 + hash(i + 7) * 18, 0, 0, 7); x.fill(); }
      this.cloud = c;
    }
    const { gy, world, sec, pal } = v, day = clamp(1 - pal.stars, 0.25, 1);
    g.save(); g.globalCompositeOperation = "screen";
    for(let k = 0; k < 4; k++){
      const cw = (720 + 360 * hash(k + 1)) * S, chh = cw * 0.4, span = W + cw * 1.6;
      const xx = mod(hash(k * 5.1) * span - world * (0.01 + 0.012 * k) - sec * (4 + 3 * k) * S, span) - cw * 0.8;
      g.globalAlpha = (0.05 + 0.05 * hash(k + 9)) * day * (1 + 0.6 * (v.vibe || 0));
      g.drawImage(this.cloud, xx, gy * (0.08 + 0.17 * hash(k * 2.7)), cw, chh);
    }
    g.restore();
  },

  /** Post: bloom (high) + film grain (medium+). Screen space, before the vignette. */
  post(g, cv){
    // frame-rate guard: sustained < ~40 fps → step the look down one level for this session
    const now = performance.now(), gap = now - this.lastPost; this.lastPost = now;
    if(gap > 0 && gap < 200 && typeof state !== "undefined" && state === "play"){ this.slow = gap > 25 ? this.slow + 1 : Math.max(0, this.slow - 2); if(this.slow > 150 && this.cap > 0){ this.cap--; this.slow = 0; } }
    const q = this.q(); if(q === 0) return;
    if(q >= 2){
      if(!this.b1){ this.b1 = document.createElement("canvas"); this.b2 = document.createElement("canvas"); }
      const w1 = Math.max(2, Math.round(cv.width / 6)), h1 = Math.max(2, Math.round(cv.height / 6)), w2 = Math.max(2, Math.round(w1 / 4)), h2 = Math.max(2, Math.round(h1 / 4));
      this.size(this.b1, w1, h1); this.size(this.b2, w2, h2);
      const x1 = this.b1.getContext("2d"), x2 = this.b2.getContext("2d");
      x1.globalCompositeOperation = "copy"; x1.imageSmoothingQuality = "high"; x1.drawImage(cv, 0, 0, w1, h1);
      x2.globalCompositeOperation = "copy"; x2.imageSmoothingQuality = "high"; x2.drawImage(this.b1, 0, 0, w2, h2);
      // threshold: value³ (multiply by itself twice) keeps only the bright parts, so the bloom glows
      // around the sun, lights and notes instead of lifting the whole frame
      x2.globalCompositeOperation = "multiply"; x2.drawImage(this.b2, 0, 0); x2.drawImage(this.b2, 0, 0);
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingQuality = "high"; g.globalCompositeOperation = "screen";
      g.globalAlpha = 0.55; g.drawImage(this.b2, 0, 0, cv.width, cv.height);
      g.restore();
    }
    if(!this.grain){   // light and dark specks with their own alpha: plain source-over, no blend mode
      const c = document.createElement("canvas"); c.width = c.height = 160; const x = c.getContext("2d"), im = x.createImageData(160, 160);
      for(let i = 0; i < im.data.length; i += 4){ const n = hash(i * 0.37) - 0.5, v = n > 0 ? 255 : 0; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = Math.abs(n) * 2 * 9; }
      x.putImageData(im, 0, 0); this.grain = g.createPattern(c, "repeat");
    }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    g.translate(Math.floor(hash(performance.now() * 0.001 | 0) * 160), Math.floor(hash((performance.now() * 0.001 | 0) + 7) * 160));
    g.fillStyle = this.grain; g.fillRect(-160, -160, cv.width + 320, cv.height + 320); g.restore();
  },
};
