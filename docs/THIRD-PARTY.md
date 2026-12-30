# Third-party software

Everything listed here keeps its own license. The PolyForm Noncommercial License of QuadSync does not apply to it.

Quad Sync starts FFmpeg and FFprobe as separate programs and ships them in the installer.

| Software | License | Source |
|---|---|---|
| FFmpeg (through `ffmpeg-static`) | GPL-3.0-or-later | https://github.com/eugeneware/ffmpeg-static, https://ffmpeg.org |
| FFprobe (through `ffprobe-static`) | package MIT, program under FFmpeg's license | https://github.com/joshwnj/ffprobe-static, https://ffmpeg.org |
| mediabunny, @mediabunny/aac-encoder, @mediabunny/mp3-encoder (web and Android) | MPL-2.0; the encoders contain FFmpeg and LAME parts under the LGPL | https://github.com/Vanilagy/mediabunny |
| gifenc (web and Android) | MIT | https://github.com/mattdesl/gifenc |
| electron-updater | MIT | https://github.com/electron-userland/electron-builder |
| ONNX Runtime (`onnxruntime-node`) | MIT | https://github.com/microsoft/onnxruntime |
| DirectML (`DirectML.dll`, comes with ONNX Runtime) | Microsoft DirectML license, proprietary, redistributable | https://www.nuget.org/packages/Microsoft.AI.DirectML |
| Electron | MIT, with Chromium and others | https://github.com/electron/electron |
| electron-builder (build only) | MIT | https://github.com/electron-userland/electron-builder |

The character patterns in `src/flight/glyphs.json`, used to read the on-screen display, follow the OSD fonts of Betaflight (GPL-3.0, https://github.com/betaflight/betaflight).

The installed app contains the license files of Electron and Chromium next to `Quad Sync.exe`.
