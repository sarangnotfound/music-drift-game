# Music-analysis tooling assessment

_2026-11-22. Done before any new analysis engine work, as requested. Facts were checked against
the projects' own pages (fetched 2026-11-22) and, where docs were unclear, measured in this
project's environment (Chromium 156 via Playwright, Windows, Python 3.13.12, Node 24.14.1)._

## 1. What the project has today

| Area | Current state |
|---|---|
| Framework | None. Plain browser JavaScript (classic `<script>` files, no bundler), Canvas 2D, Web Audio. Python `http.server` for YouTube download, lyrics proxy and MP4 conversion (ffmpeg). |
| package.json / requirements | **Neither exists.** Zero npm runtime dependencies. Python server uses only the standard library. Dev-only: Playwright (global install) for tests; ffmpeg on PATH. |
| Audio engine | `SongClock` + `AudioEvents` (`js/clock.js`): the authoritative audio timeline. **Not to be replaced.** |
| Analysis | `analyze()` in `js/analysis.js`: own radix-2 FFT; spectral-flux onset envelope (band-weighted, kick/snare bands); global tempo by weighted autocorrelation; local-tempo curve (`localPeriods`); Ellis DP beat tracker; kick-band phase check; 1 ms transient refinement; intensity, sections, drops, song feel. |
| Charting | `buildChart()` (`js/analysis.js`) + chorus repeats (`js/sync.js`). |
| Beatmap data | Timestamps in seconds; per-song global offset (`bmoff:<key>`); JSON export (`Beatmap` in `js/syncdebug.js`). |
| Tests | `SyncTest` (`js/synctest.js`): playback, clock, synthetic beat detection (F-measure), visual sync; Playwright runners in `tests/`. |

Overlap check: an FFT, an onset detector, tempo estimation, beat tracking, a spectrum function, synthetic
song generation and F-measure scoring **already exist in the project**.

## 2. Measurements that decide the architecture

| Question | Measured |
|---|---|
| Can a Web Worker decode or resample audio? | **No.** Inside a dedicated worker: `OfflineAudioContext`, `AudioContext` and `AudioBuffer` are all `undefined`. `OffscreenCanvas` and `WebAssembly` are available. |
| Does analysis block the game window today? | Yes, while a song loads (menu only, never during play). 242 s song: decode 4.2 s, `analyze()` 4.0 s, **longest main-thread block 636 ms**, 11 blocks > 50 ms. |
| What would librosa add to this machine? | `pip --dry-run`: librosa 1.0.1 (ISC) + joblib, pooch, scikit-learn, soundfile, cffi (all BSD/MIT). numpy, scipy and numba are already installed. Python 3.13 satisfies librosa's `>=3.12`. |

## 3. Candidates

### WaveSurfer.js — BSD-3-Clause, v8.1.0 (Nov 2026)
* Offers waveform, Timeline, Regions, Minimap, Hover, Zoom and Spectrogram plugins; ESM on jsDelivr and unpkg.
* **Conflict:** WaveSurfer is built around its own media element / playback. Using its player
  would add a second clock beside `SongClock`, which the sync architecture exists to prevent. It can be used display-only
  (pre-computed peaks, cursor set by us), but then its main value — playback and interaction — goes unused.
* Its spectrogram plugin computes its own FFT; the project already has one, with the exact
  analysis parameters the game uses.
* **Verdict: not adopted now.** The inspector needs markers and edit semantics specific to this
  game (beats with features, notes by type, truth vs estimate, offsets in two domains), which
  have to be custom either way. A ~1 k-line canvas inspector on the existing data costs less than
  adapting it. Revisit if the inspector grows into a general audio editor; license is compatible.

### Essentia.js — AGPL-3.0, v0.1.3 (pre-release; dated 24 Jun, year not shown, likely 2021)
* RhythmExtractor2013 would be a strong reference tracker, but: AGPL copyleft would cover the
  game if distributed; the project says its APIs are still evolving; the last tagged release is a
  years-old pre-release; the WASM size could not be confirmed.
* **Verdict: not adopted** (unchanged from 2026-11-21).

