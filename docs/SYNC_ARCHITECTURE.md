# Music Drift — audio synchronization architecture

_Written 2026-11-21. Update this file whenever timing code changes; keep the history section._

## 1. Principle

The music's audio playhead is the single source of truth. Gameplay time is never measured with
`setTimeout`, `setInterval` or by adding up frame deltas. Every system (note positions, judging,
beat pulses, world changes, bosses, lyrics, auto-mode sounds, the debug metronome) reads its time
from one object, `SongClock` (`js/clock.js`).

```
AudioContext hardware clock ──► AudioBufferSourceNode (music, started at an exact context time)
          │
          ├─ getOutputTimestamp()  → context time audible at a performance.now() instant
          ▼
   SongClock.position(perfMs) = audibleContextTime(perfMs) − anchor
          │
          ├─ visual time = position(rAF timestamp + one refresh) − visualOffset   (draw + update)
          ├─ input time  = position(event.timeStamp) − inputOffset − autoSync      (judging, misses)
          └─ ctxTimeAt(pos) = anchor + pos   → AudioEvents schedules sounds on the music timeline
```

## 2. Components

| Piece | File | Role |
|---|---|---|
| `SongClock` | `js/clock.js` | Starts the music source at an exact context time; pause/resume/seek; audible position; drift measurement |
| `AudioEvents` | `js/clock.js` | Look-ahead scheduler (200 ms horizon) for sounds that must land on the music: auto-mode hit ticks, debug metronome. Pumped every frame; sounds are *placed* on the audio clock, never fired from the frame loop. A slot that has already passed is dropped, never played late. |
| `visualTime`, `inputTime`, `evTime` | `js/game.js` (clock section) | The two time domains and their offsets |
| `Beatmap` | `js/syncdebug.js` | Structured beatmap (seconds), per-song beat-grid correction, JSON export |
| `SyncDebug` | `js/syncdebug.js` | Overlay (F3; always starts hidden) with live measurements, correction keys |
| `localPeriods` + DP tracker | `js/analysis.js` | Beat extraction with a time-varying tempo |
| `SyncTest` + probe worklet | `js/synctest.js`, `js/probe-worklet.js` | Repeatable measurement suite |
| Runner | `tests/run-sync-tests.js` | Runs `SyncTest.all()` in Playwright Chromium, writes `tests/sync-report.json` |
| `Spectrum` | `js/clock.js` | Spectrum of the song at the frame's song time (replaces analyser reads for visuals) |
| Export A/V test | `tests/export-av-test.js` | Records a known kick track through the real export and measures A/V in the MP4 |

### Audible-time estimate
`SongClock.outputTime(perfMs)` uses `AudioContext.getOutputTimestamp()` (a context-time /
performance-time pair from the device) and extrapolates to the requested instant. It re-anchors on
every call, so error cannot accumulate. If the timestamp is missing or stale (> 250 ms) or the
context is not running, it falls back to `currentTime − learned latency`; the latency is learned
from the primary path, so switching estimators does not step the clock (the old code used two
estimators with a 250 ms gate and jumped −50 ms after a resume).

### Pause, resume, seek, restart
* Pause: read the audible position, stop the source. The AudioContext keeps running.
* Resume / seek: start a new source `lead` (60 ms) in the future at the stored position;
  `anchor = start − position`.
* Until the new segment is audible, `position()` holds at the segment start, so the clock never
  runs backwards. Cost: the picture holds still for lead + output latency (≈ 105 ms measured) after
  resume/seek.
* On pause the audio already in the output buffer (≈ output latency) still plays out, and that slice
  is heard again after resume. This keeps what you hear continuous with what you saw.
* Restart (`startGame`) builds a fresh run and starts at −3 s (lead-in).

### Interruptions and backgrounding
* `visibilitychange → hidden` pauses the run (existing behaviour, now with a correct pause).
* `AudioContext statechange` to anything but `running` during play pauses the run, so a run never
  continues against a frozen clock. Resume waits for `ctx.resume()` before restarting the source.

