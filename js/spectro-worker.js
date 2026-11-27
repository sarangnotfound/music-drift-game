"use strict";
/* Spectrogram columns for the Beatmap Inspector, computed off the main thread.
   (Web Audio is not available in workers — measured — so the page decodes the song and posts the
   mono PCM here once; this worker only does FFT math.)

   in:  { type: "pcm", pcm: Float32Array, sr }                       (buffer transferred)
        { type: "cols", id, t0, dt, count, rows }                    columns centred at t0 + i·dt
   out: { type: "cols", id, t0, dt, count, rows, data: Uint8Array }  rows×count, row 0 = lowest freq
   Rows are log-spaced from 30 Hz to 11 kHz; values are dB mapped −75…−5 dB (re full scale) → 0…255. */
let pcm = null, sr = 44100;
const N = 2048, win = new Float64Array(N), re = new Float64Array(N), im = new Float64Array(N);
for(let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
const rev = new Uint32Array(N); { const L = Math.log2(N); for(let i = 0; i < N; i++){ let r = 0; for(let b = 0; b < L; b++) r |= ((i >> b) & 1) << (L - 1 - b); rev[i] = r; } }
const cs = new Float64Array(N / 2), sn = new Float64Array(N / 2); for(let i = 0; i < N / 2; i++){ cs[i] = Math.cos(2 * Math.PI * i / N); sn[i] = Math.sin(2 * Math.PI * i / N); }
function fft(){
  for(let i = 0; i < N; i++){ const j = rev[i]; if(j > i){ let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for(let size = 2; size <= N; size <<= 1){ const half = size >> 1, step = N / size;
    for(let i = 0; i < N; i += size) for(let j = 0, k = 0; j < half; j++, k += step){
      const a = i + j, b = a + half, tr = re[b] * cs[k] + im[b] * sn[k], ti = im[b] * cs[k] - re[b] * sn[k];
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; } }
}
let rowMap = null, rowKey = "";
function rows(R){
  const key = R + ":" + sr; if(key === rowKey) return rowMap;
  const lo = Math.log(30), hi = Math.log(Math.min(11000, sr / 2 - 1)); rowMap = [];
  for(let r = 0; r < R; r++){
    const f0 = Math.exp(lo + (hi - lo) * r / R), f1 = Math.exp(lo + (hi - lo) * (r + 1) / R);
    const b0 = Math.max(1, Math.floor(f0 * N / sr)), b1 = Math.max(b0, Math.ceil(f1 * N / sr));
    rowMap.push([b0, Math.min(N / 2 - 1, b1)]);
  }
  rowKey = key; return rowMap;
}
onmessage = e => {
  const m = e.data;
  if(m.type === "pcm"){ pcm = m.pcm; sr = m.sr; return; }
  if(m.type !== "cols" || !pcm) return;
  const map = rows(m.rows), out = new Uint8Array(m.rows * m.count);
  for(let c = 0; c < m.count; c++){
    const centre = Math.round((m.t0 + c * m.dt) * sr) - N / 2;
    for(let i = 0; i < N; i++){ const k = centre + i; re[i] = (k >= 0 && k < pcm.length ? pcm[k] : 0) * win[i]; im[i] = 0; }
    fft();
    for(let r = 0; r < m.rows; r++){
      const [b0, b1] = map[r]; let p = 0; for(let b = b0; b <= b1; b++) p = Math.max(p, re[b] * re[b] + im[b] * im[b]);
      const db = 10 * Math.log10(p / (N * N / 4) + 1e-12);
      out[r * m.count + c] = Math.max(0, Math.min(255, (db + 75) / 70 * 255));   // −75…−5 dB
    }
  }
  postMessage({ type: "cols", id: m.id, t0: m.t0, dt: m.dt, count: m.count, rows: m.rows, data: out }, [out.buffer]);
};
