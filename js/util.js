"use strict";
/* Where the game server lives (2026-11-27): the local server when the page comes from it
   (Music Drift.bat), otherwise the cloud API on Render that does YouTube for the web version. */
const API_CLOUD = "https://music-drift-api.onrender.com";
const API = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) ? "" : API_CLOUD;
const apiUrl = p => API + p;
/* Shared helpers + globals used by every module. */
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const hash = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const mod = (a, n) => ((a % n) + n) % n;

function hexRgb(h){ const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function mixRgb(a, b, t){ return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
function hslRgb(h, s = 1, l = 0.6){
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}
function css(c, a = 1){ return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`; }

const store = {
  get(k, d){ try{ const v = localStorage.getItem("md_" + k); return v === null ? d : JSON.parse(v); }catch{ return d; } },
  set(k, v){ try{ localStorage.setItem("md_" + k, JSON.stringify(v)); }catch{} }
};

/** Player settings (persisted). */
const Settings = {
  fx: store.get("fx", "high"),                 // low | medium | high
  shake: store.get("shake", true),
  reduceFlash: store.get("reduceFlash", false),
  lyrics: store.get("lyricsOn", true),
  hitSounds: store.get("hitSounds", false),
  artTint: store.get("artTint", true),
  autoSync: store.get("autoSync", true),
  menuMusic: store.get("menuMusic", true),
  introOnLaunch: store.get("introOnLaunch", true),   // play the intro trailer (intro/) when the game opens
  beatVibe: store.get("beatVibe", true),
  lyricWords: store.get("lyricWords", true),         // lyric words ride on the notes; hit them to collect (js/lyricwords.js)             // worlds and game elements move with the beat
  get k(){ return { low: 0.35, medium: 0.7, high: 1 }[this.fx] || 1; },
  set(key, val){ this[key] = val; store.set(key === "lyrics" ? "lyricsOn" : key, val); }
};

// Canvas size (CSS px) and UI scale, set by resize() in game.js
let W = 0, H = 0, DPR = 1, S = 1;
