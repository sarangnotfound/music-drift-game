# Music Drift

A rhythm runner that turns **any song** into a level. Drop in a track and Music Drift finds the beat,
builds a chart from the song itself, and sends you running through worlds that move to the music.

**▶ Play it in your browser:** https://sarangnotfound.github.io/music-drift-game/

## How to play

| Action | Keyboard | Mouse / touch |
|---|---|---|
| Jump | `Space` · `↑` · `W` · `Enter` | tap the upper screen |
| Hold a rail | keep holding `Space` | keep pressing |
| Slide | `↓` · `S` | tap the bottom strip |
| Pause | `Esc` · `P` | |
| Lyric timing | `[` `]` | |

Every note sits on a beat of the song. Hit close to the beat for Perfect / Great / Good, chain hits to
raise your combo multiplier (up to ×4), and score double during drops. First time? Press
**How to play** on the start screen for a short interactive tutorial.

## Features

- **Any song**: beat, tempo, sections and drops are analysed in the browser; charts follow the real kicks and snares.
- **100+ worlds**, including 30 love worlds and 11 city worlds that play for GTA soundtrack songs.
  Worlds blend into each other on the song's own section changes and dance to the beat.
- **Drop moments**: a music-video camera with whips, punches and aftershocks.
- **Lyric words** ride on notes; collect a whole line for a bonus.
- Difficulty levels, modifiers (Mirror, Hidden, Fast Scroll, Sudden Death, No Fail), playlists,
  share cards, an intro trailer and a calibration tool.

## Web version vs. full version

The web link runs everything that needs no server: local audio files, the demo track, all worlds and
modes. Fetching songs from **YouTube links**, automatic **synced lyrics** and **MP4 export** need the
small local Python server:

1. Install [Python 3](https://www.python.org/) (and `ffmpeg` for MP4 export).
2. Download this repository.
3. Double-click **`Music Drift.bat`** (Windows), or run `python server.py`, then open http://localhost:8765.

## Project layout

```
index.html        the game page
js/               game, beat analysis, charts, worlds (scenery*.js), effects, tutorial
css/ui.css        interface styles
intro/            the built intro trailer (React + Framer Motion)
server.py         optional local server: YouTube audio, lyrics, MP4 export
tools/            beatmap inspector
tests/            sync and beat-accuracy test suites
docs/             technical notes (beatmap engine, sync architecture)
```

## Credits

Created by **Sarang Chavhan**, built with **Claude** by Anthropic.
Thanks to yt-dlp, ffmpeg, LRCLIB, and the Unbounded and Inter typefaces.

GTA, Grand Theft Auto and related names belong to Rockstar Games. This is a fan project with no
affiliation, and no Rockstar artwork is included.