### librosa — ISC, 1.0.1 (12 Nov 2026), Python >= 3.12
* Mature reference implementations: `beat_track`, `onset_detect`, `tempo`, `plp` (predominant
  local pulse, good for variable tempo).
* Runs in Python only, so it could only be a **local analysis service**, not part of the browser game.
* **Verdict: recommended as an optional, dev-only validation engine** — an independent second
  opinion to score our tracker against on real songs — in a project-local virtual environment
  (`requirements-dev.txt`), never imported by `server.py` at runtime. **Not installed yet**: it
  changes your Python environment, so it waits for your go-ahead.

### Meyda — MIT, v5.6.3 (Apr 2024; v6 beta stalled since 2021)
* Frame-based feature extractor (rms, spectralFlux, chroma, mfcc, ...).
* Every feature the analyzer needs already exists in `analysis.js`. Chroma and MFCC have no
  current use.
* **Verdict: not adopted.** Revisit only if a feature such as chroma becomes needed for key or
  harmony work.

### Web Workers — platform feature, no dependency
* Decode and resample must stay on the main thread (measured above). Everything after that
  (FFT, onset envelope, tempo, DP tracker, refinement) is plain math on a `Float32Array` and can
  move to a worker, with the buffer transferred zero-copy.
* **Verdict: adopt.** This removes the 636 ms freezes while a song loads. The game's analysis port
  is part of the analysis-engine work, which this assessment deliberately does not start. It is
  proven now in the dev inspector, where the spectrogram is computed in a worker.

## 4. y10ab1/rhythm-game — what to learn (ideas only)

License: the README says MIT, but **there is no LICENSE file** (404). So no code is copied; only
ideas are recorded.

| Idea | Their approach | Relevance here |
|---|---|---|
| Analysis in a Worker | pure-function analyzer shared by the browser Worker and Node tools | Same plan (section 3). Making `analyze()` pure-data would also let Node run it in CI |
| Multi-band SuperFlux | log-compressed magnitude, 3 bands (30–180 / –2500 / –10000 Hz), lag-2 max-filter reference | Ours uses single-lag flux plus kick/snare bands. SuperFlux suppresses vibrato and reverb false onsets, so it is a candidate for the engine work |
| Onset sustain → holds | per-onset `sus` drives hold notes | Ours derives holds from soft-but-loud runs; worth comparing |
| Tempo ratio check | tests ×2, ×½, ×1.5, ×⅔, ×¾, ×4⁄3 candidates against a grid score; fixes D&B read as half tempo | Ours has a 120 BPM prior only; a direct improvement candidate |
| Deterministic charts | seeded PRNG per song and difficulty | Ours already uses `hash()` |
| Weakness: no pass/fail thresholds | their tests only print numbers | **Ours now fail on regression** (see section 6) |
| Weakness: synthetic-only accuracy | no ground truth for real songs | **The inspector can export hand-corrected beats as ground truth**, which the accuracy runner then scores against |

## 5. Recommendation

1. **No new runtime dependencies.** The game keeps zero npm/pip runtime dependencies.
2. **Browser-side analysis stays the engine.** The game must work without Python for local files.
   A Python service would add install friction for a capability the browser already has.
3. **Move analysis compute into a Web Worker** (decode/resample on the main thread, the rest in the
   worker), as the first step of the engine work.
4. **librosa as an optional dev-only validator** in a venv, scoring our tracker on real songs.
   Install on request.
5. **Dev tooling built in-house** on the existing modules (below), so it shows exactly what the
   game uses — the same analysis, chart, offsets and clock.
6. Candidate algorithm work for the engine, informed by y10ab1 and our measurements: SuperFlux,
   tempo-ratio candidates, onset sustain. Each change is to be judged by the accuracy runner.

## 6. Development capabilities added with this assessment

* `tools/inspector.html`, the **Beatmap Inspector** (dev page, same server):
  * waveform overview and zoomed waveform;
  * spectrogram (computed in a Web Worker);
  * onset envelope;
  * beat, downbeat, onset, chart-note and ground-truth markers.
* **Manual correction**: move, add and delete beats and shift all of them. Corrections are saved per
  song (`bmedit:<key>`) and the game uses them (`BeatEdits.apply` in `loadAudio`).
