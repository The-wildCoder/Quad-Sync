# QuadSync
<p align="center">
  <img src="src/icon.ico" width="70" alt="QuadSync Logo">
</p>

<div align="center">

**FPV Video Editing & Synchronization Tool.**

[![Discord](https://img.shields.io/badge/Discord-Join%20our%20Community-5865F2?logo=discord&logoColor=white)](https://discord.gg/kyX6gSB6MU)
[![Download](https://img.shields.io/badge/Download-Latest%20Release-2ea44f?logoColor=white)](https://github.com/The-wildCoder/Quad-Sync/releases)
[![License](https://img.shields.io/badge/License-PolyForm%20Noncommercial-blue)](LICENSE)

</div>

Quad Sync lines up all recordings of one flight by itself and turns them into a finished 9:16 or 16:9 video.

![Editor](docs/editor.png)

Everything runs on your computer; no video is uploaded.

## Features

- **Automatic sync** by motor pitch, camera movement and the hands on the sticks. It corrects the inexact clock of goggle recorders, repairs jumps in it, falls back to the take-off and says so when recordings do not belong to the same flight.
- **Match clips**: drop one clip and a whole folder of others, and it finds the ones from the same flight. A small network recognizes DVR, action cam and stick cam.
- **Editor**: right-click menu for everything, split, ripple, roll, slip and slide, markers, magnetic or free timeline, speed ramps and backwards, 8 transitions, keyframes, crop, blur, sharpen, volume points, tone, undo.
- **Layouts**: big + small, picture in picture, split screen and your own, with logos, images and texts.
- **Cleanup**: a neural network removes lines, noise and wrong colours from analog DVR recordings. Three models: Lux stays natural, Miko also removes static and black and white specks, and Soren 1.1, the newest and best, additionally repairs badly damaged spots with the pictures before and after. A divider in the preview compares before and after. Runs on the graphics card; without a suitable one it is very slow.
- **Sticks**: shows your stick movements without a stick cam, calculated from how the quad turns and how the battery voltage on the display drops.
- **Texts, logos and images** with animations.
- **Sound**: volume from 0 to 1000 % per piece, automatic balance between drone and stick cam, your own music. One-sided DVR sound plays on both ears.
- **Export** as MP4, MOV, MKV, WebM, GIF or MP3.
- **Projects** that save themselves, light and dark theme, English, Deutsch, Español, Français.

![Sync](docs/sync.png)

## Install

Download from the **Releases** page of this repository:

| System | File |
|---|---|
| Windows | `…-win-x64.exe` |
| macOS, Apple silicon | `…-mac-arm64.dmg` |
| macOS, Intel | `…-mac-x64.dmg` |
| Linux | `…-linux-x86_64.AppImage` or `…-linux-amd64.deb` |
| Android 10 or newer | `…-android.apk` |
| iPhone, iPad | open [quadsync.space](https://quadsync.space) in Safari, then **Share → Add to Home Screen** |

The packages are not signed by Microsoft or Apple, so Windows SmartScreen may show a warning.
On macOS, open the app once, then allow it under **System Settings → Privacy & Security → Open Anyway**.

## Web and Android

Both run entirely on the device and have the features of the desktop app. Projects, videos, logos and music
are kept in the app's own storage on the phone; nothing is uploaded. They need iOS 17 or Android 10 or newer.
On an iPhone, add the page to the Home Screen, so Safari does not clear the storage. Analyzing and exporting take
longer than on a computer. Cleanup needs a browser that can use the graphics chip (WebGPU); without it, it is not practical.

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

`npm run dist` builds the Windows installer into `dist`. If it fails with a "symbolic link" error, run `scripts/build-installer.bat` instead; it asks for admin rights.
`npm run web` packs the web version into `web-upload/`. The `src/web*.js` files stand in for the desktop parts.
`node android/build.js` builds the Android app; it needs the Android SDK, a JDK and your own signing key.
A version tag (`v*`) builds the Windows, Linux and macOS packages on GitHub.

## Code

The app is in `src`, the tests are in `test`, the build steps in `scripts` and the Android shell in `android`.

| File in `src` | Purpose |
|---|---|
| `main.js` | Electron main process, FFmpeg, search for matching clips |
| `index.html`, `editor.js`, `timeline.js` | Interface, preview, timeline |
| `core.js`, `edit.js` | Layouts, scenes, transitions, keyframes and the export graph |
| `sync.js`, `sync-worker.js` | Synchronization |
| `classify.js`, `classify.json`, `finder.js`, `pace.js` | Camera recognition, **Match clips** and its time left |
| `sponsor.js`, `sponsor-ui.js`, `library.js` | Logos, images and texts |
| `music.js`, `projects.js`, `settings.js` | Music, projects, settings |
| `sticks.js`, `sticks-ui.js`, `flight-main.js`, `flight/` | Stick overlay: reads turning and battery voltage from the video (code comments there are in German) |
| `cleanup-ui.js`, `cleanup-main.js`, `cleanup-speed.js`, `cleanup/` | Cleanup: pane, processes, speed test and networks (`graph.mjs` fits them to WebGPU; `model.onnx`, and `specks.onnx`, which also removes black and white specks) |
| `tools/cleanup-training/` | How the network was trained and exported (Python with PyTorch, not needed to run the app) |
| `tidy.js` | Keeps the cache folders small |
| `i18n.js` | Translations, one line per text: `EN\|DE\|ES\|FR` |

## Known limits

- Sync reads the first 30 minutes of each video.
- Cleanup does not run on Macs with an Intel chip.
- Camera recognition was trained on few recordings, for the stick cam on just one. The menu on each clip corrects it.
- The preview shows the outgoing scene of a transition as a still picture; the export blends both moving pictures.
- Texts and music stay at their time when you cut the video.
- The desktop app has been used on Windows only. The Linux and macOS packages are built automatically and have not been tried by hand.

## License

**The software: free to use, not to sell.** QuadSync is source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE), with an [additional permission](NOTICE) to run it for any purpose:

| | Allowed? |
|---|---|
| Use the app, also for videos you are paid for | yes, free of charge |
| Read and change the code, and share it for free | yes, with the license and the notice |
| Sell QuadSync, its code or a changed version, or make money with it in another way (paid download, subscription, paid service, advertising, part of a product that is sold) | no, only with written permission |


**What you create with it: free.** The licensor claims no rights in your videos, sounds, GIFs, pictures and project files. Everything of QuadSync that becomes part of them (the drawing of the stick overlay, text styles, layouts, transitions and animations) is dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), as far as the licensor holds rights in it. You may use, change and sell your results without naming QuadSync.

**What comes from others: their terms.** Your recordings, music, logos, images and the fonts of your device keep their own rights. Bundled programs, libraries and data keep their own licenses, see [THIRD-PARTY.md](docs/THIRD-PARTY.md).

Versions that were already published stay available under the license they were published with.
