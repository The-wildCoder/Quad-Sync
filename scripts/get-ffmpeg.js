// Runs after `npm install`: fetches the FFmpeg program for this system into the folder ffmpeg, with its license. Only the exact files below are accepted.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), { createHash } = require('crypto');
const FROM = 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1', TO = path.join(__dirname, '../ffmpeg');
const SHA256 = { // of the unpacked program
  'win32-x64': '04e1307997530f9cf2fe35cba2ca7e8875ca91da02f89d6c7243df819c94ad00',
  'linux-x64': 'e7e7fb30477f717e6f55f9180a70386c62677ef8a4d4d1a5d948f4098aa3eb99',
  'darwin-x64': 'ebdddc936f61e14049a2d4b549a412b8a40deeff6540e58a9f2a2da9e6b18894',
  'darwin-arm64': 'a90e3db6a3fd35f6074b013f948b1aa45b31c6375489d39e572bea3f18336584'
};
const hash = b => createHash('sha256').update(b).digest('hex');
async function load(name) {
  for (let i = 1; ; i++) try { const r = await fetch(`${FROM}/${name}`); if (!r.ok) throw new Error(`HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer()); }
  catch (e) { if (i === 4) throw new Error(`${name} could not be downloaded: ${e.message}`); await new Promise(r => setTimeout(r, i * 3000)); }
}
(async () => {
  // npm_config_arch: the Mac package for Apple silicon is built on an Intel Mac.
  const system = `${process.platform}-${process.env.npm_config_arch || process.arch}`, want = SHA256[system], file = path.join(TO, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
  if (!want) return console.warn(`There is no FFmpeg for ${system}. Put the program into ${TO} yourself.`);
  if (fs.existsSync(file) && hash(fs.readFileSync(file)) === want) return;
  const [program, license, readme] = await Promise.all([load(`ffmpeg-${system}.gz`), load(`${system}.LICENSE`), load(`${system}.README`)]), data = zlib.gunzipSync(program);
  if (hash(data) !== want) throw new Error(`The FFmpeg download for ${system} is not the expected file.`);
  fs.mkdirSync(TO, { recursive: true });
  fs.writeFileSync(path.join(TO, 'LICENSE'), license); fs.writeFileSync(path.join(TO, 'README'), readme); fs.writeFileSync(file, data, { mode: 0o755 }); fs.chmodSync(file, 0o755);
  console.log(`FFmpeg for ${system} is ready.`);
})().catch(e => { console.error(e.message); process.exit(1); });
