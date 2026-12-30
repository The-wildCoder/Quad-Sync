// Where the FFmpeg program lies. scripts/get-ffmpeg.js puts it there; in the installed app it is outside the archive so that it can be started.
const path = require('path');
module.exports = path.join(__dirname, '../ffmpeg', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg').replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');
