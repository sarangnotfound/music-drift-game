"use strict";
/* Boss fights during the build-up to each drop.
   The boss lobs shards onto the track in time with the beat; jumping a boss
   shard on the beat reflects a beam back at it. Break it before the drop and
   it detonates exactly when the drop hits. */

// Each boss has its own attack pattern:
//  eye      - aims a telegraphed laser at the track, a shard forms where it burns
//  prism    - throws shards in volleys of three
//  monolith - slams the ground; shockwave crests roll along the track
const BOSS_FORMS = [
  { name: "THE WARDEN",   kind: "eye" },
  { name: "PRISM",        kind: "prism" },
  { name: "THE MONOLITH", kind: "monolith" },
];
// The final boss appears before the song's biggest drop and mixes every attack style.
const FINAL_FORM = { name: "THE CONDUCTOR", kind: "conductor" };
const STYLES = ["eye", "prism", "monolith"];
const BOSS_LAND = 0.8;   // s before the beat a shard lands on the track
const BOSS_FLY = 0.5;    // s a shard spends in the air
const DANGER = [255, 70, 100];

function planBosses(an, notes){
  const period = an.P * an.hop, out = [];
  let prevEnd = 0;
  for(const h of an.hyper || []){
    const drop = h[0], len = clamp(period * 24, 7, 16);
    const start = Math.max(drop - len, prevEnd + 2, 4);
    prevEnd = h[1];
    if(drop - start < 5) continue;
    const bn = notes.filter(n => n.t >= start + 1.4 && n.t < drop - 0.05 && n.type !== "hold");
    if(bn.length < 4) continue;
    const form = BOSS_FORMS[out.length % BOSS_FORMS.length];
    const b = { start, drop, end: h[1], form, maxHp: bn.length * 0.7, hp: 0, state: "wait", hurt: 0, charge: 0, deathAt: 0, fleeAt: 0,
                cracks: Array.from({ length: 7 }, (_, i) => ({ a: hash(i * 3.7 + out.length) * Math.PI * 2, l: 0.4 + hash(i * 1.3) * 0.6 })) };
    b.hp = b.maxHp;
    b.notes = bn;
    for(const n of bn) n.boss = b;
    out.push(b);
  }
  // the boss guarding the most intense drop becomes the final boss
  if(out.length >= 2){
    let fi = 0, best = -1;
    out.forEach((b, i) => { const v = intensityAt(an, b.drop + 2); if(v >= best){ best = v; fi = i; } });
    const f = out[fi]; f.form = FINAL_FORM; f.final = true; f.maxHp = f.hp = f.notes.length * 0.76;
  }
  for(const b of out) assignStyles(b, b.notes);
  return out;
}

/** Decide how each boss note is delivered (laser / volley / slam). */
function assignStyles(b, notes){
  const pending = notes.filter(n => !n.thrown && !n.state);
  pending.forEach((n, i) => {
    n.style = b.form.kind === "conductor" ? STYLES[Math.floor(i / 3) % 3]
            : b.phase2 ? STYLES[(STYLES.indexOf(b.form.kind) + 1) % 3]   // phase 2 borrows the next boss's style
            : b.form.kind;
    n.launchAt = n.t - BOSS_LAND - (n.style === "monolith" ? 0.05 : BOSS_FLY);
  });
  // volleys: groups of three prism shards leave together
  for(let i = 0; i < pending.length; i++){
    if(pending[i].style !== "prism") continue;
    let j = i; while(j + 1 < pending.length && j - i < 2 && pending[j + 1].style === "prism") j++;
    for(let k = i; k <= j; k++) pending[k].launchAt = Math.min(pending[k].launchAt, pending[i].launchAt);
    i = j;
  }
}

function bossPos(b, t, sec){
  const gy = H * 0.74, enter = clamp((t - b.start) / 1.3, 0, 1);
  const e = enter < 1 ? 1 + 2.2 * Math.pow(enter - 1, 3) + 1.2 * Math.pow(enter - 1, 2) : 1; // ease-out-back
  let x = W * 0.74 + Math.sin(sec * 0.7) * 18 * S, y = gy * 0.36 + Math.sin(sec * 1.4) * 10 * S - (1 - e) * gy * 0.9;
  if(b.state === "fled") y -= (t - b.drop) * gy * 2.2;
  if(b.state === "stagger"){ x += (Math.random() - 0.5) * 6 * S; y += (Math.random() - 0.5) * 6 * S; }
  return { x, y, r: 60 * S };
}

