// The cleanup finds the fastest way to compute by itself, and says beforehand how long it will take.
const assert = require('assert'), { fastest, stopwatch } = require('../src/cleanup-speed');
const run = async (speeds, { most = 3, odd = [], memory = {} } = {}) => {
  const asked = [], o = { ways: ['a', 'b', 'c'], most, save() {}, alike: async way => !odd.includes(way), measure: async (way, n) => { asked.push(`${way} ${n}`); const s = speeds[`${way} ${n}`]; if (s instanceof Error) throw s; return s ?? 9; } };
  try { await fastest(memory, o); } catch (e) { memory.error = e.message; } return { ...memory, asked };
};
(async () => {
  let r = await run({ 'a 1': 1, 'b 1': .5, 'c 1': .8, 'b 2': .3, 'b 3': .29 }); assert.deepStrictEqual([r.way, r.parts, r.ready], ['b', 2, true]); // three gain nearly nothing
  r = await run({ 'a 1': 1, 'b 1': .2 }, { odd: ['b'] }); assert.deepStrictEqual([r.way, r.parts], ['a', 1]); // fast, but draws something else
  r = await run({ 'a 1': 1, 'b 1': .95 }, { most: 1 }); assert.strictEqual(r.way, 'a'); // not worth a change
  r = await run({ 'a 1': 1, 'b 1': new Error('crash'), 'c 1': .5 }, { most: 1 }); assert.strictEqual(r.way, 'c');
  r = await run({ 'a 1': new Error('crash'), 'b 1': new Error('crash'), 'c 1': new Error('crash') }); assert.deepStrictEqual([r.way, r.parts], ['a', 1]);
  r = await run({ 'a 1': .1, 'b 1': .4, 'c 1': 1 }, { odd: ['a'], most: 1 }); assert.strictEqual(r.way, 'b'); // also the first one has to draw the right picture
  const memory = {}; r = await run({ 'a 1': 1, 'b 1': new Error('Cancelled.') }, { memory }); assert.deepStrictEqual([r.error, r.ready], ['Cancelled.', undefined]);
  delete memory.error; r = await run({ 'b 1': .5, 'c 1': 2 }, { memory, most: 1 }); assert.deepStrictEqual([r.way, r.asked], ['b', ['b 1', 'c 1']]); // goes on where it was cancelled
  let t = 0; const w = stopwatch(() => t); w.see([0, 0]); for (let i = 1; i <= 10; i++) { t = 5 + i; w.see([i / 10, i / 10]); } // 5 s to load, then 100 pictures in 10 s
  const { start, each } = w.end(100); assert(Math.abs(start - 5) < 1e-9 && Math.abs(each - .1) < 1e-9, `${start} ${each}`);
  console.log('cleanup speed ok');
})().catch(e => { console.error(e); process.exit(1); });
