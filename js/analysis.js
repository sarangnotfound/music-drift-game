"use strict";
/* Beat tracking, song intensity/sections, chart building, demo synth. */

let actx = null;
function audioCtx(){
  if(!actx) actx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "interactive" });
  if(actx.state === "suspended") actx.resume();
  return actx;
}

function makeFFT(N){
  const levels = Math.log2(N), rev = new Uint32Array(N);
  for(let i = 0; i < N; i++){ let r = 0; for(let b = 0; b < levels; b++) r |= ((i >> b) & 1) << (levels - 1 - b); rev[i] = r; }
  const cs = new Float64Array(N / 2), sn = new Float64Array(N / 2);
  for(let i = 0; i < N / 2; i++){ cs[i] = Math.cos(2 * Math.PI * i / N); sn[i] = Math.sin(2 * Math.PI * i / N); }
  return (re, im) => {
    for(let i = 0; i < N; i++){ const j = rev[i]; if(j > i){ let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for(let size = 2; size <= N; size <<= 1){
      const half = size >> 1, step = N / size;
      for(let i = 0; i < N; i += size){
        for(let j = 0, k = 0; j < half; j++, k += step){
          const a = i + j, b = a + half;
          const tr = re[b] * cs[k] + im[b] * sn[k], ti = im[b] * cs[k] - re[b] * sn[k];
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        }
      }
    }
  };
}

const yieldUI = () => new Promise(r => setTimeout(r, 0));

/** Analyse a decoded song. Resampling to 22.05 kHz mono needs Web Audio, which only exists on the
    main thread (measured: OfflineAudioContext is undefined in workers); everything after that is
    plain math in analyzePCM(), which runs in a Web Worker (js/analysis-worker.js) so loading a song
    never freezes the game window. Falls back to running inline if a worker can't be used. */
async function analyze(buffer, onProgress = () => {}){
  const SR = 22050;
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(buffer.duration * SR)), SR);
  const src = off.createBufferSource(); src.buffer = buffer; src.connect(off.destination); src.start();
  const x = (await off.startRendering()).getChannelData(0);
  return AnalysisWorker.run(x, SR, buffer.duration, onProgress);
}

/** The analysis itself: pure computation on mono PCM (no DOM, no Web Audio). Runs in the worker. */
/** Two novelty curves are computed in the same pass:
      flux       log-spectral flux vs the previous frame            → env (tempo + beat tracking)
      superflux  vs the frame SF_LAG back, max-filtered over ±1 bin  → onsetEnv (onset events: chart
                 (Böck & Widmer 2013): a sound that only wobbles      off-beat notes, inspector markers)
                 in pitch (vibrato) or keeps ringing (reverb) no longer counts as new energy.
    Measured 2026-11-22 (step 3): superflux onsets F 0.915 → 0.990 and no false onsets inside held
    notes on hard material, but using it for BEATS lowered transient alignment on 3 of 4 real songs,
    so beats stay on plain flux. ONSET_MODE "superflux" (both on superflux) exists for experiments. */
