// The clock only sorts, the match decides, and one stick cam cannot film twice at the same time.
const assert = require('assert'), { order, choose, covers, canShare, through, follow, onClockOf, decide, samples, doubtful } = require('../src/finder'), T = Date.UTC(2026, 9, 4, 14), M = 6e4;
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
{ // a weak match from another day is not taken by itself, a strong one is (a camera's clock can be wrong)
  const ref = { dur: 60, start: 1.7e12 }, far = strength => ({ role: 'Handcam', dur: 60, start: 1.7e12 + 60 * 864e5, edge: { ok: true, offset: 0, rate: 1, strength } });
  assert.strictEqual(choose(ref, [far(1)]).unsure.length, 1); assert.strictEqual(choose(ref, [far(6)]).take.length, 1);
}
{ // once one clip is found, its clock rules out clips of that camera from another time
  const ref = { dur: 120 }, hit = { start: 1e12, dur: 60, edge: { offset: 10 } };
  assert(canShare(ref, hit, { start: 1e12 + 8e4, dur: 60 })); assert(canShare(ref, hit, { start: null, dur: 60 }));
  assert(!canShare(ref, hit, { start: 1e12 + 6e5, dur: 60 })); assert(!canShare(ref, hit, { start: 1e12 - 6e5, dur: 60 }));
}
{ // cameras decide together: one odd stick cam clip follows the others, clips not looked at too; a mixed camera is looked at fully
  const stick = [.02, .08, .9], odd = [.02, .7, .28], fly = [.02, .95, .03], clip = (cam, chance) => ({ cam, chance });
  assert.deepStrictEqual(decide([clip('a', stick), clip('a', stick), clip('a', stick), clip('a', odd), clip('a'), clip('b', fly), clip('c')]), ['Handcam', 'Handcam', 'Handcam', 'Handcam', 'Handcam', 'Action cam', '']);
  const many = Array.from({ length: 100 }, () => clip('a')); assert.strictEqual(new Set(samples([...many, clip('b')])).size, 7);
  assert.strictEqual(doubtful([clip('a', stick), clip('a', stick), clip('a')]).length, 0); assert.strictEqual(doubtful([clip('a', stick), clip('a', fly), clip('a'), clip('b')]).length, 1);
}
{ // a split goggle recording: the other files are found beside the action cam and, without a place of their own, follow on
  assert.deepStrictEqual(through({ offset: -100, rate: 2 }, { offset: 10, rate: 1.5, places: [5], guess: 1 }), { offset: -80, rate: 3, places: [-90], guess: -98 });
  const dvr = (no, dur, edge) => ({ name: `PICT${no}.AVI`, role: 'DVR', dur, edge }), at = offset => ({ ok: true, offset, rate: 1 });
  const act = { name: 'GX01.MP4', role: 'Action cam', dur: 700, edge: at(-20) };
  const one = dvr('0001', 300), two = dvr('0002', 300, at(300)), three = dvr('0003', 40, { ok: false });
  assert.deepStrictEqual(follow([two, act], [one, three]), [one, three]);
  assert(one.edge.offset === 0 && three.edge.offset === 600 && one.edge.faint && three.edge.faint);
  // recording stopped in between: a short file says nothing about the next one, unless that one names a place shortly after
  const short = dvr('0001', 100, at(0)), full = dvr('0009', 300), later = dvr('0002', 80, { ok: false, places: [500, 104] });
  assert.deepStrictEqual(follow([short, act], [full, dvr('0002', 80, { ok: false })]), []);
  assert.strictEqual(follow([short, act], [later, full]).length, 1); assert.strictEqual(later.edge.offset, 104);
  // nothing beyond what the other camera filmed, and no numbers, no order
  assert.deepStrictEqual(follow([two, { ...act, dur: 320 }], [dvr('0003', 40)]), []);
  assert.deepStrictEqual(follow([two, act], [{ name: 'goggles.avi', role: 'DVR', dur: 300 }]), []);
}
console.log('finder ok');
