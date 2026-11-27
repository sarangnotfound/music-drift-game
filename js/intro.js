"use strict";
/* Intro trailer + credits (2026-11-23).
   The trailer is a separate Vite + React + Framer Motion build (source: ~/animations/music-drift-trailer,
   built into intro/). It runs in an iframe over the menu and posts {source:"music-drift-intro", type:
   "done"|"skip"} when it ends or is skipped. It has its own music (Web Audio, synthesised), so it opens
   on a "click to start" screen unless sound is already allowed: from a click in the game (Credits) it
   starts straight away (?autostart=1). On the game page: Space / Enter start it, Esc skips.
   · plays once when the game opens (Settings → Gameplay → "Intro at launch"; never under automation,
     so test runners are not blocked);
   · Credits → plays the trailer again, then shows the credits page ("Play intro again" replays it). */
const Intro = {
  playing: false, after: null, covering: false, coverTimer: 0, menuMusicWas: false,
  play(after = null){
    const box = $("intro");
    this.after = after; this.playing = true;
    const ua = navigator.userActivation, auto = ua && (ua.isActive || ua.hasBeenActive) ? 1 : 0;
    box.innerHTML = `<iframe src="intro/index.html?autostart=${auto}&t=${Date.now()}" title="Music Drift intro" allow="autoplay"></iframe>`;
    show("intro");
    void box.offsetWidth; box.classList.add("on");   // reflow, then fade in (rAF may never fire in a background tab)
    // only one soundtrack at a time: the menu loop stops for the intro and comes back after it
    if(typeof MenuMusic !== "undefined"){ this.menuMusicWas = MenuMusic.playing; MenuMusic.stop(0.25); }
    clearTimeout(this.coverTimer); this.coverTimer = setTimeout(() => { if(this.playing) this.covering = true; }, 500);   // after the fade-in
    const f = box.querySelector("iframe"); f.addEventListener("load", () => { try{ f.contentWindow.focus(); }catch{} });
  },
  close(){
    if(!this.playing) return;
    this.playing = false; this.covering = false; clearTimeout(this.coverTimer);
    const box = $("intro"); box.classList.remove("on");
    if(this.menuMusicWas && typeof MenuMusic !== "undefined" && Settings.menuMusic && state === "menu"){ this.menuMusicWas = false; setTimeout(() => MenuMusic.play(), 400); }
    setTimeout(() => { if(!this.playing){ box.innerHTML = ""; show("intro", false); } }, 450);
    const a = this.after; this.after = null; if(a) a();
  }
};
window.addEventListener("message", e => {
  const d = e.data; if(!d || d.source !== "music-drift-intro") return;
  if(d.type === "done" || d.type === "skip") Intro.close();
});
// keys on the game page (focus outside the iframe): Esc skips, Space / Enter start the intro
window.addEventListener("keydown", e => {
  if(!Intro.playing) return;
  if(e.code === "Escape"){ e.preventDefault(); e.stopImmediatePropagation(); Intro.close(); return; }
  if(e.code === "Space" || e.code === "Enter"){ e.preventDefault(); e.stopImmediatePropagation();
    const f = $("intro").querySelector("iframe"); try{ f.contentWindow.postMessage({ source: "music-drift-game", type: "start" }, "*"); f.contentWindow.focus(); }catch{} }
}, true);

function openCredits(){ show("credits"); }
$("creditsBtn").onclick = () => Intro.play(openCredits);
$("creditsReplay").onclick = () => { show("credits", false); Intro.play(openCredits); };
$("creditsClose").onclick = () => show("credits", false);

// first launch: intro, then the how-to-play tutorial (once)
if(Settings.introOnLaunch && !navigator.webdriver && state === "menu") Intro.play(() => Tutorial.maybeFirst());
else if(state === "menu") Tutorial.maybeFirst();
