// Button springs: they arrive, never lean further than 3 px, and turn around without a jump when the pointer leaves halfway.
const assert = require('assert'), { spring, aim } = require('../src/motion');
const r = { left: 100, right: 200, top: 50, bottom: 82, width: 100, height: 32 };
for (let x = 80; x <= 220; x += 3) for (let y = 30; y <= 100; y += 3) { const a = aim(r, x, y); if (a) assert(Math.hypot(a.x, a.y) <= 3.001 && a.s <= 1.05); }
assert.strictEqual(aim(r, 230, 66), null); assert(aim(r, 206, 66).x > 0 && aim(r, 206, 66).s === 1); assert(aim(r, 195, 66, true).s < 1);
const s = { x: 1, v: 0 }; let before = 1, top = 0;
for (let i = 0; i < 6; i++) { spring(s, 1.05, 1 / 60); before = s.x; }
assert(s.x > 1.005 && s.x < 1.05 && s.v > 0, 'still growing');
const v = s.v; spring(s, 1, 1 / 240); assert(Math.abs(s.x - before) < .004 && Math.abs(s.v - v) < .1, 'turns around smoothly');
for (let i = 0; i < 60; i++) { spring(s, 1, 1 / 60); top = Math.max(top, s.x); }
assert(Math.abs(s.x - 1) < .001 && top < 1.06, 'comes to rest');
const late = { x: 0, v: 0 }; for (let i = 0; i < 30; i++) spring(late, 1, .2); assert(Math.abs(late.x - 1) < .01, 'stable with late frames');
console.log('motion ok');
