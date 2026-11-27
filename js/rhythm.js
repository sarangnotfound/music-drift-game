"use strict";
/* Stage A of the beatmap pipeline — the song's rhythmic STRUCTURE (built on analyze()'s beats).

   detectEvents(an, x, SR)  — beat-independent, runs in the analysis worker:
     every musical onset (peaks of the SuperFlux onset curve with an adaptive threshold), its
     strength, what kind of sound it is (kick / snare / hat / tonal), how long it is held, and its
     time refined to the actual attack in the raw audio (1 ms log-energy rise).

   labelRhythm(an)  — beat-relative, re-run whenever beats change (beat corrections, inspector edits):
     · each event's place in the bar: downbeat · beat · 8th · 16th · triplet · syncopated · free
       (measured against the LOCAL beat pair, so tempo changes are respected; straight vs triplet
       feel is decided per 8-beat window)
     · beat strength and whether each beat has an audible event on it
     · meter (3 or 4) and downbeats/bars, with phase changes allowed (dynamic programming)
     · local tempo per beat, activity per bar (quiet / normal / busy)
     · confidence numbers and a needsReview flag (shown to the player when low)

   Nothing here creates game objects; that is Stage B (js/chart.js). */

const RHY = {
  EVENT_MIN: 1.0,        // onset curve is std-normalised; below this nothing is called an event
  EVENT_LOCAL: 1.4,      // … and it must stand out from its ±0.5 s neighbourhood by this factor
  MATCH: 0.04,           // s — event "on" a beat / grid point
};

function detectEvents(an, x, SR){
  const env = an.onsetEnv || an.env, F = env.length, hop = an.hop, sh = an.onsetShift ?? an.shift;
  const M = Math.max(1, Math.round(0.5 / hop)), pre = new Float64Array(F + 1);
  for(let i = 0; i < F; i++) pre[i + 1] = pre[i] + env[i];
  const band = (arr, f) => { if(!arr) return 0; let m = 0; for(let i = Math.max(0, f - 2); i <= Math.min(F - 1, f + 2); i++) m = Math.max(m, arr[i]); return m; };
  const raw = [];
  for(let f = 2; f < F - 2; f++){
    const e = env[f]; if(e < RHY.EVENT_MIN) continue;
    if(!(e >= env[f - 1] && e > env[f + 1] && e >= env[f - 2] && e >= env[f + 2])) continue;
    const a = Math.max(0, f - M), b = Math.min(F, f + M + 1), local = (pre[b] - pre[a]) / (b - a);
    if(e < local * RHY.EVENT_LOCAL) continue;
    const y0 = env[f - 1], y2 = env[f + 1], den = y0 - 2 * e + y2;
    raw.push({ f, t: (f + (den < 0 ? clamp(0.5 * (y0 - y2) / den, -0.5, 0.5) : 0)) * hop + sh, s: e,
               kick: band(an.kickF, f), snare: band(an.snareF, f), hat: band(an.hatF, f) });
  }
  // at most one event per 35 ms (keep the stronger)
  const ev = [];
  for(const r of raw){ const last = ev[ev.length - 1]; if(last && r.t - last.t < 0.035){ if(r.s > last.s) ev[ev.length - 1] = r; } else ev.push(r); }
  if(!ev.length) return [];
  const q = (arr, p) => { const s = arr.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))] || 1; };
  const sRef = q(ev.map(e => e.s), 0.9), kRef = q(ev.map(e => e.kick), 0.9) || 1, nRef = q(ev.map(e => e.snare), 0.9) || 1, hRef = q(ev.map(e => e.hat), 0.9) || 1;
  // attack refinement on the raw audio (same 1 ms log-energy convention as the beat refinement)
  const hopS = Math.max(1, Math.round(SR / 1000)), win = hopS * 4;
  const le = i0 => { let s = 0; const o = i0 * hopS; for(let k = 0; k < win; k++){ const v = x[o + k] || 0; s += v * v; } return Math.log(1e-10 + s); };
  const out = [];
  for(const e of ev){
    let t = e.t, atk = 0;
    if(x){
      const c = Math.round((t * SR - win * 0.25) / hopS), r = 20; let bi = -1, bv = 0.9;   // ±20 ms, need ≥ ~2.5× energy rise in 3 ms
      const n = Math.floor((x.length - win) / hopS);
      for(let i = Math.max(3, c - r); i <= Math.min(n - 1, c + r); i++){ const v = le(i) - le(i - 3); if(v > bv){ bv = v; bi = i; } }
      if(bi >= 0){ t = (bi * hopS + win * 0.25) / SR; atk = bv; }   // atk: how sharp the attack is (log-energy rise in 3 ms)
    }
    const k = e.kick / kRef, sn = e.snare / nRef, h = e.hat / hRef, str = Math.min(1.5, e.s / sRef);
    // what is it? the band that stands out most; weak in all drum bands but strong overall = tonal
    let cls = "tonal";
    const top = Math.max(k, sn, h);
    if(top >= 0.45){ cls = k >= sn && k >= h ? "kick" : sn >= h ? "snare" : "hat"; }
    out.push({ t: Math.round(t * 1e5) / 1e5, s: Math.round(str * 1000) / 1000, atk: Math.round(atk * 100) / 100, kick: Math.round(k * 1000) / 1000, snare: Math.round(sn * 1000) / 1000, hat: Math.round(h * 1000) / 1000, cls,
               sus: Math.round((typeof noteSustain === "function" ? noteSustain(an, e.t) : 0) * 1000) / 1000 });
  }
  return out;
}

