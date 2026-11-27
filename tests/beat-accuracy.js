/* Beat-tracking accuracy report with pass/fail thresholds (exit code 1 on regression).

     node tests/beat-accuracy.js            synthetic suite + every ground-truth file in tests/truth/
     node tests/beat-accuracy.js --synthetic-only

   1. Synthetic suite (js/beatsuite.js): songs with exact known beats → analyze() → BeatMetrics.
   2. Ground truth (tests/truth/*.json, made with the Beatmap Inspector "Ground-truth file" export):
      the song's audio is fetched from its recorded source — YouTube (through the game server's cache),
      the demo, a synthetic preset, or a local file placed next to the truth file (tests/truth/<name>).
      Real songs pass at F ≥ 0.90 unless the truth file sets "minF".
   Writes tests/beat-accuracy-report.json. Needs the game server on :8765 and Playwright. */
const path = require("path"), fs = require("fs");
let pw; try{ pw = require("playwright"); }catch{ pw = require(path.join(require("child_process").execSync("npm root -g").toString().trim(), "playwright")); }
const URL0 = process.env.MD_URL || "http://127.0.0.1:8765/";

(async () => {
  const truthDir = path.join(__dirname, "truth");
  const truths = process.argv.includes("--synthetic-only") || !fs.existsSync(truthDir) ? [] :
    fs.readdirSync(truthDir).filter(f => f.endsWith(".json")).map(f => ({ file: f, ...JSON.parse(fs.readFileSync(path.join(truthDir, f), "utf8")) }));
  const b = await pw.chromium.launch({ headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
  const p = await b.newPage(); p.setDefaultTimeout(0); p.on("pageerror", e => console.error("page error:", e.message));
  await p.goto(URL0 + "tools/inspector.html");
  await p.waitForFunction(() => typeof BeatSuite !== "undefined" && typeof BeatMetrics !== "undefined");

  // self-check of the runner: --inject-shift-ms=N shifts every detected beat, which must make it FAIL
  const inj = (process.argv.find(a => a.startsWith("--inject-shift-ms=")) || "").split("=")[1];
  if(inj) await p.evaluate(ms => { const a0 = analyze; window.analyze = analyze = async (...x) => { const an = await a0(...x); an.beats.forEach(b => b.t += ms / 1000); return an; }; }, +inj);
  console.log("synthetic suite…" + (inj ? ` (fault injected: beats shifted ${inj} ms)` : ""));
  const synthetic = await p.evaluate(() => BeatSuite.run());
  for(const c of synthetic.cases) console.log(`  ${c.pass ? "pass" : "FAIL"}  ${c.name.padEnd(34)} F ${c.F.toFixed(3)} (min ${c.minF})  median ${c.timing_ms.median} ms  p95 |${c.timing_ms.p95Abs}| ms  bpm ${c.tempo.estimatedBpm}/${c.tempo.truthBpm}${c.known ? `  [known weak: ${c.known}]` : ""}`);

  console.log("tempo sweep (pass = true tempo, or exactly double/half with beats on the beat)…");
  const sweep = await p.evaluate(() => BeatSuite.sweep());
  for(const c of sweep.cases) console.log(`  ${c.pass ? "pass" : "FAIL"}  ${c.name.padEnd(24)} detected ${String(c.detectedBpm).padStart(6)}  ${c.level === 1 ? "exact " : c.level ? `×${c.level}   ` : "WRONG "} F ${c.F.toFixed(3)}  F@level ${c.Flevel.toFixed(3)}`);
  console.log(`  ${sweep.exact} exact, ${sweep.octave} double/half, ${sweep.wrong} wrong`);

  console.log("hard material (vibrato lead, held notes, reverb, sparse drums, legato)…");
  const hard = await p.evaluate(() => BeatSuite.hard());
  for(const c of hard.cases) console.log(`  ${c.name.padEnd(42)} beat F@level ${c.beatFlevel.toFixed(3)}  onset F ${c.onsetF.toFixed(3)} (P ${c.onsetP.toFixed(3)})  false-in-held ${c.falseInHeld_perSec}/s  holds ${c.holdsOnSustain}/${c.holds} on held notes, ${c.sustainsWithHold}/${c.sustains} held notes covered`);
  const hp = hard.holds.total ? hard.holds.onSustain / hard.holds.total : 0, hr = hard.holds.sustains ? hard.holds.covered / hard.holds.sustains : 0;
  // thresholds: regression guards at the levels measured on 2026-11-22 (step 3), with a small margin
  const hardChecks = { "mean onset F >= 0.97": hard.mean.onsetF >= 0.97, "false onsets in held notes <= 0.05/s": hard.mean.falseInHeld_perSec <= 0.05,
    "hold precision >= 0.9": hp >= 0.9, "hold recall >= 0.9": hr >= 0.9, "mean beat F@level >= 0.95": hard.mean.beatFlevel >= 0.95 };
  for(const [k, v] of Object.entries(hardChecks)) console.log(`  ${v ? "pass" : "FAIL"}  ${k}`);
  console.log(`  (hold precision ${hp.toFixed(3)}, recall ${hr.toFixed(3)}; chart notes on a real sound ${hard.mean.chartOnSound})`);
  const hardPass = Object.values(hardChecks).every(Boolean);

  // beatmap quality (Stage A labels + Stage B objects) on synthetic songs with every hit labelled
  console.log("beatmap quality (objects on real sounds, beats and downbeats caught; legacy vs new)…");
  const charts = await p.evaluate(() => BeatSuite.charts());
  for(const c of charts.cases){
    const f = m => `prec ${m.precision.toFixed(2)} beats ${m.beatHit.toFixed(2)} downs ${m.downbeatHit.toFixed(2)}`;
    console.log(`  ${c.name.padEnd(40)} ${String(c.bpm).padStart(5)} BPM  labels ${c.labelAccuracy.toFixed(2)}  bar-1 ${c.downbeatAccuracy.toFixed(2)}  conf ${c.confidence}`);
    for(const d of ["easy", "normal", "hard"]) console.log(`      ${d.padEnd(6)} legacy ${f(c.modes.legacy[d])}  |  new ${f(c.modes.events[d])}`);
  }
  const cm = (d, k) => charts.cases.reduce((a, c) => a + c.modes.events[d][k], 0) / charts.cases.length;
  const minPrec = Math.min(...charts.cases.flatMap(c => ["easy", "normal", "hard"].map(d => c.modes.events[d].precision)));
  // regression guards from the 2026-11-23 measurement (WORK_LOG), with a small margin
  const chartChecks = { "every chart: objects on a real sound >= 0.95": minPrec >= 0.95,
    "normal: main beats caught (mean) >= 0.88": cm("normal", "beatHit") >= 0.88,
    "easy: downbeats caught (mean) >= 0.6": cm("easy", "downbeatHit") >= 0.6 };
  for(const [k, v] of Object.entries(chartChecks)) console.log(`  ${v ? "pass" : "FAIL"}  ${k}`);
  console.log(`  (min precision ${minPrec.toFixed(3)}, normal beats ${cm("normal", "beatHit").toFixed(3)}, easy downbeats ${cm("easy", "downbeatHit").toFixed(3)})`);
  const chartPass = Object.values(chartChecks).every(Boolean);

  const real = [];
  for(const t of truths){
    const r = await p.evaluate(async t => {
      const src = t.audio || {};
      let buffer;
      if(src.kind === "synthetic") buffer = (await BeatSuite.make(BeatSuite.preset(src.id))).buffer;
      else if(src.kind === "demo") buffer = await makeDemo();
      else {
        const url = src.kind === "yt" ? "/api/yt?url=" + encodeURIComponent(src.url) : "/tests/truth/" + encodeURIComponent(src.name || "");
        const res = await fetch(url); if(!res.ok) return { error: `audio not available (${src.kind || "unknown source"}): HTTP ${res.status}` };
        buffer = await audioCtx().decodeAudioData(await res.arrayBuffer());
      }
      const an = await analyze(buffer, () => {});
      const m = BeatMetrics.evaluate(an.beats.map(x => x.t), t.truth);
      delete m.beats; m.extras = m.extras.length;
      return m;
    }, t);
    const minF = t.minF || 0.9;
    const row = { file: t.file, title: t.title, minF, ...r, pass: !r.error && r.F >= minF };
    real.push(row);
    console.log(r.error ? `  skip  ${t.file}: ${r.error}` : `  ${row.pass ? "pass" : "FAIL"}  ${t.title.slice(0, 34).padEnd(34)} F ${r.F.toFixed(3)} (min ${minF})  median ${r.timing_ms.median} ms  continuity ${r.continuity}`);
  }
  await b.close();
  const pass = synthetic.pass && sweep.pass && hardPass && chartPass && real.every(r => r.pass || r.error);
  const report = { when: new Date().toISOString(), analyzer: "analyze() js/analysis.js", pass, synthetic: synthetic.cases, tempoSweep: sweep, hard: { ...hard, checks: hardChecks, holdPrecision: hp, holdRecall: hr }, charts: { ...charts, checks: chartChecks }, groundTruth: real };
  fs.writeFileSync(path.join(__dirname, "beat-accuracy-report.json"), JSON.stringify(report, null, 2));
  console.log(`${pass ? "PASS" : "FAIL"} — report written to tests/beat-accuracy-report.json${truths.length ? "" : " (no ground-truth files in tests/truth/ yet)"}`);
  process.exit(pass ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
