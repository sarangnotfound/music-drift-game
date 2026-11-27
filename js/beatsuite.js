"use strict";
/* Synthetic beat-accuracy suite: songs with known beats → analyze() → BeatMetrics.
   Used by the Beatmap Inspector ("Run synthetic suite") and tests/beat-accuracy.js (CLI, fails on
   regression). Audio comes from SyncTest.synthSong (kick on every beat, snare on 2 and 4, hats,
   bass pad), so the true beat times are exact.

   Thresholds are regression guards set from measured results on 2026-11-22 (see WORK_LOG), not
   aspirations: a case that is known to be weak gets a lower bar and a note, instead of being hidden. */
const BeatSuite = {
  PRESETS: [
    { id: "steady90",  name: "Steady 90 BPM",               dur: 30, bpm: () => 90,  jitter: 0,     minF: 0.95 },
    { id: "steady128", name: "Steady 128 BPM",              dur: 30, bpm: () => 128, jitter: 0,     minF: 0.95 },
    // above 160 BPM the tracker deliberately keeps half time (87): the kick/snare ratios that would
    // justify doubling are the same on real 85-95 BPM songs (Closer, Aaj, Farebi, STAY), which the
    // un-capped rule doubled — measured 2026-11-23. Graded like the tempo sweep: exact half time with
    // every detected beat on a real beat passes (F against every 2nd true beat).
    { id: "steady174", name: "Steady 174 BPM",              dur: 30, bpm: () => 174, jitter: 0,     minF: 0.95, halfOk: true,
      known: "read at half time (87) by design above 160 BPM" },
    // was read at 2/3 tempo (99.8 BPM, F 0.387) until the tempo fix of 2026-11-22 (engine step 2)
    { id: "steady150", name: "Steady 150 BPM",              dur: 30, bpm: () => 150, jitter: 0,     minF: 0.95 },
    { id: "ramp",      name: "Ramp 100→130 BPM",            dur: 40, bpm: t => 100 + 30 * t / 40, jitter: 0, minF: 0.95 },
    // fell to half tempo (F 0.454) until the tempo fix of 2026-11-22 (engine step 2)
    { id: "step",      name: "Step change 120→150 BPM at 15 s", dur: 30, bpm: t => t < 15 ? 120 : 150, jitter: 0, minF: 0.95 },
    { id: "stepdown",  name: "Step change 140→110 BPM at 15 s", dur: 30, bpm: t => t < 15 ? 140 : 110, jitter: 0, minF: 0.95 },
    // a +33 % jump: measured F 0.925 on 2026-11-22 (the local search needs a few seconds to follow)
    { id: "step90",    name: "Step change 90→120 BPM at 15 s",  dur: 30, bpm: t => t < 15 ? 90 : 120,  jitter: 0, minF: 0.90 },
    { id: "rubato",    name: "Rubato 110±8 BPM (10 s cycle)", dur: 40, bpm: t => 110 + 8 * Math.sin(2 * Math.PI * t / 10), jitter: 0, minF: 0.95 },
    { id: "human",     name: "Humanised 120 BPM ±12 ms",    dur: 30, bpm: () => 120, jitter: 0.012, minF: 0.95 },
  ],
  MAX_MEDIAN_ABS_MS: 5,
  /** Tempo sweep: every song must be tracked at the true tempo or exactly double/half of it (beats
      still on the beat — playable). Any other ratio (e.g. 2/3: beats between the real beats) fails.
      Added 2026-11-22 after 150/155/165/180/190 BPM were all found to be read at 2/3 tempo. */
  async sweep(onCase){
    const cases = [];
    const list = []; for(let bpm = 70; bpm <= 190; bpm += 10) list.push({ bpm, jitter: 0 }); for(const bpm of [145, 155, 165]) list.push({ bpm, jitter: 0.01 });
    // other drum patterns: the octave check must not halve rock/pop backbeats or syncopated kicks
    for(const bpm of [80, 100, 120, 140, 160, 180]) list.push({ bpm, jitter: 0, style: "backbeat" });
    for(const bpm of [90, 110, 130, 150]) list.push({ bpm, jitter: 0.005, style: "syncopated" });
    for(const c0 of list){
      const { buffer, truth } = await SyncTest.synthSong(() => c0.bpm, 30, c0.jitter, c0.bpm + (c0.jitter ? 1 : 0), { style: c0.style });
      const an = await analyze(buffer, () => {}), est = an.beats.map(b => b.t);
      const m = BeatMetrics.evaluate(est, truth);
      const ratio = m.tempo.ratio, level = [0.5, 1, 2].find(r => Math.abs(ratio / r - 1) < 0.03);
      // F at the metrical level the tracker chose (double/half grids built from the truth)
      let Flevel = m.F;
      if(level === 2){ const d = []; truth.forEach((t, i) => { d.push(t); if(i + 1 < truth.length) d.push((t + truth[i + 1]) / 2); }); Flevel = BeatMetrics.evaluate(est, d).F; }
      if(level === 0.5) Flevel = Math.max(BeatMetrics.evaluate(est, truth.filter((_, i) => i % 2 === 0)).F, BeatMetrics.evaluate(est, truth.filter((_, i) => i % 2 === 1)).F);
      const c = { name: `${c0.bpm} BPM${c0.style ? " " + c0.style : c0.jitter ? " humanised" : ""}`, trueBpm: c0.bpm, detectedBpm: +an.bpm.toFixed(1), ratio, level: level || null, F: m.F, Flevel, pass: !!level && Flevel >= 0.9 };
      cases.push(c); if(onCase) onCase(c);
    }
    return { pass: cases.every(c => c.pass), exact: cases.filter(c => c.level === 1).length, octave: cases.filter(c => c.level && c.level !== 1).length, wrong: cases.filter(c => !c.level).length, cases };
  },
  /** Hard material: vibrato lead + sustained notes, reverb, sparse drums. Measures what step 3 targets:
      onset accuracy (±50 ms), false onsets inside held notes, beat tracking under reverb, and whether
      chart hold rails sit on real sustained sounds. */
  HARD: [
    { id: "lead_dry",    name: "Vibrato lead, dry · 120 four",           bpm: 120, style: "four",     reverb: 0 },
    { id: "lead_rev",    name: "Vibrato lead + reverb · 100 backbeat",   bpm: 100, style: "backbeat", reverb: 0.6 },
    { id: "lead_heavy",  name: "Vibrato lead + heavy reverb · 140 four",  bpm: 140, style: "four",     reverb: 1 },
    { id: "sparse_rev",  name: "Sparse drums + lead + reverb · 90",      bpm: 90,  style: "sparse",   reverb: 0.6 },
    { id: "sparse_slow", name: "Sparse + lead + heavy reverb · 76",      bpm: 76,  style: "sparse",   reverb: 1 },
    { id: "legato",      name: "Legato lead (no gaps) · 110 four",       bpm: 110, style: "four",     reverb: 0.3, legato: true },
    { id: "legato_sp",   name: "Legato lead + sparse drums · 84",        bpm: 84,  style: "sparse",   reverb: 0.6, legato: true },
  ],
  async hard(onCase, diff = "normal"){
    const cases = [];
    for(const h of this.HARD){
      const s = await SyncTest.synthSong(() => h.bpm, 40, 0.004, h.bpm + 3, { style: h.style, lead: true, reverb: h.reverb, legato: !!h.legato });
      const an = await analyze(s.buffer, () => {}), est = an.beats.map(b => b.t);
      const beat = BeatMetrics.evaluate(est, s.truth);
      const ratio = beat.tempo.ratio, level = [0.5, 1, 2].find(r => Math.abs(ratio / r - 1) < 0.03) || null;
      let Flevel = beat.F;
      if(level === 0.5) Flevel = Math.max(BeatMetrics.evaluate(est, s.truth.filter((_, i) => i % 2 === 0)).F, BeatMetrics.evaluate(est, s.truth.filter((_, i) => i % 2 === 1)).F);
      if(level === 2){ const d = []; s.truth.forEach((t, i) => { d.push(t); if(i + 1 < s.truth.length) d.push((t + s.truth[i + 1]) / 2); }); Flevel = BeatMetrics.evaluate(est, d).F; }
      const ons = envOnsets(an, 1.5).map(o => o.t), om = BeatMetrics.evaluate(ons, s.onsets, 0.05);
      // false onsets inside held notes (not within 50 ms of any true onset)
      let inside = 0, heldSec = 0;
      for(const st of s.sustains){ heldSec += st.end - st.t - 0.13; for(const t of ons) if(t > st.t + 0.08 && t < st.end - 0.05 && !s.onsets.some(u => Math.abs(u - t) <= 0.05)) inside++; }
      // hold rails vs real sustained notes
      const chartNotes = buildChart(an, diff).notes, holds = chartNotes.filter(n => n.type === "hold");
      // chart notes that sit on a real sound (true onset within 50 ms)
      const onSound = chartNotes.filter(n => s.onsets.some(u => Math.abs(u - n.t) <= 0.05)).length;
      const onSustain = hd => s.sustains.some(st => Math.abs(hd.t - st.t) <= 0.15 && (Math.min(hd.end, st.end) - Math.max(hd.t, st.t)) >= 0.5 * (hd.end - hd.t));
      const goodHolds = holds.filter(onSustain).length, covered = s.sustains.filter(st => holds.some(hd => Math.abs(hd.t - st.t) <= 0.15)).length;
      const c = { id: h.id, name: h.name, beatF: beat.F, beatFlevel: Flevel, level, bpm: +an.bpm.toFixed(1),
        onsetF: om.F, onsetP: om.precision, onsetR: om.recall, onsetMedianMs: om.timing_ms.median,
        falseInHeld_perSec: heldSec > 0 ? +(inside / heldSec).toFixed(2) : 0,
        holds: holds.length, holdsOnSustain: goodHolds, sustains: s.sustains.length, sustainsWithHold: covered,
        chartNotes: chartNotes.length, chartOnSound: +(onSound / Math.max(1, chartNotes.length)).toFixed(3) };
      cases.push(c); if(onCase) onCase(c);
    }
    const avg = k => +(cases.reduce((a, c) => a + c[k], 0) / cases.length).toFixed(3);
    return { cases, mean: { beatFlevel: avg("beatFlevel"), onsetF: avg("onsetF"), falseInHeld_perSec: avg("falseInHeld_perSec"), chartOnSound: avg("chartOnSound") },
             holds: { total: cases.reduce((a, c) => a + c.holds, 0), onSustain: cases.reduce((a, c) => a + c.holdsOnSustain, 0), sustains: cases.reduce((a, c) => a + c.sustains, 0), covered: cases.reduce((a, c) => a + c.sustainsWithHold, 0) } };
  },
  /** Beatmap quality on songs whose every hit has a known time AND rhythmic level. Scores the
      generator (CHART_MODE "legacy" vs "events") and Stage A's labels separately. */
  CHART_SONGS: [
    { id: "pop",     name: "Pop · four-on-floor, 8th hats, lead · 120",      bpm: () => 120, dur: 40, o: { style: "four", lead: true } },
    { id: "rock",    name: "Rock · backbeat, 16th hats · 100",               bpm: () => 100, dur: 40, o: { style: "backbeat", hats: "16ths" } },
    { id: "sync",    name: "Syncopated kick, lead · 110",                    bpm: () => 110, dur: 40, o: { style: "syncopated", lead: true } },
    { id: "shuffle", name: "Shuffle · triplet hats, backbeat · 96",          bpm: () => 96,  dur: 40, o: { style: "backbeat", hats: "triplets" } },
    { id: "ballad",  name: "Weak percussion · sparse drums + lead · 76",     bpm: () => 76,  dur: 40, o: { style: "sparse", lead: true, reverb: 0.6 } },
    { id: "break",   name: "Electronic · drum break 16–26 s · 128",          bpm: () => 128, dur: 40, o: { style: "four", lead: true, breakAt: [16, 26] } },
    { id: "change",  name: "Tempo change 100→124 at 20 s",                   bpm: t => t < 20 ? 100 : 124, dur: 40, o: { style: "four", lead: true } },
    { id: "fast",    name: "Fast · four-on-floor · 174",                     bpm: () => 174, dur: 40, o: { style: "four" } },
  ],
  async charts(onCase){
    const near = (arr, t, tol) => { let lo = 0, hi = arr.length - 1; while(lo < hi){ const m = (lo + hi) >> 1; if(arr[m] < t) lo = m + 1; else hi = m; } let d = Infinity; for(const k of [lo - 1, lo]) if(k >= 0 && k < arr.length) d = Math.min(d, Math.abs(arr[k] - t)); return d <= tol ? d : null; };
    const cases = [];
    for(const sg of this.CHART_SONGS){
      const s = await SyncTest.synthSong(sg.bpm, sg.dur, 0.004, 7 + sg.dur, sg.o);
      const an = await analyze(s.buffer, () => {}), R = ensureRhythm(an);
      const tt = s.labeled.map(e => e.t), mainHits = s.labeled.filter(e => (e.kind === "kick" || e.kind === "snare") && (e.level === "downbeat" || e.level === "beat"));
      const downs = s.labeled.filter(e => e.level === "downbeat" && e.kind !== "hat").map(e => e.t).filter((t, i, a) => i === 0 || t - a[i - 1] > 0.05);
      // Stage A: label accuracy on matched events (only meaningful when the tempo level is right)
      const tempoRatio = an.bpm / (60 / ((s.truth[s.truth.length - 1] - s.truth[0]) / (s.truth.length - 1)));
      let lm = 0, lok = 0; const conf = {};
      for(const e of R.events){ let best = null; for(const u of s.labeled) if(Math.abs(u.t - e.t) <= 0.03 && (!best || Math.abs(u.t - e.t) < Math.abs(best.t - e.t))) best = u;
        if(!best) continue; lm++; const want = best.level, got = e.level; const okL = got === want || (want === "downbeat" && got === "beat") ? got === want : false; if(okL) lok++; conf[want + "→" + got] = (conf[want + "→" + got] || 0) + 1; }
      const detDown = R.downbeats.map(i => an.beats[i].t), downOk = detDown.filter(t => near(downs, t, 0.04) !== null).length / Math.max(1, detDown.length);
      const row = { id: sg.id, name: sg.name, bpm: +an.bpm.toFixed(1), tempoRatio: +tempoRatio.toFixed(2), labelAccuracy: lm ? +(lok / lm).toFixed(3) : 0, downbeatAccuracy: +downOk.toFixed(3),
                    confidence: R.confidence.overall, needsReview: R.confidence.needsReview, modes: {} };
      for(const mode of ["legacy", "events"]){
        CHART_MODE = mode; row.modes[mode] = {};
        for(const d of ["easy", "normal", "hard"]){
          const notes = buildChart(an, d).notes, nt = notes.map(n => n.t);
          const ds = notes.map(n => near(tt, n.t, 0.03)).filter(x => x !== null).sort((a, b) => a - b);
          const inBreak = sg.o.breakAt ? notes.filter(n => n.t >= sg.o.breakAt[0] && n.t < sg.o.breakAt[1]).length / (sg.o.breakAt[1] - sg.o.breakAt[0]) : null;
          const outBreak = sg.o.breakAt ? notes.filter(n => n.t < sg.o.breakAt[0] || n.t >= sg.o.breakAt[1]).length / (sg.dur - (sg.o.breakAt[1] - sg.o.breakAt[0])) : null;
          row.modes[mode][d] = { notes: notes.length, perSec: +(notes.length / sg.dur).toFixed(2), precision: +(ds.length / Math.max(1, notes.length)).toFixed(3),
            timingMedianMs: ds.length ? +(ds[ds.length >> 1] * 1000).toFixed(1) : null,
            downbeatHit: +(downs.filter(t => near(nt, t, 0.03) !== null).length / Math.max(1, downs.length)).toFixed(3),
            beatHit: +(mainHits.filter(e => near(nt, e.t, 0.03) !== null).length / Math.max(1, mainHits.length)).toFixed(3),
            breakPerSec: inBreak === null ? null : +inBreak.toFixed(2), outsidePerSec: outBreak === null ? null : +outBreak.toFixed(2) };
        }
      }
      CHART_MODE = "events";
      row.confusion = conf;
      cases.push(row); if(onCase) onCase(row);
    }
    return { cases };
  },
  preset(id){ return this.PRESETS.find(p => p.id === id); },
  async make(p, seed = 11){ return SyncTest.synthSong(p.bpm, p.dur, p.jitter, seed); },
  /** Run every preset; returns { pass, cases: [...] }. onCase(result) is called as each finishes. */
  async run(onCase){
    const cases = [];
    for(const p of this.PRESETS){
      const { buffer, truth } = await this.make(p);
      const t0 = performance.now(), an = await analyze(buffer, () => {}), ms = performance.now() - t0;
      let m = BeatMetrics.evaluate(an.beats.map(b => b.t), truth);
      if(p.halfOk && Math.abs(m.tempo.estimatedBpm / m.tempo.truthBpm - 0.5) < 0.02){
        const est = an.beats.map(b => b.t), half = k => BeatMetrics.evaluate(est, truth.filter((_, i) => i % 2 === k));
        const a = half(0), b = half(1); m = a.F >= b.F ? a : b;
      }
      const medAbs = Math.abs(m.timing_ms.median);
      const c = { id: p.id, name: p.name, F: m.F, precision: m.precision, recall: m.recall, continuity: m.continuity,
                  timing_ms: m.timing_ms, tempo: m.tempo, analyze_ms: Math.round(ms), minF: p.minF,
                  known: p.known || "", pass: m.F >= p.minF && medAbs <= this.MAX_MEDIAN_ABS_MS };
      cases.push(c); if(onCase) onCase(c);
    }
    return { when: new Date().toISOString(), pass: cases.every(c => c.pass), cases };
  }
};
