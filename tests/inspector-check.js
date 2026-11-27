/* End-to-end check of the Beatmap Inspector and its hand-off to the game (isolated browser profile,
   so your real saved corrections are never touched).
     node tests/inspector-check.js [youtube-url]
   Verifies: real-song load + analysis, spectrogram worker tiles, metronome clicks scheduled on the
   audio clock at exact beat times, beat edits (move/add/delete/offset) + undo, save, and that the game
   then loads the corrected beats for the same song. Prints a JSON summary; exit 1 on failure. */
const path = require("path");
let pw; try{ pw = require("playwright"); }catch{ pw = require(path.join(require("child_process").execSync("npm root -g").toString().trim(), "playwright")); }
const BASE = process.env.MD_URL || "http://127.0.0.1:8765/", YT = process.argv[2] || "https://youtu.be/dvgZkm1xWPE";
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const b = await pw.chromium.launch({ headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 860 } }), p = await ctx.newPage(); p.setDefaultTimeout(0);
  const errors = []; p.on("pageerror", e => errors.push(e.message));
  await p.goto(BASE + "tools/inspector.html"); await p.waitForFunction(() => typeof I !== "undefined");
  await p.fill("#yt", YT); await p.click("#ytBtn");
  await p.waitForFunction(() => I.an && I.notes.length > 0, null, { timeout: 120000 });
  const loaded = await p.evaluate(() => ({ title: I.title, key: I.key, beats: I.beats.length, onsets: I.onsets.length, notes: I.notes.length, bpm: +I.an.bpm.toFixed(1) }));

  // metronome: play 3 s from 60 s with beat clicks; every scheduled click must sit exactly on a beat
  const metro = await p.evaluate(async () => {
    const at = []; const c0 = click; window.click = click = (pos, f, v, l) => { at.push(pos); return c0(pos, f, v, l); };
    I.view.z = 30; I.view.t0 = 59.5; clampView(); I.pos = 60; play(); await new Promise(r => setTimeout(r, 3000));
    const until = SongClock.position(); pause();
    const e = eff(), onBeat = at.filter(t => e.some(b => Math.abs(b - t) < 1e-9)).length;
    const expected = e.filter(t => t > 60 && t < until).length;
    return { scheduled: at.length, onExactBeatTimes: onBeat, beatsPlayedThrough: expected };
  });
  await sleep(1500);
  const tiles = await p.evaluate(() => I.spec.tiles.size);

  // edits: move beat, add, delete, shift all, undo one, save
  const edits = await p.evaluate(() => {
    const i = I.beats.findIndex(t => t > 61); I.sel = i; const before = I.beats[i];
    nudgeSel(0.004); const moved = I.beats.includes(before + 0.004);
    const n0 = I.beats.length; addBeatAt(61.333); const added = I.beats.length === n0 + 1;
    I.sel = I.beats.findIndex(t => Math.abs(t - 61.333) < 1e-6); delSel(); const deleted = I.beats.length === n0;
    shiftAll(0.005); undo(); const undone = I.offset === 0;
    shiftAll(-0.010);
    document.getElementById("saveBtn").click();
    return { moved, added, deleted, undone, offset_ms: I.offset * 1000, edited: countEdits(), saved: !!BeatEdits.get(I.key), movedBeat: before + 0.004 };
  });

  // the game must load the corrected beats for the same song
  await p.goto(BASE); await p.waitForFunction(() => typeof loadYT === "function");
  await p.evaluate(u => loadYT(u), YT);
  await p.waitForFunction(() => track && !busy, null, { timeout: 120000 });
  const game = await p.evaluate(mb => ({ key: track.key, beatsEdited: !!track.analysis.beatsEdited, hasMovedBeat: track.analysis.beats.some(b => Math.abs(b.t - mb) < 2e-5) /* saved times are rounded to 10 µs */, offset_ms: Beatmap.offset(track) * 1000 }), edits.movedBeat);
  await b.close();

  const ok = loaded.beats > 100 && tiles > 0 && metro.scheduled > 0 && metro.onExactBeatTimes === metro.scheduled && metro.scheduled >= metro.beatsPlayedThrough
    && edits.moved && edits.added && edits.deleted && edits.undone && edits.saved && game.key === loaded.key && game.beatsEdited && game.hasMovedBeat && Math.abs(game.offset_ms + 10) < 1e-6 && !errors.length;
  console.log(JSON.stringify({ ok, loaded, spectrogramTiles: tiles, metronome: metro, edits, game, pageErrors: errors }, null, 1));
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
