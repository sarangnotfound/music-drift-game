"use strict";
/* Song structure from lyrics + the beat engine:
   - align lyric timing to the vocal onsets the analyser hears
   - find choruses (blocks of repeated lyric lines)
   - find downbeats (bar starts) so world changes land on "the one"
   - make repeated choruses replay the same obstacle pattern */

const normLine = s => s.toLowerCase().replace(/[^a-z0-9À-ɏЀ-ӿ぀-ヿ一-鿿 ]+/g, "").replace(/\s+/g, " ").trim();

/** Fractional beat index of time t (beats interpolate linearly). */
function beatPos(an, t){
  const b = an.beats; if(!b.length) return 0;
  let lo = 0, hi = b.length - 1;
  if(t <= b[0].t) return (t - b[0].t) / (an.P * an.hop);
  if(t >= b[hi].t) return hi + (t - b[hi].t) / (an.P * an.hop);
  while(hi - lo > 1){ const m = (lo + hi) >> 1; if(b[m].t <= t) lo = m; else hi = m; }
  return lo + (t - b[lo].t) / (b[hi].t - b[lo].t);
}

/** Which of the 4 beat phases carries the strongest kicks = the downbeat. */
function downbeatPhase(an){
  if(an._phase !== undefined) return an._phase;
  const sum = [0, 0, 0, 0];
  an.beats.forEach((b, i) => { if(!b.quiet) sum[i % 4] += (b.kick || 0) + 0.5 * b.s; });
  an._phase = sum.indexOf(Math.max(...sum));
  return an._phase;
}
/** Snap a time to the nearest downbeat if one is within maxDist seconds. */
function snapDownbeat(an, t, maxDist = 0.6){
  const ph = downbeatPhase(an); let best = t, bd = maxDist;
  for(let i = ph; i < an.beats.length; i += 4){ const d = Math.abs(an.beats[i].t - t); if(d < bd){ bd = d; best = an.beats[i].t; } if(an.beats[i].t > t + maxDist) break; }
  return best;
}

/** Vocal-ish onset envelope: the 1.2–6 kHz band flux, smoothed and normalised. */
function vocalEnv(an){
  if(an._venv) return an._venv;
  const x = an.snareF, n = x.length, out = new Float32Array(n);
  let mean = 0; for(let i = 0; i < n; i++) mean += x[i]; mean /= n || 1;
  for(let i = 2; i < n - 2; i++) out[i] = Math.max(0, (x[i - 1] + x[i] * 2 + x[i + 1]) / 4 - mean);
  let mx = 0; for(const v of out) mx = Math.max(mx, v);
  if(mx > 0) for(let i = 0; i < n; i++) out[i] /= mx;
  an._venv = out; return out;
}

/** Best lyric shift (seconds, + = lyrics later) by matching line starts to vocal onsets.
    Returns null unless the match is clearly better than `prior`. */
function alignLyrics(an, lines, prior = 0){
  const env = vocalEnv(an), hop = an.hop, starts = lines.filter(l => l.text).map(l => l.t);
  if(starts.length < 6) return null;
  const score = sh => {
    let s = 0;
    for(const t of starts){
      const f = Math.round((t + sh - an.shift) / hop); let m = 0;
      for(let k = f - 6; k <= f + 6; k++) if(k >= 0 && k < env.length && env[k] > m) m = env[k];
      s += m;
    }
    return s * (1 - 0.02 * Math.abs(sh - prior));   // prefer the known offset unless clearly beaten
  };
  const pts = [];
  for(let sh = -4; sh <= 4.0001; sh += 0.02) pts.push([sh, score(sh)]);
  let [best, bs] = pts.reduce((m, p) => p[1] > m[1] ? p : m, [prior, -1]);
  // runner-up at least half a second away (rhythmic music produces look-alike peaks one beat apart)
  const second = pts.filter(p => Math.abs(p[0] - best) > 0.5).reduce((m, p) => Math.max(m, p[1]), 0);
  const base = score(prior);
  // only move the lyrics when the match is clearly better than both the current timing and every other candidate
  return bs > base * 1.35 && bs > second * 1.25 ? Math.round(best * 20) / 20 : null;
}

/** Repeated sections (choruses / hooks), in song time.
    A section is a run of lines whose consecutive pairs (bigrams) each appear more than once in the song,
    so small differences between repeats (an extra or missing line) don't break the match. */
function lyricRepeats(lines, shift){
  const L = lines.filter(l => l.text).map(l => ({ t: l.t + shift, k: normLine(l.text) })).filter(l => l.k);
  const bg = i => L[i].k + "" + L[i + 1].k;
  const count = new Map(); for(let i = 0; i + 1 < L.length; i++) count.set(bg(i), (count.get(bg(i)) || 0) + 1);
  const runs = [];
  for(let i = 0; i + 1 < L.length;){
    if(count.get(bg(i)) < 2){ i++; continue; }
    let j = i; while(j + 2 < L.length && count.get(bg(j + 1)) >= 2) j++;
    runs.push({ i0: i, i1: j + 1 }); i = j + 1;
  }
  // group runs that start with the same line
  const groups = new Map();
  for(const r of runs){ const key = L[r.i0].k; if(!groups.has(key)) groups.set(key, []); groups.get(key).push(r); }
  const blocks = [];
  for(const g of groups.values()){
    if(g.length < 2) continue;
    const len = Math.min(...g.map(r => r.i1 - r.i0));
    blocks.push(g.map(r => ({ t0: L[r.i0].t, t1: r.i0 + len + 1 < L.length ? L[r.i0 + len + 1].t : L[r.i0 + len].t + 3 })));
  }
  return { blocks, starts: blocks.flatMap(o => o.map(x => x.t0)).sort((a, b) => a - b) };
}

/** Make every repeat of a chorus use the same obstacle pattern as its first occurrence. */
function applyRepeats(chart, an){
  if(!an.repeats) return;
  const pos = new Map(chart.notes.map(n => [n, beatPos(an, n.t)]));
  for(const occ of an.repeats.blocks){
    const first = occ[0], p0 = beatPos(an, first.t0);
    const src = chart.notes.filter(n => n.t >= first.t0 && n.t < first.t1 && !n.boss);
    for(const o of occ.slice(1)){
      const off = Math.round(beatPos(an, o.t0) - p0);   // repeats line up on whole beats
      for(const n of chart.notes){
        if(n.t < o.t0 || n.t >= o.t1 || n.boss || n.type === "hold" || n.power) continue;
        const want = pos.get(n) - off;
        let m = null, md = 0.3;
        for(const s of src){ const d = Math.abs(pos.get(s) - want); if(d < md){ md = d; m = s; } }
        if(m && m.type !== "hold") { n.type = m.type; n.repeat = true; }
      }
    }
  }
}
