// The cut: scenes on the shared (synchronized) clock of all videos, transitions between them, and keyframes. Pure logic for preview, timeline, export and tests.
const Edit = (() => {
  // name in the interface -> name of FFmpeg's xfade
  const TRANSITIONS = { fade: 'Crossfade', fadeblack: 'Fade to black', fadewhite: 'Flash', wipeleft: 'Wipe', slideleft: 'Slide', slideup: 'Slide up', circleopen: 'Circle', zoomin: 'Zoom' };
  const PROPS = { scale: 1, x: 0, y: 0, opacity: 1 }, SHORT = .1;
  /** Scenes as they are played: [{ a, b, tr, d, at, k }]. a, b: shared clock; at: time in the finished video; d: overlap with the scene before. */
  function play(sections, lo, hi) {
    const out = [];
    (sections || [{ a: lo, b: hi }]).forEach((s, k) => {
      const a = Math.max(lo, s.a), b = Math.min(hi, s.b), last = out.at(-1);
      if (b - a < .02) return;
      const d = last && s.tr ? Math.max(0, Math.min(s.tr.d, (b - a) / 2, (last.b - last.a) / 2)) : 0;
      out.push({ a, b, vol: s.vol, tr: d > .03 ? s.tr.type : null, d: d > .03 ? d : 0, at: last ? last.at + last.b - last.a - (d > .03 ? d : 0) : 0, k });
    });
    return out;
  }
  const long = list => list.length ? list.at(-1).at + list.at(-1).b - list.at(-1).a : 0;
  /** Index of the scene that is on at time t of the finished video. During a transition the new scene is on. */
  const sceneAt = (list, t) => { let i = 0; while (i < list.length - 1 && list[i + 1].at <= t + 1e-6) i++; return i; };
  const toShared = (list, t) => { const s = list[sceneAt(list, t)]; return s ? s.a + t - s.at : t; };
  const clean = s => ({ a: s.a, b: s.b, ...(s.tr && { tr: { ...s.tr } }), ...(s.vol && { vol: { ...s.vol } }) });
  /** Loudness of a clip in one scene, in percent. */
  const volume = (scene, c) => scene?.vol?.[c.uid] ?? c.vol;
  /** All edits return new sections and leave the old ones alone. */
  function split(sections, lo, hi, t) {
    const list = play(sections, lo, hi), i = sceneAt(list, t), s = list[i], at = s && s.a + t - s.at;
    if (!s || at < s.a + SHORT || at > s.b - SHORT) return null;
    const all = (sections || [{ a: lo, b: hi }]).map(clean), o = all[s.k];
    all.splice(s.k, 1, { ...o, b: at }, { a: at, b: o.b, ...(o.vol && { vol: { ...o.vol } }) });
    return all;
  }
  function remove(sections, k) {
    if (!sections || sections.length < 2) return null;
    const all = sections.map(clean); all.splice(k, 1); delete all[0].tr;
    return all;
  }
  function move(sections, from, to) {
    const all = sections.map(clean), [s] = all.splice(from, 1); all.splice(to, 0, s); delete all[0].tr;
    return all;
  }
  /** Drags one end of a scene. It may bring back what was cut away. */
  function trim(sections, lo, hi, k, side, value) {
    const all = (sections || [{ a: lo, b: hi }]).map(clean), s = all[k], a = Math.max(lo, s.a), b = Math.min(hi, s.b);
    all[k] = side ? { ...s, a, b: Math.max(a + SHORT, Math.min(hi, value)) } : { ...s, b, a: Math.min(b - SHORT, Math.max(lo, value)) };
    return all;
  }

  /* keyframes: c.keys = { scale: [[t, v, ease]], ... }, t in seconds of the file; without keyframes c.tf holds the value */
  const smooth = u => u * u * (3 - 2 * u);
  function value(c, prop, t) {
    const k = c.keys?.[prop];
    if (!k?.length) return c.tf?.[prop] ?? PROPS[prop];
    if (t <= k[0][0]) return k[0][1];
    for (let i = 1; i < k.length; i++) if (t < k[i][0]) { const [a, v, e] = k[i - 1], u = (t - a) / (k[i][0] - a); return v + (k[i][1] - v) * (e === 'linear' ? u : smooth(u)); }
    return k.at(-1)[1];
  }
  const moving = c => Object.values(c.keys || {}).some(k => k.length > 1), changed = c => Object.keys(PROPS).some(p => c.keys?.[p]?.length || (c.tf?.[p] ?? PROPS[p]) !== PROPS[p]);
  function setKey(c, prop, t, v, ease = 'smooth') {
    const k = [...(c.keys?.[prop] || [])], i = k.findIndex(x => Math.abs(x[0] - t) < .02);
    if (i < 0) k.push([t, v, ease]); else k[i] = [k[i][0], v, k[i][2]];
    c.keys = { ...c.keys, [prop]: k.sort((a, b) => a[0] - b[0]) };
  }
  function dropKeys(c, t) {
    const keys = {};
    for (const [p, k] of Object.entries(c.keys || {})) { const left = k.filter(x => Math.abs(x[0] - t) >= .02); if (left.length) keys[p] = left; else c.tf = { ...c.tf, [p]: k[0][1] }; }
    c.keys = keys;
  }
  const times = c => [...new Set(Object.values(c.keys || {}).flat().map(x => x[0]))].sort((a, b) => a - b);
  /** The same curve as an FFmpeg expression of t. when = second of the file -> second in the graph. */
  function expression(c, prop, when) {
    const k = c.keys?.[prop], n = v => +v.toFixed(5);
    if (!k?.length) return String(n(c.tf?.[prop] ?? PROPS[prop]));
    let e = String(n(k.at(-1)[1]));
    for (let i = k.length - 1; i > 0; i--) {
      const [t0, v0, ease] = k[i - 1], a = when(t0), b = when(k[i][0]), u = `((t-${n(a)})/${n(b - a)})`, d = n(k[i][1] - v0);
      const run = !d ? n(v0) : `(${n(v0)}+(${d})*${ease === 'linear' ? u : `${u}*${u}*(3-2*${u})`})`;
      e = `if(lt(t,${n(b)}),${run},${e})`;
    }
    return `if(lt(t,${n(when(k[0][0]))}),${n(k[0][1])},${e})`;
  }
  /** Estimates how long a job still takes: call it with the finished share (0..1) and the time in ms, returns seconds or null while it is too early. */
  function remaining() {
    let first = null, last = null, speed = null;
    return (p, now) => {
      if (first === null) { first = last = [p, now]; return null; }
      const dt = now - last[1];
      if (dt >= 400) { const v = Math.max(0, p - last[0]) / dt, k = 1 - Math.exp(-dt / 5000); speed = speed === null ? v : speed + (v - speed) * k; last = [p, now]; }
      const mean = (p - first[0]) / (now - first[1]);
      if (now - first[1] < 1500 || !(mean > 0)) return null;
      // Scenes differ in how fast they render: the average is steady, the last seconds react.
      return (1 - p) / ((mean + (speed || mean)) / 2) / 1000;
    };
  }
  /**
   * Loudness of the quad in a piece: pcm at 8 kHz without rumble. The 70 % loudest 0.4 s window counts, so neither pauses nor
   * single clicks (switches, hands on the radio) decide. Returns dB of full scale, -Infinity for silence.
   */
  function loudness(pcm) {
    const W = 3200, all = [];
    for (let i = 0; i + W <= pcm.length || !i && pcm.length; i += W) { let e = 0; const n = Math.min(W, pcm.length - i); for (let k = i; k < i + n; k++) e += pcm[k] * pcm[k]; const d = 10 * Math.log10(e / n / 32768 ** 2 + 1e-12); if (d > -72) all.push(d); }
    return all.length ? all.sort((a, b) => a - b)[Math.min(all.length - 1, Math.floor(all.length * .7))] : -Infinity;
  }
  /** Volume in percent that makes both quads easy to hear: the far microphone comes up almost to the level of the camera on the drone.
   * That camera is close to the motors, so a quiet piece means they are off and it stays quiet. */
  const mix = (far, db) => db === -Infinity ? null : Math.max(5, Math.min(far ? 1000 : 150, Math.round(100 * 10 ** (((far ? -20 : -16.5) - db) / 20) / 5) * 5));
  return { loudness, mix, remaining, volume, TRANSITIONS, PROPS, play, long, sceneAt, toShared, split, remove, move, trim, value, moving, changed, setKey, dropKeys, times, expression };
})();
if (typeof module !== 'undefined') module.exports = Edit;
