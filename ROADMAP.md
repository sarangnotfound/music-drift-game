# Roadmap

Status as of 2026-11-21. Update statuses in place, and add dated notes under "Changes".

## Done
- Core rhythm runner: file / YouTube / YouTube Music input, beat analysis, chart builder.
- Move types (jump, slide, hold, double), power-ups, bosses (phase 2, final boss), auto mode.
- 61 worlds with mixing; drops (HYPER); kinetic synced lyrics (LRCLIB, YouTube captions, alignment).
- Album art, share card, MP4 export of auto play, playlist mode, mods, menu music, launcher.
- **Synchronization architecture** (2026-11-21): SongClock as the single audio-derived timeline;
  pause/resume/seek via source restart; audio-scheduled sounds; separate input and visual offsets;
  per-song beatmap correction; local-tempo beat tracking; debug overlay; automated test suite.
  See `docs/SYNC_ARCHITECTURE.md`.
- **Visual sync** (2026-11-21): song-time fades, phase-exact triggered effects, spectrum from the
  song at the shown time, menu pulse on the menu loop's beats, measured export A/V with a sync mark.
- **Analysis tooling** (2026-11-22): assessment (`docs/ANALYSIS_TOOLING_ASSESSMENT.md`), Beatmap
  Inspector (`tools/inspector.html`), beat corrections used by the game, synthetic accuracy suite
  with pass/fail runner, ground-truth workflow.
- **Analysis engine step 1** (2026-11-22): analysis math runs in a Web Worker (identical results;
  no loading freezes); inline fallback.
- **Analysis engine step 2** (2026-11-22): tempo levels — pulse salience, kick/snare octave check,
  looser local tempo. Sweep: 25/26 exact, 0 wrong (was 5 wrong in 16); step changes followed.
- **Analysis engine step 3** (2026-11-22): SuperFlux onset curve (beats stay on plain flux, as
  measured); hold rails from measured note sustain (synthetic hold precision and recall 0.963, was
  0 holds); hard-material test suite.
- **Beatmap engine rebuild** (2026-11-22/23): Stage A rhythm structure (events with class,
  strength, attack, sustain; bar-position labels; meter; downbeats; bars and activity; confidence
  with a "needs review" warning) and Stage B generator (objects only on real events, strongest wins,
  density from activity, holds on measured sustain). Inspector: tempo lane, level/class colours,
  bar 1, beatmap settings per song, confidence. See `docs/BEATMAP_ENGINE.md`.
- **Love worlds and punchier drops** (2026-11-23): 30 love worlds (`js/scenery5.js`), "Love worlds
  only" setting, drops carried by motion instead of the DROP/OVERDRIVE text, stable camera spring.
- **Intro, credits, beat-reactive worlds** (2026-11-23): 27 s trailer (intro/, source in
  ~/animations/music-drift-trailer) at launch and from Credits; scenery, notes and runner move on the beat.
- **Offline-first YouTube cache** (2026-11-22): cached songs play even when YouTube blocks the
  downloader.

## Next (suggested, not started)
- Real-song ground truth for the new layers: annotate beats AND bar 1 for 3-5 songs (Inspector,
  `tests/truth/`). Real-song downbeat accuracy is currently unmeasured and confidence is low.
- Tempo octave above 160 BPM: fast songs are kept at half time (kick/snare evidence cannot tell
  them from 85-95 BPM songs). A per-song "double tempo" switch in the Inspector would cover it.
- Annotate 3-5 real songs in the Inspector, as ground truth in `tests/truth/`. This is now the main gap: real-song hold
  placement and beat-level choices can only be spot-checked without it.
- YouTube bot check: new (uncached) songs need yt-dlp cookies (`--cookies-from-browser`). This
  needs your decision, because it uses your browser's YouTube sign-in.
- Hold rails on legato melodies: detect pitch changes, not only energy jumps (1 false hold in the
  gapless synthetic case).
- Optional: librosa validator in a venv (`requirements-dev.txt`) to score against an independent
  tracker. Needs your go-ahead to install.
- Visual calibration screen: a flash plus a click to set the visual offset by eye, alongside the
  tap test for input offset.
- Beatmap import: load an edited/exported beatmap JSON for a song (export already exists).
- Real-song beat accuracy set: hand-annotated beats for a few songs, added to `SyncTest`.
- Practice mode UI on top of `seekGame()` (loop a section).
- Evaluate Essentia.js RhythmExtractor2013 offline, only if real-song accuracy becomes the
  bottleneck (license is AGPL-3.0).

## Known limitations
See `docs/SYNC_ARCHITECTURE.md` § Known limitations.

## Changes
- 2026-11-21: file created; sync architecture marked done.
- 2026-11-21: visual sync marked done. Suggested next: multi-mark export calibration (better than
  +/-15 ms), so exports can be corrected below the 25 ms tolerance.
- 2026-11-22: analysis tooling assessment done; inspector and accuracy suite added; engine
  steps 1-3 queued.
- 2026-11-22: engine step 1 (analysis worker) done; the 150 BPM 2/3-tempo weakness added to step 2.
- 2026-11-22: engine step 2 (tempo levels) done.
- 2026-11-22: engine step 3 done (SuperFlux onsets, sustain holds); offline-first YouTube cache.
- 2026-11-23: beatmap engine rebuild done (Stage A + B, inspector, chart suite in the runner,
  chart audit on 24 real songs); `docs/BEATMAP_ENGINE.md` added.
- 2026-11-23: 30 love worlds + "Love worlds only"; drop text replaced by motion; debug overlay F3-only.
- 2026-11-23: intro trailer + credits page; "Worlds dance to the beat" setting.
