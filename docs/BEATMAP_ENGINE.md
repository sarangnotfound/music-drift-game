# Beatmap engine (analysis → rhythm structure → game objects)

Rebuilt 2026-11-22/23. Principle from the task: *a correct BPM with an incorrect beatmap is still a
failed implementation.* So the chart is judged by whether each object sits on something you can
hear, not by the BPM.

## Pipeline

```
decode (main thread) → resample 22.05 kHz mono (OfflineAudioContext)
  → Web Worker: analyzePCM()            js/analysis.js      tempo, beats, onset curves, bands, chroma
               detectEvents()           js/rhythm.js        Stage A: musical events
               labelRhythm()            js/rhythm.js        Stage A: bar structure + confidence
  → main thread: buildChart(an, diff, opts)   js/chart.js   Stage B: game objects
                 BeatEdits.apply()     js/beatedits.js      user beat / bar-1 corrections → relabel
```

The sync engine (`js/clock.js`, SongClock) is untouched: chart times are song times.

## Phase 1 audit — what was wrong with the old generator (`buildChartLegacy`)

| Problem | Measured |
|---|---|
| Objects placed on beat-grid positions where nothing sounds | up to 167 per song (Normal) |
| Minimum-gap filter kept whichever came *first*, deleting strong beats after weak off-beats | 435 deletions in one song |
| No idea of bars: downbeats were not special; Easy placed 0 % of objects on downbeats (synthetic) | 0 / 0 |
| No confidence: a speech clip ("Me at the zoo") got a full chart | — |
| Step-2 octave rule doubled Closer (95 → 190 BPM) | fixed: "faster" only if ≤ 160 BPM |
| Holds swallowed drum hits that followed a sustained note | fixed: holds end before strong hits |

## Stage A — rhythm structure (`js/rhythm.js`)

**Events** (`detectEvents`): adaptive peak-picking on the SuperFlux onset curve (local mean ×
`RHY.EVENT_LOCAL`, global floor `RHY.EVENT_MIN`), deduplicated within 35 ms. For each event:
- `s` strength (normalised onset value);
- band energies kick / snare / hat (normalised to their p90) and class: the strongest band if it
  reaches 0.45, otherwise `tonal`;
- `t` refined to the attack: ±20 ms search on the 1 ms log-energy rise; `atk` = rise size;
- `sus` measured sustain (`noteSustain`, from step 3).

**Labels** (`labelRhythm`): each event is placed between its two neighbouring *local* beats (so
tempo changes are followed) and labelled `downbeat`, `beat`, `8th`, `16th`, `triplet` or `free`
(> `RHY.MATCH` = 40 ms from any grid point). A straight / triplet *feel* is decided per 8-beat
window so 8ths and triplets don't compete everywhere; `sync` marks strong off-beat events (s ≥ 0.6) whose
following beat is silent or much weaker (< 0.6 × s), i.e. accents that anticipate the beat.

**Meter and downbeats**: meter 3 vs 4 from the accent autocorrelation; downbeat phase by DP over
beats scoring kick + accent + chroma harmonic change on beat 1, snare on 2/4 (backbeat), kick on 3.
A user can fix bar 1 in the Inspector (`bmdown:<key>`), which overrides the phase.

**Bars**: `t0`, `t1`, `activity` (0–1: half event rate, half loudness, relative to the song),
`quiet` (activity < 0.2 or loudness < 0.12).

**Confidence** — `overall = 0.4·beatLift + 0.3·gridLift + 0.15·tempoConf + 0.15·downConf`:
- `beatLift`: beats that coincide with events, over chance;
- `gridLift`: events that land on the grid, over chance;
- `tempoConf`: margin of the best tempo over the next non-octave candidate;
- `downConf`: margin of the chosen downbeat phase.
`needsReview` when overall < 0.5 or beatLift < 0.35, with a human-readable `reason`. The game shows
a warning on the song panel; the Inspector shows the components.

## Stage B — game objects (`js/chart.js`)

1. **Candidates**: only detected events, at their attack time. The difficulty sets which levels
   are allowed (Easy: downbeat + beat; Normal: + 8th, + strong syncopated 16ths; Hard: + 16th,
   triplet, strong off-grid events).
2. **Priority** = strength × level weight × class weight × syncopation × bar position (beat 1 >
   beat 3 > 2/4; Easy leans on beat 1) × attack sharpness.
3. **Budgets** per bar: `perBar × (0.35 + 0.9·activity) × density`, capped by objects/second;
   quiet bars get at most one strong event.
4. **Selection** strongest-first, globally, with the minimum gap — the important event wins.
5. Holds (measured sustain; end before the next strong kick/snare downbeat and last at most 2 beats,
   so a hold covers at most one beat), slides (snare-type hits),
   doubles, repeats — same object types and fields as before, so the game is unchanged.

Per-song options (`chartopt:<key>`, set in the Inspector): density ×, maximum level, minimum gap.
`CHART_MODE = "legacy"` restores the old generator for comparison.

## Phase 5 — Beatmap Inspector (`tools/inspector.html`)

Shared timeline: waveform, spectrogram, onset events coloured by class (hollow = off-grid), beat
grid with downbeats, local tempo lane, objects coloured by rhythmic level, ground-truth lane.
Beats with no audible event are dashed — errors are shown, not hidden behind an offset. Zoom,
scrub (ruler), shift-drag section select with loop, metronome and object clicks while playing,
tap beats, drag/add/delete beats, global offset, "Set as bar 1" (D), live beatmap settings,
confidence panel. Save writes beat edits, offset, bar 1 and chart options used by the game.

## Validation (Phase 6)

Measured 2026-11-23 (all suites pass; details in WORK_LOG.md):
- synthetic charts: objects on a real sound ≥ 0.979 on every song and difficulty; Normal catches
  0.901 of main beats; Easy catches 0.770 of downbeats (old generator: 0 on most songs); hard-suite
  holds precision / recall 1.000;
- 25 real songs, lift over random placement (old → new): Easy 0.152 → 0.198 (better on 15, worse on
  4), Normal 0.166 → 0.176 (11 / 6), Hard 0.145 → 0.151 (7 / 6).

Tools:
- `BeatSuite.charts()` (synthetic songs with labelled truth: pop, rock, syncopated, shuffle,
  ballad, break, tempo change, fast): object precision on real sounds, timing, downbeat and beat
  coverage, label accuracy, downbeat accuracy, break density, legacy vs new.
- `tests/chart-audit.js --all-cached`: real songs, graded by an **independent** 3-band attack
  detector (not the game's onset curve): objects on strong attacks, lift over random placement,
  attack coverage, confidence flags.
- Beat accuracy, tempo sweep and hard suites (`tests/beat-accuracy.js`) for the beat layer.

## Known limitations
- Real-song downbeats: no ground truth; confidence is usually low. Drums-only backbeat songs are
  ambiguous by nature (kick on 1 and 3 looks the same as 3 and 1). Fix in the Inspector with D.
- Tempo octave remains a judgement call at the extremes: a sparse ballad can read at double
  tempo, a 174 BPM drum'n'bass track at half. The chart still follows real events in both cases,
  only the level labels shift.
- On real songs Normal / Hard only modestly beat the old generator on the proxy metric; the proxy
  rewards any attack, while the new generator's gains are in *which* attacks (downbeats, strong
  hits). Hand-annotated real songs (`tests/truth/`) are still the main gap.
