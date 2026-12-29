// Cache folder: unfinished and long unused files go, fresh ones stay.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { tidy } = require('../src/tidy');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quad-tidy-')), at = f => path.join(dir, f);
try {
  for (const f of ['fresh', 'old', 'broken.part']) fs.writeFileSync(at(f), 'x');
  const t = new Date(Date.now() - 15 * 864e5); fs.utimesSync(at('old'), t, t);
  tidy(dir); assert.deepStrictEqual(fs.readdirSync(dir), ['fresh']); console.log('tidy ok');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
