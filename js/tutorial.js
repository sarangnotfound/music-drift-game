"use strict";
/* How-to-play tutorial (2026-11-24). A tiny practice lane: notes scroll to a ring on a steady beat and
   each step waits for a few real hits (jump → slide → hold → a mix), then a card with the rest.
   Opens once on first launch (after the intro) and from the "How to play" button. */
const Tutorial = {
  STEPS: [
    { title: "Jump on the beat", text: "Notes ride toward you in time with the music. Press <span class='kbd'>SPACE</span> (or <span class='kbd'>↑</span>, or click the top of the screen) as a note reaches the ring.", kinds: ["jump"], goal: 3 },
    { title: "Slide", text: "Low arrows mean slide. Press <span class='kbd'>↓</span> (or <span class='kbd'>S</span>, or tap the bottom of the screen) as the arrow reaches the ring.", kinds: ["slide"], goal: 3 },
    { title: "Hold the rails", text: "Long rails: press <span class='kbd'>SPACE</span> at the start, keep holding, and let go at the end.", kinds: ["hold"], goal: 2 },
    { title: "Put it together", text: "Jumps, slides and rails, like a real song. Listen to the tick: every note sits on a beat.", kinds: ["jump", "slide", "jump", "hold", "jump", "slide"], goal: 5 },
    { title: "You're ready", text: "", kinds: null, goal: 0 },
  ],
  FINAL: `<ul class="tut-list">
    <li><b>Timing:</b> Perfect, Great and Good. The closer to the beat, the more points.</li>
    <li><b>Combo:</b> every 10 hits in a row raises your multiplier (up to ×4). Drops double it.</li>
    <li><b>Lyric words</b> ride on some notes. Hit them to fill the line for a bonus.</li>
    <li><b>Any song:</b> drop a file, paste a YouTube link, or try the demo. GTA songs get the city worlds.</li>
    <li><span class="kbd">ESC</span> pauses · <span class="kbd">[ ]</span> lyric timing · Calibrate if hits feel late.</li></ul>`,
  BEAT: 60 / 96, SPEED: 230, RING: 110,
  open: false, step: 0, hits: 0, notes: [], t0: 0, fb: null, runner: { jumpAt: -9, slideAt: -9 }, holding: null, raf: 0, lastTick: -1, menuWas: false,

  maybeFirst(){ if(!store.get("tutorialDone", false) && !navigator.webdriver) this.show(); },
  show(){
    if(this.open) return;
    this.open = true; show("tutorial", true); if(document.activeElement) document.activeElement.blur();
    this.menuWas = typeof MenuMusic !== "undefined" && Settings.menuMusic && state === "menu";
    if(this.menuWas) MenuMusic.stop(0.3);
    this.go(0);
    const loop = () => { if(!this.open) return; this.frame(); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  },
  close(){
    if(!this.open) return;
    this.open = false; cancelAnimationFrame(this.raf); show("tutorial", false); store.set("tutorialDone", true);
    if(this.menuWas && state === "menu") setTimeout(() => MenuMusic.play(), 300);
  },
  now(){ return performance.now() / 1000 - this.t0; },
  go(i){
    this.step = i; this.hits = 0; this.fb = null; this.holding = null; this.lastTick = -1;
    const st = this.STEPS[i];
    $("tutStep").textContent = `${i + 1} / ${this.STEPS.length}`;
    $("tutTitle").textContent = st.title;
    $("tutText").innerHTML = st.kinds ? st.text : this.FINAL;
    $("tutCv").style.display = st.kinds ? "" : "none";
    $("tutNext").textContent = st.kinds ? "Skip step" : "Let's play";
    $("tutNext").classList.toggle("primary", !st.kinds);
    this.t0 = performance.now() / 1000;
    // notes every 2 beats from 2 s in (rails last 2 beats, so the next note waits a beat longer)
    this.notes = []; let t = 2;
    if(st.kinds) for(let k = 0; k < 60; k++){
      const kind = st.kinds[k % st.kinds.length];
      this.notes.push({ t, kind, end: kind === "hold" ? t + this.BEAT * 2 : t, state: 0 });
      t += this.BEAT * (kind === "hold" ? 4 : 2);
    }
    this.dots();
  },
  dots(){ const st = this.STEPS[this.step]; $("tutDots").innerHTML = st.goal ? Array.from({ length: st.goal }, (_, k) => `<i class="${k < this.hits ? "on" : ""}"></i>`).join("") : ""; },
  say(text, good){ this.fb = { text, good, at: this.now() }; },
  scored(label){
    this.hits++; this.say(label, true); this.dots();
    const st = this.STEPS[this.step];
    if(this.hits >= st.goal){ $("tutNext").textContent = "Next"; $("tutNext").classList.add("primary"); setTimeout(() => { if(this.open && this.hits >= st.goal && this.STEPS[this.step] === st) this.go(this.step + 1); }, 900); }
  },
  press(kind){
    const t = this.now(); if(kind === "jump") this.runner.jumpAt = t; else this.runner.slideAt = t;
    const n = this.notes.find(n => n.state === 0 && Math.abs(n.t - t) < 0.22);
    if(!n){ const nx = this.notes.find(n => n.state === 0 && n.t > t); if(nx && nx.t - t < 0.6) this.say("A bit early", false); return; }
    const want = n.kind === "slide" ? "slide" : "jump";
    if(kind !== want){ this.say(want === "slide" ? "That one is a slide: ↓" : "That one is a jump: SPACE", false); return; }
    const err = Math.abs(n.t - t), label = err < 0.05 ? "Perfect!" : err < 0.1 ? "Great" : "Good";
    if(n.kind === "hold"){ this.holding = n; this.say(label + " · keep holding…", true); return; }
    n.state = 1; this.scored(label);
  },
  release(){
    const n = this.holding; if(!n) return; this.holding = null;
    if(this.now() >= n.end - 0.15){ n.state = 1; this.scored("Rail complete!"); }
    else { n.state = -1; this.say("Let go too early: hold to the end", false); }
  },
  tick(){
    try{
      const ac = audioCtx(), o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = 1400; g.gain.setValueAtTime(0.08, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.05);
      o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.06);
    }catch(e){}
  },
  frame(){
    const st = this.STEPS[this.step]; if(!st.kinds) return;
    const cv = $("tutCv"), dpr = Math.min(2, window.devicePixelRatio || 1), Wc = cv.clientWidth || 560, Hc = cv.clientHeight || 170;
    if(cv.width !== Math.round(Wc * dpr)){ cv.width = Math.round(Wc * dpr); cv.height = Math.round(Hc * dpr); }
    const g = cv.getContext("2d"), t = this.now(), gy = Hc * 0.74, R = this.RING, X = tt => R + (tt - t) * this.SPEED;
    const cs = getComputedStyle(document.body), acc = cs.getPropertyValue("--accent").trim() || "#ffcf7a";
    // beat tick + judging
    const b = Math.floor(t / this.BEAT); if(b !== this.lastTick && t > 0.3){ this.lastTick = b; this.tick(); }
    if(this.holding && t >= this.holding.end + 0.05){ const n = this.holding; this.holding = null; n.state = 1; this.scored("Rail complete!"); }
    for(const n of this.notes) if(n.state === 0 && n !== this.holding && t - n.t > 0.22){ n.state = -1; this.say("Missed: press as it touches the ring", false); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, Wc, Hc);
    const bg = g.createLinearGradient(0, 0, 0, Hc); bg.addColorStop(0, "rgba(255,255,255,.03)"); bg.addColorStop(1, "rgba(255,255,255,.08)");
    g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, Wc, Hc, 12); g.fill();
    // beat lines
    g.strokeStyle = "rgba(255,255,255,.07)"; g.lineWidth = 1;
    for(let k = Math.floor((t - 1) / this.BEAT); k * this.BEAT < t + Wc / this.SPEED; k++){ const x = X(k * this.BEAT); g.beginPath(); g.moveTo(x, gy - 70); g.lineTo(x, gy + 10); g.stroke(); }
    g.strokeStyle = "rgba(255,255,255,.25)"; g.beginPath(); g.moveTo(0, gy + 1); g.lineTo(Wc, gy + 1); g.stroke();
    // ring
    const near = this.notes.some(n => n.state === 0 && Math.abs(n.t - t) < 0.12);
    g.strokeStyle = acc; g.globalAlpha = near ? 1 : 0.55; g.lineWidth = 2.5; g.beginPath(); g.arc(R, gy - 26, 20, 0, 7); g.stroke(); g.globalAlpha = 1;
    // notes
    for(const n of this.notes){
      const x = X(n.t); if(x > Wc + 30 || X(n.end) < -30) continue;
      g.globalAlpha = n.state === -1 ? 0.25 : n.state === 1 ? Math.max(0, 1 - (t - n.end) * 3) : 1; if(g.globalAlpha <= 0) continue;
      if(n.kind === "hold"){
        g.strokeStyle = acc; g.lineWidth = 8; g.lineCap = "round"; g.beginPath(); g.moveTo(Math.max(n === this.holding ? R : x, x), gy - 26); g.lineTo(X(n.end), gy - 26); g.stroke();
        g.fillStyle = "#fff"; g.beginPath(); g.arc(X(n.end), gy - 26, 6, 0, 7); g.fill();
        if(n !== this.holding){ g.beginPath(); g.arc(x, gy - 26, 11, 0, 7); g.fill(); }
      } else if(n.kind === "slide"){
        g.fillStyle = "#7cc8ff"; g.beginPath(); g.roundRect(x - 14, gy - 22, 28, 22, 6); g.fill();
        g.strokeStyle = "#08101a"; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 6, gy - 14); g.lineTo(x, gy - 7); g.lineTo(x + 6, gy - 14); g.stroke();
      } else {
        g.fillStyle = acc; g.save(); g.translate(x, gy - 26); g.rotate(Math.PI / 4); g.fillRect(-10, -10, 20, 20); g.restore();
      }
      g.globalAlpha = 1;
    }
    // runner
    const ja = t - this.runner.jumpAt, sa = t - this.runner.slideAt;
    let ry = 0, sq = 1;
    if(this.holding) ry = -30; else if(ja < 0.42) ry = -Math.sin(Math.PI * ja / 0.42) * 38;
    if(sa < 0.4) sq = 0.5;
    g.fillStyle = "#f2f1f6"; g.beginPath(); g.roundRect(R - 11, gy + ry - 26 * sq, 22, 26 * sq, 6); g.fill();
    // feedback
    if(this.fb && t - this.fb.at < 1.1){
      g.globalAlpha = 1 - Math.max(0, t - this.fb.at - 0.6) / 0.5;
      g.fillStyle = this.fb.good ? "#7ee0a1" : "#ff8a98"; g.font = "700 15px Inter, system-ui, sans-serif"; g.textAlign = "center";
      g.fillText(this.fb.text, Wc * 0.58, 26); g.globalAlpha = 1;
    }
  },
};

