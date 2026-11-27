"use strict";
/* Lyric words on the track (2026-11-23). Settings → Gameplay → "Lyric words on the track".
   Each word of the synced lyrics rides on the chart note nearest to when it is sung (the line's
   karaoke sweep gives the word's time; the note gives the real sung onset). Hitting that note
   collects the word: it flies up into the lyric line. Collect every word of a line → line bonus.
   Missing a word's note drops the word (and that line's bonus). No new input: the words are on
   the beats you already play. Rebuilt when lyrics arrive or their timing is nudged ([ ] keys). */
const LyricWords = {
  MATCH: 0.35,       // s: a word attaches to a note within this distance of its sung time
  fly: [], fall: [],
  active(){ return Settings.lyricWords && Lyrics.enabled && Lyrics.lines && game && !game.failed; },

  /** (re)attach words to notes when lyrics or their timing change */
  ensure(t){
    if(!game) return;
    if(!this.active()){ if(game.lw) this.detach(); return; }
    const key = Lyrics.lines.length + ":" + Lyrics.shift.toFixed(3) + ":" + (Lyrics.lines[0] ? Lyrics.lines[0].t : 0);
    if(game.lw && game.lw.key === key && game.lw.lines === Lyrics.lines) return;
    const prev = game.lw;
    for(const n of game.notes) if(!n.state && n.word) delete n.word;   // keep words on notes already played
    const L = Lyrics.lines, notes = game.notes.filter(n => !n.state && !n.boss && n.t > t + 0.6);
    const lines = L.map(() => ({ total: 0, got: 0, missed: false, paid: false }));
    // counts already judged (from before a rebuild)
    for(const n of game.notes) if(n.state && n.word && lines[n.word.line]){ const s = lines[n.word.line]; s.total++; if(n.word.got) s.got++; else s.missed = true; }
    if(prev) prev.lines.forEach((s, i) => { if(lines[i] && s.paid) lines[i].paid = true; });
    let j = 0;
    for(let i = 0; i < L.length; i++){
      const ln = L[i]; if(!ln.text) continue;
      const nxt = L[i + 1], span = nxt ? nxt.t - ln.t : 4, sweep = Math.min(span * 0.88, Math.max(0.7, ln.text.length * 0.07));
      const words = ln.text.split(/\s+/).filter(Boolean), tot = words.reduce((s, w) => s + w.length + 1, 0);
      let acc = 0;
      words.forEach((w, wi) => {
        const wt = ln.t + Lyrics.shift + (acc / tot) * sweep; acc += w.length + 1;
        while(j < notes.length && notes[j].t < wt - this.MATCH) j++;
        let best = null;
        for(let k = j; k < notes.length && notes[k].t <= wt + this.MATCH; k++){ const n = notes[k]; if(!n.word && (!best || Math.abs(n.t - wt) < Math.abs(best.t - wt))) best = n; }
        if(best){ best.word = { text: w, line: i, wi, got: false }; lines[i].total++; }
      });
    }
    game.lw = { key, lines: L, stats: lines };
  },
  detach(){ for(const n of game.notes) if(!n.state) delete n.word; game.lw = null; },

  hit(n, t){
    if(!n.word || !game.lw) return;
    n.word.got = true;
    const s = game.lw.stats[n.word.line]; if(!s) return;
    s.got++;
    this.fly.push({ text: n.word.text, x: xAt(n.t, t), y: groundY() - 78 * S, at: performance.now() });
    if(!s.paid && !s.missed && s.got >= s.total && s.total >= 2){
      s.paid = true;
      const bonus = Math.round(120 * s.total * comboMult() * runMult());
      game.score += bonus; game.lyricLines = (game.lyricLines || 0) + 1;
      if(!game.auto) hudNote(`Line complete · +${bonus.toLocaleString()}`);
      burst(playerX(), groundY() - 40 * S, css(curPal.lyric), 14, 1.1);
      shockwave(playerX(), groundY(), css(curPal.lyric), 120, 2);
    }
  },
  miss(n, t){
    if(!n.word || !game.lw) return;
    const s = game.lw.stats[n.word.line]; if(s) s.missed = true;
    this.fall.push({ text: n.word.text, x: xAt(n.t, t), y: groundY() - 78 * S, at: performance.now() });
  },

  /** words riding on upcoming notes + collected words flying to the lyric line + missed ones falling */
  draw(g, v){
    if(!game || !game.lw || !this.active()) { this.fly.length = this.fall.length = 0; return; }
    const { t, pal, pulse, gy } = v, now = performance.now();
    const t0 = t - playerX() / (speedPx() * 0.8) - 0.2, t1 = t + (W - playerX()) / (speedPx() * 0.8) + 0.2;
    g.save(); g.textAlign = "center"; g.textBaseline = "middle";
    g.font = `700 ${Math.round(14 * S)}px Inter, system-ui, sans-serif`;
    for(const n of game.notes){
      if(n.t < t0) continue; if(n.t > t1) break;
      if(!n.word || n.state) continue;
      const x = xAt(n.t, t), near = clamp(1 - (n.t - t) / 1.2, 0, 1), y = gy - (78 + 6 * Math.sin(n.t * 3)) * S - near * 6 * S;
      const w = g.measureText(n.word.text).width + 16 * S, h = 22 * S, a = clamp((x - 0) / (60 * S), 0, 1) * clamp((W - x) / (60 * S), 0, 1);
      if(a <= 0.01) continue;
      g.globalAlpha = a;
      g.fillStyle = "rgba(8,6,14,.5)"; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, h / 2); g.fill();
      g.strokeStyle = css(pal.lyric, 0.55 + 0.45 * near * (0.6 + 0.4 * pulse)); g.lineWidth = 1.5 * S; g.stroke();
      g.fillStyle = css(mixRgb(pal.lyric, [255, 255, 255], 0.3)); g.fillText(n.word.text, x, y + 0.5 * S);
      g.strokeStyle = css(pal.lyric, 0.35 * a); g.lineWidth = 1 * S; g.setLineDash([2 * S, 3 * S]);
      g.beginPath(); g.moveTo(x, y + h / 2); g.lineTo(x, gy - 34 * S); g.stroke(); g.setLineDash([]);
    }
    // collected: fly up into the lyric line (top centre)
    const tx = W / 2, ty = gy * 0.28;
    this.fly = this.fly.filter(f => {
      const e = (now - f.at) / 550; if(e >= 1) return false;
      const k = easeOutCubic(e), x = lerp(f.x, tx, k), y = lerp(f.y, ty, k) - Math.sin(k * Math.PI) * 40 * S;
      g.globalAlpha = 1 - e * e; g.fillStyle = css(mixRgb(pal.lyric, [255, 255, 255], 0.5));
      g.font = `800 ${Math.round((14 + 8 * Math.sin(k * Math.PI)) * S)}px Inter, system-ui, sans-serif`; g.fillText(f.text, x, y);
      return true;
    });
    // missed: grey and falling
    this.fall = this.fall.filter(f => {
      const e = (now - f.at) / 600; if(e >= 1) return false;
      g.globalAlpha = 0.7 * (1 - e); g.fillStyle = "rgba(180,170,190,1)"; g.font = `700 ${Math.round(14 * S)}px Inter, system-ui, sans-serif`;
      g.fillText(f.text, f.x - e * 30 * S, f.y + e * e * 60 * S);
      return true;
    });
    g.restore();
  },
};
