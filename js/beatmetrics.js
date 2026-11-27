"use strict";
/* Beat-tracking accuracy metrics (shared by the Beatmap Inspector, SyncTest and tests/beat-accuracy.js).

   evaluate(estimated, truth) — both arrays of seconds:
     F, precision, recall   MIREX-style: an estimate within ±tol (default 70 ms) of an unmatched
                            true beat is a hit (each true beat matches at most one estimate)
     timing                 error of matched estimates (estimate − truth): mean, median, p95 |e|, max |e|
     continuity             longest run of consecutive true beats that were all hit, as a share of
                            all true beats (a CMLc-style "how long does it stay locked" number)
     tempo                  BPM from the median inter-beat interval of each list, and their ratio
                            (≈2 or ≈0.5 means the tracker picked a different metrical level)
     beats / extras         per true beat: matched estimate and error; unmatched estimates */
const BeatMetrics = {
  evaluate(estimated, truth, tol = 0.07){
    const est = estimated.slice().sort((a, b) => a - b), tr = truth.slice().sort((a, b) => a - b);
    const used = new Uint8Array(est.length), beats = [];
    let j0 = 0;
    for(const t of tr){
      while(j0 < est.length && est[j0] < t - tol) j0++;
      let bi = -1, bd = tol + 1e-9;
      for(let j = j0; j < est.length && est[j] <= t + tol; j++){ const d = Math.abs(est[j] - t); if(!used[j] && d <= bd){ bd = d; bi = j; } }
      if(bi >= 0){ used[bi] = 1; beats.push({ t, est: est[bi], err: est[bi] - t }); } else beats.push({ t, est: null, err: null });
    }
    const hits = beats.filter(b => b.est !== null).length;
    const precision = est.length ? hits / est.length : 0, recall = tr.length ? hits / tr.length : 0;
    const F = precision + recall ? 2 * precision * recall / (precision + recall) : 0;
    const errs = beats.filter(b => b.err !== null).map(b => b.err), abs = errs.map(Math.abs).sort((a, b) => a - b);
    const mean = errs.length ? errs.reduce((a, b) => a + b, 0) / errs.length : 0;
    let run = 0, best = 0; for(const b of beats){ run = b.est !== null ? run + 1 : 0; best = Math.max(best, run); }
    const bpm = arr => { if(arr.length < 3) return 0; const iv = []; for(let i = 1; i < arr.length; i++) iv.push(arr[i] - arr[i - 1]); iv.sort((a, b) => a - b); return 60 / iv[iv.length >> 1]; };
    const ms = x => Math.round(x * 1e4) / 10, r3 = x => Math.round(x * 1000) / 1000;
    const tb = bpm(tr), eb = bpm(est);
    return {
      tolerance_ms: tol * 1000, truthBeats: tr.length, estimatedBeats: est.length, hits,
      F: r3(F), precision: r3(precision), recall: r3(recall),
      timing_ms: { mean: ms(mean), median: ms(errs.length ? errs.slice().sort((a, b) => a - b)[errs.length >> 1] : 0), p95Abs: ms(abs.length ? abs[Math.floor(abs.length * 0.95)] : 0), maxAbs: ms(abs.length ? abs[abs.length - 1] : 0) },
      continuity: r3(tr.length ? best / tr.length : 0),
      tempo: { truthBpm: Math.round(tb * 10) / 10, estimatedBpm: Math.round(eb * 10) / 10, ratio: tb ? r3(eb / tb) : 0 },
      beats, extras: est.filter((_, j) => !used[j])
    };
  },
  /** Parse ground truth: JSON array, {beats:[t|{t}]} (our beatmap export), or text with one time per line / CSV first column. */
  parseTruth(text){
    const s = text.trim();
    if(s.startsWith("[") || s.startsWith("{")){
      const j = JSON.parse(s), arr = Array.isArray(j) ? j : (j.truth || j.beats || []);
      return arr.map(x => typeof x === "number" ? x : +x.t).filter(Number.isFinite).sort((a, b) => a - b);
    }
    return s.split(/\r?\n/).map(l => parseFloat(l.split(/[,\t ;]/)[0])).filter(Number.isFinite).sort((a, b) => a - b);
  }
};
if(typeof module !== "undefined") module.exports = BeatMetrics;