const bossActive = (b, t) => b.state !== "wait" && b.state !== "dead" && !(b.state === "fled" && t > b.drop + 1);

/** Called every frame from update(). */
function updateBosses(game, t, dt){
  for(const b of game.bosses){
    b.hurt = Math.max(0, b.hurt - dt * 6); b.slam = Math.max(0, (b.slam || 0) - dt * 5);
    if(b.state === "wait" && t >= b.start - 2.2){ b.state = "warn"; hudNote(`${b.form.name} approaches`); }
    if(b.state === "warn" && t >= b.start){ b.state = "fight"; shake(0.5, t - b.start); }
    // launches / landings
    b.charge = 0;
    for(const n of game.notes){
      if(n.boss !== b || n.state) continue;
      const land = n.t - BOSS_LAND, launch = n.launchAt;
      if(t >= launch - 0.3 && t < launch && b.state === "fight") b.charge = Math.max(b.charge, 1 - (launch - t) / 0.3);
      if(!n.thrown && t >= launch && b.state === "fight"){
        n.thrown = true;
        if(n.style === "monolith"){ b.slam = 1; shake(0.35); }
      }
      if(n.thrown && !n.landed && t >= land){
        n.landed = true; const x = xAt(n.t, t);
        burst(x, groundY() - 6 * S, css(DANGER), 8, 0.7, true); shake(0.15);
        if(n.style === "eye"){ const bp = bossPos(b, t, performance.now() / 1000); FX.beams.push({ x0: bp.x, y0: bp.y, x1: x, y1: groundY() - 10 * S, life: 1, col: css(DANGER) }); }
        if(n.style === "monolith") shockwave(x, groundY(), css(DANGER), 70, 2);
      }
    }
    if((b.state === "fight" || b.state === "stagger" || b.state === "warn") && t >= b.drop){
      const p = bossPos(b, t, performance.now() / 1000);
      if(b.state === "stagger"){
        b.state = "dead"; b.deathAt = t;
        const bonus = Math.round((b.final ? 30000 : 15000) * runMult());
        game.score += bonus;
        bossExplode(p);
        hudNote(`Boss down · +${bonus.toLocaleString()}`);
      } else {
        b.state = "fled"; b.fleeAt = t;
        hudNote("It escaped · break it before the drop");
      }
    }
  }
}

/** Damage from a hit on a boss shard. */
function bossHit(game, n, res, t){
  const b = n.boss; if(!b || b.state !== "fight") return;
  const dmg = { perfect: 1, great: 0.75, good: 0.5 }[res];
  b.hp = Math.max(0, b.hp - dmg); b.hurt = 1;
  if(!b.phase2 && b.hp > 0 && b.hp <= b.maxHp * 0.5){
    b.phase2 = true;
    hudNote(b.final ? "Phase 2 · the tempo changes" : "Phase 2");
    flash(DANGER, 0.5); shake(0.9);
    // harder second half: some shards become blades to slide under, attacks change style
    const rest = (b.notes || []).filter(m => !m.thrown && !m.state && m.type !== "hold" && !m.power);
    rest.forEach((m, i) => { if(i % 3 === 1) m.type = "slide"; });
    if(!b.final) assignStyles(b, rest);
  }
  const p = bossPos(b, t, performance.now() / 1000);
  FX.beams.push({ x0: playerX(), y0: playerY(t), x1: p.x, y1: p.y, life: 1, col: res === "perfect" ? "#ffd36b" : "#ffffff" });
  burst(p.x, p.y, "#ffffff", 10, 0.9);
  shake(0.25);
  if(b.hp <= 0){
    b.state = "stagger";
    hudNote("Break · hold on for the drop");
    flash([255, 255, 255], 0.5); shake(0.8);
  }
}

function bossExplode(p){
  for(let i = 0; i < 70; i++){
    const a = Math.random() * Math.PI * 2, v = (200 + Math.random() * 700) * S;
    FX.parts.push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 200 * S, life: 1.6, decay: 0.6 + Math.random() * 0.5,
      col: i % 3 ? css(DANGER) : "#ffffff", r: (6 + Math.random() * 12) * S, shard: true, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 16 });
  }
  for(let k = 0; k < 3; k++) FX.rings.push({ x: p.x, y: p.y, life: 1 + k * 0.15, max: Math.max(W, H) * (0.6 + k * 0.4), col: k ? "#ffffff" : css(DANGER) });
}

/* ---------------- drawing ---------------- */
function drawBosses(g, v){
  if(!game || !game.bosses) return;
  for(const b of game.bosses){
    if(!bossActive(b, v.t) || b.state === "warn") continue;
    drawBoss(g, b, v);
  }
}

