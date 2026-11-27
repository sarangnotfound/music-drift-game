# Prompt log

Append new entries at the bottom. Never rewrite earlier entries.

## Earlier sessions (before 2026-11-21, exact dates not recorded; reconstructed from the session summary)
- Make a jumper game where I jump on beats, with music from a file or a YouTube link (test song: youtu.be/dvgZkm1xWPE).
- "music is not synced"; environment changes with song progress, effects, synced lyrics, better sync.
- More sceneries, crazy drops (HYPER), crazy lyric animation; mix-and-match sceneries.
- "less AI slop, more like a professional game" (UI redesign); better beat sync; album art.
- Boss fight before the drop; a launcher file to run the whole game.
- Slide, hold and double moves; power-ups; boss attack patterns; auto mode.
- Fix: no lyrics in auto mode; YouTube Music links not fetching.
- At least 20 sceneries; auto mode hides score/combo, bigger title/cover; export auto play as MP4.
- Smoother ball motion; drop lag; exit button.
- Drop lag, lenient score, beat-sync rework, lyric/beat background sync, chorus repeats, boss
  phase 2 and final boss, share card, playlist mode.
- Pacing that follows the song's feel (not only BPM); test with three YouTube Music URLs.
- 25 more worlds; less janky drop animation.
- Mods (Mirror, Hidden, Sudden Death, No Fail; plus Fast Scroll); menu music loop.

## 2026-11-21 — Reliable music synchronization system
Investigate Tone.js, Essentia.js, Web Audio, Bemuse and StepMania, then build a proper
architecture with the audio clock as the authority:
- precise scheduling, pause/resume, seeking, loading, no drift;
- beat detection with timestamps in seconds, tolerant of variable tempo, correctable;
- spawning, collisions, scoring and visuals derived from audio time, plus input calibration;
- rAF for rendering only;
- no timers as clock, no frame-delta accumulation, no hiding offsets, and handle context
  suspension and tab focus;
- a repeatable test suite (short/long files, BPMs, variable tempo, pause, seek, restart, repeats,
  backgrounding, frame rates) and a debug overlay;
- staged work; maintain WORK_LOG, PROMPT_LOG, ROADMAP and technical docs; final report.

Follow-up during the work: "I've installed Playwright, you can use that" → used for the
automated test runner.

## 2026-11-21 — "make change in visual sync too"
Extend the synchronization work to everything visual: spectrum-driven visuals, triggered
effects and their fades, the title screen, and the MP4 export.

## 2026-11-22 — Music-analysis technology and tooling assessment
Before implementing a new music-analysis engine: inspect the project's framework and
dependencies; evaluate WaveSurfer.js, Essentia.js, librosa (optional validation), Meyda and Web
Workers; study github.com/y10ab1/rhythm-game (analyzer, chart generator, tests). Check overlap,
compatibility and licensing; decide between browser and local-service processing; avoid
unnecessary dependencies; keep the sync engine; write a dependency and architecture
recommendation. Add dev capabilities: waveform, spectrogram, beat and onset markers, beatmap
inspection and manual correction, metronome audition, synthetic audio tests, beatmap accuracy
reporting. Don't implement the whole engine before the assessment. Maintain the docs.

## 2026-11-22 — "Start step 1"
Begin the analysis engine with roadmap step 1: move the analysis computation into a Web Worker
(decode and resample stay on the main thread).

## 2026-11-22 — "Start step 2"
Roadmap step 2: fix the tempo-level weaknesses (steady 150 BPM at 2/3 tempo; step change 120->150
falling to half tempo), judged by tests/beat-accuracy.js.

## 2026-11-22 — "Start step 3"
Roadmap step 3: try SuperFlux onsets and onset-sustain holds (ideas from y10ab1), each kept only if
the accuracy runner improves.

