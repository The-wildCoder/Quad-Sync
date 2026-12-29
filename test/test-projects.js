const { projects } = require('../src/projects-main'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qs-projects-')), p = projects(path.join(dir, 'own')), text = n => JSON.stringify({ app: 'Quad Sync', name: n, clips: [{}, {}] });
assert.deepStrictEqual(p.list(), []);
const a = p.save({ name: 'Flight: "1"?', text: text('a') }), b = p.save({ name: 'Flight: "1"?', text: text('b') });
assert(a !== b && p.own(a)); // the same name never overwrites another project
assert.strictEqual(p.save({ file: a, name: 'Renamed', text: text('Renamed') }), a);
assert.deepStrictEqual(p.list().map(e => [e.name, e.videos]), [['Renamed', 2], ['Flight: "1"?', 2]]);
const outside = path.join(dir, 'mine.quadsync'); fs.writeFileSync(outside, JSON.stringify({ app: 'Quad Sync', clips: [] }));
p.read(outside); assert(p.list()[0].name === 'mine' && !p.own(outside));
fs.writeFileSync(path.join(dir, 'x.quadsync'), '{"app":"other"}'); assert.throws(() => p.read(path.join(dir, 'x.quadsync')), /not a Quad Sync/);
p.forget(outside); assert(fs.existsSync(outside) && p.list().length === 2);
fs.rmSync(b); assert.strictEqual(p.list().length, 1); // deleted elsewhere
fs.writeFileSync(path.join(dir, 'own', 'recent.json'), 'broken'); assert.deepStrictEqual(p.list(), []);
fs.rmSync(dir, { recursive: true }); console.log('projects ok');