let ONSET_MODE = "dual", SF_LAG = 2;
async function analyzePCM(x, SR, duration, onProgress = () => {}){

  const N = 1024, H = 256, hop = H / SR, bins = N / 2;
  const F = Math.max(0, Math.floor((x.length - N) / H));
  if(F < 50) throw new Error("That audio is too short.");
  const win = new Float64Array(N); for(let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
  const w = new Float32Array(bins);
  for(let k = 0; k < bins; k++){ const f = k * SR / N; w[k] = f < 160 ? 2.2 : f < 400 ? 1.4 : f < 5000 ? 1 : 0.6; }
  const fft = makeFFT(N), re = new Float64Array(N), im = new Float64Array(N), prev = new Float32Array(bins);
  const sf = ONSET_MODE !== "flux", hist = sf ? Array.from({ length: SF_LAG }, () => new Float32Array(bins)) : null, cur = sf ? new Float32Array(bins) : null;
  const sfFlux = new Float32Array(F);
  const flux = new Float32Array(F), rms = new Float32Array(F), low = new Float32Array(F);
  const lowBins = Math.max(2, Math.round(150 * N / SR)), prevLow = new Float32Array(lowBins + 1);
  // band onset strengths used to tell kicks (low) from snares/claps (mid) — log-domain flux
  const kickF = new Float32Array(F), snareF = new Float32Array(F), hatF = new Float32Array(F);
  // tonal-band (200 Hz – 4 kHz) energy per frame, for how long notes are held (hold rails)
  const tone = new Float32Array(F), t0b = Math.round(200 * N / SR), t1b = Math.round(4000 * N / SR);
  // pitch-class profile (12 bins, 100 Hz – 2 kHz) per frame: chord changes mark downbeats (js/rhythm.js)
  const chroma = new Float32Array(F * 12), c0b = Math.round(100 * N / SR), c1b = Math.round(2000 * N / SR), pcOf = new Int8Array(bins);
  for(let k = 0; k < bins; k++) pcOf[k] = k >= c0b && k <= c1b ? ((Math.round(12 * Math.log2(k * SR / N / 440)) % 12) + 12 + 9) % 12 : -1;
  const k1 = Math.round(1200 * N / SR), k2 = Math.round(6000 * N / SR), kl = Math.round(180 * N / SR);

  for(let f = 0; f < F; f++){
    const o = f * H; let e = 0;
    for(let i = 0; i < N; i++){ const v = x[o + i]; e += v * v; re[i] = v * win[i]; im[i] = 0; }
    rms[f] = Math.sqrt(e / N);
    fft(re, im);
    let s = 0, sfs = 0;
    const ref = sf ? hist[f % SF_LAG] : null;          // log spectrum SF_LAG frames ago
    for(let k = 1; k < bins; k++){
      const mag = Math.hypot(re[k], im[k]);
      const m = Math.log1p(100 * mag);
      const d = m - prev[k]; if(d > 0){ s += d * w[k]; if(k <= kl) kickF[f] += d; else if(k >= k1 && k <= k2) snareF[f] += d / ((k2 - k1) / kl); else if(k > k2) hatF[f] += d / ((bins - k2) / kl); } prev[k] = m;
      if(sf){ const r0 = Math.max(ref[k - 1] || 0, ref[k], k + 1 < bins ? ref[k + 1] : 0), ds = m - r0; if(ds > 0) sfs += ds * w[k]; cur[k] = m; }
      if(k >= t0b && k <= t1b) tone[f] += mag * mag;
      if(pcOf[k] >= 0) chroma[f * 12 + pcOf[k]] += m;
      if(k <= lowBins){ const dl = mag - prevLow[k]; if(dl > 0) low[f] += dl; prevLow[k] = mag; }
    }
    if(sf) ref.set(cur);                               // becomes "SF_LAG frames ago" for frame f + SF_LAG
    flux[f] = ONSET_MODE === "superflux" ? sfs : s; sfFlux[f] = sf ? sfs : s;
    if((f & 2047) === 0){ onProgress(f / F * 0.85); await yieldUI(); }
  }

  // Onset envelope: flux minus local mean, rectified, normalised by std.
  const novelty = src => {
    const pre = new Float64Array(F + 1); for(let i = 0; i < F; i++) pre[i + 1] = pre[i] + src[i];
    const M = Math.round(0.25 / hop), out = new Float32Array(F);
    for(let i = 0; i < F; i++){ const a = Math.max(0, i - M), b = Math.min(F, i + M + 1); out[i] = Math.max(0, src[i] - (pre[b] - pre[a]) / (b - a)); }
    let mean = 0; for(const v of out) mean += v; mean /= F;
    let sd = 0; for(const v of out) sd += (v - mean) ** 2; sd = Math.sqrt(sd / F) || 1;
    for(let i = 0; i < F; i++) out[i] /= sd;
    return out;
  };
  const env = novelty(flux), onsetEnv = ONSET_MODE === "flux" ? env : novelty(sfFlux);
  onProgress(0.9); await yieldUI();

  // Tempo: pulse salience over the autocorrelation peaks, biased towards ~120 BPM.
  // Plain autocorrelation can't tell the beat from 1.5 beats when there are off-beat 8ths (both line
  // onsets up with onsets), so 150 BPM read as 100, 180 as 120, etc. Adding the autocorrelation at
  // half the period separates them: half a beat is the 8th grid, half of 1.5 beats is off every grid.
  // (Measured 2026-11-22 on a 70-190 BPM sweep, see docs/ANALYSIS_TOOLING_ASSESSMENT.md §9.)
  const minLag = Math.floor(60 / 200 / hop), maxLag = Math.ceil(60 / 60 / hop), acTop = 2 * maxLag + 3, ac = new Float64Array(acTop + 1);
  for(let lag = Math.max(1, (minLag >> 1) - 2); lag <= acTop; lag++){
    let s = 0; for(let i = 0; i + lag < F; i++) s += env[i] * env[i + lag];
    ac[lag] = s / (F - lag);
  }
  const prior = lag => Math.exp(-0.5 * (Math.log2((60 / (lag * hop)) / 120) / 0.9) ** 2);
  const acPk = L => { let m = 0; for(let d = -1; d <= 1; d++){ const x = L + d, i = Math.floor(x), f = x - i; if(i >= 1 && i + 1 <= acTop) m = Math.max(m, ac[i] * (1 - f) + ac[i + 1] * f); } return m; };
  const salience = lag => (acPk(lag) + 0.5 * acPk(lag / 2) + 0.5 * acPk(2 * lag)) * prior(lag);
  let bestLag = -1, bestVal = -1, secondVal = 0;
  for(let lag = minLag + 1; lag < maxLag; lag++){
    if(!(ac[lag] > ac[lag - 1] && ac[lag] >= ac[lag + 1])) continue;          // autocorrelation peaks only
    const v = salience(lag);
    if(v > bestVal){ if(bestLag >= 0 && Math.abs(lag / bestLag - 2) > 0.06 && Math.abs(lag / bestLag - 0.5) > 0.03) secondVal = Math.max(secondVal, bestVal); bestVal = v; bestLag = lag; }
    else if(Math.abs(lag / bestLag - 2) > 0.06 && Math.abs(lag / bestLag - 0.5) > 0.03) secondVal = Math.max(secondVal, v);   // octave partners are not rivals
  }
  if(bestLag < 0){ for(let lag = minLag; lag <= maxLag; lag++){ const v = ac[lag] * prior(lag); if(v > bestVal){ bestVal = v; bestLag = lag; } } }
  let P = bestLag;
  if(bestLag > minLag && bestLag < maxLag){   // sub-frame period from the autocorrelation peak shape
    const a = ac[bestLag - 1], b = ac[bestLag], c = ac[bestLag + 1], den = a - 2 * b + c;
    if(den < 0) P = bestLag + clamp(0.5 * (a - c) / den, -0.5, 0.5);
  }
  const octave = octaveCheck(P, kickF, snareF, F, minLag, maxLag);
  P = octave.P;
  const shuffle = shuffleCheck(P, kickF, snareF, F, maxLag);
  if(shuffle.change) P = shuffle.P;

  // Local tempo: real songs speed up, slow down and breathe, so the beat period is estimated
  // per second (8 s windowed autocorrelation), restricted to ±35% of the global period with a
  // soft prior towards it so it cannot hop to a different metrical level (half/double/triplet).
  const PL = localPeriods(env, F, P, hop), PAt = t => PL.p[Math.min(PL.p.length - 1, Math.floor(t / PL.step))];

  // Dynamic-programming beat tracker (Ellis 2007) with a time-varying period.
  const tight = 100, score = new Float64Array(F), back = new Int32Array(F).fill(-1);
  for(let t = 0; t < F; t++){
    let best = -Infinity, bi = -1;
    const Pt = PAt(t), lo = Math.round(2 * Pt), hi = Math.max(1, Math.round(Pt / 2));
    for(let p = t - lo; p <= t - hi; p++){
      if(p < 0) continue;
      const c = score[p] - tight * Math.log((t - p) / Pt) ** 2;
      if(c > best){ best = c; bi = p; }
    }
    score[t] = env[t] + (bi >= 0 ? best : 0); back[t] = bi;
  }
  let end = F - 1; for(let t = Math.max(0, F - Math.round(P)); t < F; t++) if(score[t] > score[end]) end = t;
  let frames = []; for(let t = end; t >= 0; t = back[t]) frames.push(t);
  frames.reverse();

  // Phase check: the felt beat is usually where kick/bass punch hardest.
  const lowAt = f => { let m = 0; for(let i = Math.max(0, f - 2); i <= Math.min(F - 1, f + 2); i++) m = Math.max(m, low[i]); return m; };
  let onB = 0, offB = 0;
  for(let i = 0; i + 1 < frames.length; i++){ onB += lowAt(frames[i]); offB += lowAt(Math.round((frames[i] + frames[i + 1]) / 2)); }
  if(offB > onB * 1.15){
    const mid = [];
    for(let i = 0; i + 1 < frames.length; i++){
      const c = Math.round((frames[i] + frames[i + 1]) / 2); let bf = c;
      for(let k = c - 3; k <= c + 3; k++) if(k >= 0 && k < F && env[k] > env[bf]) bf = k;
      mid.push(bf);
    }
    frames = mid;
  }
  let firstOnset = 0; while(firstOnset < F && env[firstOnset] < 1.5) firstOnset++;
  frames = frames.filter(f => f >= firstOnset - 3);

  // Loudness (1 s) to drop beats in silent parts.
  const pr = new Float64Array(F + 1); for(let i = 0; i < F; i++) pr[i + 1] = pr[i] + rms[i];
  const R = Math.round(0.5 / hop), loud = i => { const a = Math.max(0, i - R), b = Math.min(F, i + R + 1); return (pr[b] - pr[a]) / (b - a); };
  const sortedR = Array.from(rms).sort((a, b) => a - b), ref = sortedR[Math.floor(F * 0.95)] || 1e-9;

  // Sub-frame timing: snap each beat to the true onset peak (parabolic fit),
  // only when there is a clear onset nearby — otherwise keep the steady grid.
  const shift = 0.6 * N / SR + 0.005; // frame index -> perceived onset (calibrated on a synthetic kick track)
  const beats = frames.map(f => {
    let k = f;
    for(let i = Math.max(1, f - 2); i <= Math.min(F - 2, f + 2); i++) if(env[i] > env[k]) k = i;
    let fr = f;
    if(env[k] > 1 && k > 0 && k < F - 1){
      const a = env[k - 1], b = env[k], c = env[k + 1], den = a - 2 * b + c;
      fr = k + (den < 0 ? clamp(0.5 * (a - c) / den, -0.5, 0.5) : 0);
    }
    const band = arr => { let m = 0; for(let i = Math.max(0, f - 2); i <= Math.min(F - 1, f + 2); i++) m = Math.max(m, arr[i]); return m; };
    return { f, t: fr * hop + shift, s: env[k], quiet: loud(f) < ref * 0.12, kick: band(kickF), snare: band(snareF), loud: loud(f) / ref };
  });
  onProgress(0.94); await yieldUI();
  const sync = refineToTransients(x, SR, beats);

  // Song intensity curve (0..1, 0.5 s blocks) → environment + drops + sections.
  const IB = 0.5, nb = Math.ceil(F * hop / IB), raw = new Float32Array(nb), cnt = new Float32Array(nb);
  for(let f = 0; f < F; f++){ const b = Math.min(nb - 1, Math.floor(f * hop / IB)); raw[b] += rms[f] * 4 + env[f] * 0.02; cnt[b]++; }
  for(let b = 0; b < nb; b++) raw[b] /= cnt[b] || 1;
  const srt = Array.from(raw).sort((a, b) => a - b), p10 = srt[Math.floor(nb * 0.1)], p95 = srt[Math.floor(nb * 0.95)] || 1;
  const intensity = new Float32Array(nb);
  for(let b = 0; b < nb; b++){
    let s = 0, c = 0; for(let k = b - 4; k <= b + 4; k++) if(k >= 0 && k < nb){ s += raw[k]; c++; }
    intensity[b] = clamp((s / c - p10) / ((p95 - p10) || 1), 0, 1);
  }
  const sections = [], drops = [];
  for(let b = 4; b < nb - 4; b++){
    const d = intensity[b + 3] - intensity[b - 3];
    const isMax = Math.abs(d) >= Math.abs(intensity[b + 4] - intensity[b - 2]) && Math.abs(d) >= Math.abs(intensity[b + 2] - intensity[b - 4]);
    if(isMax && Math.abs(d) > 0.18) sections.push({ t: b * IB, d });
    if(isMax && d > 0.3 && intensity[b + 3] > 0.65 && (!drops.length || b * IB - drops[drops.length - 1] > 20)) drops.push(b * IB);
  }

  // HYPER ranges: from each drop until the energy falls away (6–32 s).
  const Iat = t => intensity[clamp(Math.round(t / IB), 0, nb - 1)];
  const dur = duration, hyper = [];
  for(const d of drops){
    let e = d + 6;
    while(e < d + 32 && e < dur - 1 && !(Iat(e) < 0.55 && Iat(e + 1) < 0.55 && Iat(e + 2) < 0.55)) e += 0.5;
    hyper.push([d, Math.min(e, dur)]);
  }
  if(hyper.length < 2){
    // Also use the loudest sustained stretches (choruses) if the song has no clear drops.
    const runs = []; let s = null;
    for(let b = 0; b <= nb; b++){
      if(b < nb && intensity[b] >= 0.82){ if(s === null) s = b; }
      else if(s !== null){ if((b - s) * IB >= 8) runs.push([s * IB, Math.min(b * IB, s * IB + 32)]); s = null; }
    }
    runs.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
    for(const r of runs){
      if(hyper.length >= 3) break;
      if(hyper.some(h => r[0] < h[1] + 8 && r[1] > h[0] - 8)) continue;
      // snap the start to the nearest beat with a strong onset
      hyper.push(r);
    }
    hyper.sort((a, b) => a[0] - b[0]);
  }
  // Start each HYPER exactly on a beat.
  for(const h of hyper){
    let bt = h[0], bd = 1e9;
    for(const b of beats){ const d = Math.abs(b.t - h[0]); if(d < bd){ bd = d; bt = b.t; } }
    h[0] = bt;
  }

  const feel = songFeel({ F, hop, env, rms, kickF, snareF, intensity, IB, nb, bpm: 60 / (P * hop), ref, sync });

  onProgress(1);
  const result = { beats, env, hop, shift: shift + sync.global, P, bpm: 60 / (P * hop), duration: dur, pace: feel.pace, feel: feel.global, feelParts: feel.parts,
           intensity, IB, sections, drops, hyper, firstMusic: firstOnset * hop, sync, kickF, snareF, hatF, octave, tone, chroma, onsetEnv, onsetShift: shift + sync.global + onsetLag(env, onsetEnv) * hop,
           tempoConf: bestVal > 0 ? clamp(1 - secondVal / bestVal, 0, 1) : 0 };
  // Stage A (js/rhythm.js): onset events (beat-independent, attack-timed on the raw audio), then
  // the beat-relative structure (levels, downbeats, bars, local tempo, activity, confidence)
  if(typeof detectEvents === "function"){ result.events = detectEvents(result, x, SR); labelRhythm(result); }
  return result;
}

/** Double or half? The tempo prior can't decide between e.g. 87 and 174 BPM (equally far from 120),
    and the full-band onset envelope can't either, because loud off-beat hi-hats look like beats to it.
    Beats are carried by kick and snare, so look at those bands only. With the slow grid's best phase:
      r = (strength halfway between slow-grid beats) / (strength on them)
    • go SLOWER if the picked level's in-between beats have neither kick nor kick+snare (both r < 0.5):
      they were off-beat 8ths (hats)
    • go FASTER if the picked grid's midpoints carry kicks (r ≥ 0.75) and kick+snare (r ≥ 0.6):
      they are real beats
    Requiring both bands keeps backbeat songs (kick on 1+3, snare on 2+4) at their tempo.
    Thresholds from measured ratios (2026-11-22): beats 0.88-1.02 vs off-beats 0.12-0.16 (kick band).
    "Faster" is limited to results <= 160 BPM (real-song audit: bass lines fooled it above that). */
function octaveCheck(P, kickF, snareF, F, minLag, maxLag){
  const ks = new Float32Array(F); for(let i = 0; i < F; i++) ks[i] = kickF[i] + snareF[i];
  const at = (arr, i) => { let m = 0; for(let k = Math.max(0, Math.round(i) - 1); k <= Math.min(F - 1, Math.round(i) + 1); k++) m = Math.max(m, arr[k]); return m; };
  const ratio = (arr, Ls) => {
    let best = null;
    for(let ph = 0; ph < Math.ceil(Ls); ph++){ let on = 0, mid = 0; for(let x = ph; x + Ls / 2 < F; x += Ls){ on += at(arr, x); mid += at(arr, x + Ls / 2); } if(!best || on > best.on) best = { on, mid }; }
    return best && best.on > 0 ? best.mid / best.on : 1;
  };
  const r3 = x => Math.round(x * 1000) / 1000;
  if(2 * P <= maxLag){
    const rk = ratio(kickF, 2 * P), rks = ratio(ks, 2 * P);
    if(rk < 0.5 && rks < 0.5) return { P: 2 * P, change: "slower", rKick: r3(rk), rKickSnare: r3(rks) };
  }
  // only go faster while the result stays in the comfortable 75-160 BPM band: on real music the
  // kick band also carries bass lines, and the rule doubled Closer (95 BPM) to 190 (audit 2026-11-22)
  if(P / 2 >= Math.max(minLag, maxLag * 60 / 160)){
    const rk = ratio(kickF, P), rks = ratio(ks, P);
    if(rk >= 0.75 && rks >= 0.6) return { P: P / 2, change: "faster", rKick: r3(rk), rKickSnare: r3(rks) };
  }
  const out = { P, change: "none" };
  if(P / 2 >= minLag){ out.fastRKick = r3(ratio(kickF, P)); out.fastRKickSnare = r3(ratio(ks, P)); }   // diagnostics
  return out;
}

/** Shuffle / triplet feel: triplet hi-hats make a strong pulse at 1.5× the real tempo (96 BPM
    shuffle read as 144). Kick and snare sit on the real beats, so compare how much kick+snare energy
    each grid catches (best phase, mean per grid point): if the 1.5× slower grid (2/3 tempo) catches
    clearly more, it is the beat. Added 2026-11-22 after the chart suite caught the shuffle case. */
function shuffleCheck(P, kickF, snareF, F, maxLag){
  const L = P * 1.5; if(L > maxLag) return { P, change: false };
  const at = (i) => { let m = 0; for(let k = Math.max(0, Math.round(i) - 1); k <= Math.min(F - 1, Math.round(i) + 1); k++) m = Math.max(m, kickF[k] + snareF[k]); return m; };
  const fit = Lp => { let best = 0; for(let ph = 0; ph < Math.ceil(Lp); ph++){ let s = 0, n = 0; for(let x = ph; x < F; x += Lp){ s += at(x); n++; } best = Math.max(best, s / Math.max(1, n)); } return best; };
  const a = fit(P), b = fit(L);
  // measured ratios (2026-11-22): shuffle 1.35 vs straight songs 0.60-0.77
  return b > a * 1.2 ? { P: L, change: true, fitFast: Math.round(a * 1000) / 1000, fitSlow: Math.round(b * 1000) / 1000 } : { P, change: false };
}

/** Beat period (in frames) per 1 s block. Windows with too little rhythmic evidence fall back to
    the global period; the curve is median-filtered then smoothed so it changes gradually. */
/** How strongly the local tempo is pulled toward the song's global tempo (octaves, Gaussian σ).
    0.3 → 0.45 on 2026-11-22: with pulse salience resolving 2/3 confusions, the tighter pull only
    blocked real tempo changes (step 120→150 locked onto 100 BPM, F 0.683 → 0.985). Measured on all
    synthetic cases; real songs moved only in two short stretches, onto equal-or-stronger onsets. */
let LOCAL_TEMPO_SIGMA = 0.45;
function localPeriods(env, F, P, hop){
  const step = Math.max(1, Math.round(1 / hop)), half = Math.round(4 / hop), nb = Math.max(1, Math.ceil(F / step));
  const lagLo = Math.max(2, Math.floor(P * 0.65)), lagHi = Math.ceil(P * 1.35);
  const raw = new Float64Array(nb), conf = new Float64Array(nb);
  let gAc = 0; { let s = 0; const L = Math.round(P); for(let i = 0; i + L < F; i++) s += env[i] * env[i + L]; gAc = s / Math.max(1, F - L); }
  for(let b = 0; b < nb; b++){
    const c = b * step, a0 = Math.max(0, c - half), a1 = Math.min(F, c + half);
    let bestL = P, bestV = -1; const vals = [];
    // windowed autocorrelation for every lag the salience needs (half … double the search range)
    const lo2 = Math.max(1, (lagLo >> 1) - 1), hi2 = 2 * (lagHi + 1) + 1, wac = new Float64Array(hi2 + 2);
    for(let lag = lo2; lag <= hi2; lag++){ let s = 0, n = 0; for(let i = a0; i + lag < a1; i++){ s += env[i] * env[i + lag]; n++; } wac[lag] = n ? s / n : 0; }
    const at = x => { const i = Math.floor(x), f = x - i; return i >= lo2 && i + 1 <= hi2 ? wac[i] * (1 - f) + wac[i + 1] * f : 0; };
    for(let lag = lagLo; lag <= lagHi + 1; lag++){
      // pulse salience (same reason as the global tempo): period + half + double
      const v = (wac[lag] + 0.5 * at(lag / 2) + 0.5 * at(2 * lag)) * Math.exp(-0.5 * (Math.log2(lag / P) / LOCAL_TEMPO_SIGMA) ** 2); vals.push(v);
      if(lag <= lagHi && v > bestV){ bestV = v; bestL = lag; }
    }
    const k = bestL - lagLo;
    if(k > 0 && k < vals.length - 1){ const x = vals[k - 1], y = vals[k], z = vals[k + 1], den = x - 2 * y + z; if(den < 0) bestL += clamp(0.5 * (x - z) / den, -0.5, 0.5); }
    raw[b] = bestL; conf[b] = bestV;
  }
  const p = new Float64Array(nb);
  for(let b = 0; b < nb; b++) p[b] = conf[b] > gAc * 0.25 ? raw[b] : P;
  const med = new Float64Array(nb);
  for(let b = 0; b < nb; b++){ const w = []; for(let k = Math.max(0, b - 2); k <= Math.min(nb - 1, b + 2); k++) w.push(p[k]); w.sort((x, y) => x - y); med[b] = w[w.length >> 1]; }
  for(let b = 0; b < nb; b++){ let s = 0, n = 0; for(let k = Math.max(0, b - 2); k <= Math.min(nb - 1, b + 2); k++){ s += med[k]; n++; } p[b] = s / n; }
  return { p, step };
}

/* Runs analyzePCM in a dedicated worker (one per page, reused; requests carry ids so several
   analyses can be in flight). The PCM buffer is transferred, not copied. If the worker can't be
   created or fails (e.g. the page was opened from file://), the same function runs inline. */
const AnalysisWorker = {
  w: null, seq: 0, jobs: new Map(), broken: false, lastMode: "",
  url(){
    // resolve next to this script, so it works from index.html and from tools/inspector.html
    const s = typeof document !== "undefined" && [...document.scripts].find(e => /js\/analysis\.js(\?|$)/.test(e.src));
    return s ? new URL("analysis-worker.js", s.src).href : "js/analysis-worker.js";
  },
  get(){
    if(this.w || this.broken || typeof Worker === "undefined" || typeof document === "undefined") return this.w;
    try{
      this.w = new Worker(this.url());
      this.w.onmessage = e => { const m = e.data, j = this.jobs.get(m.id); if(!j) return;
        if(m.type === "progress") j.onProgress(m.p);
        else { this.jobs.delete(m.id); m.type === "done" ? j.resolve(m.result) : j.reject(new Error(m.error)); } };
      this.w.onerror = e => { e.preventDefault(); this.fail("worker error: " + (e.message || "failed to load")); };
    }catch(e){ this.broken = true; this.w = null; }
    return this.w;
  },
  fail(why){
    console.warn("Analysis worker unavailable, analysing on the main thread:", why);
    this.broken = true; try{ this.w && this.w.terminate(); }catch{} this.w = null;
    const pending = [...this.jobs.values()]; this.jobs.clear();
    for(const j of pending) analyzePCM(j.x, j.SR, j.duration, j.onProgress).then(j.resolve, j.reject);
  },
  run(x, SR, duration, onProgress){
    const w = this.get();
    if(!w){ this.lastMode = "inline"; return analyzePCM(x, SR, duration, onProgress); }
    this.lastMode = "worker";
    return new Promise((resolve, reject) => {
      const id = ++this.seq, copy = x.slice();          // keep x for the inline fallback; send a copy
      this.jobs.set(id, { resolve, reject, onProgress, x, SR, duration });
      w.postMessage({ id, x: copy, SR, duration }, [copy.buffer]);
    });
  }
};

/** Pin beats to the actual attack of each hit using a 1 ms log-energy envelope.
    1) measure the median offset between the beat grid and real attacks → shift the whole grid
    2) beats with a clear, close attack snap to it exactly; the rest keep the corrected grid. */
function refineToTransients(x, SR, beats){
  const hopS = Math.max(1, Math.round(SR / 1000)), win = hopS * 4;
  const n = Math.floor((x.length - win) / hopS);
  if(n < 10) return { global: 0, snapped: 0 };
  const le = new Float32Array(n);
  let s = 0; for(let k = 0; k < win; k++) s += x[k] * x[k];
  for(let i = 0; i < n; i++){
    le[i] = Math.log(1e-10 + s);
    const o = i * hopS;
    for(let k = 0; k < hopS; k++){ const a = x[o + k], b = x[o + win + k] || 0; s += b * b - a * a; }
    if(s < 0) s = 0;
  }
  const rise = i => i >= 3 ? le[i] - le[i - 3] : 0;
  // attack position inside the rising window (calibrated on a synthetic kick track: ≈0 ms bias)
  const toT = i => (i * hopS + win * 0.25) / SR;
  const fromT = t => Math.round((t * SR - win * 0.25) / hopS);
  const found = beats.map(b => {
    const c = fromT(b.t), r = Math.round(0.045 * 1000);
    let bi = -1, bv = 0;
    for(let i = Math.max(3, c - r); i <= Math.min(n - 1, c + r); i++){ const v = rise(i); if(v > bv){ bv = v; bi = i; } }
    return bi < 0 ? null : { t: toT(bi), v: bv };
  });
  const vs = found.filter(Boolean).map(f => f.v).sort((a, b) => a - b), medV = vs[vs.length >> 1] || 0;
  const offs = [];
  found.forEach((f, i) => { if(f && f.v >= medV && !beats[i].quiet) offs.push(f.t - beats[i].t); });
  offs.sort((a, b) => a - b);
  const global = offs.length >= 8 ? clamp(offs[offs.length >> 1], -0.05, 0.05) : 0;
  let snapped = 0;
  beats.forEach((b, i) => {
    b.t += global;
    const f = found[i];
    if(f && f.v >= medV * 0.7 && Math.abs(f.t - b.t) < 0.025){ b.t = f.t; snapped++; }
  });
  return { global, snapped, total: beats.length };
}

/** How the song *feels*, over time and overall — not just its BPM.
    energy     – loudness / fullness (the intensity curve)
    busyness   – how many distinct hits per second
    brightness – crisp highs (snares, hats, vocals) vs. deep, soft sound
    tempo      – one ingredient among the others
   pace[b] (0..1 per 0.5 s block) drives scroll speed and how hard the camera moves. */
function songFeel({ F, hop, env, rms, kickF, snareF, intensity, IB, nb, bpm, ref, sync }){
  const dens = new Float32Array(nb), bright = new Float32Array(nb), loudAbs = new Float32Array(nb), cnt = new Float32Array(nb);
  for(let f = 2; f < F - 2; f++){
    const b = Math.min(nb - 1, Math.floor(f * hop / IB));
    if(env[f] > 1.2 && env[f] >= env[f - 1] && env[f] >= env[f + 1] && env[f] >= env[f - 2] && env[f] >= env[f + 2]) dens[b]++;
    bright[b] += snareF[f] / (kickF[f] + snareF[f] + 1e-6);
    loudAbs[b] += rms[f]; cnt[b]++;
  }
  for(let b = 0; b < nb; b++){ dens[b] /= IB; bright[b] /= cnt[b] || 1; loudAbs[b] /= cnt[b] || 1; }
  const smoothArr = (arr, r) => { const o = new Float32Array(arr.length); for(let i = 0; i < arr.length; i++){ let s2 = 0, c2 = 0; for(let k = i - r; k <= i + r; k++) if(k >= 0 && k < arr.length){ s2 += arr[k]; c2++; } o[i] = s2 / c2; } return o; };
  const densS = smoothArr(dens, 6), brS = smoothArr(bright, 6);
  const pct = (arr, q) => { const t = Array.from(arr).sort((x, y) => x - y); return t[Math.floor((t.length - 1) * q)] || 0; };
  const norm = (arr) => { const lo = pct(arr, 0.1), hi = pct(arr, 0.95); return arr.map(v => clamp((v - lo) / ((hi - lo) || 1), 0, 1)); };
  const dN = norm(densS), bN = norm(brS);
  // whole-song feel, on absolute scales so a ballad and a dance track land far apart
  const meanDens = densS.reduce((x, y) => x + y, 0) / nb;                 // hits per second
  const meanBright = brS.reduce((x, y) => x + y, 0) / nb;
  const parts = {
    tempo: clamp((bpm - 70) / 100, 0, 1),
    busyness: clamp((meanDens - 1) / 5, 0, 1),
    brightness: clamp((meanBright - 0.25) / 0.45, 0, 1),
    energy: clamp(intensity.reduce((x, y) => x + y, 0) / nb * 1.4, 0, 1),
    // punch: share of beats with a crisp attack — reverb-soaked / slowed songs smear their hits
    punch: sync && sync.total ? clamp((sync.snapped / sync.total - 0.35) / 0.35, 0, 1) : 0.5,
  };
  const global = clamp(0.2 * parts.tempo + 0.25 * parts.busyness + 0.1 * parts.brightness + 0.2 * parts.energy + 0.25 * parts.punch, 0, 1);
  // moment-to-moment pace inside the song
  const pace = new Float32Array(nb);
  for(let b = 0; b < nb; b++) pace[b] = clamp(0.5 * intensity[b] + 0.3 * dN[b] + 0.2 * bN[b], 0, 1);
  return { pace: smoothArr(pace, 4), global, parts };
}

function intensityAt(an, t){
  const x = t / an.IB, i = Math.floor(x);
  if(i < 0) return an.intensity[0] || 0;
  if(i >= an.intensity.length - 1) return an.intensity[an.intensity.length - 1] || 0;
  return lerp(an.intensity[i], an.intensity[i + 1], x - i);
}

/** Onset peaks that fall on a 1/sub subdivision of the beat (but not on the beat itself). */
/** SuperFlux peaks sit a little later than plain-flux peaks (it compares with an older frame). The
    timing calibration (shift, transient refinement) is done on the plain-flux curve, so measure the
    median offset between matching strong peaks of the two curves (in frames) and correct for it. */
function onsetLag(env, onsetEnv){
  if(env === onsetEnv) return 0;
  const F = env.length, peak = (a, f) => a[f] > 2 && a[f] >= a[f - 1] && a[f] > a[f + 1];
  const sub = (a, f) => { const x = a[f - 1], y = a[f], z = a[f + 1], den = x - 2 * y + z; return f + (den < 0 ? clamp(0.5 * (x - z) / den, -0.5, 0.5) : 0); };
  const d = [];
  for(let f = 4; f < F - 4; f++){
    if(!peak(onsetEnv, f)) continue;
    let best = -1; for(let k = f - 3; k <= f + 3; k++) if(peak(env, k) && (best < 0 || Math.abs(k - f) < Math.abs(best - f))) best = k;
    if(best >= 0) d.push(sub(env, best) - sub(onsetEnv, f));
  }
  if(d.length < 8) return 0;
  d.sort((a, b) => a - b); return clamp(d[d.length >> 1], -3, 3);
}

/** Every onset the envelope shows: local maxima (±3 frames) at or above `thr`, sub-frame refined.
    Used by the Beatmap Inspector and the accuracy suite (the chart uses offbeatOnsets below). */
function envOnsets(an, thr = 1.5){
  const env = an.onsetEnv || an.env, out = [];
  for(let f = 3; f < env.length - 3; f++){
    const e = env[f]; if(e < thr) continue;
    let peak = true; for(let k = f - 3; k <= f + 3; k++) if(env[k] > e){ peak = false; break; }
    if(!peak) continue;
    const a = env[f - 1], c = env[f + 1], den = a - 2 * e + c;
    out.push({ t: (f + (den < 0 ? clamp(0.5 * (a - c) / den, -0.5, 0.5) : 0)) * an.hop + (an.onsetEnv ? an.onsetShift ?? an.shift : an.shift), s: e });
  }
  return out;
}

function offbeatOnsets(an, sub, thr, bandAt){
  const env = an.onsetEnv || an.env, F = env.length, bt = an.beats, out = [];
  if(bt.length < 2) return out;
  let bi = 0;
  for(let f = 3; f < F - 3; f++){
    const e = env[f]; if(e < thr) continue;
    let peak = true; for(let k = f - 3; k <= f + 3; k++) if(env[k] > e){ peak = false; break; }
    if(!peak) continue;
    const a = env[f - 1], c = env[f + 1], den = a - 2 * e + c;
    const t = (f + (den < 0 ? clamp(0.5 * (a - c) / den, -0.5, 0.5) : 0)) * an.hop + (an.onsetEnv ? an.onsetShift ?? an.shift : an.shift);   // onset curve has its own calibration
    while(bi + 1 < bt.length && bt[bi + 1].t <= t) bi++;
    if(bi + 1 >= bt.length) break;
    const b0 = bt[bi], b1 = bt[bi + 1]; if(b0.quiet || b1.quiet) continue;
    const span = b1.t - b0.t, pos = (t - b0.t) / span, q = Math.round(pos * sub) / sub;
    if(q <= 0 || q >= 1) continue;                  // on the beat: already a note
    if(Math.abs(pos - q) * span > 0.035) continue;  // not on the rhythmic grid: skip
    out.push({ f, t, s: e, kick: bandAt(an.kickF, f), snare: bandAt(an.snareF, f), loud: b0.loud, off: true });
  }
  return out;
}

/** How long the sound started at time t keeps sounding (s). Tonal-band energy with short spikes
    removed (5-frame minimum filter: drum hits are shorter than that, held notes are not). The held
    level is measured 40-100 ms after the onset, past the attack; the note lasts while the filtered
    energy stays above half of it, and ends early if the energy jumps up again (a new note). */
function noteSustain(an, t){
  const tone = an.tone; if(!tone) return 0;
  const F = tone.length;
  if(!an._toneS){ const m = new Float32Array(F); for(let f = 0; f < F; f++){ let v = Infinity; for(let k = Math.max(0, f - 2); k <= Math.min(F - 1, f + 2); k++) v = Math.min(v, tone[k]); m[f] = v; } an._toneS = m; }
  const E = an._toneS, f0 = Math.max(0, Math.round((t - an.shift) / an.hop));
  let ref = 0; for(let f = f0 + 3; f < Math.min(F, f0 + 9); f++) ref = Math.max(ref, E[f]);
  if(ref <= 0) return 0;
  let f = f0 + 3;
  while(f < F && E[f] >= ref * 0.5 && !(f >= f0 + 12 && E[f] > E[f - 3] * 1.6)) f++;
  return (f - f0) * an.hop;
}
/** Hold rails: "sustain" = a note whose sound measurably keeps going (noteSustain);
    "runs" = the original rule (a hit followed by soft-but-loud beats), kept for comparison.
    Measured 2026-11-22 (step 3) on 27 synthetic held notes incl. legato melodies: runs placed 0
    holds; sustain placed 27, 26 on real held notes. Real songs: 3-14 holds per song on Normal. */
let HOLD_MODE = "sustain";
function buildChartLegacy(an, diff){
  const live = an.beats.filter(b => !b.quiet);
  const strengths = live.map(b => b.s).sort((a, b) => a - b);
  const med = strengths[Math.floor(strengths.length / 2)] || 1;
  const hi = strengths[Math.floor(strengths.length * 0.8)] || 1;
  const period = an.P * an.hop;
  const bandAt = (arr, f) => { let m = 0; for(let i = Math.max(0, f - 2); i <= Math.min(arr.length - 1, f + 2); i++) m = Math.max(m, arr[i]); return m; };
  let picked;
  if(diff === "easy"){
    let s0 = 0, s1 = 0; an.beats.forEach((b, i) => { if(!b.quiet) (i % 2 ? (s1 += b.s) : (s0 += b.s)); });
    const ph = s1 > s0 ? 1 : 0;
    picked = an.beats.filter((b, i) => i % 2 === ph && !b.quiet);
  } else {
    // only beats you can actually hear something on
    picked = live.filter(b => b.s >= med * 0.3);
    // off-beat hits you can hear (syncopated kicks, snares, stabs), snapped to the beat grid:
    // Normal adds strong 8th-note hits, Hard adds 16th-note hits too
    const extra = offbeatOnsets(an, diff === "hard" ? 4 : 2, diff === "hard" ? med * 0.7 : Math.max(1.5, med * 1.0), bandAt);
    picked = picked.concat(extra).sort((a, b) => a.t - b.t);
  }
  const minGap = diff === "hard" ? 0.17 : 0.24, out = [];
  for(const n of picked){ if(n.t < 0.15) continue; if(out.length && n.t - out[out.length - 1].t < minGap) continue; out.push(n); }

  const median = arr => { const s = arr.slice().sort((a, b) => a - b); return s[s.length >> 1] || 1e-6; };
  const kMed = median(out.map(n => n.kick || 0)), sMed = median(out.map(n => n.snare || 0));
  const notes = out.map(n => ({ t: n.t, s: n.s, accent: n.s >= hi, kick: (n.kick || 0) / kMed, snare: (n.snare || 0) / sMed,
                               loud: n.loud === undefined ? 1 : n.loud, off: !!n.off, type: "jump", state: 0, res: null }));

  // 1) HOLD rails
  const chart = []; let lastHoldEnd = -99;
  if(HOLD_MODE === "sustain"){
    const minHold = Math.max(0.8, period * 1.5), gapHold = diff === "easy" ? 8 : 4;
    for(let i = 0; i < notes.length;){
      const n = notes[i];
      if(i > 2 && n.t - lastHoldEnd > gapHold && n.loud > 0.25){
        const sus = noteSustain(an, n.t);
        if(sus >= minHold){
          const end = n.t + Math.min(sus, 4) - 0.1;
          chart.push({ ...n, type: "hold", end }); lastHoldEnd = end;
          i++; while(i < notes.length && notes[i].t < end + 0.3) i++;
          continue;
        }
      }
      chart.push(n); i++;
    }
  }
  else for(let i = 0; i < notes.length;){
    let j = i;
    while(j + 1 < notes.length && notes[j + 1].s < med * 0.6 && notes[j + 1].loud > 0.35 && notes[j + 1].t - notes[j].t < period * 1.6) j++;
    if(j - i >= 2 && notes[j].t - notes[i].t >= 1 && notes[i].loud > 0.35 && notes[i].t - lastHoldEnd > 6 && i > 2){
      const end = Math.min(notes[j].t, notes[i].t + 4);
      chart.push({ ...notes[i], type: "hold", end });
      lastHoldEnd = end;
      i = j + 1; while(i < notes.length && notes[i].t < end + 0.3) i++;
      continue;
    }
    chart.push(notes[i]); i++;
  }

  // 2) SLIDE gates: hits where the snare/clap band dominates the kick band
  const share = { easy: 0.14, normal: 0.24, hard: 0.3 }[diff] || 0.24;
  const ratios = chart.filter(n => n.type === "jump").map(n => n.snare / (n.kick + 0.3)).sort((a, b) => a - b);
  const thr = ratios[Math.floor(ratios.length * (1 - share))] || 99;
  let lastSlide = -99, prevEnd = -99;
  chart.forEach((n, i) => {
    if(n.type === "hold"){ prevEnd = n.end; return; }
    const r = n.snare / (n.kick + 0.3);
    if(i > 3 && r >= thr && n.snare > 1.1 && n.t - prevEnd > 0.4 && n.t - lastSlide > 0.3){ n.type = "slide"; lastSlide = n.t; }
  });

  // 3) DOUBLE jumps: a jump that follows another jump very closely
  for(let i = 1; i < chart.length; i++){
    const a = chart[i - 1], b = chart[i];
    if(a.type === "jump" && b.type === "jump" && b.t - a.t < 0.34) b.type = "double";
  }

  const gap = diff === "easy" ? period * 2 : diff === "hard" ? period / 2 : period;
  const result = {
    notes: chart,
    beatTimes: an.beats.map(b => b.t),
    jd: Math.min(0.46, Math.max(0.2, gap * 0.85)),
    speed: diff === "hard" ? 640 : diff === "easy" ? 470 : 540
  };
  if(typeof applyRepeats === "function") applyRepeats(result, an);
  return result;
}

/** Small synth track so you can play without a song. */
async function makeDemo(){
  const sr = 44100, bpm = 124, beat = 60 / bpm, bars = 26, t0 = 0.5;
  const dur = t0 + bars * 4 * beat + 1.5;
  const c = new OfflineAudioContext(2, Math.ceil(dur * sr), sr);
  const master = c.createGain(); master.gain.value = 0.75; master.connect(c.destination);
  const noise = c.createBuffer(1, sr, sr); const nd = noise.getChannelData(0); for(let i = 0; i < sr; i++) nd[i] = Math.random() * 2 - 1;
  const hz = m => 440 * 2 ** ((m - 69) / 12);
  const prog = [[45, 57, 60, 64], [41, 53, 57, 60], [48, 55, 60, 64], [43, 55, 59, 62]];
  const env = (g, t, a, peak, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + d); };
  for(let b = 0; b < bars * 4; b++){
    const t = t0 + b * beat, bar = Math.floor(b / 4), ch = prog[bar % 4];
    const breakdown = bar >= 16 && bar < 18;
    if(!breakdown){
      const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      env(g, t, 0.002, 1, 0.4); o.connect(g).connect(master); o.start(t); o.stop(t + 0.45);
    }
    if(bar >= 2 && (b % 4 === 1 || b % 4 === 3) && !breakdown){
      const n = c.createBufferSource(); n.buffer = noise; const f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 1900; f.Q.value = 0.7;
      const g = c.createGain(); env(g, t, 0.002, 0.55, 0.2); n.connect(f).connect(g).connect(master); n.start(t, Math.random() * 0.5, 0.25);
    }
    { const th = t + beat / 2, n = c.createBufferSource(); n.buffer = noise; const f = c.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 7500;
      const g = c.createGain(); env(g, th, 0.001, 0.22, 0.06); n.connect(f).connect(g).connect(master); n.start(th, Math.random() * 0.5, 0.08); }
    { const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = hz(ch[0] - 12); const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 380;
      const g = c.createGain(); const tb = t + beat / 2; env(g, tb, 0.01, 0.32, beat * 0.48); o.connect(f).connect(g).connect(master); o.start(tb); o.stop(tb + beat / 2); }
    if(bar >= 4){
      for(let s = 0; s < 2; s++){
        const tn = t + s * beat / 2, o = c.createOscillator(); o.type = "square"; o.frequency.value = hz(ch[1 + ((b * 2 + s) % 3)] + 12);
        const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 2600; const g = c.createGain();
        env(g, tn, 0.005, breakdown ? 0.12 : 0.06, beat * 0.4); o.connect(f).connect(g).connect(master); o.start(tn); o.stop(tn + beat / 2);
      }
    }
  }
  return c.startRendering();
}
