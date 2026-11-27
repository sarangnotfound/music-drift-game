# Ground-truth beat files

Put hand-checked beat annotations here. `node tests/beat-accuracy.js` scores the game's beat
tracker against every `*.json` file in this folder, and fails if a song drops below its `minF`
(default 0.90).

How to make one:
1. Open `http://localhost:8765/tools/inspector.html` (game server running) and load the song.
2. Correct the beats by ear: tick "Click on beats" and play. Then drag, add (`A`)
   or delete (`Del`) beats until every click sits on the beat. Use the spectrogram and onset
   envelope to place them precisely.
3. Press **Export → Ground-truth file** and save the JSON into this folder.

The file records where its audio came from (`audio`): a YouTube link (fetched again through the
game server's cache), the demo track, a synthetic preset, or a local file. For a local file, copy
the audio next to the JSON under the same name as `audio.name`.

Format:
```json
{ "format": "music-drift-truth", "version": 1, "title": "...", "audio": { "kind": "yt", "url": "..." },
  "truth": [0.512, 0.981, ...], "minF": 0.9 }
```
A plain JSON array of seconds, or a text file with one time per line, can also be imported in the
inspector, but CLI scoring needs the `audio` field.
