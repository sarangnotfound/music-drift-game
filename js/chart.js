"use strict";
/* Stage B of the beatmap pipeline — game objects from the rhythm structure (js/rhythm.js).

   Principles (2026-11-22 rebuild; the old generator is kept as buildChartLegacy in analysis.js):
   · objects are placed on REAL musical events (detected onsets), at the event's own attack time —
     never on a grid position just because the grid reached it (the audit found up to 167 such
     notes per song) and never moved onto the grid;
   · every event knows its place in the bar (downbeat / beat / 8th / 16th / triplet / free); the
     difficulty decides which levels may become objects, so Easy keeps the pulse, Normal adds 8ths
     and syncopation, Hard adds 16ths/triplets — all still on the same music;
   · density follows the music: a per-bar budget scaled by that bar's activity, and quiet bars get
     at most their strongest event;
   · when events compete (minimum gap), the STRONGER/more important one wins — the old filter kept
     whichever came first, which deleted strong beats after weak off-beats (435 times in one song).

   buildChart(an, diff, opts) → { notes, beatTimes, jd, speed, quality }   (same shape as before)
   opts: { density: 0.5–1.6 (×), maxLevel: "beat"|"8th"|"16th", minGap: s }  (inspector / per song) */

let CHART_MODE = "events";   // "legacy" = the pre-rebuild generator, for comparison

const CHART = {
  levels: { easy: ["downbeat", "beat"], normal: ["downbeat", "beat", "8th"], hard: ["downbeat", "beat", "8th", "16th", "triplet"] },
  perBar: { easy: 2.2, normal: 4.2, hard: 7.0 },        // objects per 4-beat bar at full activity
  maxRate: { easy: 1.7, normal: 3.0, hard: 4.6 },       // objects per second, hard cap
  minGap: { easy: 0.33, normal: 0.19, hard: 0.125 },    // seconds between objects
  levelW: { downbeat: 1.35, beat: 1.0, "8th": 0.78, "16th": 0.6, triplet: 0.6, free: 0.35 },
  clsW: { kick: 1.0, snare: 1.0, tonal: 0.85, hat: 0.55 },
};

