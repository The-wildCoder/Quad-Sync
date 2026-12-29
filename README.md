<p align="center"><img src="icon-192.png" width="96" alt=""></p>
<h1 align="center">Quad Sync</h1>
<p align="center">Sync and edit the action cam, stick cam and goggle DVR of your FPV flights.</p>

![Editor](docs/editor.png)

Quad Sync lines up all recordings of one flight by itself and turns them into a finished 9:16 or 16:9 video. Everything runs on your computer; no video is uploaded.

## Features

- **Automatic sync** by motor pitch, camera movement and the hands on the sticks. It corrects the inexact clock of goggle recorders, repairs jumps in it, falls back to the take-off and says so when recordings do not belong to the same flight.
- **Match clips**: drop one clip and a whole folder of others, and it finds the ones from the same flight. A small network recognizes DVR, action cam and stick cam.
- **Editor**: right-click menu for everything, split, ripple, roll, slip and slide, markers, magnetic or free timeline, speed ramps and backwards, 8 transitions, keyframes, crop, blur, sharpen, volume points, tone, undo.
- **Layouts**: big + small, picture in picture, split screen and your own.
- **Cleanup**: a neural network removes lines, noise and wrong colours from analog DVR recordings. Two strengths: Low clean stays natural, High clean also removes static and black and white specks but can look AI-generated. A divider in the preview compares before and after. Runs on the graphics card; without a suitable one it is very slow.
- **Sticks**: shows your stick movements without a stick cam, calculated from how the quad turns and how the battery voltage on the display drops.
- **Texts and logos** with animations.
- **Sound**: volume from 0 to 1000 % per piece, automatic balance between drone and stick cam, your own music. One-sided DVR sound plays on both ears.
- **Export** as MP4, MOV, MKV, WebM, GIF or MP3.
- **Projects** that save themselves, light and dark theme, English, Deutsch, Español, Français.

![Sync](docs/sync.png)

## Install (Windows)

Download `Quad Sync Setup` from the **Releases** page of this repository and run it.
The installer is not signed, so Windows SmartScreen may show a warning.

## Quick start

1. Press **Add videos**, or drop your recordings into the window.
2. Check the camera type of each clip in the side panel.
3. Press **Sync videos** at the top.
4. Pick a layout, cut, add texts or music.
5. Press **Export**.

## Run from source

Needs [Node.js](https://nodejs.org) 22 or newer.

```
npm install
npm start
npm test
npm run dist
```

`npm run dist` builds the Windows installer into `dist`. If it fails with a "symbolic link" error, run `build-installer.bat` instead; it asks for admin rights.
`build-web.bat` packs a smaller web version that syncs by sound only.

## Code

| File | Purpose |
|---|---|
| `main.js` | Electron main process, FFmpeg, search for matching clips |
| `index.html`, `editor.js`, `timeline.js` | Interface, preview, timeline |
| `core.js`, `edit.js` | Layouts, scenes, transitions, keyframes and the export graph |
| `sync.js`, `sync-worker.js` | Synchronization |
| `classify.js`, `classify.json`, `finder.js` | Camera recognition and **Match clips** |
| `sponsor.js`, `sponsor-ui.js`, `library.js` | Logos and texts |
| `music.js`, `projects.js`, `settings.js` | Music, projects, settings |
| `sticks.js`, `sticks-ui.js`, `flight-main.js`, `flight/` | Stick overlay: reads turning and battery voltage from the video (code comments there are in German) |
| `cleanup-ui.js`, `cleanup-main.js`, `cleanup/` | Cleanup: pane, process and networks (`model.onnx`, and `specks.onnx`, which also removes black and white specks) |
| `cleanup/training/` | How the network was trained and exported (Python with PyTorch, not needed to run the app) |
| `tidy.js` | Keeps the cache folders small |
| `i18n.js` | Translations, one line per text: `EN\|DE\|ES\|FR` |

## Known limits

- Sync reads the first 30 minutes of each video.
- Camera recognition was trained on few recordings, for the stick cam on just one. The menu on each clip corrects it.
- The preview shows the outgoing scene of a transition as a still picture; the export blends both moving pictures.
- Texts, music and markers stay at their time when you cut the video.
- Pieces that play backwards look choppy and are silent in the preview; the export is smooth and has their sound.
- Tested on Windows only.

## License

[GPL-3.0](LICENSE). Bundled programs have their own licenses, see [THIRD-PARTY.md](THIRD-PARTY.md).
