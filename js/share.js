"use strict";
/* Share card: a 1080×1350 results image (cover, title, grade, stats) to save or paste. */

function makeShareCard(){
  const r = game && game.result; if(!r || !track) return null;
  const c = document.createElement("canvas"); c.width = 1080; c.height = 1350;
  const x = c.getContext("2d"), pal = curPal, info = displayInfo(track);
  // background: blurred cover over the world's sky
  const bg = x.createLinearGradient(0, 0, 0, 1350);
  bg.addColorStop(0, css(pal.sky[0])); bg.addColorStop(0.6, css(pal.sky[1])); bg.addColorStop(1, css(pal.sky[2]));
  x.fillStyle = bg; x.fillRect(0, 0, 1080, 1350);
  if(Art.img){
    const im = Art.img, s = Math.min(im.naturalWidth, im.naturalHeight);
    x.save(); x.filter = "blur(50px) saturate(1.3)"; x.globalAlpha = 0.55;
    x.drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, -200, -200, 1480, 1480);
    x.restore();
  }
  const shade = x.createLinearGradient(0, 0, 0, 1350);
  shade.addColorStop(0, "rgba(5,5,10,.25)"); shade.addColorStop(0.55, "rgba(5,5,10,.55)"); shade.addColorStop(1, "rgba(5,5,10,.9)");
  x.fillStyle = shade; x.fillRect(0, 0, 1080, 1350);

  // cover
  const cs = 520, cx = (1080 - cs) / 2, cy = 110;
  x.save(); x.shadowColor = "rgba(0,0,0,.6)"; x.shadowBlur = 60; x.shadowOffsetY = 20;
  x.fillStyle = css(pal.accent, 0.4); x.beginPath(); x.roundRect(cx, cy, cs, cs, 24); x.fill(); x.restore();
  if(Art.img){ const im = Art.img, s = Math.min(im.naturalWidth, im.naturalHeight); x.save(); x.beginPath(); x.roundRect(cx, cy, cs, cs, 24); x.clip(); x.drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, cx, cy, cs, cs); x.restore(); }

  const fit = (text, weight, size, family, maxW) => { let sz = size; x.font = `${weight} ${sz}px ${family}`; while(x.measureText(text).width > maxW && sz > 20){ sz -= 2; x.font = `${weight} ${sz}px ${family}`; } };
  x.textAlign = "center"; x.fillStyle = "#fff";
  fit(info.name, 700, 60, "Unbounded, Inter, sans-serif", 960); x.fillText(info.name, 540, 715);
  x.fillStyle = "rgba(255,255,255,.75)"; fit(info.artist || track.album || "", 500, 34, "Inter, sans-serif", 960); x.fillText(info.artist || track.album || "", 540, 765);

  // grade + score
  const gcol = { S: "#ffd36b", A: "#7cc8ff", B: "#7ee0a1", C: "#f2f1f6", D: "#a9a6b8", F: "#ff5a6e" }[r.grade] || "#fff";
  x.textAlign = "left"; x.fillStyle = gcol; x.font = "700 210px Unbounded, Inter, sans-serif"; x.fillText(r.auto ? "▶" : r.grade, 90, 1040);
  x.fillStyle = "#fff"; x.font = "700 72px Unbounded, Inter, sans-serif"; x.fillText(r.auto ? "AUTO" : r.score.toLocaleString(), 380, 930);
  x.fillStyle = "rgba(255,255,255,.7)"; x.font = "600 30px Inter, sans-serif";
  const line2 = r.auto ? "Watched in Auto play" : `${(r.acc * 100).toFixed(2)}% accuracy · ${r.maxCombo} max combo`;
  x.fillText(line2, 384, 985);
  x.fillText(`${r.difficulty[0].toUpperCase() + r.difficulty.slice(1)}${r.bossTotal ? ` · bosses ${r.bosses}/${r.bossTotal}` : ""}${r.isBest ? " · NEW BEST" : ""}`, 384, 1030);
  if(r.mods && r.mods.length){ x.fillStyle = "#ffd36b"; x.font = "700 24px Inter, sans-serif"; x.fillText(`MODS: ${r.mods.join(" · ").toUpperCase()}  ×${r.modMult.toFixed(2)}`, 384, 1072); }

  // worlds travelled
  x.fillStyle = "rgba(255,255,255,.5)"; x.font = "600 22px Inter, sans-serif"; x.letterSpacing = "6px";
  x.fillText("WORLDS", 90, 1130); x.letterSpacing = "0px";
  x.fillStyle = "rgba(255,255,255,.85)"; fit(r.worlds.join("  →  "), 500, 26, "Inter, sans-serif", 900); x.fillText(r.worlds.join("  →  "), 90, 1170);

  // footer
  x.fillStyle = css(pal.accent); x.fillRect(90, 1235, 60, 4);
  x.fillStyle = "#fff"; x.font = "700 34px Unbounded, Inter, sans-serif"; x.fillText("MUSIC", 90, 1290);
  const mw = x.measureText("MUSIC").width; x.fillStyle = css(pal.accent); x.fillText("DRIFT", 90 + mw, 1290);
  x.textAlign = "right"; x.fillStyle = "rgba(255,255,255,.55)"; x.font = "500 24px Inter, sans-serif";
  x.fillText(new Date().toLocaleDateString(), 990, 1290);
  return c;
}

async function shareCard(){
  const c = makeShareCard(); if(!c) return;
  const info = displayInfo(track), name = `${info.name} - Music Drift card.png`.replace(/[\\/:*?"<>|]+/g, "");
  let blob;
  try{ blob = await new Promise(res => c.toBlob(res, "image/png")); }catch{ blob = null; }
  if(!blob){ $("shareMsg").textContent = "Couldn't create the image."; return; }
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  let copied = false;
  try{ await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); copied = true; }catch{}
  $("shareMsg").textContent = copied ? "Saved to Downloads and copied — paste it anywhere." : "Saved to your Downloads folder.";
}
$("shareBtn").onclick = shareCard;