### Frame timing
`render()` reads the clock once per frame: `frameT = visualTime(rAF timestamp)`. `update()` and every
draw call use that same value (before this change, `update()` sampled `performance.now()` separately
from the draw). The presentation lead is the measured refresh interval (median of recent frame gaps),
eased by at most 0.25 ms per frame.
Frame-delta `dt` remains only for cosmetic decay (particles, camera springs, flashes), never for
gameplay time.

### Visual sync (added 2026-11-21, second pass)
Everything on screen is derived from the frame's song time `t`:

| Visual | How it follows the music |
|---|---|
| Notes, beat pulse, worlds, bosses, lyrics | computed from `t` every frame (unchanged) |
| Fades and decays (flash, shake, zoom, chroma, rings, banners, cards, slam) | advance by the **song-time** step between frames (`adt`), so they freeze with the music, stay in phase after a stall, and are not fast-forwarded by a seek |
| Triggered effects (drop slam, overdrive beat kicks, world-change flash and card, lyric-line pulse, boss warning/fight) | receive `late = t - moment` and start already aged by that much (`flash/shake/kickZoom(..., late)` in `js/fx.js`), so their phase is exact whatever frame noticed the moment first. The OVERDRIVE banner is scheduled in song time instead of a 700 ms `setTimeout`. |
| Spectrum visuals (sun swell, Spectrum world bars) | `Spectrum` (`js/clock.js`): a 512-point FFT of the **decoded song at `t`**, with analyser-like dB scaling and release on song time. Before this, an `AnalyserNode` was read, which sees audio about one output latency before the speakers and lags by its `smoothingTimeConstant` (frame-rate dependent). |
| Title screen | the pulse follows the beats of the menu-music loop (`MenuMusic.pos()`, same audible clock) instead of a fixed 120 BPM |
| MP4 export | frames use the same speaker-time domain; the visual offset (a display correction) is left out; a sync mark in the outro is measured by the server, which trims the mark and corrects only gaps over 25 ms |

Export A/V design note: I first assumed the recorder captures graph-time audio and switched export
frames to graph time. The end-to-end test showed that was **worse** (video 41 ms early vs -6 ms), so
it was reverted (kept only as the `--graph` comparison mode of the test).

## 3. Offsets: one per domain

| Offset | Stored as | Applies to | Set by |
|---|---|---|---|
| Input offset | `offset` (ms) | judging only | Calibrate (tap test; output latency is already compensated, so it measures input latency) or Settings → Input offset |
| Auto-sync | per run (`game.liveOff`, ≤ ±90 ms) | judging only | learned from your hits |
| Visual offset | `visualOffset` (ms) | drawing only | Settings → Visual offset (for displays with extra lag) |
| Beatmap offset | `bmoff:<track key>` (s) | the beatmap data (notes, holds, beat times) | Debug overlay `,` `.` (±5 ms, Shift ±1 ms), `0` reset |

Before this change, the input offset and auto-sync shifted the **whole** timeline, visuals included,
so calibrating moved every note off the music, and auto-sync made the picture slide by up to 90 ms
during a song.

## 4. Beatmap

`Beatmap.build()` returns a structure with seconds as the unit:
```json
{ "format": "music-drift-beatmap", "version": 1, "bpm": 128.0, "bpmRange": [126, 130],
  "beatmapOffset": 0, "beats": [{ "t": 0.512, "bpm": 128.1 }, ...],
  "notes": [{ "t": 1.0, "type": "jump" }, { "t": 2.0, "type": "hold", "end": 2.9 }, ...],
  "drops": [[61.2, 92.4]], "transientSnap": { "globalShift": 0.003, "snapped": 135, "total": 289 } }
```
Pipeline (`analyze()`): spectral-flux onset envelope → global tempo (weighted autocorrelation) →
**local tempo curve** (`localPeriods`: 8 s windows each second, ±35 % around the global period,
median and mean smoothed) → Ellis dynamic-programming tracker using the *local* period → kick-band
phase check → transient refinement on a 1 ms envelope. Beats are stored as individual timestamps;
the chart, scoring and visuals use those timestamps directly.

Correcting a song: open the overlay (F3), press `M` for a click on every beat (scheduled on the audio
clock), and nudge with `,` `.` until the clicks sit on the music. The correction is saved for that
song. `E` exports the beatmap.

## 5. Technology evaluation (2026-11-21)

