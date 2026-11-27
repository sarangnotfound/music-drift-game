/* Analysis off the main thread: equivalence + responsiveness check.
     node tests/analysis-worker-check.js
   For each song (4 cached YouTube songs + the demo) the SAME decoded audio is analysed twice in one
   session: inline on the main thread (the old behaviour, forced) and through the worker. Checks:
     • results are identical (beats, beat features, bpm, period, shift, drops, sections, feel, envelope)
     • main-thread long tasks (PerformanceObserver "longtask" = real main-thread work ≥ 50 ms) during
       each run: the freezes the game window would show while a song loads.
   (Timer-gap measurements are not used: headless Chromium throttles timers to ~31 ms steps, which
   looks like stalls but isn't main-thread work.) Needs the game server on :8765. Exit 1 on mismatch. */
const path = require("path");
let pw; try{ pw = require("playwright"); }catch{ pw = require(path.join(require("child_process").execSync("npm root -g").toString().trim(), "playwright")); }
const SONGS = ["dvgZkm1xWPE", "5up84k3e6-4", "j6tviodXrNY", "lSLXS0bjSCs"];

(async () => {
  const b = await pw.chromium.launch({ headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
  const p = await b.newPage(); p.setDefaultTimeout(0); const errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.goto((process.env.MD_URL || "http://127.0.0.1:8765/")); await p.waitForFunction(() => typeof analyze === "function" && typeof AnalysisWorker !== "undefined");
  const out = await p.evaluate(async ids => {
    const fp = an => {
      let envSum = 0; for(let i = 0; i < an.env.length; i++) envSum += an.env[i] * ((i % 97) + 1);
      return JSON.stringify({ beats: an.beats.map(b => b.t), feat: an.beats.map(b => [b.kick, b.snare, b.s, b.loud, b.quiet]), bpm: an.bpm, P: an.P, shift: an.shift,
        hyper: an.hyper, drops: an.drops, sections: an.sections, feel: an.feel, pace: Array.from(an.pace || []), intensity: Array.from(an.intensity || []), envSum, envLen: an.env.length, sync: an.sync });
    };
    const run = async (buf, inline) => {
      const long = []; const po = new PerformanceObserver(l => { for(const e of l.getEntries()) long.push(e.duration); }); po.observe({ entryTypes: ["longtask"] });
      const saved = AnalysisWorker.broken; if(inline) AnalysisWorker.broken = true;
      const t0 = performance.now(); const an = await analyze(buf, () => {}); const ms = performance.now() - t0;
      const mode = AnalysisWorker.lastMode; AnalysisWorker.broken = saved;
      await new Promise(r => setTimeout(r, 200)); po.disconnect();
      return { fp: fp(an), beats: an.beats.length, mode, ms: Math.round(ms), longest: Math.round(Math.max(0, ...long)), longTasks: long.length, blocked: Math.round(long.reduce((a, c) => a + c, 0)) };
    };
    const res = [];
    const bufs = [];
    for(const id of ids){ const r = await fetch("/api/yt?url=" + encodeURIComponent("https://youtu.be/" + id)); bufs.push([id, await audioCtx().decodeAudioData(await r.arrayBuffer())]); }
    bufs.push(["demo", await makeDemo()]);
    for(const [id, buf] of bufs){
      const a = await run(buf, true), w = await run(buf, false);
      res.push({ id, seconds: Math.round(buf.duration), beats: w.beats, identical: a.fp === w.fp, inline: { mode: a.mode, ms: a.ms, longest: a.longest, longTasks: a.longTasks, blocked: a.blocked }, worker: { mode: w.mode, ms: w.ms, longest: w.longest, longTasks: w.longTasks, blocked: w.blocked } });
    }
    return res;
  }, SONGS);
  // Cold start: a fresh page per run, like the first song after opening the game (unoptimised JS).
  const cold = [];
  for(const id of SONGS){
    const row = { id };
    for(const inline of [true, false]){
      const q = await b.newPage(); q.setDefaultTimeout(0);
      await q.goto((process.env.MD_URL || "http://127.0.0.1:8765/")); await q.waitForFunction(() => typeof AnalysisWorker !== "undefined");
      row[inline ? "inline" : "worker"] = await q.evaluate(async ([id, inline]) => {
        const r = await fetch("/api/yt?url=" + encodeURIComponent("https://youtu.be/" + id)); const buf = await audioCtx().decodeAudioData(await r.arrayBuffer());
        const long = []; const po = new PerformanceObserver(l => { for(const e of l.getEntries()) long.push(e.duration); }); po.observe({ entryTypes: ["longtask"] });
        if(inline) AnalysisWorker.broken = true;
        const t0 = performance.now(); await analyze(buf, () => {}); const ms = performance.now() - t0;
        await new Promise(r => setTimeout(r, 200)); po.disconnect();
        return { mode: AnalysisWorker.lastMode, ms: Math.round(ms), longest: Math.round(Math.max(0, ...long)), longTasks: long.length, blocked: Math.round(long.reduce((a, c) => a + c, 0)) };
      }, [id, inline]);
      await q.close();
    }
    cold.push(row);
  }
  await b.close();
  let ok = !errs.length;
  console.log("WARM (same page, analysed back to back)\nsong          len  beats  identical | inline: analyze  longest freeze  long tasks  total blocked | worker: analyze  longest freeze  long tasks  total blocked");
  for(const r of out){
    ok = ok && r.identical && r.worker.mode === "worker";
    const f = x => `${String(x.ms).padStart(5)} ms  ${String(x.longest).padStart(5)} ms  ${String(x.longTasks).padStart(3)}  ${String(x.blocked).padStart(6)} ms`;
    console.log(`${r.id.padEnd(12)} ${String(r.seconds).padStart(4)}s ${String(r.beats).padStart(5)}  ${r.identical ? "yes" : "NO "}       | ${f(r.inline)} | ${f(r.worker)}`);
  }
  console.log("\nCOLD START (fresh page per run = first song after opening the game)");
  for(const r of cold){
    const f = x => `${String(x.ms).padStart(5)} ms  ${String(x.longest).padStart(5)} ms  ${String(x.longTasks).padStart(3)}  ${String(x.blocked).padStart(6)} ms`;
    ok = ok && r.worker.mode === "worker";
    console.log(`${r.id.padEnd(12)}                  | ${f(r.inline)} | ${f(r.worker)}`);
  }
  if(errs.length) console.log("page errors:", errs);
  console.log(ok ? "OK — worker results identical to main-thread results" : "FAILED");
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