function drawBoss(g, b, v){
  const { t, sec, pal, pulse } = v, p = bossPos(b, t, sec), R = p.r * (1 + 0.05 * pulse + 0.1 * b.charge);
  const glow = mixRgb(pal.accent, DANGER, b.phase2 ? 0.95 : 0.6), body = mixRgb(pal.ridge, [10, 6, 18], 0.5);
  const toPlayer = Math.atan2(playerY(t) - p.y, playerX() - p.x);
  g.save(); g.translate(p.x, p.y);

  // aura
  const au = g.createRadialGradient(0, 0, R * 0.4, 0, 0, R * 3);
  au.addColorStop(0, css(glow, 0.35 + 0.25 * b.charge)); au.addColorStop(1, css(glow, 0));
  g.fillStyle = au; g.fillRect(-R * 3, -R * 3, R * 6, R * 6);

  const kind = b.form.kind;
  if(b.phase2) g.scale(1.12, 1.12);
  if(kind === "conductor"){
    // a crowned core with three orbiting eyes; the crown spins faster in phase 2
    const spin = sec * (b.phase2 ? 1.4 : 0.6);
    g.fillStyle = css(body);
    for(let k = 0; k < 10; k++){
      const a = spin + k * Math.PI / 5, r1 = R * 1.05, r2 = R * (1.55 + 0.1 * Math.sin(sec * 3 + k));
      g.beginPath(); g.moveTo(Math.cos(a - 0.12) * r1, Math.sin(a - 0.12) * r1); g.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); g.lineTo(Math.cos(a + 0.12) * r1, Math.sin(a + 0.12) * r1); g.closePath(); g.fill();
    }
    g.strokeStyle = css(glow, 0.8); g.lineWidth = 2 * S; g.beginPath(); g.arc(0, 0, R * 1.08, 0, Math.PI * 2); g.stroke();
    g.fillStyle = css(body); g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.fill();
    const core = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.7);
    core.addColorStop(0, "#fff"); core.addColorStop(0.3, css(glow)); core.addColorStop(1, css(glow, 0));
    g.fillStyle = core; g.beginPath(); g.arc(0, 0, R * (0.55 + 0.1 * pulse + 0.15 * b.charge), 0, Math.PI * 2); g.fill();
    for(let k = 0; k < 3; k++){
      const a = -sec * 1.1 + k * 2.094, ex = Math.cos(a) * R * 1.9, ey = Math.sin(a) * R * 0.9;
      g.fillStyle = css(body); g.beginPath(); g.arc(ex, ey, R * 0.28, 0, Math.PI * 2); g.fill();
      g.strokeStyle = css(glow); g.lineWidth = 1.5 * S; g.stroke();
      const lk = Math.atan2(playerY(t) - (p.y + ey), playerX() - (p.x + ex));
      g.fillStyle = css(glow); g.beginPath(); g.arc(ex + Math.cos(lk) * R * 0.08, ey + Math.sin(lk) * R * 0.08, R * 0.1, 0, Math.PI * 2); g.fill();
    }
  } else if(kind === "eye"){
    // segmented shell rotating around an eye that tracks you
    g.lineWidth = 7 * S; g.strokeStyle = css(body);
    for(let k = 0; k < 6; k++){ const a0 = sec * 0.6 + k * Math.PI / 3; g.beginPath(); g.arc(0, 0, R * 1.18, a0, a0 + Math.PI / 4); g.stroke(); }
    g.strokeStyle = css(glow, 0.8); g.lineWidth = 2 * S;
    for(let k = 0; k < 6; k++){ const a0 = -sec * 0.9 + k * Math.PI / 3; g.beginPath(); g.arc(0, 0, R * 1.32, a0, a0 + Math.PI / 6); g.stroke(); }
    g.fillStyle = css(body); g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.fill();
    g.fillStyle = css(mixRgb(body, glow, 0.15)); g.beginPath(); g.ellipse(0, 0, R * 0.78, R * 0.5, 0, 0, Math.PI * 2); g.fill();
    const ix = Math.cos(toPlayer) * R * 0.22, iy = Math.sin(toPlayer) * R * 0.14;
    const ir = g.createRadialGradient(ix, iy, 0, ix, iy, R * 0.34);
    ir.addColorStop(0, "#fff"); ir.addColorStop(0.35, css(glow)); ir.addColorStop(1, css(glow, 0.2));
    g.fillStyle = ir; g.beginPath(); g.arc(ix, iy, R * 0.32, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#08040c"; g.beginPath(); g.ellipse(ix, iy, R * 0.06, R * (0.2 - 0.1 * b.charge), 0, 0, Math.PI * 2); g.fill();
  } else if(kind === "prism"){
    // faceted diamond core with orbiting blades
    for(let k = 0; k < 4; k++){
      const a = sec * 1.6 + k * Math.PI / 2, ox = Math.cos(a) * R * 1.45, oy = Math.sin(a) * R * 0.9;
      g.save(); g.translate(ox, oy); g.rotate(a + Math.PI / 2);
      g.fillStyle = css(body); g.beginPath(); g.moveTo(0, -R * 0.4); g.lineTo(R * 0.12, R * 0.2); g.lineTo(-R * 0.12, R * 0.2); g.closePath(); g.fill();
      g.strokeStyle = css(glow, 0.8); g.lineWidth = 1.5 * S; g.stroke(); g.restore();
    }
    g.rotate(Math.sin(sec * 0.8) * 0.2);
    const pts = [[0, -R * 1.2], [R * 0.85, 0], [0, R * 1.2], [-R * 0.85, 0]];
    g.fillStyle = css(body); g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill();
    g.fillStyle = css(glow, 0.55); g.beginPath(); g.moveTo(0, -R * 1.2); g.lineTo(R * 0.85, 0); g.lineTo(0, 0); g.closePath(); g.fill();
    g.fillStyle = css(glow, 0.25); g.beginPath(); g.moveTo(0, R * 1.2); g.lineTo(-R * 0.85, 0); g.lineTo(0, 0); g.closePath(); g.fill();
    g.strokeStyle = css(glow); g.lineWidth = 2 * S; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.stroke();
    const cr = R * (0.18 + 0.1 * pulse + 0.15 * b.charge);
    const cg = g.createRadialGradient(0, 0, 0, 0, 0, cr * 2); cg.addColorStop(0, "#fff"); cg.addColorStop(1, css(glow, 0));
    g.fillStyle = cg; g.beginPath(); g.arc(0, 0, cr * 2, 0, Math.PI * 2); g.fill();
  } else {
    // monolith: tall slab, side plates, rune lines, eye slit; dips when it slams
    g.translate(0, (b.slam || 0) * 18 * S);
    for(const s of [-1, 1]){
      const off = (R * 1.05 + Math.sin(sec * 2) * 6 * S) * s;
      g.fillStyle = css(body); g.fillRect(off - R * 0.14, -R * 0.8, R * 0.28, R * 1.6);
      g.fillStyle = css(glow, 0.6); g.fillRect(off - 1.5 * S, -R * 0.6, 3 * S, R * 1.2);
    }
    g.fillStyle = css(body); g.beginPath();
    g.moveTo(-R * 0.6, -R * 1.3); g.lineTo(R * 0.6, -R * 1.3); g.lineTo(R * 0.75, R * 1.1); g.lineTo(-R * 0.75, R * 1.1); g.closePath(); g.fill();
    g.strokeStyle = css(glow, 0.7); g.lineWidth = 1.5 * S; g.beginPath();
    for(let k = 0; k < 5; k++){ const y = -R * 0.9 + k * R * 0.42, w = R * (0.3 + hash(k) * 0.25); g.moveTo(-w, y); g.lineTo(w, y); }
    g.stroke();
    const sl = R * (0.04 + 0.08 * b.charge + 0.03 * pulse);
    g.fillStyle = "#fff"; g.shadowColor = css(glow); g.shadowBlur = 20 * S;
    g.fillRect(-R * 0.4, -R * 0.15 - sl, R * 0.8, sl * 2); g.shadowBlur = 0;
  }

  // damage flash + cracks when broken
  if(b.hurt > 0){ g.globalCompositeOperation = "lighter"; g.fillStyle = `rgba(255,255,255,${0.5 * b.hurt})`; g.beginPath(); g.arc(0, 0, R * 1.1, 0, Math.PI * 2); g.fill(); g.globalCompositeOperation = "source-over"; }
  if(b.state === "stagger"){
    g.strokeStyle = `rgba(255,240,200,${0.6 + 0.4 * Math.random()})`; g.lineWidth = 2 * S;
    for(const c of b.cracks){
      g.beginPath(); g.moveTo(0, 0);
      let x = 0, y = 0;
      for(let s = 1; s <= 4; s++){ x += Math.cos(c.a + (hash(s + c.a) - 0.5)) * R * c.l * 0.3; y += Math.sin(c.a + (hash(s * 2 + c.a) - 0.5)) * R * c.l * 0.3; g.lineTo(x, y); }
      g.stroke();
    }
  }
  g.restore();
}

