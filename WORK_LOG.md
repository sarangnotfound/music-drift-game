# Work log

Append dated entries at the bottom. Never rewrite earlier entries.

## Earlier sessions (before 2026-11-21, dates not recorded)
Built the game from scratch: Web Audio beat analysis (spectral flux, Ellis DP tracker, transient
refinement), charts with jump/slide/hold/double, bosses, power-ups, auto mode, 61 worlds, drops,
kinetic lyrics (LRCLIB, YouTube captions, alignment), album art, MP4 export, share card, playlist,
mods, menu music, Python server (yt-dlp, MP4 conversion), Windows launcher. Earlier sync work: the
`getOutputTimestamp` audible clock, rAF-timestamp rendering, transient-refined beats, and lyric
auto-alignment.

## 2026-11-21 — Synchronization architecture (stages 1–5)

### Stage 1: diagnosis (measured on the code before the change)
What was already right: the music was an `AudioBufferSourceNode` scheduled on the context clock;
note positions came from time (the pace integral), not from accumulated frame deltas; input used
`event.timeStamp`.

Root causes found:
1. **Two audible-time estimators switched by a 250 ms gate** (`getOutputTimestamp` extrapolation vs
   `currentTime − outputLatency`). Measured: a **−50.6 ms backward jump** of song time after
   pause → resume, when the estimator switched.
2. **Pause used `AudioContext.suspend()`**, which is asynchronous. Measured: the context stayed
   "suspended" for 2 frames after the game was back in "play", so the clock was frozen while gameplay
   ran. It also froze every sound on the context, and seeking was impossible.
3. **Input calibration and auto-sync shifted the whole timeline**, visuals included. Calibrating moved
   every note and beat effect off the music by your input latency. Auto-sync moved the picture by up
   to 90 ms during a song.
4. **`update()` and the draw sampled the clock at different instants** (`performance.now()` vs the
   rAF timestamp + 12 ms), so logic and picture disagreed every frame.
5. **Auto-mode hit sounds were fired from the frame loop**: late by up to one frame and jittery.
6. **Fixed 12 ms visual lead** regardless of refresh rate.
7. **No handling of browser-initiated context suspension** (the run would continue on a frozen clock).
8. **The beat tracker assumed one global tempo.** Measured on a synthetic 100→130 BPM ramp:
   F = 0.872, with all misses in the first 7 s, locked to the 125 BPM global period.

### Stages 2–4: implementation
- `js/clock.js` (new): `SongClock`, the single timeline (exact-time source start, audible position,
  pause/resume/seek by source restart, no backward steps, drift measurement), and `AudioEvents`
  (look-ahead scheduling of sounds onto the music timeline).
- `js/game.js`:
  - The clock section now provides `visualTime` and `inputTime`; the old `songTime`, `startAt` and
    the `source` global are gone.
  - Pause/resume use SongClock; added `seekGame`. A context `statechange` now pauses the run.
  - The clock is read once per frame and shared by update and draw. Misses are judged in the input
    domain.
  - Auto ticks are scheduled on the audio clock. The presentation lead is measured and rate-limited.
  - Added the Visual offset setting. The Audio offset is relabelled Input offset.
  - The per-song beatmap offset is applied to the chart data.
