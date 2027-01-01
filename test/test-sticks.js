// Stick overlay: from known stick movements to turn rates and back, disarmed sticks, stick modes, export plan.
const assert = require('assert'), S = require('../src/sticks'), Sponsor = require('../src/sponsor');
const near = (a, b, e, what) => assert(Math.abs(a - b) < e, `${what}: ${a} instead of ${b}`), rate = s => 70 * s + 600 * s * Math.abs(s);
(async () => {
  for (const s of [-1, -.5, -.1, 0, .2, .7, 1]) near(S.stick(rate(s)), s, 1e-9, 'rates curve');
  // A quad with its camera tilted by 25° does a roll, a pull back and a yaw turn at 1, 3 and 5 s, with the throttle at 75 %.
  const { flight, HZ } = await import('../src/flight/sticks.mjs'), n = 7000, a = 25 * Math.PI / 180, on = (i, t) => i >= t * 1000 && i < t * 1000 + 1000, st = { n, info: { mode: 'spannung' }, armed: new Uint8Array(n).fill(1, 0, 6500), throttle: new Float32Array(n).fill(.75), roll: new Float32Array(n), pitch: new Float32Array(n), yaw: new Float32Array(n) };
  for (let i = 0; i < n; i++) { const r = on(i, 1) ? rate(.8) : 0, y = on(i, 5) ? rate(-.6) : 0; st.roll[i] = r * Math.cos(a) - y * Math.sin(a); st.yaw[i] = r * Math.sin(a) + y * Math.cos(a); st.pitch[i] = on(i, 3) ? rate(.5) : 0; }
  const d = flight(st, .5), o = { ...S.PLAIN, angle: 25 }, p = t => S.at(d, t + .5, o);
  assert.strictEqual(d.roll.length, Math.ceil(7.5 * HZ));
  near(p(1.5).roll, .8, .01, 'roll'); near(p(1.5).yaw, 0, .01, 'roll must not move yaw');
  near(p(5.5).yaw, -.6, .01, 'yaw'); near(p(5.5).roll, 0, .01, 'yaw must not move roll');
  near(p(3.5).pitch, -.5, .01, 'pulling back is down'); near(p(3.5).throttle, .5, .01, 'throttle');
  assert.deepStrictEqual(S.place(p(6.8), 2), [0, -1, 0, 0], 'motors off: sticks at rest');
  assert.strictEqual(S.at(d, 9, o), null); assert.strictEqual(S.at(d, -1, o), null);
  assert.deepStrictEqual([1, 2, 3, 4].map(m => S.place({ yaw: .1, throttle: .2, roll: .3, pitch: .4 }, m)), [[.1, .4, .3, .2], [.1, .2, .3, .4], [.3, .4, .1, .2], [.3, .2, .1, .4]]);
  // The trail: where the sticks were before, newest first, and nothing from before the video.
  const tail = S.live(d, 2, { ...o, show: 'trail', trail: 80, tail: 10 }); assert.strictEqual(tail[4].length, 30); assert.deepStrictEqual(tail[4][14], S.live(d, 1.5, o), 'half a second ago'); assert.strictEqual(S.live(d, 2, o).length, 4);
  assert.strictEqual(S.live(d, .1, { ...o, show: 'trail', trail: 80, tail: 10 })[4].length, 3); assert.strictEqual(S.live(d, 9, { ...o, show: 'trail' }), null); assert.deepStrictEqual(S.live(d, 2, { look: 'round', mode: 2, angle: 25, travel: 100 }), S.live(d, 2, o), 'older projects');
  const it = Sponsor.create('s', { sticks: o, continuous: true, in: { type: 'none' }, out: { type: 'none' } });
  const [l] = Sponsor.plan([it], 2, 30, 1920, 1080, (_, t) => t < 1 ? [0, 0, 0, 0] : t < 1.5 ? [0, .5, 0, 0] : null);
  assert.deepStrictEqual(l.runs.map(r => r.count), [30, 15], 'one picture per stick position, none after the end'); assert.strictEqual(l.to, 45);
  assert.strictEqual(require('fs').readFileSync(require.resolve('../src/flight/glyphs.json'), 'utf8'), require('../scripts/osd-patterns')(), 'glyphs.json is not what scripts/osd-patterns.js draws');
  { // breakup: torn pictures and impossible jumps are left out and bridged, a real roll stays
    const { cleanMotion } = await import('../src/flight/motion.mjs'), m = Array.from({ length: 150 }, (_, i) => ({ t: i / 30, roll: i >= 100 && i < 112 ? 800 : 0, pitch: i < 60 ? 100 : 200, yaw: 0, zoom: 0, shift: .01, conf: 1 })), rough = m.map(() => Array(24).fill(6));
    for (let i = 50; i < 70; i++) { rough[i][3] = rough[i][4] = 40; Object.assign(m[i], { roll: i % 2 ? 1500 : -1200, pitch: -900, yaw: i % 3 ? 1700 : -300 }); } Object.assign(m[130], { roll: -1500, yaw: 1500 });
    const c = cleanMotion(m, rough); assert(c.slice(0, 95).every(x => Math.abs(x.roll) < 1 && Math.abs(x.yaw) < 1 && x.pitch >= 99 && x.pitch <= 201), 'breakup moves the sticks'); assert(c[60].pitch > 120 && c[60].pitch < 180, 'from one average to the other');
    assert(c.slice(102, 110).every(x => x.roll === 800), 'a roll stays'); assert(Math.abs(c[130].roll) < 1, 'a single jump'); assert.strictEqual(c.length, m.length);
  }
  console.log('sticks ok');
})().catch(e => { console.error(e); process.exit(1); });