/** Boss attacks in flight (drawn above the track). */
function drawBossShots(g, v){
  if(!game || !game.bosses.length) return;
  const { t, sec } = v;
  for(const n of game.notes){
    if(!n.boss || !n.thrown || n.landed || n.state) continue;
    const land = n.t - BOSS_LAND, fly = Math.max(0.05, land - n.launchAt), e = clamp((t - n.launchAt) / fly, 0, 1);
    const p = bossPos(n.boss, t, sec), tx = xAt(n.t, t), ty = n.type === "slide" ? groundY() - 22 * S : groundY() - 20 * S;
    if(n.style === "eye"){
      // telegraphed laser: a thin aiming line that thickens until it fires
      g.strokeStyle = css(DANGER, 0.25 + 0.6 * e); g.lineWidth = (0.6 + 2.4 * e * e) * S;
      g.setLineDash([6 * S, 6 * S]); g.lineDashOffset = -sec * 60;
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(tx, ty); g.stroke(); g.setLineDash([]);
      g.fillStyle = css(DANGER, 0.3 + 0.5 * e); g.beginPath(); g.arc(tx, ty, (4 + 8 * e) * S, 0, 7); g.fill();
      continue;
    }
    for(let k = 3; k >= 0; k--){
      const ek = Math.max(0, e - k * 0.06);
      const x = lerp(p.x, tx, ek), y = lerp(p.y, ty, ek) - Math.sin(Math.PI * ek) * 110 * S;
      if(n.type === "slide" && !k){
        // spinning blade that settles into an overhead gate
        g.save(); g.translate(x, y); g.rotate(sec * 18);
        g.fillStyle = "#fff"; g.shadowColor = css(DANGER); g.shadowBlur = 16 * S;
        g.fillRect(-16 * S, -3 * S, 32 * S, 6 * S); g.restore(); g.shadowBlur = 0;
        continue;
      }
      const r = (9 - k * 1.8) * S;
      g.fillStyle = k ? css(DANGER, 0.25) : "#fff";
      if(!k){ g.shadowColor = css(DANGER); g.shadowBlur = 18 * S; }
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
    }
  }
  // reflected beams from player to boss
  g.globalCompositeOperation = "lighter";
  for(const bm of FX.beams){
    g.strokeStyle = bm.col; g.globalAlpha = bm.life; g.lineWidth = 6 * S * bm.life;
    g.beginPath(); g.moveTo(bm.x0, bm.y0); g.lineTo(bm.x1, bm.y1); g.stroke();
    g.lineWidth = 2 * S; g.strokeStyle = "#fff"; g.stroke();
  }
  g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
}