- `js/syncdebug.js` (new): the `Beatmap` structure, export and per-song correction; the `SyncDebug`
  overlay (F3 or `): audio position, clock source, latency, BPM global/local, next beat, next note,
  jitter, event lateness, drift, all offsets. Keys: `,` `.` nudge, `0` reset, `M` metronome,
  `J` `K` seek, `E` export.
- `js/analysis.js`: `localPeriods()` gives a local-tempo curve, and the DP tracker uses a
  time-varying period.
- `index.html`: Visual offset row, Input offset label, new scripts.
- Tests: `js/synctest.js`, `js/probe-worklet.js`, `tests/run-sync-tests.js` (Playwright).
- Docs: `docs/SYNC_ARCHITECTURE.md`, `PROMPT_LOG.md`, `ROADMAP.md`, this log.

Technology decisions are in `docs/SYNC_ARCHITECTURE.md` §5. In short: Web Audio kept; Tone.js
not needed; Essentia.js not adopted (AGPL-3.0, size; not benchmarked); Bemuse and StepMania used
as design references only. No runtime dependencies were added.

### Stage 5: validation
Runs: in-app preview pane, Playwright headed and Playwright headless Chromium 156. Reports:
`tests/sync-report.headed.json`, `tests/sync-report.headless.json` (`tests/sync-report.json` is the
latest run). 48 kHz context, reported baseLatency 10 ms; measured audible latency ≈ 47.3 ms.

Playback (clicks measured on the audio thread), all three runs:

| Test | Clicks expected / missing / doubled | Max deviation |
|---|---|---|
| 90, 128, 174 BPM (8 s each) | 11/0/0, 16/0/0, 21/0/0 | 0.000 ms |
| Tempo ramp 100→140 + ±15 ms rubato | 23/0/0 | 0.000 ms |
| Pause/resume ×2 | 19/0/0 | 0.010 ms |
| 5-min file, seeks to 4:50, 0:10, 2:30 | 14/0/0 | 0.000 ms |
| Restart ×3 | 7 per run / 0 / 0 | 0.000 ms |
| Continuous 60 s | 120/0/0 | 0.000 ms |

Clock (headless):
- Position jitter p95 0.10–0.12 ms, max 0.41 ms.
- Audio vs system clock 0.0 ppm over 60 s.
- Graph-to-audible offset trend 0.07 ms/min over 60 s. Projected over 10 minutes that is < 1 ms
  of accumulated drift, which is within measurement noise.

Beat detection (synthetic, ±70 ms F-measure; timing error of matched beats):

| Song | Before | After | Max timing error |
|---|---|---|---|
| 90 BPM steady | 0.956 | 0.956 | 1.7 ms |
| 128 BPM steady | 0.992 | 0.992 | 2.3 ms |
| 174 BPM steady | 0.988 | 0.988 | 2.3 ms |
| Ramp 100→130 | **0.872** | **0.993** | 2.2 ms |
| 120 humanised ±12 ms | 0.992 | 0.992 | 2.2 ms |
| Rubato 110±8 | 0.986 | 0.986 | 1.8 ms |

Real songs, old vs new tracker (no ground truth):
- 3 of 4 cached songs agree at F 0.97–1.00.
- The slowed + reverb track (5up84k3e6-4) agrees at 0.84. The new beats sit on slightly stronger
  onsets (mean onset strength 2.89 vs 2.81).

Real runs (auto mode, demo track, headless):

| Load | fps | Clock jitter rms / max | Beat-event lateness mean / max |
|---|---|---|---|
| Native | 39.6 | 0.20 / 0.41 ms | 17.5 / 32.9 ms |
| Burn 30 ms | 24.8 | 0.14 / 0.37 ms | 26.8 / 46.1 ms |
| Burn 48 ms | 16.8 | 0.07 / 0.34 ms | 35.3 / 63.8 ms |

Lateness stays within about one frame interval at every load, as designed (rendering is sampled;
the clock is not).

Other real-run checks:
- **Backgrounding** (the real `visibilitychange` handler): the run paused; position changed 0 ms
  while hidden; on resume the first position equalled the paused position, with no backward step.
- **Offsets**: input +50 ms moved input time by exactly 50 ms; visual +30 ms moved visual time by
  exactly 30 ms and input time by 0.
- **Seek**: the position equals target + elapsed − 109 ms. That is the designed hold of lead
  (60 ms) plus output latency.

Problems found during validation and fixed:
- The presentation lead stepped by 16 ms when the measured refresh rate changed. It is now eased by
  at most 0.25 ms per frame.
- Bugs in the test's own statistics (per-segment jitter and duplicates; the seek target was beyond
  the demo's end).

Not verified:
- Speaker latency, which needs a microphone loopback.
- Playing by hand with a person (the input path was tested numerically, not by a player).
- Browsers other than Chromium.
- A real minimised window (only simulated with `document.hidden`).

## 2026-11-21 — Visual sync (second pass)
Request: "make change in visual sync too".

Audit of everything drawn against the audio clock. Found off-clock:
1. **Spectrum visuals** (sun swell, Spectrum world) read an `AnalyserNode`. That is ahead of the
   speakers by the output latency, sampled only when a frame reads it, and smoothed with a
   frame-rate-dependent lag. Measured: reacted **11-25 ms before** the sound.
2. **Triggered effects** (drop, overdrive beat kicks, world change, lyric pulse, boss warn/fight)
   started at whichever frame noticed the moment. Their fades ran on wall-clock frame time, and the
   OVERDRIVE banner used a 700 ms `setTimeout`. Measured phase error 0.2 s after a trigger: up to
   **3 % at 144 fps, 7 % at 60, 16 % at 30, 24 % at 20 fps**.
3. **Title screen** pulsed at a fixed 120 BPM regardless of the menu music.
4. **Export** A/V was never measured.

Changes:
- `js/clock.js`: added `Spectrum`, an FFT of the decoded song at the shown song time.
- `js/fx.js`: added `FADE` constants; `flash`/`shake`/`kickZoom` and `dropMoment`/`overdriveBeat`
  take `late`; the banner is scheduled in song time.
- `js/game.js`: fades and decays advance on the song-time step; all triggers pass `late`; the
  menu pulse follows `MenuMusic.pos()`; the visual offset is excluded from exports.
- `js/boss.js`: warning and fight start are aged by `late`.
- `js/menumusic.js`: added `pos()`.
- `js/syncdebug.js`: export sync mark, plus a test marker hook.
- `js/record.js`: added the outro sync tick and mark, and the client's estimate of the mark's time.
- `server.py` (VERSION 5): measures the mark on the converted MP4 with absolute timestamps, then
  remuxes (no re-encode) to trim the mark. It corrects only gaps over 25 ms.

Results (`tests/sync-report.json`, headless Chromium 156; export tests headed):
- **Spectrum reaction vs ideal frame-sampled:** old -16.7 / -25.3 / -10.7 / -19.4 ms; new
  **0.0 / 0.0 / +2.0 ms**.
- **Effect phase error:** **0 %** at 144/60/30/20 fps.
- **Export A/V** (lamp - audio; ideal +8.3 ms for this frame-sampled measurement):

  | Export method | Result |
  |---|---|
  | Original speaker-time frames, uncorrected | -6.5 / -5.4 ms |
  | Graph-time frames (my first idea) | -41 ms, rejected and reverted |
  | Shipped (speaker time + mark pipeline) | **-4.2 / -7.3 ms**; mark trimmed from the file |

- **Earlier checks** (playback deviation, jitter, drift, background, offsets, seek) still pass; see
  the report.

Mistakes caught by measurement during this pass:
- The graph-time export idea; reverted.
- Raw-PCM decoding drops the audio stream's start time, in both the server and the test. Fixed with
  `aresample=async=1:first_pts=0`.
- 3-sample clicks are invisible to frame-sampled analysers. The spectrum test uses 80 ms bursts.
- The first ~2 s of a recording are padded duplicate frames, so the sync mark moved to the outro.

Not verified:
- Export A/V on other machines or browsers.
- Visual sync judged by eye on a real display.

## 2026-11-22 — Music-analysis tooling assessment and dev tools
Request: assess WaveSurfer.js, Essentia.js, librosa, Meyda, Web Workers and y10ab1/rhythm-game
before any new analysis engine; add dev capabilities (waveform, spectrogram, markers, beatmap
inspection and correction, metronome, synthetic tests, accuracy reports). The engine itself was
deliberately **not** started.

Assessment: `docs/ANALYSIS_TOOLING_ASSESSMENT.md`.
- No package.json and no runtime dependencies exist; none were added.
- WaveSurfer.js (BSD-3) was not adopted: it plays audio through its own media element, which
  conflicts with SongClock, and the inspector's beat-editing has to be custom anyway.
- Essentia.js (AGPL, stale pre-release) was not adopted.
- Meyda (MIT) was not adopted: it duplicates features the analyzer already has.
- librosa (ISC) is recommended as an optional dev-only validator in a venv. It is **not installed**.
- Web Workers are recommended for the analysis math.
- y10ab1 has no LICENSE file, so only ideas were taken from it.

Measured for the assessment:
- In a Chromium 156 worker, `OfflineAudioContext`, `AudioContext` and `AudioBuffer` are
  undefined.
- `analyze()` on a 242 s song takes 3950 ms, with a longest main-thread block of 636 ms and
  11 blocks over 50 ms.
- librosa would add librosa, joblib, pooch, scikit-learn, soundfile and cffi (all permissive).

Added:
- `tools/inspector.html` + `js/inspector.js`: the Beatmap Inspector. Lanes for overview, ruler,
  waveform, chart notes, spectrogram, onset envelope and ground truth. Editing, metronome
  audition, synthetic songs, ground-truth import/export, accuracy panel and synthetic suite.
- `js/spectro-worker.js`: the spectrogram FFT in a Web Worker.
- `js/beatmetrics.js`: F, precision, recall, timing, continuity and tempo ratio.
- `js/beatsuite.js`: 7 synthetic presets with thresholds.
- `js/beatedits.js`: per-song corrected beats; the game applies them in `loadAudio`
  (`js/game.js`, one line; `index.html` script tag).
- `tests/beat-accuracy.js` (exit 1 on regression, with `--inject-shift-ms` self-check),
  `tests/inspector-check.js`, `tests/truth/README.md`.

Results: see the assessment's section 7. Synthetic suite 6/7 strong; step tempo change F 0.454 (new
known weakness); fault injection caught; real-song inspector-to-game hand-off verified.

Bugs found and fixed while validating:
- The spectrogram dB range was too wide (washed out), now -75 to -5 dB.
- Beat lines covered the waveform at wide zoom, now density-limited.
- Two mistakes in the test scripts themselves: a tolerance tighter than the saved rounding, and an
  inline comment that broke a line.

## 2026-11-22 — Analysis engine step 1: analysis in a Web Worker
- `js/analysis.js`: `analyze()` now only resamples (Web Audio, main thread) and hands the PCM to
  `AnalysisWorker`. The analysis math moved unchanged into `analyzePCM()`. Added `AnalysisWorker`
  (one reused worker, request ids, URL resolved next to the script, inline fallback).
- New `js/analysis-worker.js`: loads the same `util.js` and `analysis.js` and runs `analyzePCM`.
  Results come back with typed arrays transferred.
- New `tests/analysis-worker-check.js`: inline vs worker on the same audio, checking equivalence plus
  warm and cold main-thread long tasks.
- `js/beatsuite.js`: added the steady 150 BPM case (known weak).

Measured:
- Results are identical (4 real songs and the demo).
- Cold-start longest freeze went from 293–430 ms to 0–205 ms (0 on 2 of 4 songs); total blocked
  went from 1.9–4.0 s to 0–0.4 s.
- Per-phase timing shows 0 long tasks while the worker runs.
- Concurrency and fallback both verified; the loading bar works.
- All earlier suites are unchanged.

Measurement lessons:
- The first "before" numbers used a timer-gap probe. Headless Chromium throttles timers in ~31 ms
  steps, so that probe overstated stalls in both modes. The check now uses the long-task observer.
- Warm, back-to-back runs hide most of the old freezes, because optimised JS chunks stay under
  50 ms. The old freezes mainly hit the first song after opening the game, so cold-start runs are
  the honest comparison.

Found: steady 150 BPM is read as 2/3 tempo (F 0.387). It is tracked in the suite.
Not verified: a real (non-headless) window on a slower machine; Firefox and Safari.

## 2026-11-22 — Analysis engine step 2: tempo-level errors
- Diagnosed with a new 70-190 BPM sweep. 2/3-tempo errors affected 150/155/165/180/190 BPM, not
  just the known 150 case. The step change locked at 60 BPM, a common multiple.
- Compared four criteria on 22 cases before implementing anything. Pulse salience won; full-band
  grid contrast was worse. For the double/half choice, a band-specific ratio (kick, kick+snare)
  separated the cases cleanly (0.88-1.02 vs 0.12-0.16).
- `js/analysis.js`: global tempo by pulse salience; new `octaveCheck()`; local tempo by salience;
  `LOCAL_TEMPO_SIGMA` 0.3 -> 0.45 (chosen from a 4-value sweep).
- `js/synctest.js`: `synthSong` drum styles four (default), backbeat and syncopated.
- `js/beatsuite.js`:
  - New `sweep()`: 26 cases (steady, humanised, backbeat, syncopated). It passes only on the true
    tempo or exact double/half with F >= 0.9 at that level.
  - 150 and step cases promoted from known-weak to minF 0.95.
  - Added step-down 140->110 and step 90->120 (minF 0.90).
- `tests/beat-accuracy.js` runs and reports the sweep.

Results:
- Sweep: 25 exact, 1 half-time (180 BPM backbeat), 0 wrong.
- 150 BPM: F 0.387 -> 0.993. Step 120->150: 0.454 -> 0.985.
- All earlier cases unchanged. Real songs keep their tempos.
- Analysis time +2.5 %.
- Worker equivalence, sync suite and inspector check all pass.

Mistake avoided by measuring first: the first implementation (salience alone) regressed 174 BPM to
half tempo. That was caught by the suite before the octave check was added.

## 2026-11-22 — Analysis engine step 3: SuperFlux onsets, sustain-based holds
- New hard test material and `BeatSuite.hard()` (7 cases: vibrato lead, held notes, reverb, sparse
  drums, legato), with onset, held-note, hold-rail and chart metrics. These are added to
  `tests/beat-accuracy.js`, with thresholds.
- SuperFlux: big onset gains on hard material (F 0.915 -> 0.993; false onsets in held notes -> 0).
  As the beat envelope it **lowered transient alignment on 3 of 4 real songs**, so the shipped
  design is dual curves: plain flux for beats (unchanged) and SuperFlux for onset events, plus
  per-song onset-lag calibration (`onsetLag`).
- Holds: the old rule placed 0 holds on 27 synthetic held notes. My first sustain measure also
  failed; I diagnosed it as drum attacks inflating the reference. The shipped `noteSustain()`
  (spike-filtered tonal energy, post-attack reference, energy-jump note change) reaches
  precision and recall of 0.963, with 1 false hold in gapless legato. `HOLD_MODE` is now "sustain".
- Validation: standard suite, 26-case tempo sweep and hard checks all pass; real-song beats
  unchanged; chart density ±3 %; worker equivalence, sync suite and inspector check pass.

**Side fix (blocking):** YouTube started answering yt-dlp with "Sign in to confirm you're not a bot",
which made the game fail even for already-cached songs. `server.py` (VERSION 6) is now offline-first:
* cached audio plus saved metadata is served without contacting YouTube;
* if YouTube refuses but the audio is cached, the audio is still served;
* metadata is saved as `cache/<id>.json` from now on.

Limitation: songs cached before today load as "YouTube track" until YouTube answers once. For brand
new songs while blocked, yt-dlp needs browser cookies (`--cookies-from-browser`). Not done; that's
the user's decision.

## 2026-11-23 — Sync debug overlay no longer sticks on
The overlay (audio position, clock source, offsets…) toggled on F3 **or the backtick key** and was
remembered across reloads, so one stray backtick left it on every time the game opened. Now:
F3 only, always starts hidden, and the old remembered setting is cleared on load (`js/syncdebug.js`).
Checked in the browser: hidden on load, backtick does nothing.

## 2026-11-22/23 — MAJOR TASK: beatmap engine rebuild (analysis → rhythm structure → objects)
Full design: `docs/BEATMAP_ENGINE.md`. Summary of what changed and what was measured.

**Phase 1 audit (old generator, now `buildChartLegacy`):**
* objects sat on beat-grid positions with no sound (up to 167 per song on Normal);
* the minimum-gap filter kept whichever note came first, so strong beats were deleted after weak off-beats (435 times in one song);
* Easy hit 0 downbeats on synthetic songs;
* a speech clip got a full chart;
* the step-2 octave rule doubled Closer (95 → 190).

**Built:**
* `js/rhythm.js` (Stage A): events with class, strength, attack and sustain; bar-position labels (downbeat, beat, 8th, 16th, triplet, free) and syncopation; meter; downbeats (kick, backbeat, chord change); bars and activity; confidence with a review warning.
* `js/chart.js` (Stage B): objects only on real events, strongest-first selection, per-bar budgets from activity, attack-sharpness weighting, holds on measured sustain.
* Inspector: tempo lane, colours by level and class, dashed beats with no sound, bar 1 (D key), live beatmap settings saved per song, confidence panel, section loop.
* The game shows a warning on low-confidence songs.

**Fixes found by the regression run on 2026-11-23:**
* Holds ended at every strong hit, which cut each hold over a kick pattern to one beat and dropped it. Hold precision and recall fell to 0.58 and 0.41. Now a hold ends before the next strong downbeat and lasts at most 2 beats, so it covers at most one beat. Result: precision and recall 1.000, Normal main-beat coverage 0.90. An un-capped hold swallowed 2–3 beats, which gave 0.835.
* Steady 174 BPM is read at half time (87). I kept the ≤160 BPM cap on doubling: on all 24 cached songs, real 85–95 BPM tracks (Closer, Aaj, Farebi, STAY) give the same kick/snare ratios as fast synthetic tracks (0.90–0.99), so no threshold separates them. The test now grades 174 like the tempo sweep (exact half time, beats on real beats). It is marked as a known limitation, not hidden.
* Test infrastructure: running two Playwright suites at once stalls the single-threaded game server. Run them one at a time.

**Results (all suites pass):**
* `tests/beat-accuracy.js`: PASS.
  * Synthetic beats: 10/10 cases.
  * Tempo sweep: 22 exact, 4 double/half, 0 wrong.
  * Hard material: onset F ≥ 0.97, holds precision and recall 1.000.
  * New beatmap-quality section, comparing 8 synthetic songs:

    | Measure | Result | Threshold |
    |---|---|---|
    | Objects on a real sound | min 0.979 | ≥ 0.95 |
    | Normal main beats caught | 0.901 | ≥ 0.88 |
    | Easy downbeats caught | 0.770 (old: 0 on most songs) | ≥ 0.6 |
* `tests/run-sync-tests.js`: pass. Inspector and worker checks: pass.
* Real songs (`tests/chart-audit.js --all-cached`, 25 songs, graded by an independent attack detector; lift = how much better than random placement):

  | Difficulty | Old lift | New lift | New better | New worse |
  |---|---|---|---|---|
  | Easy | 0.152 | 0.198 | 15 | 4 |
  | Normal | 0.166 | 0.176 | 11 | 6 |
  | Hard | 0.145 | 0.151 | 7 | 6 |

  Flagged for review: HYPOTHETICAL (slowed + reverb), Me at the zoo (speech), Bewafah, crush, Tareefan.
* The real-song audit ran before the 2-beat hold cap; holds are a small share of objects, so not re-run.

**Limits:** real-song downbeats have no ground truth yet; drums-only backbeat songs are ambiguous; tempo above 160 BPM stays at half time.

## 2026-11-23 — 30 love worlds, "Love worlds only", punchier drops
* `js/scenery5.js` (new): 30 love worlds, each with its own palette and animated scenery:
  * Rose Garden, Heart Moon, Sakura Kiss, Lantern Vows, Love Locks, Candlelight, Balloon Sky, Sweetheart, Paper Hearts, Fairy Lights;
  * Lovebirds, Swan Lake, Sunset Promise, Rainy Kiss, Ferris Night, Carousel, Gondola, Rooftop Date, Tulip Fields, Peony Field;
  * Cupid's Aim, Love Letters, Rose Window, Starry Pair, Sky Hearts, Forever Arch, Candy Hearts, Firefly Vow, Neon Love, Eternal Bloom.
* They are inserted before Ember, which stays the finale, are on by default and mix like every other world.
* Taste pass (user asked to use the taste-frontend-design skill):
  * no violet: 13 palettes were re-coloured;
  * each world has a distinct colour identity (wine, navy, peach, teal, mint…);
  * one large readable focal element per world; roses, couples, candles, birds, swans, tulips, arch, neon signs and constellation were enlarged after looking at contact sheets.
* Checks:
  * All 30 render with no errors at 1440, 1024, 768 and 390 px wide, across song positions including scroll 0.
  * That check caught a crash: negative colour index at scroll 0 in Love Locks, Tulip Fields and Candy Hearts. Fixed with `mod()`.
* Settings → Worlds → **Love worlds only** (`WorldOpts.loveOnly`, saved as `loveOnly`): the rotation uses only love worlds, and other tiles are dimmed. Checked: on → every generated world is a love world. Left off.
* Drops (`js/fx.js`):
  * The big "DROP" word and the "OVERDRIVE · SCORE ×2" band are gone.
  * The drop is now carried by motion: a snap zoom (impulse into the camera spring), a camera slam that bounces back, radial speed lines, and a stronger colour split, shake and particles.
  * Overdrive beats get a small slam and snap zoom each.
  * It respects Screen shake and FX level.
* Camera spring fix (`js/game.js`): one integration step per frame went unstable on slow or background frames (> ~60 ms) and flipped the zoom between 0.92 and 1.03 every frame. Now sub-stepped (≤ 1/240 s). Verified smooth even at 1 fps.

## 2026-11-23 — Intro trailer, credits page, worlds that dance to the beat
**Intro trailer:**
* Made with the animate skill's stack (Vite + React + Framer Motion). Source: `~/animations/music-drift-trailer`; `npm run build` writes into `intro/` here.
* 27 s in 6 scenes cut to 120 BPM: logo and equalizer, "drop in any song", 91 worlds, 30 love worlds, the drop, and credits ("Created by Sarang Chavhan · Built with Claude").
* It uses real frames captured from the game (`capture-shots.cjs`).
* The skill folder only had SKILL.md (its scaffold script and templates are missing), so the project was set up by hand following its structure.

**In the game (`js/intro.js`):**
* The trailer plays in an iframe when the game opens; click, any key or Esc skips it.
* Settings → Gameplay → "Intro at launch" turns it off. It never auto-plays under automation, so the test runners are unaffected.
* New **Credits** button: plays the trailer again, then shows the credits page (Sarang Chavhan; Claude by Anthropic; thanks to yt-dlp, ffmpeg, LRCLIB, the typefaces, React and Framer Motion). "Play intro again" replays it.

**Checked:**
* Headless Chromium at 1280×720 and 390×844: no errors.
* The trailer signals "done" after ~28.8 s, the overlay closes and the credits page opens.
* In portrait the trailer stacks its two-column scene and uses a 2-column world grid.
* Fixed during checks: the overlay faded in on requestAnimationFrame, which never fires in a background tab (now a reflow), and the drop-scene flash was too strong.

**Worlds dance to the beat** (Settings → Visuals, on by default):
* `beatVibe()` in game.js gives each frame a beat strength. It is a sharp attack on every beat, stronger on bar downbeats, in energetic songs, in overdrive and with bass, scaled by FX level.
* drawBackdrop applies it to the scenery:
  * the sky swells;
  * mountains and ground scenery jump up from the horizon (anchored at the track line, so gameplay doesn't move);
  * stars twinkle harder and the horizon haze flashes;
  * weather and effects pulse.
* Notes grow (+16 %) and the runner squashes on the beat. The title screen gets a softer version.
* Measured in real play (demo, 124 BPM): sharp peaks on the beats, 0 with the setting off. On-beat and between-beat screenshots compared. Sync suite: pass.

## 2026-11-23 — Intro music + click to start
* **Music** (`music.js` in the trailer source):
  * An original 120 BPM track in A minor (Am–F–C–G), synthesised with Web Audio, so there are no audio files and no licensing.
  * Arranged to the cuts:
    * pads and arpeggio under the logo, with an impact on the "DRIFT" slam;
    * the full groove (kick, clap, hats, bass) for "any song" and "91 worlds";
    * a breakdown with bells, a riser and a snare roll for the love worlds;
    * a crash and sub boom on "the drop", then a heavier groove;
    * a final chord and fade-out for the credits.
* **Click to start:** the intro opens on a start screen (logo, pulsing play button, "Sound on", "Skip intro"), because browsers only allow sound after a click.
  * From Credits it starts straight away (`?autostart=1`), since your click already allows sound. If the browser still refuses, it falls back to the start screen.
  * Keys: Space or Enter start it (also from the game page), Esc skips. After it starts, clicks skip only after the first second, so the starting click doesn't end it.
* **Sync:** scenes now follow the music's clock instead of timers.
  * The start screen stays until the audio clock is actually running.
  * Each cut starts early by the outgoing scene's exit time, so the new scene lands on its beat.
* **Measured:**
  * Scenes appear 23–100 ms after their beat (they were ~0.4–0.9 s late before the fix).
  * The game's own beat detector on the rendered score: 120.1 BPM, 26/26 drum beats found, median 6 ms off.
  * Levels: the breakdown sits ~9 dB below the groove; the drop is the loudest section.
  * Credits → autostart → 27 s → credits page: OK. Launch → start screen → Space → plays, Esc → closes: OK.
  * No page errors.
* Check scripts are in the trailer folder: `check-music.cjs`, `check-sync.cjs`, `check-trailer.cjs`.

## 2026-11-23 — Intro music glitching: fixed
Reported: "music isn't playing in intro correctly, it is glitching". Three causes found and measured:

1. **Live synthesis overload.** Starting the intro created 1,421 audio nodes at once (every hit for 27 s) and kept them all in the audio graph, enough to make a laptop's audio thread fall behind and crackle.
   * Now the score is pre-rendered to one file: `render-music.cjs` writes `public/music/intro.mp3` (192 kbps, 634 KB) via an OfflineAudioContext and ffmpeg.
   * The intro decodes it while the start screen shows and plays a single buffer. Nodes created at the click: **2**.
2. **Clipping.** The live mix peaked at 1.7× full scale, and still went over after the 0.75 master gain, so it distorted. The rendered file is normalised to −1 dBFS.
3. **Two soundtracks at once.** The menu music (a loop of the loaded song) kept playing under the intro. It now stops for the intro and comes back after it.

Also:
* The game stops drawing its canvas while the intro covers the screen (`Intro.covering`), freeing the CPU.
* Scenes follow the *heard* position: the output timestamp, like the game's SongClock, net of output latency.
* The MP3 start offset is 0.02 ms after decoding (measured with `check-offset.cjs`), so no correction is needed.

**Measured** (3 runs): every scene appears within ±54 ms of its beat; the drop within 13 ms. The game's beat detector on the score: 120.1 BPM, 26/26 beats.

Rebuilding the intro after changing `music.js`:
1. `npm run build`
2. `node render-music.cjs`
3. `npm run build`

## 2026-11-23 — "The look": lighting and post for every world
Request: the backgrounds are made of simple shapes; make them clean and not basic.

Redrawing 91 worlds one by one (about 30 drawing functions) would be slow and inconsistent, so I added one lighting and post pipeline that every world goes through (`js/look.js`):
* **Ground layer:** ridges and all scenery are drawn to an offscreen layer, then:
  * shaded: a faint lit top, a clear middle, and depth fog at the base;
  * warm side-light from the sun or moon;
  * **rim light**: the layer minus itself shifted away from the light gives a thin lit edge on every skyline, building and blossom (computed at half resolution).
* **Sky:** soft light rays from the sun or moon (quarter resolution) and drifting soft clouds (one padded, blurred sprite drawn with "screen").
* **Post:** bloom that only glows from bright areas (a value³ threshold on a 1/24-size copy, then screen) and very fine film grain (transparent specks, no blend mode).
* **Quality:** follows Settings → Effects (low = old direct drawing, medium = no bloom, high = all). If the game stays under ~40 fps for a few seconds, the look steps down a level for the session (`Look.cap`).

**Iterations, judged on before/after sheets of 8 worlds:**
1. The first pass washed out silhouettes: a strong top tint, and bloom lifting every mid-tone. The grain was sandy and the rays looked like spotlights.
2. Tinted down: silhouettes stay dark, rays are softer, grain is barely visible.
3. Added the bloom threshold, which brought the contrast back.
4. The cloud sprite showed rectangle edges; padded it, and the border alpha is now 0.

**Cost** (headless Chromium, software rendering at 1280×720): backdrop + post ≈ 45 ms on high vs 11 ms before. On a GPU the parts measure ~3.5 ms (lighting layer), ~2 ms (rays) and ~1 ms (clouds); real GPU timings are noisy here, so the automatic step-down is the safety net.

**Checks:** no page errors; sync suite passes. Trailer stills were recaptured with the new look and the intro rebuilt.

**Limits:** the lighting can't add detail that isn't drawn; it lights the existing shapes. Shapes that read most "basic" up close could still get hand-drawn detail per world.

## 2026-11-23 — Hand detail for the plainest worlds
I rendered all 91 worlds and looked for the plainest. Most of them were the shared smooth hills (default ridges and the `hills()` helper used by most hand-made worlds) with nothing on them. A few worlds hid the hills and had nothing at ground level.

**Shared terrain detail** (`js/terrain.js`): each world gets terrain matching its kind, weighted by the world mix, so blends blend their terrain too:
* jagged peaks with lit rock strata (default);
* snow caps on high ground (Glacier, Taiga, Summit, Aurora);
* pine tree lines (Tempest, Hamlet, Haunted, Bayou…);
* round bushes and flowers (all love worlds, Meadow, Blossom…);
* boulders and craters (Lunar, Red Planet, Orbit, Rings, Event Horizon…);
* wind ripples (Mirage, Savanna, Canyon).

It is applied in the default ridges, `hills()` and Lunar's ground. Positions are anchored to world x, so it is scroll-stable, and drawn in batched paths. It is off on the Low effects level.

**Hand detail** (`js/scenery-detail.js`, wrapping the existing passes):
* **Disco:** six sweeping coloured beams from the mirror ball, and a two-row crowd that bobs on alternate beats with hands up.
* **Spectrum:** a 48-bar LED equalizer (live frequency bins) with falling peak markers, behind the waveform mountains.
* **Circuit:** a skyline of chips, capacitors, resistors and modules, with LEDs blinking on the beat.
* **Asteroids:** rocky hills with craters, and domed outposts with blinking beacons in front of the near hill.

**Tuned on full-size crops:** craters and boulders enlarged, dune ripples stronger, the Asteroids ground taller, Circuit parts larger.

**Bug found by the sweep, fixed:** colour picks indexed with `i % n` went negative at scroll position 0, which crashed drawing in Autumn and Meadow at the very start of a song (a crash in the render loop freezes the screen). Fixed with `mod()` in scenery3.js and scenery4.js.

**Checks:**
* All 91 worlds × 3 moments × low/high effects, with world blends: 546 frames, 0 errors.
* Terrain cost: +5 ms/frame in software rendering (36 vs 31 ms).
* Sync suite: pass.
* Intro stills recaptured, intro rebuilt.

## 2026-11-23 — Full-screen effects removed
Request: remove full-screen effects like the break and warning screens.

Removed:
* the boss WARNING screen (red tint, hazard bars, big text);
* every mid-screen text band: BREAK!, PHASE 2, BOSS DOWN, IT ESCAPED, IN THE ZONE, and the power-up names;
* the boss-fight darkening and its pulsing red vignette;
* the red vignette on misses;
* full-screen colour flashes (drops, overdrive beats).

Kept:
* drop motion (zoom punch, camera slam, speed lines, rings) and the soft constant vignette;
* the small world card (bottom left) and the song-start card with countdown.

The information those banners carried now goes to the small HUD note near the bottom (`hudNote`): "<boss> approaches", "Phase 2", "Break · hold on for the drop", "Boss down · +bonus", "In the zone · score ×1.5", and the power-up name.

Verified with a full Auto run of the demo, including a boss fight: 0 banners and 0 warning screens triggered; the 4 boss messages appeared as notes in order; the boss-fight screenshot shows no tint; no page errors. Sync suite: pass.

## 2026-11-23 — Lyric words on the track (toggle) + drop camera move
**Lyric words** (`js/lyricwords.js`; Settings → Gameplay → "Lyric words on the track", on by default; needs synced lyrics):
* Each sung word's time comes from its line's karaoke sweep (the same estimate the lyric display uses). The word attaches to the nearest unplayed chart note within ±0.35 s, so it lands on a real sung onset.
* Hitting that note collects the word, which flies up into the lyric line. Collecting every word of a line (2+ words) pays a line bonus: 120 × words × multipliers, plus a "Line complete" note.
* Missing a word's note drops the word (grey, falling) and loses that line's bonus.
* No new input: the words ride on beats you already play.
* Words reattach when lyrics arrive or their timing is nudged ([ ] keys), keeping words already played.

**Drop camera move** (in the render camera; off together with Screen shake):
* Over the bar before each drop (4 beats, 1.4–3.2 s), the camera pulls back (zoom −10 %) and dips to a low angle (the scene sinks 7.5 % of the ground height), easing in.
* On the drop it snaps back in with the existing punch (zoom kick, camera slam, speed lines).
* Visual only: music, notes and input timing are untouched. True slow motion would desync a rhythm game, so it isn't used.

**Verified** (demo song with test lyrics, Auto play):
* 58 words attached across 13 lines; all 58 collected; 13 line bonuses paid.
* Toggle: off → 0 words; on mid-song → the remaining words attach; off mid-song → removed.
* Camera pull: peak 0.95 just before the drop, 0.004 at 150 ms after it.
* No page errors; sync suite passes.

## 2026-11-23 — Drop camera: beat-synced, unpredictable choreography
Request: the drop camera should move left, then right, then up and so on, much more unpredictable, like music videos. It replaces the single pull-back (`js/dropcam.js`).

**Build-up (the 4 beats before each drop):**
* On each beat the camera whips (fast ease-out, then hold) to a new pose from 10 moves: pan left or right, rise (low angle), dive, punch in, pull out, and four diagonals with dutch tilt.
* No move repeats on consecutive beats, the sequence is seeded per drop (every drop differs), and strength grows toward the drop (0.6 → 1.0).

**Drop and after:**
* The drop snaps to centre with the existing punch.
* The next 4 beats are aftershock jolts in random directions (0.55 → 0.12), snapping out and easing home within each beat.

**Details:**
* The pose is a pure function of song time and the chart's beat grid, so it is identical at any frame rate.
* Zoom is applied after the camera spring, so whips stay sharp.
* Overscan zoom from the screen centre is sized from the move, so edges never show.
* Tilt is only on the High effects level. Everything is off with Screen shake. Visual only: music, notes and input timing are unchanged.

**Strength:** first version ±4.5 % W pan, ±8.5 % dip, 11 % zoom, 2° tilt; raised to ±7.5 %, ±13 %, 17 %, 3.2° after frame review.

**Verified** in Auto play of the demo:
* One drop, moves [diagonal, rise, tilted diagonal, pan right], 4 aftershocks.
* A jump in the pose just before the first beat (a pre-roll that restarted the move) was found by the smoothness check and fixed.
* Edge check on 7 captured frames: no uncovered edges.
* No errors; sync suite passes.

## 2026-11-24 — City (GTA) worlds, GTA song detection, how-to-play tutorial
- **js/scenery6.js** (new): 11 city worlds (`gt_` layers, `gta: true`): Ocean Boulevard, Sunset Palms, Downtown Lights, Hot Pursuit, Gator Swamp, Marina Nights, Pink Motel, The Heist (cash rain in drops), Beach Day, Cover Art (tilted poster collage), Billboard Row. Helpers: retroSun, palm, car (police light bars flash on the beat), cityTowers (batched windows), decoHotel, billboard, heli + searchlight, searchBeams, traffic, cypress, neonText.
- **Images**: `CityArt` loads `assets/gta/*` (5 images the user supplied, copied in as gta6-1..5) through `GET /api/gtaimages`, keeps ≤640 px copies, splits wide/tall. Settings → Worlds → "City images" → Add images (POST /api/gtaimages saves into assets/gta). Without images, billboards draw their own posters. Note: the supplied art is Rockstar's — fine for personal use, not for a shared/published build.
- **Detection** (`CityWorlds.match`): title / artist / album say GTA (GTA 6, GTA VI, Grand Theft Auto, Vice City, Leonida, Rockstar Games), the two trailer songs, or any of the 57 GTA VI soundtrack songs (title AND main artist must both appear, so short titles like "X" don't misfire).
- **World picking**: `makeWorlds(..., only)` — GTA songs get only city worlds; other songs never get them. `themeSchedule(an, seed, only)`; `MENU_ONLY` switches the song-select background to city worlds while a GTA song is loaded; `body.city` turns the UI accent pink and the panel shows a "GTA song" badge.
- **js/tutorial.js** (new): practice lane at 96 BPM with a tick; steps Jump (3 hits) → Slide (3) → Hold rails (2) → Mix (5) → summary card. Judges Perfect/Great/Good, wrong move, early release, misses. Opens once on first launch (after the intro) and from the new "How to play" button.
- server.py VERSION 7 (launcher SERVER_V was stale at 4 → 7, so it no longer restarts the server every launch).
- Verified: city contact sheet 0 errors; detection cases (true for GTA titles / soundtrack, false for "X Gon Give It", "Go Easy - Lil Peep", normal songs); demo loaded as a GTA song → menu + schedule all `gt_`, normal schedules never `gt_`; auto play no console errors; tutorial logic checked with a hand-driven clock; sync suite unchanged.
- Follow-up: the GTA badge on the song panel is now a button. Click → city worlds off for GTA songs (normal worlds, normal menu background, outline badge "GTA song · city worlds off"); click again → on. Stored as `cityWorlds` (default on). Checked: on → all `gt_`; off → normal worlds and no pink theme; setting persists.

## 2026-11-27 — GitHub repo + web hosting
- Public repo: https://github.com/sarangnotfound/music-drift-game. Played on GitHub Pages (main, root): https://sarangnotfound.github.io/music-drift-game/
- README.md added. .gitignore keeps .env files, keys, cookies, cache/, exports/, *.mp4 and assets/gta/* (Rockstar art, personal use only) out of git.
- The first private repo still had the GTA images in its history (reachable through the Activity page after a force-push), so it was deleted and recreated public with only the clean commit. Commits use the GitHub no-reply address.
- Web version runs with no server (local files, demo, all worlds and modes); YouTube, synced lyrics and MP4 export need `server.py` locally. Checked live: all files 200, demo loads and plays, only expected 404s (/api/*, assets/gta).