| Option | License | Verdict | Why |
|---|---|---|---|
| **Web Audio API** (already used) | — | **Kept as the engine** | `AudioBufferSourceNode.start(when, offset)` is sample-accurate, and `getOutputTimestamp()` gives the audible-time mapping. All requirements map directly onto it. |
| **Tone.js** | MIT | Not adopted | `Transport`/`Player` are a scheduling layer over the same AudioContext. We play one buffer and schedule a few clicks, so Tone adds ~300 KB and a second time abstraction (with its own `lookAhead` latency to account for) without new capability. Its look-ahead design was adopted in `AudioEvents`. |
| **Essentia.js** (RhythmExtractor2013) | **AGPL-3.0** | Not adopted | Copyleft would apply to the whole game if distributed; the WASM build is several MB; multifeature beat tracking is slow in-browser. The in-house tracker measures ≤ 2.3 ms beat timing error and F = 0.96–0.99 on the synthetic suite after the local-tempo change. Not benchmarked here; revisit only if real-song accuracy becomes the bottleneck. |
| **Bemuse** | AGPL-3.0 | Reference only (no code taken) | Pattern followed: the game time is derived from the audio clock, with separate latency calibration. |
| **StepMania** | MIT | Reference only (no code taken) | Patterns followed: timestamps in seconds; per-song offset as a data correction (`#OFFSET`); a separate global visual delay. Tempo changes are handled by beat timestamps instead of BPM segments. |

No new runtime dependencies were added. Playwright (already installed globally by the developer)
is used only by the test runner.

## 6. Validation

Run in the browser console: `await SyncTest.all()`, or `node tests/run-sync-tests.js`.
Results: see `tests/sync-report.json` and WORK_LOG (2026-11-21).

What is measured:
* **Playback deviation**: clicks at known positions; an AudioWorklet reports the sample frame at
  which each one reaches the graph output; deviation = measured song position − true position.
  This covers short and long files, 90/128/174 BPM, a tempo ramp with rubato, pause/resume, seeks
  in a 5-minute file, three consecutive restarts and a 60 s continuous run (drift).
* **Clock**: frame-to-frame advance of `position()` versus wall time (jitter), audio-versus-system
  clock rate (ppm), and the trend of the graph-to-audible offset (accumulated drift).
* **Beat detection**: synthetic songs with known beats → F-measure (±70 ms) and timing error.
* **Real runs**: native, ~30 fps and ~20 fps (main thread burned), clock jitter and beat-event
  lateness; backgrounding (real `visibilitychange` handler); offset domain separation; seek.

### Known limitations
* Speaker latency itself cannot be measured without a microphone loopback. It is compensated by
  `getOutputTimestamp()`, and anything left over (Bluetooth, TV processing) is absorbed by the input
  and visual offsets.
* Visual events are sampled per frame. Lateness is bounded by one frame interval by design; sounds
  that must be exact are scheduled on the audio clock instead.
* Seeking backwards does not re-arm notes you already judged (score integrity); seek is a
  debug/practice tool.
* Beat tracking assumes a mostly metrical pulse (±35 % local tempo); free-time, beatless or
  extreme-tempo-change music can still be mis-tracked. Use the beatmap offset, or export the JSON
  to inspect.
* Recording (MP4 export) runs in real time and still requires the window to stay visible.
* Export A/V: measured on one machine (Chromium 156, Windows): -4 to -7 ms with the mark pipeline
  (ideal for that measurement is +8 ms). Other machines may differ. The per-export mark corrects
  only gaps over 25 ms, because a single mark measures to about +/-15 ms.
* Particles (sparks, dust) are cosmetic and still move on frame time; they are not musical events.

## 7. History
* 2026-11-21 (second pass): visual sync. Song-time fades, phase-aged triggered effects,
  spectrum from the song at the shown time, menu pulse from the menu loop, export sync mark.
  Tests: `SyncTest.visual()`, `tests/export-av-test.js`, `tests/visual-quick.js`.
* 2026-11-21 — SongClock architecture introduced (this document). Before: single
  `audibleTime()` with dual estimators, pause via `AudioContext.suspend()`, global offsets
  applied to all domains, fixed 12 ms visual lead, fixed-tempo DP tracker.
