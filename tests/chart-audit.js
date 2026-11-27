/* Chart audit on real songs: does each generated object sit on something you can hear?
     node tests/chart-audit.js [--ids=a,b,c] [--all-cached]
   Reference events come from an INDEPENDENT attack detector on the raw audio (1 ms log-energy rise,
   3 bands: low < 200 Hz, mid 200 Hz–2 kHz, high > 2 kHz via simple one-pole splits), not from the
   game's own onset curve, so the chart is not graded by the detector that made it.
   Reference = the strongest 35 % of attacks (clearly audible hits). Reports per song, difficulty and
   generator (legacy vs new): objects within 30 ms of a reference attack, lift over random placement
   ((on - random) / (1 - random)), the share of reference attacks that got an object, and beat-type
   objects with no attack nearby.
   Needs the game server (cached songs play offline). Writes tests/chart-audit-report.json. */
const path = require("path"), fs = require("fs");
let pw; try{ pw = require("playwright"); }catch{ pw = require(path.join(require("child_process").execSync("npm root -g").toString().trim(), "playwright")); }
const argIds = (process.argv.find(a => a.startsWith("--ids=")) || "").slice(6).split(",").filter(Boolean);
const cacheDir = path.join(__dirname, "..", "cache");
const ids = argIds.length ? argIds : process.argv.includes("--all-cached")
  ? fs.readdirSync(cacheDir).filter(f => /\.(m4a|webm|opus|mp3)$/.test(f)).map(f => f.replace(/\.[^.]+$/, ""))
  : ["dvgZkm1xWPE", "5up84k3e6-4", "j6tviodXrNY", "lSLXS0bjSCs"];