* **Metronome audition**: beat clicks, onset clicks or ground-truth clicks, scheduled on the shared
  `SongClock`, with music volume control.
* **Synthetic audio**: presets with known beats (steady, ramp, step change, rubato, humanised),
  played and analysed like any song.
* **Accuracy reporting**: F-measure, precision/recall, timing error, continuity, tempo error.
  * In the inspector, against synthetic truth or imported or hand-corrected truth.
  * `tests/beat-accuracy.js`: the synthetic suite plus any saved ground-truth files, with pass/fail
    thresholds and a non-zero exit code on regression.

## 7. Validation of the added tooling (2026-11-22)

| Check | How | Result |
|---|---|---|
| Synthetic accuracy suite | `node tests/beat-accuracy.js` | 6 of 7 cases at F 0.956-0.993; median timing error -0.4 to -0.7 ms; p95 <= 2.0 ms. **New finding:** a sudden step change 120->150 BPM scores **F 0.454**, because the tracker falls to half tempo. Marked as a known weak case with a regression floor (F >= 0.40), to be fixed in the engine work. |
| The runner catches regressions | `--inject-shift-ms=20` shifts all detected beats | all 7 cases FAIL, exit code 1 (clean run: exit 0) |
| Ground-truth file path | temporary truth file (synthetic rubato) in `tests/truth/` | scored F 0.986, continuity 1.0; file removed afterwards |
| Inspector, real song end to end | `node tests/inspector-check.js` (Viva La Vida, 242 s, isolated browser profile) | 556 beats / 662 onsets / 451 notes; 9 spectrogram tiles from the worker; 7 of 7 metronome clicks scheduled at exact beat times; move, add, delete, shift and undo work; save, then the **game loaded the corrected beats** (moved beat present, offset -10 ms); no page errors |
| Visual check | screenshots at ~5 s and ~80 s windows | kick energy in the low spectrogram rows, onset-envelope peaks and beat lines coincide; bar numbers on downbeats; at wide zoom only downbeats are drawn |

Not verified: inspector use by hand in your own browser (mouse dragging was exercised through the
same functions, not with a real mouse); librosa validation (not installed); Firefox and Safari.

## 8. Engine step 1 — analysis in a Web Worker (done 2026-11-22)

```
main thread                                   worker (js/analysis-worker.js)
decodeAudioData (async, browser)              importScripts("util.js", "analysis.js")  ← same code, no copy
analyze(buffer): OfflineAudioContext          analyzePCM(x, 22050, duration, progress)
  → 22.05 kHz mono PCM ── transfer ─────────►   FFT, onset envelope, tempo, local tempo, DP tracker,
                                                transient refinement, intensity, drops, feel
progress bar  ◄──────── {progress} ──────────
result        ◄──────── {done} (typed arrays transferred) ─
```

* `analyze()` keeps its signature, so the game, inspector, SyncTest and BeatSuite needed no changes.
  The math moved unchanged into `analyzePCM()`.
* `AnalysisWorker` (`js/analysis.js`) runs one reused worker per page. Request ids allow several
  analyses at once, and the worker URL is resolved next to `analysis.js`, so it works from `index.html`
  and from `tools/`.
* **Fallback:** if the worker can't be created or fails to load (e.g. a `file://` page), the job in
  flight and all later jobs run the same `analyzePCM()` inline.

Validation (`node tests/analysis-worker-check.js`, plus the existing suites):

| Check | Result |
|---|---|
| Worker vs main-thread results, same audio | **identical** for 4 real songs (136–242 s) and the demo: beats, features, bpm, period, shift, drops, sections, feel, pace, intensity, envelope |
| Cold start (fresh page = the first song after opening the game) | longest freeze **293–430 ms → 0 ms** on 2 of 4 songs, 63 and 205 ms on the others; total blocked **1.9–4.0 s → 0–0.4 s** |
| Remaining main-thread work, timed per phase | resample 120–160 ms (rendered off-thread, async), copy and post 9 ms, **0 long tasks** while the worker runs. The occasional single long task seen in cold runs falls outside the analysis phases (most likely GC after decoding). |
| Two analyses in flight | each identical to analysing it alone |
| Worker script missing | warns once; the pending job and later jobs complete inline |
| Game loading bar | 15 progress updates from 3 % to 100 %, never moving backwards |
| Regression suites | beat accuracy unchanged; sync suite (playback sample-exact, background, offsets) unchanged; inspector end-to-end OK |

