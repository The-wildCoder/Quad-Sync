// The cut: scenes on the shared (synchronized) clock of all videos, transitions between them, and keyframes. Pure logic for preview, timeline, export and tests.
const Edit = (() => {
  // name in the interface -> name of FFmpeg's xfade
  const TRANSITIONS = { fade: 'Crossfade', fadeblack: 'Fade to black', fadewhite: 'Flash', wipeleft: 'Wipe', slideleft: 'Slide', slideup: 'Slide up', circleopen: 'Circle', zoomin: 'Zoom' };
  const PROPS = { scale: 1, x: 0, y: 0, opacity: 1, rot: 0 }, SHORT = .1, SLOW = .1, FAST = 10; // rot: degrees
  /**
   * Scenes as they are played: [{ a, b, tr, d, at, len, v0, v1, rev, gap, k }]. a, b: shared clock; at, len: time in the finished video;
   * d: overlap with the scene before; v0, v1: speed at its start and end (even change in between); rev: played backwards; gap: black and silent.
   */
  function play(sections, lo, hi) {
    const out = [];
    (sections || [{ a: lo, b: hi }]).forEach((s, k) => {
      const a = s.gap ? s.a : Math.max(lo, s.a), b = s.gap ? s.b : Math.min(hi, s.b), last = out.at(-1), [v0, v1] = s.speed || [1, 1], len = (b - a) * 2 / (v0 + v1);
      if (b - a < .02) return;
      const d = last && s.tr ? Math.max(0, Math.min(s.tr.d, len / 2, last.len / 2)) : 0;
      out.push({ a, b, len, v0, v1, rev: !!s.rev, gap: !!s.gap, vol: s.vol, tr: d > .03 ? s.tr.type : null, d: d > .03 ? d : 0, at: last ? last.at + last.len - (d > .03 ? d : 0) : 0, k });
    });
    return out;
  }
  const long = list => list.length ? list.at(-1).at + list.at(-1).len : 0;
  /** Index of the scene that is on at time t of the finished video. During a transition the new scene is on. */
  const sceneAt = (list, t) => { let i = 0; while (i < list.length - 1 && list[i + 1].at <= t + 1e-6) i++; return i; };
  const NOWHERE = -1e9; // the shared clock inside a gap: no video is there
  const paceAt = (s, u) => s.v0 + (s.v1 - s.v0) * u / s.len;
  /** Shared clock at u seconds after the start of a scene, and back. */
  const source = (s, u) => { if (s.gap) return NOWHERE; const p = s.v0 * u + (s.v1 - s.v0) * u * u / 2 / s.len; return s.rev ? Math.min(s.b - .001, s.b - p) : s.a + p; };
  const output = (s, x) => { const p = s.rev ? s.b - x : x - s.a, dv = s.v1 - s.v0; return Math.abs(dv) < 1e-6 ? p / s.v0 : (Math.sqrt(Math.max(0, s.v0 * s.v0 + 2 * dv * p / s.len)) - s.v0) * s.len / dv; };
  const toShared = (list, t) => { const s = list[sceneAt(list, t)]; return s ? source(s, t - s.at) : t; };
  const clean = s => ({ a: s.a, b: s.b, ...(s.tr && { tr: { ...s.tr } }), ...(s.vol && { vol: { ...s.vol } }), ...(s.speed && { speed: [...s.speed] }), ...(s.rev && { rev: true }), ...(s.gap && { gap: true }) });
  const whole = (sections, lo, hi) => (sections || [{ a: lo, b: hi }]).map(clean);
  /** The piece of a played scene between u0 and u1 seconds, with the speeds it has there. */
  function part(s, u0, u1) {
    const at = u => { const p = s.v0 * u + (s.v1 - s.v0) * u * u / 2 / s.len; return s.rev ? s.b - p : s.a + p; }, x = [at(u0), at(u1)].sort((a, b) => a - b), v = [paceAt(s, u0), paceAt(s, u1)];
    return { a: x[0], b: x[1], speed: v[0] === 1 && v[1] === 1 ? undefined : v };
  }
  /** Loudness of a clip in one scene, in percent. */
  const volume = (scene, c) => scene?.vol?.[c.uid] ?? c.vol;
  /** All edits return new sections and leave the old ones alone. free: the rest stays where it is and gaps appear, otherwise everything moves up. */
  function split(sections, lo, hi, t) {
    const list = play(sections, lo, hi), i = sceneAt(list, t), s = list[i], u = s && t - s.at;
    if (!s || s.gap || u < SHORT || u > s.len - SHORT) return null;
    const all = whole(sections, lo, hi), o = all[s.k], [l, r] = [part(s, 0, u), part(s, u, s.len)]; // the outer ends keep what the scene had, also outside of what is there now
    if (s.rev) { l.b = o.b; r.a = o.a; } else { l.a = o.a; r.b = o.b; }
    const { tr, ...rest } = o; all.splice(s.k, 1, clean({ ...o, ...l }), clean({ ...rest, ...r }));
    return all;
  }
  /** Builds sections from pieces with a fixed place in the finished video; what is empty becomes a gap. */
  function lay(items) {
    const all = []; let end = 0;
    for (const { s, at, len } of [...items].sort((p, q) => p.at - q.at)) {
      if (at - end > .01) all.push({ a: 0, b: at - end, gap: true });
      const o = clean(s); if (!(at < end - .03)) delete o.tr; all.push(o); end = at + len;
    }
    return all;
  }
  const placed = (sections, lo, hi) => { const all = whole(sections, lo, hi); return play(sections, lo, hi).filter(s => !s.gap).map(s => ({ s: all[s.k], at: s.at, len: s.len, k: s.k })); };
  function remove(sections, k, free, lo = -Infinity, hi = Infinity) {
    if (!sections || !sections[k] || sections.filter((s, i) => i !== k && !s.gap).length < 1) return null;
    if (free && !sections[k].gap) return lay(placed(sections, lo, hi).filter(p => p.k !== k));
    const all = sections.map(clean); all.splice(k, 1); delete all[0].tr; while (all.at(-1).gap) all.pop();
    return all;
  }
  function move(sections, from, to) {
    const all = sections.map(clean), [s] = all.splice(from, 1); all.splice(to, 0, s); delete all[0].tr;
    return all;
  }
  /** Free timeline: puts a scene to the empty place nearest to time at. Returns [sections, its new number]. */
  function place(sections, lo, hi, k, at) {
    const all = placed(sections, lo, hi), me = all.find(p => p.k === k), rest = all.filter(p => p !== me), spots = []; let from = 0;
    for (const p of rest) { if (p.at - from >= me.len - 1e-6) spots.push([from, p.at - me.len]); from = p.at + p.len; }
    spots.push([from, Infinity]);
    const to = spots.map(([p, q]) => Math.max(p, Math.min(q, at))).reduce((p, q) => Math.abs(q - at) < Math.abs(p - at) ? q : p), next = lay([...rest, { ...me, at: to }]);
    return [next, play(next, lo, hi).find(s => !s.gap && Math.abs(s.at - to) < .011).k];
  }
  // How far an end of a scene can go out, in seconds of the finished video. end: 0 = where it starts to play, 1 = where it stops.
  const mean = s => (s.v0 + s.v1) / 2, late = (s, end) => !!end !== s.rev, room = (s, end, lo, hi) => s.gap ? Infinity : Math.max(0, late(s, end) ? hi - s.b : s.a - lo) / mean(s);
  const grow = (o, s, end, dt) => { const d = dt * mean(s); return s.gap ? { ...o, a: 0, b: s.b - s.a + d } : late(s, end) ? { ...o, a: s.a, b: s.b + d } : { ...o, b: s.b, a: s.a - d }; };
  const limit = (v, a, b) => Math.max(a, Math.min(b, v));
  /** Drags one end of a scene by dt seconds. It may bring back what was cut away. */
  function trim(sections, lo, hi, k, end, dt, free) {
    const list = play(sections, lo, hi), i = list.findIndex(s => s.k === k), s = list[i], all = whole(sections, lo, hi); if (!s) return all;
    let more = end ? dt : -dt; more = limit(more, SHORT - s.len, room(s, end, lo, hi));
    if (!free || s.gap) { all[k] = grow(all[k], s, end, more); return all; }
    const near = placed(sections, lo, hi), n = near.findIndex(p => p.k === k), other = near[end ? n + 1 : n - 1];
    const space = end ? other ? other.at - s.at - s.len : Infinity : s.at - (other ? other.at + other.len : 0); more = Math.min(more, Math.max(0, space));
    near[n] = { ...near[n], s: grow(all[k], s, end, more), len: s.len + more, at: end ? s.at : s.at - more };
    return lay(near);
  }
  /** Keeps only u0..u1 of a scene (seconds after its start). */
  function keep(sections, lo, hi, k, u0, u1, free) {
    const s = play(sections, lo, hi).find(x => x.k === k), all = whole(sections, lo, hi); if (!s || s.gap || u1 - u0 < SHORT) return null;
    const cut = clean({ ...all[k], ...part(s, u0, u1) });
    if (!free) { all[k] = cut; return all; }
    return lay(placed(sections, lo, hi).map(p => p.k === k ? { ...p, s: cut, at: p.at + u0, len: u1 - u0 } : p));
  }
  /** Moves the cut before scene k by dt; the finished video keeps its length. */
  function roll(sections, lo, hi, k, dt) {
    const list = play(sections, lo, hi), i = list.findIndex(s => s.k === k), n = list[i], p = list[i - 1], all = whole(sections, lo, hi); if (!p) return all;
    dt = limit(dt, Math.max(SHORT - p.len, -room(n, 0, lo, hi)), Math.min(room(p, 1, lo, hi), n.len - SHORT));
    all[p.k] = grow(all[p.k], p, 1, dt); all[k] = grow(all[k], n, 0, -dt);
    return all;
  }
  /** Shows an earlier (dt > 0) or later moment in the same place. */
  function slip(sections, lo, hi, k, dt) {
    const s = play(sections, lo, hi).find(x => x.k === k), all = whole(sections, lo, hi); if (!s || s.gap) return all;
    const d = limit(dt * mean(s) * (s.rev ? 1 : -1), lo - s.a, hi - s.b); all[k] = { ...all[k], a: s.a + d, b: s.b + d };
    return all;
  }
  /** Moves a scene between its neighbours, which give way. */
  function slide(sections, lo, hi, k, dt) {
    const list = play(sections, lo, hi), i = list.findIndex(s => s.k === k), p = list[i - 1], n = list[i + 1], all = whole(sections, lo, hi); if (!p || !n) return all;
    dt = limit(dt, Math.max(SHORT - p.len, -room(n, 0, lo, hi)), Math.min(room(p, 1, lo, hi), n.len - SHORT));
    all[p.k] = grow(all[p.k], p, 1, dt); all[n.k] = grow(all[n.k], n, 0, -dt);
    return all;
  }
  function duplicate(sections, lo, hi, k) { const all = whole(sections, lo, hi), { tr, ...copy } = clean(all[k]); all.splice(k + 1, 0, copy); return all; }
  /** Speed at the start and at the end of a scene (1 = normal) and the direction. */
  function pace(sections, lo, hi, k, v0, v1 = v0, rev = false) {
    const all = whole(sections, lo, hi), v = [v0, v1].map(x => limit(x, SLOW, FAST)), { speed, rev: _, ...o } = all[k];
    all[k] = clean({ ...o, rev, speed: v[0] === 1 && v[1] === 1 ? null : v }); return all;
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
  /** Zooms into the picture (f > 1) or out of it, as borders cut off in percent. px, py: the point of the whole picture, 0..1, that stays where it is. */
  function zoom(c, f, px, py) {
    const axis = (lo, hi, p) => { const see = 1 - (lo + hi) / 100, now = Math.min(1, Math.max(.1, see / f)), a = Math.max(0, Math.min(1 - now, p - (p - lo / 100) * now / see)); return [a, 1 - now - a].map(v => +(v * 100).toFixed(2)); };
    const [cropL, cropR] = axis(c.cropL, c.cropR, px), [cropT, cropB] = axis(c.cropT, c.cropB, py); return { cropL, cropR, cropT, cropB };
  }
  /**
   * How a picture lies in its frame, as zoom and position. zoom 1: the whole picture is visible; x, y -1..1: which part is seen, 0 where all of it is.
   * va, ba: width by height of the video and of the frame. It is the crop and "Fill frame" seen in another way; frame() is the way back.
   */
  function view(c, va, ba) {
    const L = (c.cropL || 0) / 100, T = (c.cropT || 0) / 100, w = 1 - L - (c.cropR || 0) / 100, h = 1 - T - (c.cropB || 0) / 100, k = Math[c.fit === 'cover' ? 'max' : 'min'](ba / (va * w), 1 / h);
    const see = [Math.min(w, ba / (va * k)), Math.min(h, 1 / k)], at = [L + (w - see[0]) / 2, T + (h - see[1]) / 2], pos = i => see[i] > .9995 ? 0 : at[i] / (1 - see[i]) * 2 - 1;
    return { zoom: k / Math.min(ba / va, 1), x: pos(0), y: pos(1), see, at };
  }
  /** The crop and fit for a zoom or position; what is not given stays as it is, a zoom keeps the middle. */
  function frame(c, va, ba, { zoom, x, y }) {
    const now = view(c, va, ba), base = Math.min(ba / va, 1), full = Math.max(ba / va, 1) / base, want = zoom ?? now.zoom, k = base * Math.max(1, Math.min(Math.abs(want - full) < .006 ? full : want, 10 * ba / va / base, 10 / base)); // whole percents meet the full frame exactly
    const axis = (size, i, p) => { const s = Math.min(1, size), a = p === undefined ? limit(now.at[i] + now.see[i] / 2 - s / 2, 0, 1 - s) : (1 - s) * (limit(p, -1, 1) + 1) / 2; return [a, 1 - s - a].map(v => +(Math.max(0, v) * 100).toFixed(3)); };
    const [cropL, cropR] = axis(ba / (va * k), 0, x), [cropT, cropB] = axis(1 / k, 1, y);
    return { fit: k / base > full - 1e-6 ? 'cover' : 'contain', cropL, cropR, cropT, cropB };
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
  /** Volume points on the sound of a clip: c.env = [[t, share]], straight lines in between; 1 without points. */
  const envelope = (c, t) => c.env?.length ? value({ keys: { e: c.env } }, 'e', t) : 1;
  function setPoint(c, t, v, old) { c.env = [...(c.env || []).filter(p => p !== old && Math.abs(p[0] - t) > .02), [t, limit(v, 0, 2), 'linear']].sort((a, b) => a[0] - b[0]); return c.env.find(p => p[0] === t); }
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
  return { zoom, view, frame, loudness, mix, remaining, volume, TRANSITIONS, PROPS, SLOW, FAST, play, long, sceneAt, toShared, source, output, paceAt, part, split, remove, move, place, trim, keep, roll, slip, slide, duplicate, pace, envelope, setPoint, value, moving, changed, setKey, dropKeys, times, expression };
})();
if (typeof module !== 'undefined') module.exports = Edit;