(async () => {
  const b = await pw.chromium.launch({ headless: true }); const p = await b.newPage(); p.setDefaultTimeout(0);
  p.on("pageerror", e => console.error("page error:", e.message));
  await p.goto((process.env.MD_URL || "http://127.0.0.1:8765/") + "tools/inspector.html"); await p.waitForFunction(() => typeof buildChart === "function");
  const rows = [];
  for(const id of ids){
    const row = await p.evaluate(async id => {
      const rr = await fetch("/api/yt?url=" + encodeURIComponent("https://youtu.be/" + id)); if(!rr.ok) return { id, error: "HTTP " + rr.status };
      const title = decodeURIComponent(rr.headers.get("X-Title") || "") || id;
      const buf = await audioCtx().decodeAudioData(await rr.arrayBuffer());
      AnalysisWorker.broken = true; const an = await analyze(buf); AnalysisWorker.broken = false;
      // ---- independent attack detector on the raw audio
      const SR = 22050, off = new OfflineAudioContext(1, Math.ceil(buf.duration * SR), SR), src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
      const x = (await off.startRendering()).getChannelData(0);
      const hop = 22, win = 88, n = Math.floor((x.length - win) / hop), bands = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
      { let lp1 = 0, lp2 = 0; const a1 = Math.exp(-2 * Math.PI * 200 / SR), a2 = Math.exp(-2 * Math.PI * 2000 / SR);
        const lo = new Float32Array(x.length), mid = new Float32Array(x.length), hi = new Float32Array(x.length);
        for(let i = 0; i < x.length; i++){ lp1 = a1 * lp1 + (1 - a1) * x[i]; lp2 = a2 * lp2 + (1 - a2) * x[i]; lo[i] = lp1; mid[i] = lp2 - lp1; hi[i] = x[i] - lp2; }
        [lo, mid, hi].forEach((sig, bi) => { for(let j = 0; j < n; j++){ let s = 0; const o = j * hop; for(let k = 0; k < win; k++){ const v = sig[o + k]; s += v * v; } bands[bi][j] = Math.log(1e-9 + s); } }); }
      let attacks = [];
      { const rise = (bnd, j) => j >= 3 ? bnd[j] - bnd[j - 3] : 0;   // 3 ms rise
        const all = []; let last = -1e9;
        for(let j = 3; j < n - 1; j++){
          let r = 0; for(const bnd of bands) r = Math.max(r, rise(bnd, j));
          const loud = Math.max(bands[0][j], bands[1][j], bands[2][j]);
          if(r > 1.6 && loud > -12 && j - last > 30){ all.push({ t: (j * hop + win * 0.25) / SR, r: r + 0.15 * loud }); last = j; }   // ≥ 5× energy in 3 ms, ≥ 30 ms apart
        }
        // reference = the strongest 35 % of attacks (the clearly audible hits), not every ripple
        const cut = all.map(a => a.r).sort((a, b) => a - b)[Math.floor(all.length * 0.65)] ?? 0;
        attacks = all.filter(a => a.r >= cut).map(a => a.t);
      }
      const TOL = 0.03;
      const near = (t, tol) => { let lo = 0, hi = attacks.length - 1; while(lo < hi){ const m = (lo + hi) >> 1; if(attacks[m] < t) lo = m + 1; else hi = m; } for(const k of [lo - 1, lo]) if(k >= 0 && k < attacks.length && Math.abs(attacks[k] - t) <= tol) return true; return false; };
      const beatsWithAttack = an.beats.filter(b => near(b.t, TOL)).length / an.beats.length;
      const out = { id, title, min: +(buf.duration / 60).toFixed(2), bpm: +an.bpm.toFixed(1), beats: an.beats.length, attacks: attacks.length, attacksPerSec: +(attacks.length / buf.duration).toFixed(2), beatsWithAttack: +beatsWithAttack.toFixed(3), diffs: {} };
      out.confidence = an.rhythm ? an.rhythm.confidence : null;
      for(const mode of ["legacy", "events"]){
        CHART_MODE = mode; out.diffs[mode] = {};
        for(const d of ["easy", "normal", "hard"]){
          const notes = buildChart(an, d).notes, onA = notes.filter(n => near(n.t, TOL)).length;
          const onBeat = notes.filter(n => !n.off), beatNoAttack = onBeat.filter(n => !near(n.t, TOL)).length;
          // random baseline: same count, spread evenly (golden-ratio sequence) over the music span
          let rnd = 0; const t0 = an.beats[0].t, t1 = an.beats[an.beats.length - 1].t;
          for(let k = 0; k < notes.length; k++) if(near(t0 + (t1 - t0) * ((k * 0.618034) % 1), TOL)) rnd++;
          const on = onA / notes.length, rb = rnd / notes.length;
          // share of the clearly audible hits that got an object
          const nt = notes.map(n => n.t).sort((a, b) => a - b);
          const hit = a => { let lo = 0, hi = nt.length - 1; while(lo < hi){ const m = (lo + hi) >> 1; if(nt[m] < a) lo = m + 1; else hi = m; } return [lo - 1, lo].some(k => k >= 0 && k < nt.length && Math.abs(nt[k] - a) <= TOL); };
          const cov = attacks.filter(hit).length / attacks.length;
          out.diffs[mode][d] = { notes: notes.length, perSec: +(notes.length / buf.duration).toFixed(2), onAttack: +on.toFixed(3), randomBaseline: +rb.toFixed(3),
            lift: +((on - rb) / Math.max(0.05, 1 - rb)).toFixed(3), attackCoverage: +cov.toFixed(3), offbeat: notes.filter(n => n.off).length, beatNotesWithoutAttack: beatNoAttack };
        }
      }
      CHART_MODE = "events";
      return out;
    }, id);
    rows.push(row);
    if(row.error){ console.log(`${id}: ${row.error}`); continue; }
    const c = row.confidence;
    console.log(`${row.title.slice(0, 44).padEnd(44)} ${String(row.bpm).padStart(6)} BPM  strong attacks ${row.attacksPerSec}/s  beats on one ${row.beatsWithAttack}${c ? `  confidence ${c.overall}${c.needsReview ? " NEEDS REVIEW (" + c.reason + ")" : ""}` : ""}`);
    for(const d of ["easy", "normal", "hard"]){
      const f = x => `${String(x.notes).padStart(4)} (${x.perSec}/s) on-attack ${x.onAttack.toFixed(3)} lift ${x.lift.toFixed(2)} covers ${x.attackCoverage.toFixed(2)} no-attack beat-notes ${String(x.beatNotesWithoutAttack).padStart(3)}`;
      console.log(`   ${d.padEnd(6)} legacy: ${f(row.diffs.legacy[d])}  |  new: ${f(row.diffs.events[d])}`);
    }
  }
  await b.close();
  fs.writeFileSync(path.join(__dirname, "chart-audit-report.json"), JSON.stringify({ when: new Date().toISOString(), rows }, null, 1));
})().catch(e => { console.error(e); process.exit(2); });