Total analysis time is unchanged (±20 %, run-to-run noise). The win is that the window no longer
freezes while a song loads.

**New weakness found while testing:** a steady **150 BPM** synthetic song is read as 99.8 BPM (2/3
tempo), F 0.387, at both 20 s and 30 s. The suite had covered only 90/128/174 BPM. It is now in the suite
as a known weak case and joins the step-change case in engine step 2 (tempo-ratio candidates).

## 9. Engine step 2 — tempo-level errors (done 2026-11-22)

### Diagnosis (measured)
* A **70-190 BPM sweep** (new) showed the problem was wider than the two known cases. Steady 150, 155,
  165, 180 and 190 BPM were all read at **2/3 tempo**, with beats landing between the real beats.
  70, 80 and 170 BPM were read at double or half tempo.
* Cause 1: on a song with off-beat 8ths, plain autocorrelation scores 1.5 beats as high as 1 beat,
  because both line onsets up with onsets. At 150 BPM the raw peaks were 99.4 BPM (0.949) > 152 BPM (0.874), and
  the 120 BPM prior could not separate them (100 and 150 are about equally far from 120).
* Cause 2 (step change): one second is a common multiple of 120 and 150 BPM (2 × 0.5 s and
  2.5 × 0.4 s), so the global tempo locked at 60. After the global fix, the local tempo search
  (σ 0.3 octave around the global tempo) still preferred 100 over 150 after the change.

### Candidate criteria compared before implementing (same onset envelope, 22 cases)
| Criterion | Result |
|---|---|
| current (autocorrelation × prior) | 5 wrong (2/3), several double/half |
| grid contrast (on-grid vs midpoints, full band) | **worse**: off-beat hats count as beats |
| **pulse salience**: ac(L) + ½ac(L/2) + ½ac(2L) over autocorrelation peaks | **every 2/3 error fixed**; real songs unchanged; misses only double/half at 70 and 170-190 |

The double/half choice was then measured separately with beat-instrument bands. In the kick band
the ratio "strength halfway between slow-grid beats ÷ on them" was 0.88-1.02 where those points
are real beats, and 0.12-0.16 where they are off-beat 8ths. Requiring kick **and** kick+snare
agreement protects rock backbeats (kick on 1+3, snare on 2+4).

### Implemented (`js/analysis.js`)
1. **Global tempo:** pulse salience over the autocorrelation peaks, with the same 120 BPM prior;
   sub-frame period from the peak shape.
2. **`octaveCheck()`:** slower if kick r < 0.5 and kick+snare r < 0.5; faster if kick r >= 0.75 and
   kick+snare r >= 0.6 (and <= 200 BPM). The decision is recorded in `analysis.octave`.
3. **Local tempo:** the same salience per 8 s window. `LOCAL_TEMPO_SIGMA` changed 0.3 -> 0.45,
   chosen from a sweep of 0.3/0.45/0.6/0.8 over all synthetic cases plus the real songs.

### Results
| Measure | Before | After |
|---|---|---|
| Tempo sweep, 26 cases (steady 70-190, humanised, backbeat, syncopated) | 9 exact · 2 double/half · **5 wrong** (first 16 cases) | **25 exact · 1 half (180 BPM backbeat, felt half-time) · 0 wrong** |
| Steady 150 BPM | F 0.387 | **0.993** |
| Step 120->150 | F 0.454 | **0.985** |
| Step 140->110 / 90->120 (new) | — | 0.984 / 0.925 |
| Steady 90/128/174, ramp, rubato, humanised | 0.956-0.993 | unchanged |
| 4 real songs | — | tempo unchanged (138.2, 128.1, 158.6, 129.8 BPM); with σ 0.45, two songs moved beats in one short stretch each (agreement 0.958 / 0.984), onto equal-or-stronger onsets (2.873 -> 2.928, 3.134 -> 3.136) |
| `analyzePCM` time, same audio | 2643 ms | 2708 ms (+2.5 %) |
| Worker vs inline results | identical | identical |