/* ---------- wiring ---------- */
$("tutNext").onclick = () => { const i = Tutorial.step + 1; if(i >= Tutorial.STEPS.length) Tutorial.close(); else Tutorial.go(i); };
$("tutSkip").onclick = () => Tutorial.close();
$("howBtn").onclick = () => Tutorial.show();
$("tutCv").addEventListener("pointerdown", e => { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); Tutorial.press(e.clientY - r.top > r.height * 0.62 ? "slide" : "jump"); });
$("tutCv").addEventListener("pointerup", () => Tutorial.release());
window.addEventListener("keydown", e => {
  if(!Tutorial.open) return;
  e.stopImmediatePropagation();
  if(e.code === "Escape"){ Tutorial.close(); return; }
  if(document.activeElement && document.activeElement.closest("button") && (e.code === "Enter")) return;   // let Enter press the focused button
  if(["Space", "ArrowUp", "KeyW", "Enter"].includes(e.code)){ e.preventDefault(); if(!e.repeat) Tutorial.press("jump"); }
  else if(["ArrowDown", "KeyS"].includes(e.code)){ e.preventDefault(); if(!e.repeat) Tutorial.press("slide"); }
}, true);
window.addEventListener("keyup", e => { if(Tutorial.open && ["Space", "ArrowUp", "KeyW", "Enter"].includes(e.code)){ e.stopImmediatePropagation(); Tutorial.release(); } }, true);
