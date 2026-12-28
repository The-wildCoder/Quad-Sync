# Third-party software

Quad Sync starts FFmpeg and FFprobe as separate programs and ships them in the installer.

| Software | License | Source |
|---|---|---|
| FFmpeg (through `ffmpeg-static`) | GPL-3.0-or-later | https://github.com/eugeneware/ffmpeg-static, https://ffmpeg.org |
| FFprobe (through `ffprobe-static`) | package MIT, program under FFmpeg's license | https://github.com/joshwnj/ffprobe-static, https://ffmpeg.org |
| mediabunny, @mediabunny/aac-encoder, @mediabunny/mp3-encoder (web and Android) | MPL-2.0; the encoders contain FFmpeg and LAME parts under the LGPL | https://github.com/Vanilagy/mediabunny |
| gifenc (web and Android) | MIT | https://github.com/mattdesl/gifenc |
| electron-updater | MIT | https://github.com/electron-userland/electron-builder |
| Electron | MIT, with Chromium and others | https://github.com/electron/electron |
| electron-builder (build only) | MIT | https://github.com/electron-userland/electron-builder |

The installed app contains the license files of Electron and Chromium next to `Quad Sync.exe`.
