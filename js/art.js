"use strict";
/* Album art: embedded cover (MP3 ID3 / M4A covr) → iTunes catalogue → YouTube
   thumbnail. Also extracts two vivid colours to tint the worlds. */

const Art = {
  img: null, url: "", colors: null, source: "",
  clear(){ if(this.url.startsWith("blob:")) URL.revokeObjectURL(this.url); this.img = null; this.url = ""; this.colors = null; this.source = ""; }
};

/* ---------- embedded covers ---------- */
function syncsafe(b, i){ return (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3]; }
function be32(b, i){ return ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3]; }

function id3Cover(buf){
  const b = new Uint8Array(buf);
  if(b.length < 10 || b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33) return null;
  const ver = b[3]; if(ver < 3) return null;
  const end = 10 + syncsafe(b, 6);
  let p = 10;
  if(b[5] & 0x40) p += ver === 4 ? syncsafe(b, 10) : be32(b, 10) + 4;
  while(p + 10 < end && p + 10 < b.length){
    const id = String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]);
    const size = ver === 4 ? syncsafe(b, p + 4) : be32(b, p + 4);
    if(!size || id.charCodeAt(0) === 0) break;
    if(id === "APIC"){
      const d = b.subarray(p + 10, p + 10 + size), enc = d[0];
      let i = 1, mime = "";
      while(i < d.length && d[i] !== 0) mime += String.fromCharCode(d[i++]);
      i += 2; // null + picture type
      if(enc === 1 || enc === 2){ while(i + 1 < d.length && !(d[i] === 0 && d[i + 1] === 0)) i += 2; i += 2; }
      else { while(i < d.length && d[i] !== 0) i++; i++; }
      return new Blob([d.subarray(i)], { type: mime && mime.includes("/") ? mime : "image/jpeg" });
    }
    p += 10 + size;
  }
  return null;
}

function m4aCover(buf){
  const b = new Uint8Array(buf);
  for(let i = 4; i < b.length - 24; i++){
    if(b[i] === 0x63 && b[i + 1] === 0x6f && b[i + 2] === 0x76 && b[i + 3] === 0x72){ // "covr"
      const j = i + 4; // child "data" atom
      if(b[j + 4] === 0x64 && b[j + 5] === 0x61 && b[j + 6] === 0x74 && b[j + 7] === 0x61){
        const size = be32(b, j), type = b[j + 11];
        return new Blob([b.subarray(j + 16, j + size)], { type: type === 14 ? "image/png" : "image/jpeg" });
      }
    }
  }
  return null;
}

function embeddedCover(buf){ try{ return id3Cover(buf) || m4aCover(buf); }catch{ return null; } }

