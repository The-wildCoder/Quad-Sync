const fs = require('fs'), path = require('path');

// Every file here can be made again from the video, and that happens by itself when it is needed.
// So files unused for 14 days go, then the oldest ones above 5 GB.
exports.tidy = function tidy(dir, now = Date.now()) {
  fs.mkdirSync(dir, { recursive: true });
  let room = 5e9;
  const files = fs.readdirSync(dir).map(f => { const p = path.join(dir, f), s = fs.statSync(p); return { p, size: s.size, used: s.mtimeMs }; }).sort((a, b) => b.used - a.used);
  for (const { p, size, used } of files) {
    room -= size;
    if (/\.part/.test(p) || now - used > 14 * 864e5 || room < 0) try { fs.rmSync(p); } catch {} // still open somewhere
  }
};