/** Boss health bar + warning overlay (screen space). */
function drawBossHUD(g, v){
  if(!game) return;
  const now = v.t, pad = 22 * S;
  for(const b of game.bosses){
    if(b.state !== "fight" && b.state !== "stagger") continue;
    const a = clamp((now - b.start) / 0.6, 0, 1), w = Math.min(420 * S, W * 0.5), x = W / 2 - w / 2, y = pad + 84 * S;
    g.globalAlpha = a; g.textAlign = "center"; g.textBaseline = "alphabetic";
    g.fillStyle = "#fff"; g.font = `700 ${Math.round(11 * S)}px Unbounded, Inter, sans-serif`; g.letterSpacing = `${Math.round(4 * S)}px`;
    g.fillText(b.form.name, W / 2, y - 8 * S); g.letterSpacing = "0px";
    g.fillStyle = "rgba(0,0,0,.45)"; g.fillRect(x - 2 * S, y - 2 * S, w + 4 * S, 10 * S);
    const k = b.hp / b.maxHp;
    g.fillStyle = b.state === "stagger" ? (Math.sin(performance.now() / 60) > 0 ? "#ffd36b" : "#fff") : css(DANGER);
    g.fillRect(x, y, w * (b.state === "stagger" ? 1 : k), 6 * S);
    // beats left until the drop
    const left = Math.max(0, b.drop - now);
    g.fillStyle = "rgba(255,255,255,.6)"; g.font = `600 ${Math.round(10 * S)}px Inter, sans-serif`;
    g.fillText(b.state === "stagger" ? "BROKEN — DROP INCOMING" : `DROP IN ${left.toFixed(1)}s`, W / 2, y + 22 * S);
    g.globalAlpha = 1;
  }
}