/* ---------- online lookups ---------- */
async function itunesArt(artist, track){
  const term = (artist + " " + track).trim(); if(!term) return null;
  const qs = new URLSearchParams({ term, entity: "song", limit: "8" }).toString();
  let data = null;
  try{ if(serverOK){ const r = await fetch(apiUrl("/api/itunes?") + qs); if(r.ok) data = await r.json(); } }catch{}
  if(!data){ try{ const r = await fetch("https://itunes.apple.com/search?" + qs); if(r.ok) data = await r.json(); }catch{} }
  const res = (data && data.results) || [];
  if(!res.length) return null;
  const norm = s => (s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const nt = norm(track), na = norm(artist);
  const scored = res.map(r => ({ r, s: (norm(r.trackName).includes(nt) || nt.includes(norm(r.trackName)) ? 2 : 0) + (na && norm(r.artistName).includes(na) ? 2 : 0) }))
    .sort((a, b) => b.s - a.s);
  if(scored[0].s < 2) return null;
  const hit = scored[0].r;
  return { url: (hit.artworkUrl100 || "").replace(/\/\d+x\d+bb\./, "/600x600bb."), album: hit.collectionName, artist: hit.artistName };
}

function proxied(url){ return serverOK ? apiUrl("/api/img?url=") + encodeURIComponent(url) : url; }

function loadImage(src){
  return new Promise((res, rej) => {
    const im = new Image(); im.crossOrigin = "anonymous";
    im.onload = () => res(im); im.onerror = () => rej(new Error("image failed")); im.src = src;
  });
}

/** Two vivid, distinct colours from the art, lifted so they read on dark scenes. */
function artPalette(img){
  try{
    const c = document.createElement("canvas"); c.width = c.height = 40;
    const x = c.getContext("2d", { willReadFrequently: true });
    // centre-crop to a square (YouTube thumbnails are 16:9)
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    x.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 40, 40);
    const d = x.getImageData(0, 0, 40, 40).data, bins = new Map();
    for(let i = 0; i < d.length; i += 4){
      const [h, sat, l] = rgbHsl(d[i], d[i + 1], d[i + 2]);
      if(sat < 0.22 || l < 0.12 || l > 0.92) continue;
      const key = Math.round(h / 24);
      const b = bins.get(key) || { n: 0, h: 0, s: 0, l: 0 };
      b.n += sat; b.h += h * sat; b.s += sat * sat; b.l += l * sat; bins.set(key, b);
    }
    const ranked = [...bins.values()].sort((a, b) => b.n - a.n).map(b => ({ h: b.h / b.n, s: b.s / b.n, w: b.n }));
    if(!ranked.length) return null;
    const first = ranked[0];
    const second = ranked.find(r => Math.min(Math.abs(r.h - first.h), 360 - Math.abs(r.h - first.h)) > 40) || { h: (first.h + 35) % 360, s: first.s };
    return [hslRgb(first.h, clamp(first.s * 1.1, 0.5, 0.95), 0.68), hslRgb(second.h, clamp(second.s * 1.1, 0.45, 0.95), 0.66)];
  }catch{ return null; }
}
function rgbHsl(r, g, b){
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if(mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

/** Resolve cover art for the loaded track. Returns true if found. */
async function findArt(trackInfo){
  Art.clear();
  const tries = [];
  if(trackInfo.coverBlob) tries.push(async () => ({ url: URL.createObjectURL(trackInfo.coverBlob), source: "file" }));
  tries.push(async () => {
    const { artist, track } = guessArtistTrack(trackInfo.title, trackInfo.meta);
    const r = await itunesArt(artist, track);
    if(r && r.url){ trackInfo.album = r.album; if(!trackInfo.meta.artist) trackInfo.meta.artist = r.artist; return { url: proxied(r.url), source: "itunes" }; }
    return null;
  });
  if(trackInfo.meta && trackInfo.meta.thumb) tries.push(async () => ({ url: proxied(trackInfo.meta.thumb), source: "youtube" }));
  for(const t of tries){
    try{
      const r = await t(); if(!r) continue;
      const img = await loadImage(r.url);
      Art.img = img; Art.url = r.url; Art.source = r.source; Art.colors = artPalette(img);
      return true;
    }catch{ /* try next source */ }
  }
  return false;
}

/** Tint a world palette towards the album colours. */
function tintPalette(p){
  if(!Art.colors || !Settings.artTint) return p;
  const [a, b] = Art.colors;
  p.accent = mixRgb(p.accent, a, 0.6); p.lyric = mixRgb(p.lyric, a, 0.55); p.line = mixRgb(p.line, a, 0.5);
  p.crystal = mixRgb(p.crystal, b, 0.55); p.crystal2 = mixRgb(p.crystal2, a, 0.4); p.sunB = mixRgb(p.sunB, b, 0.35);
  return p;
}

/** Draw the cover cropped to a square with rounded corners. */
function drawCover(g, x, y, size, radius = 8){
  if(!Art.img) return;
  const im = Art.img, s = Math.min(im.naturalWidth, im.naturalHeight);
  g.save(); g.beginPath(); g.roundRect(x, y, size, size, radius); g.clip();
  g.drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, x, y, size, size);
  g.restore();
}