function buildChart(an, diff, opts = {}){
  if(CHART_MODE === "legacy" || typeof labelRhythm !== "function" || !an.events) return buildChartLegacy(an, diff);
  const R = ensureRhythm(an), bt = an.beats.map(b => b.t), period = an.P * an.hop;
  const allowed = new Set(opts.maxLevel === "beat" ? CHART.levels.easy : opts.maxLevel === "8th" ? CHART.levels.normal : opts.maxLevel === "16th" ? CHART.levels.hard : CHART.levels[diff] || CHART.levels.normal);
  const density = clamp(opts.density ?? 1, 0.3, 2), minGap = opts.minGap ?? CHART.minGap[diff] ?? 0.19;
  const bars = R.bars, barOf = t => { let lo = 0, hi = bars.length - 1; while(lo < hi){ const m = (lo + hi + 1) >> 1; if(bars[m].t0 <= t) lo = m; else hi = m - 1; } return lo; };

  // how sharp each event's attack is, relative to the song (a crisp hit reads as a hit to players)
  const atks = R.events.map(e => e.atk || 0).sort((a, b) => a - b), atkRef = atks[Math.floor(atks.length * 0.9)] || 1;
  // 1) candidates: labelled events on an allowed level (Hard also takes very strong off-grid hits;
  //    syncopated 16ths are allowed on Normal — they are what makes a groove a groove)
  const cand = [];
  for(const e of R.events){
    if(e.t < 0.15 || e.t > an.duration - 0.2) continue;
    const ok = allowed.has(e.level) || (diff === "normal" && e.sync && e.level === "16th" && e.s >= 0.8) || (diff === "hard" && e.level === "free" && e.s >= 0.75);
    if(!ok) continue;
    // position in the bar: beat 1 > beat 3 > beats 2/4 (Easy leans on the downbeats even more)
    const pos = e.beat >= 0 ? R.barPos[e.beat] : -1, barW = R.meter === 4 && (e.level === "downbeat" || e.level === "beat") ? (pos === 0 ? (diff === "easy" ? 1.6 : 1.2) : pos === 2 ? 1.1 : 1) : 1;
    const pri = e.s * (CHART.levelW[e.level] || 0.35) * (CHART.clsW[e.cls] || 0.8) * (e.sync ? 1.15 : 1) * barW * (0.55 + 0.45 * Math.min(1.2, (e.atk || 0) / atkRef));
    cand.push({ e, pri, bar: barOf(e.t) });
  }
  // 2) per-bar budgets from activity (quiet bars: at most their strongest event)
  const budget = bars.map(b => {
    const beats = R.meter, perBar = (CHART.perBar[diff] || 4.2) * beats / 4;
    let n = perBar * (0.35 + 0.9 * b.activity) * density;
    n = Math.min(n, (CHART.maxRate[diff] || 3) * density * (b.t1 - b.t0));
    if(b.quiet) n = Math.min(n, 1);
    return Math.max(b.quiet ? 0 : 1, Math.round(n));
  });
  // 3) choose by importance, globally: strongest first, respecting gaps and bar budgets
  cand.sort((a, b) => b.pri - a.pri);
  const picked = [], taken = [];   // taken: sorted times
  const clash = t => { let lo = 0, hi = taken.length; while(lo < hi){ const m = (lo + hi) >> 1; if(taken[m] < t) lo = m + 1; else hi = m; } return (lo < taken.length && taken[lo] - t < minGap) || (lo > 0 && t - taken[lo - 1] < minGap); };
  for(const c of cand){
    if(budget[c.bar] <= 0) continue;
    if(bars[c.bar].quiet && c.e.s < 0.5) continue;
    if(clash(c.e.t)) continue;
    budget[c.bar]--; picked.push(c.e);
    let lo = 0, hi = taken.length; while(lo < hi){ const m = (lo + hi) >> 1; if(taken[m] < c.e.t) lo = m + 1; else hi = m; } taken.splice(lo, 0, c.e.t);
  }
  picked.sort((a, b) => a.t - b.t);

  // 4) objects (same fields the game uses)
  const median = arr => { const s = arr.slice().sort((a, b) => a - b); return s[s.length >> 1] || 1e-6; };
  const kMed = median(picked.map(n => n.kick || 0.01)), sMed = median(picked.map(n => n.snare || 0.01));
  const hiS = picked.map(n => n.s).sort((a, b) => a - b)[Math.floor(picked.length * 0.8)] || 1;
  const notes = picked.map(e => ({ t: e.t, s: e.s, accent: e.s >= hiS || e.level === "downbeat", kick: (e.kick || 0) / kMed, snare: (e.snare || 0) / sMed,
    loud: bars[barOf(e.t)] ? bars[barOf(e.t)].activity : 1, off: !["downbeat", "beat"].includes(e.level), level: e.level, cls: e.cls, sync: e.sync, sus: e.sus,
    type: "jump", state: 0, res: null }));

  // 5) HOLD rails on notes whose sound is measurably held (sustain measured in Stage A) — but a hold
  //    must not swallow the next bar accent: it ends before the next strong kick/snare DOWNBEAT, and is
  //    dropped if that leaves less than 0.6 s. Ordinary beats under a held sound are covered by the
  //    hold (2026-11-23: ending at every strong hit cut every hold over a kick pattern to one beat and
  //    dropped it — hold precision/recall 0.58/0.41 on the hard suite, was 0.96).
  //    A hold also lasts at most 2 beats, ending just before the 2nd beat, so it covers at most one
  //    beat: un-capped holds swallowed 2-3 main beats each (Normal beat coverage 0.835 vs 0.90 capped;
  //    hold precision/recall stay 1.0 — measured 2026-11-23)
  const chart = []; let lastHoldEnd = -99;
  const minHold = Math.max(0.8, period * 1.5), gapHold = diff === "easy" ? 8 : 4;
  const strongHits = R.events.filter(e => (e.cls === "kick" || e.cls === "snare") && e.s >= 0.5 && e.level === "downbeat").map(e => e.t);
  for(let i = 0; i < notes.length;){
    const n = notes[i];
    let end = n.t + Math.min(n.sus || 0, 4) - 0.1;
    if((n.sus || 0) >= minHold){ const hit = strongHits.find(t => t > n.t + 0.08 && t < end); if(hit !== undefined) end = hit - 0.15; end = Math.min(end, n.t + 2 * period - 0.15); }
    if(i > 2 && n.t - lastHoldEnd > gapHold && (n.sus || 0) >= minHold && end - n.t >= 0.6 && n.loud > 0.25){
      chart.push({ ...n, type: "hold", end }); lastHoldEnd = end;
      i++; while(i < notes.length && notes[i].t < end + 0.1) i++;   // the hit that ends the hold stays
      continue;
    }
    chart.push(n); i++;
  }
  // 6) SLIDE gates on snare/clap-type hits (share per difficulty, as before)
  const share = { easy: 0.14, normal: 0.24, hard: 0.3 }[diff] || 0.24;
  const ratios = chart.filter(n => n.type === "jump").map(n => n.snare / (n.kick + 0.3)).sort((a, b) => a - b);
  const thr = ratios[Math.floor(ratios.length * (1 - share))] || 99;
  let lastSlide = -99, prevEnd = -99;
  chart.forEach((n, i) => {
    if(n.type === "hold"){ prevEnd = n.end; return; }
    const r = n.snare / (n.kick + 0.3);
    if(i > 3 && r >= thr && (n.cls === "snare" || n.snare > 1.1) && n.t - prevEnd > 0.4 && n.t - lastSlide > 0.3){ n.type = "slide"; lastSlide = n.t; }
  });
  // 7) DOUBLE jumps: a jump right after another jump
  for(let i = 1; i < chart.length; i++){ const a = chart[i - 1], b = chart[i]; if(a.type === "jump" && b.type === "jump" && b.t - a.t < 0.34) b.type = "double"; }

  const gap = diff === "easy" ? period * 2 : diff === "hard" ? period / 2 : period;
  const result = { notes: chart, beatTimes: bt, jd: Math.min(0.46, Math.max(0.2, gap * 0.85)), speed: diff === "hard" ? 640 : diff === "easy" ? 470 : 540,
                   quality: R.confidence };
  if(typeof applyRepeats === "function") applyRepeats(result, an);
  return result;
}
