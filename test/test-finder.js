// The clock only sorts, the match decides, and one stick cam cannot film twice at the same time.
const assert = require('assert'), { order, choose, covers, onClockOf } = require('../src/finder'), T = Date.UTC(2026, 9, 4, 14), M = 6e4;
const ref = { dur: 120, start: T }, c = (name, min, dur = 120, more) => ({ name, role: 'Handcam', start: T + min * M, dur, ...more });
assert.deepStrictEqual(order(ref, [c('late', 90), c('zone', 61), c('near', 5), c('same', -1), { name: 'none', dur: 9 }]).map(x => x.name), ['same', 'near', 'zone', 'late', 'none']);
const hit = (offset, strength) => ({ still: true, edge: { ok: true, offset, rate: 1, strength } });
const r = choose(ref, [c('weak', 0, 60, hit(0, 1.1)), c('best', 0, 130, hit(-5, 4)), c('no', 0, 60, { edge: { ok: false } }), c('hint', 0, 60, { edge: { ok: false, guess: 3 } }), c('unread', 0), c('beside', 0, 20, hit(300, 3))]);
assert.deepStrictEqual([r.take, r.unsure, r.no].map(l => l.map(x => x.name)), [['best'], ['weak', 'hint'], ['beside', 'no', 'unread']]);
assert.strictEqual(choose(ref, [c('first', 0, 50, hit(0, 2)), c('second', 1, 50, hit(60, 2))]).take.length, 2, 'recording restarted in between');
assert(covers(ref, c('a', 0, 130, hit(-5, 4))) && !covers(ref, c('a', 0, 60, hit(0, 4))));
assert.strictEqual(choose(ref, [c('stick', 0, 60, hit(0, 3)), { ...c('dvr', 0, 60, hit(0, 3)), role: 'DVR' }]).take.length, 2, 'different cameras may film at once');
// Searched from the goggle recording: the action cam becomes the main video, the recording follows with its own clock.
const [dvr, act] = onClockOf({ offset: 10, rate: 1.001 }, [{ offset: 0, rate: 1 }, { offset: 10, rate: 1.001 }]);
assert(act.offset === 0 && act.rate === 1 && Math.abs(dvr.offset + 10 / 1.001) < 1e-9 && Math.abs(dvr.rate - 1 / 1.001) < 1e-9);
console.log('finder ok');