## 2026-11-22 — MAJOR TASK: rebuild the music analysis and beatmap generation engine
Phases: (1) audit the existing detector and charts; (2) evaluate approaches/libraries incl.
y10ab1/rhythm-game; (3) distinguish beat, downbeat, bar, subdivisions (quarter/8th/16th/triplet),
syncopation, onsets, strong vs weak events; (4) two stages — A: analysis (BPM + confidence, beats,
local tempo, beat strength, downbeats, onsets with strength, subdivisions, activity), B: game objects
on real events, density from activity, syncopation, sections, sensible difficulties, timing
preserved; (5) analysis visualizer (shared timeline, click beats while playing, zoom/scrub/section,
correct alignment, adjust settings — don't hide errors behind an offset); (6) QC on varied music,
synthetic tracks with known truth, onset and beat accuracy measured separately, communicate low
confidence; (7) preserve the game, don't touch the sync engine unless a problem is proven;
(8) docs. "A correct BPM with an incorrect beatmap is still a failed implementation."

## 2026-11-23 — "continue" (after a stop) / "your done ?"
Finish the rebuild: read the last audit, run the regression suites, fix what they find, docs, report.

## 2026-11-23 — "remove this" (screenshot of the sync debug overlay)
Hide the sync debug overlay that kept showing in the game.

## 2026-11-23 — "add 30 love senerys and add a love senerys only option in setting, in the drop animation stop that big drop text in the middle of the screen instead only make motion and all things more punchy"
30 love-themed worlds; a Settings option to use only them; drops without the centre text, carried by punchier motion.

## 2026-11-23 — /taste-frontend-design "use this to make love worlds"
Apply the taste skill to the love worlds (applied: no violet, distinct palettes, strong focal elements, check at 1440/1024/768/390).

## 2026-11-23 — /animate "from now on you can also use"
The animate skill (Vite + React + Framer Motion videos) may be used from now on when a task calls for animation.

## 2026-11-23 — "make 9 [trailer] and play it in intro and also make a credits page give credit to me sarang chavhan and claude when clicking it it will play this video again, and also make all the world and elements vibe to beats of song"
Trailer as a launch intro; Credits button replays it and shows credits (Sarang Chavhan, Claude); scenery and game elements move with the beat.

## 2026-11-23 — "add music to it and add click to start"
Give the intro trailer music and a click-to-start screen.

## 2026-11-23 — "music isnt playing in intro correctly it is glitching"
Fix glitching intro music.

## 2026-11-23 — "all backgrounds are made with simple shapes make them clean and not look basic"
Polish the look of every world's background.

## 2026-11-23 — "Yes, detail them"
Hand-detail the worlds that still looked plainest.

## 2026-11-23 — "remove full screen effects like break or warning and all"
Remove full-screen overlays (warning screen, text banners, tints, flashes).

## 2026-11-23 — "do 1 and make it toggle able, 2"
Lyric words on the track with a settings toggle; drop camera move.

## 2026-11-23 — "in the drop camera move it like first to left then right then top and much more unpredictable like that cool videos"
Beat-synced, varied drop camera choreography.

## 2026-11-24
- "make gta special worlds with images of real characters, make that whenever we put a gta6 song it loads up only gta special worlds, make a lil tutorial for game"
- (5 images) "you can use these images as elements of some worlds, and make some normal gta6 theme worlds and detect automatically if the song is from gta6 and if yes make the bg in song selection area too gta6 theme"
- (pasted the 57-song GTA VI soundtrack list) "these are all the gta6 songs"
- (screenshot of the GTA badge) "make gta song thing clickable and when clicked gta worlds are off (gta worlds are default on)"

## 2026-11-27
- "Create a new private GitHub repository for this project with github account sarangnotfound and push it. Add a .gitignore that protects my .env file and any API keys..."
- "make a new repo" · "add a README to the repo and host the app on web and return a link that can i share" · "use github to do this not on my pc" · chose "Make main repo public" · "why are you removing gta images?" · "Yes, publish without" · "Yes, delete & recreate"
