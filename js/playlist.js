"use strict";
/* Playlist mode: queue songs and play them back to back.
   Health carries over between songs; a summary shows at the end.
   YouTube entries are remembered; local files last for this session. */

const Playlist = {
  items: store.get("playlist", []).filter(i => i.kind === "yt" || i.kind === "demo"),
  active: false, idx: -1, auto: false, health: 100, results: [], timer: null,
  save(){ store.set("playlist", this.items.filter(i => i.kind !== "file").map(({ kind, url, name }) => ({ kind, url, name }))); }
};

function renderPlaylist(){
  const box = $("plList"); box.innerHTML = "";
  Playlist.items.forEach((it, i) => {
    const li = document.createElement("li");
    li.innerHTML = `<span class="pl-n">${String(i + 1).padStart(2, "0")}</span><span class="t"></span><button class="pl-x" title="Remove">×</button>`;
    li.querySelector(".t").textContent = it.name;
    li.querySelector(".pl-x").onclick = () => { Playlist.items.splice(i, 1); Playlist.save(); renderPlaylist(); };
    box.appendChild(li);
  });
  const n = Playlist.items.length;
  $("plCount").textContent = n ? `${n} song${n > 1 ? "s" : ""}` : "";
  $("plPlay").disabled = $("plAuto").disabled = !n;
  $("plAdd").disabled = !track || !track.source;
  show("plEmpty", !n);
}

$("plAdd").onclick = () => {
  if(!track || !track.source) return;
  const name = displayInfo(track).name + (displayInfo(track).artist ? " · " + displayInfo(track).artist : "");
  Playlist.items.push({ ...track.source, name });
  Playlist.save(); renderPlaylist();
};
$("plClear").onclick = () => { Playlist.items = []; Playlist.save(); renderPlaylist(); };
$("plPlay").onclick = () => startPlaylist(false);
$("plAuto").onclick = () => startPlaylist(true);

function startPlaylist(auto){
  if(!Playlist.items.length) return;
  Object.assign(Playlist, { active: true, idx: -1, auto, health: 100, results: [] });
  playNext();
}

async function playNext(){
  clearTimeout(Playlist.timer); show("plNext", false);
  Playlist.idx++;
  if(Playlist.idx >= Playlist.items.length) return playlistDone(false);
  const it = Playlist.items[Playlist.idx];
  toMenu(); menuError(`Playlist ${Playlist.idx + 1}/${Playlist.items.length}: loading ${it.name}…`);
  if(it.kind === "yt") await loadYT(it.url);
  else if(it.kind === "file") await handleFile(it.file);
  else await loadAudio(async () => ({ buffer: await makeDemo(), demo: true }), "Demo Track", { source: it });
  if(!Playlist.active) return;
  if(!track){ menuError(`Couldn't load ${it.name} — skipping.`); return playNext(); }
  menuError("");
  startGame(Playlist.auto);
}

/** Called from finish() for every song played as part of a playlist. */
function onPlaylistSongEnd(failed){
  const r = game.result, it = Playlist.items[Playlist.idx];
  Playlist.results.push({ name: it ? it.name : displayInfo(track).name, ...r });
  Playlist.health = failed ? 0 : Math.max(30, game.health);   // a little breathing room between songs
  if(failed || Playlist.idx + 1 >= Playlist.items.length){ setTimeout(() => playlistDone(failed), 1200); return; }
  // countdown to the next song on the results screen
  let n = 6; const next = Playlist.items[Playlist.idx + 1];
  show("plNext"); $("plNextName").textContent = next.name;
  const tick = () => { $("plNextIn").textContent = n; if(n-- <= 0) return playNext(); Playlist.timer = setTimeout(tick, 1000); };
  tick();
}
$("plNextNow").onclick = () => playNext();
$("plStop").onclick = () => { Playlist.active = false; clearTimeout(Playlist.timer); show("plNext", false); };

function playlistDone(failed){
  Playlist.active = false; clearTimeout(Playlist.timer); show("plNext", false);
  const rs = Playlist.results, total = rs.reduce((a, r) => a + (r.score || 0), 0);
  $("plSumHead").textContent = failed ? "Playlist ended" : "Playlist complete";
  $("plSumTotal").textContent = Playlist.auto ? `${rs.length} songs watched` : `${total.toLocaleString()} total · ${rs.length}/${Playlist.items.length} songs`;
  $("plSumList").innerHTML = rs.map(r => `<div class="jrow"><span style="color:${{ S: "#ffd36b", A: "#7cc8ff", B: "#7ee0a1", F: "#ff5a6e" }[r.grade] || "#f2f1f6"}">${r.auto ? "▶" : r.grade}</span><span class="t" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span><span>${r.auto ? "" : r.score.toLocaleString()}</span></div>`).join("");
  [...$("plSumList").querySelectorAll(".t")].forEach((el, i) => el.textContent = rs[i].name);
  show("plSummary");
}
$("plSumClose").onclick = () => { show("plSummary", false); toMenu(); };

renderPlaylist();
// keep "Add current song" in step with whatever is loaded
setInterval(() => { if(state === "menu") $("plAdd").disabled = !track || !track.source; }, 800);