Limits:
* Real-song correctness is still judged without ground truth: tempo agreement plus onset
  strength only.
* The double/half thresholds come from synthetic drums and these 4 songs.
* A +33 % jump (90->120) needs a few seconds to follow (F 0.925).

## 10. Engine step 3 — SuperFlux onsets and sustain-based holds (done 2026-11-22)

### New test material and metrics (`BeatSuite.hard()`, run by `tests/beat-accuracy.js`)
`SyncTest.synthSong` gained:
* a vibrato lead melody (5.5 Hz, ±2.5 %) with a long held note every 4 bars;
* legato phrasing (notes touching);
* reverb (2.2 s);
* sparse drums.

It now returns exact onset and held-note truth. Seven hard cases are measured for:
* beat F (at the tracked level);
* onset F, ±50 ms;
* false onsets inside held notes, per second;
* hold rails on real held notes (precision and recall);
* chart notes on a real sound.

### SuperFlux (Böck & Widmer 2013: lag-2 reference frame, ±1 bin max filter)
| | plain flux | SuperFlux for everything | **SuperFlux for onsets only (shipped)** |
|---|---|---|---|
| hard: mean onset F | 0.915 | 0.990 | **0.993** |
| hard: false onsets in held notes | 0.10-0.58 /s | 0 | **0** |
| standard suite + 26-case sweep | pass | pass (step 90->120: 0.925 -> 0.971) | pass (beats unchanged) |
| real songs: beats snapped to a raw-audio transient | 0.624 / 0.433 / 0.608 / 0.572 | 0.588 / **0.396** / 0.626 / 0.546; slowed+reverb song agreement only 0.681 | identical to plain flux |

SuperFlux made real-song beats measurably worse on 3 of 4 songs, so **beats stay on plain flux**.
**Onset events** (chart off-beat notes, inspector markers) use a second, SuperFlux curve computed
in the same FFT pass (`onsetEnv`).

Its peaks sit 5-15 ms after the plain-flux peaks. `onsetLag()` measures the median offset per song
and corrects for it, bringing the median onset error back to -1.9 to +2.9 ms. Real songs: 15-20 %
fewer onset events (reverb and vibrato triggers), chart note counts within ±3 % on Normal.

### Holds from measured sustain
* The old rule ("a hit followed by soft-but-loud beats") placed **0 holds on 27 synthetic held notes**.
* First sustain attempt (energy vs the onset peak, cut by any tonal onset): also 0. Measured cause:
  the drum attack inflates the "peak", so held notes appeared to fall to 20-40 % after 50 ms.
* **Shipped `noteSustain()`:**
  * tonal-band (200 Hz - 4 kHz) energy with a 5-frame minimum filter, which removes drum spikes;
  * the held level is measured 40-100 ms after the onset;
  * the note lasts while energy stays at 50 % of that level or more, and ends early when energy
    jumps by 1.6x (a new note).
* Holds need a sustain of at least max(0.8 s, 1.5 beats), at least 4 s between holds (8 s on Easy),
  and at most 4 s long.

| | old rule | sustain (shipped) |
|---|---|---|
| synthetic: holds on real held notes | 0 / 0 | **26 / 27 (0.963)** |
| synthetic: held notes that got a hold | 0 / 27 | **26 / 27 (0.963)** |
| incl. legato (gapless) melodies | — | 1 false hold in the gapless case |
| real songs, Normal | 1-7 holds per song | 3-14 holds per song, about 1 s each; one spot-checked in the spectrogram sits on sustained harmonics |

### Cost
Two extra per-bin operations in the FFT pass, plus a per-song minimum filter. Worker results are
still identical to inline.

### Limits
* Hold precision on real songs is not measured (no ground truth). The legato case shows that
  same-loudness note changes can merge into a hold.
* `chart notes on a real sound` (0.913) is limited by beat-level choices on sparse material, not by
  onsets.