/** Beat-relative structure. Stores an.rhythm and returns it. */
function labelRhythm(an){
  const bt = an.beats.map(b => b.t), nB = bt.length, ev = an.events || [];
  const R = { beatsRef: an.beats, meter: 4, downbeats: [], bars: [], beatInfo: [], events: [], tempo: [], activity: [], feel: [], confidence: null };
  an.rhythm = R;
  if(nB < 8 || !ev.length){ R.confidence = { overall: 0, needsReview: true, reason: nB < 8 ? "too few beats" : "no onsets" }; return R; }
  const evAt = (t, tol = RHY.MATCH) => { let lo = 0, hi = ev.length - 1; while(lo < hi){ const m = (lo + hi) >> 1; if(ev[m].t < t) lo = m + 1; else hi = m; }
    let best = null; for(const k of [lo - 1, lo, lo + 1]) if(k >= 0 && k < ev.length && Math.abs(ev[k].t - t) <= tol && (!best || ev[k].s > best.s)) best = ev[k]; return best; };
  // ---- beats: strength + support
  for(let i = 0; i < nB; i++){
    const e = evAt(bt[i]);
    R.beatInfo.push({ t: bt[i], supported: !!e, s: e ? e.s : 0, kick: e ? e.kick : 0, snare: e ? e.snare : 0, quiet: !!an.beats[i].quiet });
  }
  // ---- local tempo (median of 5 neighbouring intervals)
  for(let i = 0; i < nB - 1; i++){
    const iv = []; for(let k = Math.max(0, i - 2); k <= Math.min(nB - 2, i + 2); k++) iv.push(bt[k + 1] - bt[k]);
    iv.sort((a, b) => a - b); R.tempo.push({ t: bt[i], bpm: Math.round(600 / iv[iv.length >> 1]) / 10 });
  }
  // ---- meter: accents repeat every 3 or every 4 beats?
  const acc = R.beatInfo.map(b => b.kick + 0.5 * b.s);
  const corr = L => { let s = 0, n = 0; for(let i = 0; i + L < nB; i++){ s += acc[i] * acc[i + L]; n++; } return n ? s / n : 0; };
  const meanA = acc.reduce((a, b) => a + b, 0) / nB, c3 = corr(3) - meanA * meanA, c4 = corr(4) - meanA * meanA, c2 = corr(2) - meanA * meanA;
  R.meter = c3 > Math.max(c4, c2) * 1.25 && c3 > 0 ? 3 : 4;
  const m = R.meter;
  // ---- harmonic change at each beat (chords change on downbeats): pitch-class profile over the
  //      beat before vs the beat after, 1 − cosine similarity
  const hc = new Float32Array(nB);
  if(an.chroma){
    const C = an.chroma, F2 = C.length / 12, fr = t => clamp(Math.round((t - an.shift) / an.hop), 0, F2 - 1);
    const prof = (t0, t1) => { const v = new Float64Array(12); for(let f = fr(t0); f < fr(t1); f++) for(let c = 0; c < 12; c++) v[c] += C[f * 12 + c]; return v; };
    for(let i = 1; i + 1 < nB; i++){
      const a = prof(bt[i - 1], bt[i]), b = prof(bt[i], bt[i + 1]);
      let ab = 0, aa = 0, bb = 0; for(let c = 0; c < 12; c++){ ab += a[c] * b[c]; aa += a[c] * a[c]; bb += b[c] * b[c]; }
      hc[i] = aa > 0 && bb > 0 ? 1 - ab / Math.sqrt(aa * bb) : 0;
    }
    const s2 = Array.from(hc).sort((x, y) => x - y), ref = s2[Math.floor(s2.length * 0.9)] || 1;
    for(let i = 0; i < nB; i++) hc[i] = Math.min(1.5, hc[i] / ref);
  }
  R.harmonicChange = Array.from(hc, v => Math.round(v * 1000) / 1000);
  // ---- downbeat phase per 4-beat step, chosen by dynamic programming (phase changes cost)
  const step = m, W = 16, nW = Math.ceil(nB / step), score = [];
  for(let w = 0; w < nW; w++){
    const c = w * step, a0 = Math.max(0, c - W / 2), a1 = Math.min(nB, c + W / 2), sc = [];
    for(let ph = 0; ph < m; ph++){
      let v = 0;
      for(let i = a0; i < a1; i++){
        const b = R.beatInfo[i], pos = ((i - ph) % m + m) % m;
        if(pos === 0) v += 1.0 * b.kick + 0.4 * b.s + 0.9 * hc[i];            // bar starts: strongest kick + chord change
        else if(m === 4 && pos % 2 === 1) v += 0.6 * b.snare - 0.25 * b.kick; // snare backbeat on 2 and 4
        else if(m === 4 && pos === 2) v += 0.3 * b.kick;                      // kick often on 3
      }
      sc.push(v);
    }
    score.push(sc);
  }
  const bestOf = sc => Math.max(...sc), meds = score.map(bestOf).sort((a, b) => a - b), lam = 0.6 * (meds[meds.length >> 1] || 1);
  const D = score.map(() => new Float64Array(m)), back = score.map(() => new Int8Array(m));
  for(let ph = 0; ph < m; ph++) D[0][ph] = score[0][ph];
  for(let w = 1; w < nW; w++) for(let ph = 0; ph < m; ph++){
    let bv = -Infinity, bp = 0; for(let q2 = 0; q2 < m; q2++){ const v = D[w - 1][q2] - (q2 === ph ? 0 : lam); if(v > bv){ bv = v; bp = q2; } }
    D[w][ph] = bv + score[w][ph]; back[w][ph] = bp;
  }
  const phase = new Int8Array(nW); { let ph = 0, bv = -Infinity; for(let q2 = 0; q2 < m; q2++) if(D[nW - 1][q2] > bv){ bv = D[nW - 1][q2]; ph = q2; } for(let w = nW - 1; w >= 0; w--){ phase[w] = ph; ph = back[w][ph]; } }
  // a downbeat set by hand (Beatmap Inspector "Set as bar 1") fixes the phase for the whole song
  if(an.downbeatAt !== undefined && an.downbeatAt !== null){
    let k = 0; for(let i = 1; i < nB; i++) if(Math.abs(bt[i] - an.downbeatAt) < Math.abs(bt[k] - an.downbeatAt)) k = i;
    phase.fill(((k % m) + m) % m); R.downbeatFixed = true;
  }
  let margin = 0;
  for(let w = 0; w < nW; w++){ const s2 = score[w].slice().sort((a, b) => b - a); margin += s2[0] > 0 ? (s2[0] - (s2[1] || 0)) / s2[0] : 0; }
  for(let i = 0; i < nB; i++){ const ph = phase[Math.min(nW - 1, Math.floor(i / step))]; if(((i - ph) % m + m) % m === 0) R.downbeats.push(i); }
  const isDown = new Uint8Array(nB); for(const i of R.downbeats) isDown[i] = 1;
  R.barPos = new Int8Array(nB); { let last = -1; for(let i = 0; i < nB; i++){ if(isDown[i]) last = i; R.barPos[i] = last < 0 ? ((i - (R.downbeats[0] || 0)) % m + m) % m : (i - last) % m; } }
  // ---- bars + activity
  const loud = an.beats.map(b => b.loud === undefined ? 1 : b.loud);
  for(let k = 0; k < R.downbeats.length; k++){
    const i0 = R.downbeats[k], i1 = k + 1 < R.downbeats.length ? R.downbeats[k + 1] : Math.min(nB - 1, i0 + m);
    const t0 = bt[i0], t1 = i1 > i0 ? bt[i1] : t0 + (bt[Math.min(nB - 1, i0 + 1)] - t0) * m;
    let n = 0, ss = 0; for(const e of ev){ if(e.t < t0) continue; if(e.t >= t1) break; n++; ss += e.s; }
    let ld = 0, c = 0; for(let i = i0; i < Math.max(i0 + 1, i1); i++){ ld += loud[i]; c++; }
    R.bars.push({ i0, t0, t1, events: n, rate: n / Math.max(0.1, t1 - t0), strength: n ? ss / n : 0, loud: ld / c });
  }
  const p90 = (arr) => { const s = arr.slice().sort((a, b) => a - b); return s[Math.floor(s.length * 0.9)] || 1; };
  const rRef = p90(R.bars.map(b => b.rate)), lRef = p90(R.bars.map(b => b.loud));
  for(const b of R.bars){ b.activity = Math.round(clamp(0.5 * b.rate / rRef + 0.5 * b.loud / lRef, 0, 1) * 1000) / 1000; b.quiet = b.activity < 0.2 || b.loud < 0.12; }
  // ---- feel per 8-beat window: straight (8ths/16ths) or triplet
  const feelAt = new Uint8Array(nB);   // 0 straight, 1 triplet
  for(let w0 = 0; w0 < nB - 1; w0 += 8){
    let es = 0, et = 0;
    for(const e of ev){
      if(e.t < bt[w0]) continue; if(w0 + 8 < nB && e.t >= bt[w0 + 8]) break;
      let i = w0; while(i + 1 < nB && bt[i + 1] <= e.t) i++; if(i + 1 >= nB) break;
      const span = bt[i + 1] - bt[i], pos = (e.t - bt[i]) / span, tol = Math.min(0.035, span * 0.1);
      const d = q2 => Math.abs(pos - q2) * span <= tol;
      if(d(0.25) || d(0.75)) es += e.s; if(d(1 / 3) || d(2 / 3)) et += e.s;
    }
    // triplet feel needs clear evidence: ≥ 3 events on triplet positions, 1.5× the straight ones
    let nt = 0; for(const e of ev){ if(e.t < bt[w0]) continue; if(w0 + 8 < nB && e.t >= bt[w0 + 8]) break; let i = w0; while(i + 1 < nB && bt[i + 1] <= e.t) i++; if(i + 1 >= nB) break;
      const span = bt[i + 1] - bt[i], pos = (e.t - bt[i]) / span; if(Math.min(Math.abs(pos - 1 / 3), Math.abs(pos - 2 / 3)) * span <= Math.min(0.035, span * 0.1)) nt++; }
    const tri = nt >= 3 && et > Math.max(es * 1.5, 1.2) ? 1 : 0;
    for(let i = w0; i < Math.min(nB, w0 + 8); i++) feelAt[i] = tri;
    R.feel.push({ t: bt[w0], triplet: !!tri });
  }
  // ---- every event's place in the bar
  let j = 0;
  for(const e of ev){
    while(j + 1 < nB && bt[j + 1] <= e.t) j++;
    const lab = { ...e, level: "free", gridT: null, beat: -1, sync: false };
    if(e.t >= bt[0] - 0.05 && j + 1 < nB){
      const span = bt[j + 1] - bt[j], pos = (e.t - bt[j]) / span, tol = Math.min(0.035, span * 0.12);
      const grid = feelAt[j] ? [[0, "beat"], [1 / 3, "triplet"], [2 / 3, "triplet"], [1, "beat"]] : [[0, "beat"], [0.25, "16th"], [0.5, "8th"], [0.75, "16th"], [1, "beat"]];
      let best = null; for(const [q2, name] of grid){ const d = Math.abs(pos - q2) * span; if(d <= tol && (!best || d < best.d)) best = { d, q: q2, name }; }
      if(best){
        const bi = best.q === 1 ? j + 1 : j;
        lab.gridT = Math.round((bt[j] + best.q * span) * 1e5) / 1e5; lab.beat = bi;
        lab.level = best.name === "beat" ? (isDown[bi] ? "downbeat" : "beat") : best.name;
        if(best.name !== "beat"){ const nb = R.beatInfo[j + 1]; lab.sync = e.s >= 0.6 && (!nb.supported || nb.s < e.s * 0.6); }
      }
    }
    R.events.push(lab);
  }
  // ---- confidence
  const activeBeat = i => { const b = R.bars.find(x => i >= x.i0 && (x === R.bars[R.bars.length - 1] || i < R.bars[R.bars.indexOf(x) + 1].i0)); return b ? !b.quiet : true; };
  let sup = 0, act = 0; for(let i = 0; i < nB; i++){ if(!activeBeat(i)) continue; act++; if(R.beatInfo[i].supported) sup++; }
  const dur = Math.max(1, bt[nB - 1] - bt[0]), rate = ev.filter(e => e.t >= bt[0] && e.t <= bt[nB - 1]).length / dur;
  const chance = Math.min(0.95, rate * 2 * RHY.MATCH), support = act ? sup / act : 0;
  const beatLift = clamp((support - chance) / Math.max(0.05, 1 - chance), 0, 1);
  const strong = R.events.filter(e => e.s >= 0.4), gridFit = strong.length ? strong.filter(e => e.level !== "free").length / strong.length : 0;
  // grid points cover a share of time too: fit expected by chance
  const gridChance = Math.min(0.95, (feelAt.some(Boolean) ? 4 : 5) * 2 * 0.035 / (dur / nB));
  const gridLift = clamp((gridFit - gridChance) / Math.max(0.05, 1 - gridChance), 0, 1);
  const tempoConf = an.tempoConf ?? 0.5, downConf = clamp(margin / nW, 0, 1);
  const overall = clamp(0.4 * beatLift + 0.3 * gridLift + 0.15 * tempoConf + 0.15 * downConf, 0, 1);
  const r3 = x => Math.round(x * 1000) / 1000;
  R.confidence = { overall: r3(overall), beatSupport: r3(support), beatLift: r3(beatLift), gridFit: r3(gridFit), gridLift: r3(gridLift), tempo: r3(tempoConf), downbeat: r3(downConf),
                   needsReview: overall < 0.5 || beatLift < 0.35,
                   reason: overall >= 0.5 && beatLift >= 0.35 ? "" : beatLift < 0.35 ? "few beats line up with audible hits" : "rhythm grid fits the sounds poorly" };
  return R;
}

/** Re-label when the beats behind the analysis changed (beat corrections, inspector edits). */
function ensureRhythm(an){ if(!an.rhythm || an.rhythm.beatsRef !== an.beats) labelRhythm(an); return an.rhythm; }
