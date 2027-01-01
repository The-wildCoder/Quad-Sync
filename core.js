// Pure logic: layouts, stick tracking, FFmpeg export graph. Synchronization is in sync.js.
const LAYOUTS = { side: 'Big + small', pip: 'Picture in picture', split: 'Split screen', cut: 'Full screen + short cuts', stack: 'Gfil Profile', blur: 'Blurred background' };
// Blurred background: the main video (behind: true) also fills the frame behind itself. That picture is blurred at one small size everywhere (short side and
// blur in pixels), so preview, FFmpeg export and web export look the same.
const BACK = { side: 270, blur: 6.75, size: tall => tall ? [270, 480] : [480, 270] };

if (typeof require === 'function' && typeof Edit === 'undefined') globalThis.Edit = require('./edit');
// Layouts the user made: id -> { name, tall, boxes: { role: { x, y, w, h, z, fit } } }. A camera without a box is not shown, but still heard.
const MINE = {};
// Videos in the same lane follow each other (several clips of one camera) and share one place on the screen.
function layout(clips, mode, tall) {
  // A sound recording has no picture: it is only heard.
  if (clips.some(c => c.sound)) {
    for (const c of clips) if (c.sound) Object.assign(c, { x: 0, y: 0, w: 1, h: 1, z: 0, cut: false, behind: false, hide: true, main: false });
    return layout(clips.filter(c => !c.sound), mode, tall);
  }
  const first = new Map();
  for (const c of [...clips].sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0))) if (c.lane && !first.has(c.lane)) first.set(c.lane, c);
  const extra = clips.filter(c => c.lane && first.get(c.lane) !== c);
  if (extra.length) {
    layout(clips.filter(c => !extra.includes(c)), mode, tall);
    for (const c of extra) { const { x, y, w, h, z, cut, behind } = first.get(c.lane); Object.assign(c, { x, y, w, h, z, cut, behind, hide: first.get(c.lane).hide }); }
    return;
  }
  const own = MINE[mode]?.boxes;
  if (own && clips.some(c => own[c.role])) {
    for (const c of clips) { const b = own[c.role]; Object.assign(c, b ? { x: b.x, y: b.y, w: b.w, h: b.h, z: b.z } : { x: 0, y: 0, w: 1, h: 1, z: 0 }, { cut: false, behind: false, hide: !b }); }
    return;
  }
  const order = [...clips].sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0));
  const n = order.length;
  order.forEach((c, i) => {
    let b = [0, 0, 1, 1];
    if (mode === 'side' && n > 1) b = i ? [2 / 3, (i - 1) / (n - 1), 1 / 3, 1 / (n - 1)] : [0, 0, 2 / 3, 1];
    if ((mode === 'pip' || mode === 'blur') && i) b = tall ? [.56, .76 - (i - 1) * .24, .42, .22] : [.73, .73 - (i - 1) * .27, .25, .25];
    if (mode === 'split' && n > 1) {
      const rows = Math.ceil(n / 2);
      b = n === 2 ? [i / 2, 0, .5, 1] : [(i % 2) / 2, Math.floor(i / 2) / rows, .5, 1 / rows];
    }
    if (tall && mode === 'side' && n > 1) b = i ? [(i - 1) / (n - 1), 2 / 3, 1 / (n - 1), 1 / 3] : [0, 0, 1, 2 / 3];
    if (tall && mode === 'split' && n > 1) b = [0, i / n, 1, 1 / n];
    // Black strip on top keeps the picture clear of the iPhone notch.
    if (mode === 'stack') {
      const action = order.find(o => o.role === 'Action cam'), hand = order.find(o => o.role === 'Handcam') || order.find(o => o !== (action || order[0])), top = action || order.find(o => o !== hand);
      const extra = order.filter(o => o !== hand && o !== top).indexOf(c);
      b = c === top ? [0, .055, 1, .485] : c === hand ? [0, .54, 1, .46] : [.56, .555 + extra * .187, .42, .177]; // the goggle recording lies on the stick cam, in its own 4:3 shape
    }
    Object.assign(c, { x: b[0], y: b[1], w: b[2], h: b[3], z: mode === 'stack' && b[2] < 1 ? n + i : i, cut: mode === 'cut' && i > 0, behind: mode === 'blur' && !i, hide: false });
  });
}

// Follows the two stick tips in 480x270 grey frames. pts = [[x, y] left, [x, y] right] as 0..1, picked in frame `at`.
// Compares brightness patterns (not raw brightness), against the picked frame and the last good match,
// so changing light and a slowly turning thumb are tolerated. Positions are finer than a pixel.
// Returns left x, left y, right x, right y, one value per frame.
function track(px, pts, at) {
  const W = 480, H = 270, n = Math.floor(px.length / (W * H)), R = 12, Q = 32, out = [], size = (R + 1) * (R + 1);
  // Every second pixel of the patch, without its mean and with length 1.
  const patch = (c, to) => {
    let sum = 0, k = 0;
    for (let y = -R; y <= R; y += 2) for (let x = -R; x <= R; x += 2) sum += to[k++] = px[c + y * W + x];
    let norm = 0;
    for (k = 0; k < size; k++) { to[k] -= sum / size; norm += to[k] * to[k]; }
    norm = Math.sqrt(norm) || 1;
    for (k = 0; k < size; k++) to[k] /= norm;
    return to;
  };
  for (const [fx, fy] of pts) {
    const clamp = (v, max) => Math.max(R + Q + 1, Math.min(max - 2 - R - Q, Math.round(v)));
    const x0 = clamp(fx * W, W), y0 = clamp(fy * H, H), first = Math.min(n - 1, Math.max(0, at));
    const origin = patch(first * W * H + y0 * W + x0, new Float32Array(size)), recent = Float32Array.from(origin);
    const now = new Float32Array(size), sx = new Float32Array(n), sy = new Float32Array(n);
    let lx = 0, ly = 0;
    for (let t = 0; t < n; t++) {
      const score = (dx, dy) => {
        patch(t * W * H + (y0 + dy) * W + x0 + dx, now);
        let a = 0, b = 0;
        for (let k = 0; k < size; k++) { a += now[k] * origin[k]; b += now[k] * recent[k]; }
        return Math.max(a, b * .97);
      };
      // Coarse search over the whole window, then exact around the best spot.
      let best = -Infinity, bx = 0, by = 0;
      const test = (dx, dy) => { const s = score(dx, dy); if (s > best) { best = s; bx = dx; by = dy; } };
      for (let dy = -Q; dy <= Q; dy += 4) for (let dx = -Q; dx <= Q; dx += 4) test(dx, dy);
      test(lx, ly);
      const cx = bx, cy = by;
      for (let dy = Math.max(-Q, cy - 3); dy <= Math.min(Q, cy + 3); dy++) for (let dx = Math.max(-Q, cx - 3); dx <= Math.min(Q, cx + 3); dx++) test(dx, dy);
      // A hidden or blurred tip keeps its last position instead of jumping somewhere else.
      if (best > .45) {
        const peak = (l, r) => { const d = l - 2 * best + r; return d < 0 ? Math.max(-.5, Math.min(.5, (l - r) / (2 * d))) : 0; };
        sx[t] = bx + peak(score(bx - 1, by), score(bx + 1, by)); sy[t] = by + peak(score(bx, by - 1), score(bx, by + 1));
        lx = bx; ly = by;
        if (best > .75) patch(t * W * H + (y0 + by) * W + x0 + bx, recent);
      } else if (t) { sx[t] = sx[t - 1]; sy[t] = sy[t - 1]; }
    }
    out.push(sx, sy);
  }
  return out;
}

// Colour grading: gain and lift of each colour, a tone curve, and saturation. The preview (SVG), the export (FFmpeg) and the web export (WebGL) do the same.
const COLOR = { br: 100, ct: 100, sat: 100, temp: 0, tint: 0, high: 0, mid: 0, pop: 0 };
function grade(c) {
  const v = { ...COLOR }; for (const k in v) v[k] = c[k] ?? v[k];
  if (Object.keys(v).every(k => v[k] === COLOR[k])) return null;
  const br = v.br / 100, ct = v.ct / 100, s = v.sat / 100, t = v.temp / 500, m = v.tint / 500;
  return {
    gain: [1 + t + m / 2, 1 - m, 1 - t + m / 2].map(g => g * br * ct), lift: .5 - .5 * ct, knee: 1 - v.high / 200, power: 2 ** (-v.mid / 100), pop: v.pop / 100,
    mix: [0, 1, 2].map(i => [.213, .715, .072].map((l, j) => l * (1 - s) + (i === j ? s : 0)))
  };
}
/**
 * The tone curve of colour i for 0 to 1: gain and lift, what is brighter than the knee comes closer and closer to white instead of
 * being cut off there, then a brighter or darker middle, deeper shadows and brighter lights.
 */
const curve = ({ gain, lift, knee, power, pop }, i, v) => {
  let x = Math.max(0, v * gain[i] + lift);
  if (x > knee && knee < 1) x = 1 - (1 - knee) * Math.exp((knee - x) / (1 - knee));
  const y = Math.min(1, x) ** power; return y + pop * (y * y * (3 - 2 * y) - y);
};
/**
 * Automatic colours from small pictures (RGB bytes) of the video: takes back the colour cast, uses the whole range from dark to
 * bright, takes back overexposed places, lifts a dark middle, and gives the flat, pale picture of an analog camera contrast and strong colours. The answer is made of the same values as the sliders.
 */
function autoGrade(rgb, exposure = true) { // exposure: also take back overexposed places
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), pixels = []; let r = 0, g = 0, b = 0, grey = 0;
  for (let i = 0; i + 2 < rgb.length; i += 3) {
    const [R, G, B] = [rgb[i], rgb[i + 1], rgb[i + 2]], y = .213 * R + .715 * G + .072 * B;
    if (y < 14 || B > 1.6 * Math.max(R, G) + 10) continue; // the black and blue rim of the lens says nothing about the picture
    pixels.push([R, G, B]);
    if (Math.max(R, G, B) - Math.min(R, G, B) < 60 && y > 30 && y < 225) { r += R; g += G; b += B; grey++; } // strong colours belong to things, not to the light
  }
  if (!pixels.length) return { ...COLOR };
  const cast = grey > pixels.length * .05, temp = cast ? clamp((b - r) / (b + r) * 500 * .7, -40, 40) : 0, tint = cast ? clamp((g - (r + b) / 2) / (g + (r + b) / 2) * 2 / 1.5 * 500 * .3, -12, 12) : 0;
  const light = ([R, G, B]) => .213 * R + .715 * G + .072 * B, ys = Float64Array.from(pixels, light).sort(), at = p => ys[Math.min(ys.length - 1, Math.floor(p * ys.length))] / 255;
  const lo = at(.01), hi = at(.985), gain = clamp(.9 / Math.max(.05, hi - lo), 1, 1.8), lift = clamp(.035 - gain * lo, -.22, .06), ct = clamp(1 - 2 * lift, .88, 1.5), br = clamp(gain / ct, .7, 1.5);
  const look = { ...COLOR, br: Math.round(br * 100), ct: Math.round(ct * 100), temp: Math.round(temp), tint: Math.round(tint) };
  const glare = pixels.filter(p => light(p) / 255 * br * ct + lift > .8).length / pixels.length; // the share that is nearly white
  look.high = exposure ? Math.round(clamp(55 + glare * 200, 55, 95)) : 0;
  const middle = clamp(curve({ ...grade(look), gain: [br * ct] }, 0, at(.5)), .05, .95);
  look.mid = Math.round(clamp(-100 * Math.log2(Math.log(.46) / Math.log(middle)), -12, 50));
  look.pop = 28;
  const g2 = grade(look); let chroma = 0;
  for (const p of pixels) { const q = p.map((v, i) => curve(g2, i, v / 255)); chroma += Math.max(...q) - Math.min(...q); }
  look.sat = Math.round(clamp(.29 / Math.max(.01, chroma / pixels.length), 1.2, 1.65) * 100);
  return look;
}
/** Where the small pictures (96 x 72) for the automatic colours are taken, as a share of the video. */
const SPOTS = Array.from({ length: 15 }, (_, i) => .08 + i * .06);
/** The number of the small picture that shows the steps between these looks best. The last step (exposure) counts double. */
function clearest(rgb, looks) {
  const size = 96 * 72 * 3, grades = looks.map(grade), steps = [];
  const paint = (g, p) => { if (!g) return p.map(v => v / 255); const q = p.map((v, i) => curve(g, i, v / 255)); return g.mix.map(m => Math.max(0, Math.min(1, m[0] * q[0] + m[1] * q[1] + m[2] * q[2]))); };
  for (let from = 0; from + size <= rgb.length; from += size) {
    const sum = looks.slice(1).map(() => 0);
    for (let i = from; i < from + size; i += 3) { const seen = grades.map(g => paint(g, [rgb[i], rgb[i + 1], rgb[i + 2]])); sum.forEach((_, k) => { for (let j = 0; j < 3; j++) sum[k] += Math.abs(seen[k + 1][j] - seen[k][j]); }); }
    steps.push(sum);
  }
  const most = looks.slice(1).map((_, k) => Math.max(1e-9, ...steps.map(s => s[k]))), score = steps.map(s => s.reduce((a, v, k) => a + v / most[k] * (k === s.length - 1 ? 2 : 1), 0));
  return Math.max(0, score.indexOf(Math.max(...score)));
}
function gradeFilter(c) {
  const g = grade(c);
  if (!g) return '';
  // ld(1): after gain and lift, ld(0): after knee and middle
  const lut = ['r', 'g', 'b'].map((n, i) => {
    const x = `st(1,max(0,val*${g.gain[i].toFixed(4)}/255+${g.lift.toFixed(5)}))`, k = g.knee, soft = k < 1 ? `if(gt(${x},${k}),1-${1 - k}*exp((${k}-ld(1))/${1 - k}),ld(1))` : x;
    return `${n}='clip(255*(st(0,pow(min(1,${soft}),${g.power.toFixed(5)}))+${g.pop}*(ld(0)*ld(0)*(3-2*ld(0))-ld(0))),0,255)'`;
  }).join(':');
  const mix = ['r', 'g', 'b'].flatMap((o, i) => ['r', 'g', 'b'].map((n, j) => `${o}${n}=${g.mix[i][j].toFixed(4)}`)).join(':');
  return `format=rgb24,lutrgb=${lut},colorchannelmixer=${mix},format=yuv420p,`;
}

// Picture: borders cut away (percent of each side), blur and sharpness (0 to 100). Sound: tone (dB), side (-100 to 100), evened loudness.
const lensFilter = c => { const o = lensOf(c); return o ? `lenscorrection=k1=${o.k1.toFixed(6)}:k2=${o.k2.toFixed(6)}:i=bilinear,` : ''; };
/** The lens as FFmpeg's lenscorrection wants it. A wide lens draws the angle from the middle, a straight picture needs its tangent; both agree in the middle. */
function lensOf(c) {
  if (!(c.lens > 0)) return null;
  const a = c.lens / 100 * 1.5, off = r => Math.atan(a * r) / (a * r) - 1, k2 = (off(.5) - off(1) / 4) / (1 / 16 - 1 / 4); // exact half way and in the corners
  return { k1: off(1) - k2, k2 };
}
const PICTURE = { cropL: 0, cropR: 0, cropT: 0, cropB: 0, blur: 0, sharp: 0 }, SOUND = { eqL: 0, eqM: 0, eqH: 0, pan: 0 };
const cropped = c => [c.cropL, c.cropT, c.cropR, c.cropB].some(v => v > 0);
/** Strength of the blur as a share of the height of the finished picture, and of the sharpening as FFmpeg counts it. */
const blurOf = c => (c.blur || 0) / 100 * .03, sharpOf = c => (c.sharp || 0) / 100 * 2;
/** How a sound is shared between left and right; the same rule as the browser's StereoPannerNode for stereo. Returns [LL, LR, RL, RR]: to left from left, ... */
function panOf(p) {
  const x = Math.max(-1, Math.min(1, (p || 0) / 100)), t = (x <= 0 ? x + 1 : x) * Math.PI / 2, near = Math.cos(t), far = Math.sin(t);
  return x <= 0 ? [1, near, 0, far] : [near, 0, far, 1];
}
const COMP = { threshold: -24, knee: 6, ratio: 4, attack: .01, release: .2 };
function soundFilter(c) {
  const g = panOf(c.pan).map(v => v.toFixed(4));
  return (c.den ? ',afftdn=nr=14:nf=-20' : '') + (c.eqL ? `,lowshelf=f=150:t=s:w=1:g=${c.eqL}` : '') + (c.eqM ? `,equalizer=f=1200:t=q:w=0.8:g=${c.eqM}` : '') + (c.eqH ? `,highshelf=f=5000:t=s:w=1:g=${c.eqH}` : '')
    + (c.pan ? `,pan=stereo|c0=${g[0]}*c0+${g[1]}*c1|c1=${g[2]}*c0+${g[3]}*c1` : '') + (c.comp ? `,acompressor=threshold=${COMP.threshold}dB:ratio=${COMP.ratio}:attack=${COMP.attack * 1000}:release=${COMP.release * 1000}:detection=peak:makeup=3.4` : '');
}
/** With a solo anywhere only the clips and songs marked as solo are heard. */
const silent = (x, clips, songs = []) => !!x.mute || !x.solo && [...clips, ...songs].some(o => o.solo);
/** Goggles mostly record hiss, so they are muted while another camera is heard, but never the last sound there is. autoMute: the user has not decided. */
function hush(clips) {
  const others = clips.some(c => c.audio && c.role !== 'DVR'), one = others ? null : clips.find(c => c.main && c.audio) || clips.find(c => c.audio);
  for (const c of clips) if (c.autoMute) c.mute = c.role === 'DVR' && c !== one;
}
/** Is anything heard in the end? */
const audible = (clips, songs = []) => [...clips.filter(c => c.audio), ...songs].some(x => !silent(x, clips, songs) && x.vol > 0);
/** Pieces of a scene that are short enough to be turned round in memory; a normal scene stays in one piece. */
function portions(s, o) {
  if (!s.rev) return [s];
  const step = Math.max(15, Math.round(200 * (1080 / o.height) ** 2)) / o.fps, out = [];
  for (let u = 0; u < s.len - 1e-6;) { const e = s.len - u < step * 1.3 ? s.len : u + step, { a, b, speed } = Edit.part(s, u, e), [v0, v1] = speed || [1, 1]; out.push({ ...s, a, b, v0, v1, len: e - u, at: s.at + u }); u = e; }
  return out;
}

// 'offset' comes from synchronization; 'nudge' is the user's fine adjustment on top of it.
const startAt = c => c.offset + (c.nudge || 0);
// 'rate' = true seconds per second of the file. Goggle recorders run up to half a percent wrong.
const rate = c => c.rate || 1;
const toTime = (c, t) => startAt(c) + t * rate(c), toLocal = (c, t) => (t - startAt(c)) / rate(c);
const span = c => [toTime(c, c.in), toTime(c, c.out)];

// Cut every video to the time all cameras cover, so they start and end together. Clips in one lane count as one camera.
// A cleaned video has one file for each cleaned stretch: clean = { path, from, to, more: [{ path, from, to }] }, times in seconds of the video.
const cleanParts = s => s ? [{ path: s.path, from: s.from, to: s.to }, ...s.more || []].sort((a, b) => a.from - b.from) : [];
/** A cleaned-up picture lies on top of its original, which then only gives the sound. */
function withClean(c) {
  if (!c.clean?.on || c.hide) return [c];
  const over = cleanParts(c.clean).map(p => ({ p, a: Math.max(c.in, p.from), b: Math.min(c.out, p.to) })).filter(x => x.b - x.a > .01);
  if (!over.length) return [c];
  let end = c.in; for (const x of over) if (x.a - end < .001) end = Math.max(end, x.b);
  return [{ ...c, hide: c.out - end < .001 }, ...over.map(x => ({ ...c, in: x.a, out: x.b, file: x.p.path, base: x.p.from, mute: true }))];
}
/** Stretches that overlap or are closer than gap become one. */
const merged = (list, gap = 0) => [...list].sort((a, b) => a[0] - b[0]).reduce((out, [a, b]) => { const last = out.at(-1); if (last && a <= last[1] + gap) last[1] = Math.max(last[1], b); else out.push([a, b]); return out; }, []);
/** The stretches of the video that the scenes of the timeline show, in its own seconds. */
const shownParts = (c, scenes) => merged(scenes.filter(s => !s.gap).flatMap(s => pieces(c).map(([a, b]) => [Math.max(a, toLocal(c, s.a)), Math.min(b, toLocal(c, s.b))]).filter(([a, b]) => b - a > .05)));
/** What still has to be cleaned: the shown stretches with a little room around them, without what s holds already. */
function uncleaned(c, scenes, s = c.clean, room = 1) {
  const used = shownParts(c, scenes);
  let need = merged(used.map(([a, b]) => [Math.max(c.in, a - room), Math.min(c.out, b + room)]), 2);
  for (const { from, to } of cleanParts(s)) need = need.flatMap(([a, b]) => [[a, Math.min(b, from)], [Math.max(a, to), b]].filter(([p, q]) => q - p > .1));
  return need.filter(([a, b]) => used.some(([x, y]) => Math.min(b, y) - Math.max(a, x) > .1));
}

function trimToCommon(clips) {
  const lanes = new Map();
  for (const c of clips.filter(c => !c.sound)) { const k = c.lane || c, l = lanes.get(k) || [Infinity, -Infinity]; lanes.set(k, [Math.min(l[0], startAt(c)), Math.max(l[1], toTime(c, c.dur))]); }
  const start = Math.max(...[...lanes.values()].map(l => l[0])), end = Math.min(...[...lanes.values()].map(l => l[1])), overlap = end - start >= .1;
  for (const c of clips) {
    const a = Math.max(0, toLocal(c, start)), b = Math.min(c.dur, toLocal(c, end)), ok = overlap && b - a >= .1;
    c.in = ok ? a : 0; c.out = ok ? b : c.dur;
  }
  return overlap;
}

// The parts of a video that are kept: everything between in and out, minus what was cut away.
const pieces = c => (c.segs || [[0, Infinity]]).map(([a, b]) => [Math.max(a, c.in), Math.min(b, c.out)]).filter(([a, b]) => b - a > .01);

// Mono sound goes to both sides at full loudness, as in the preview; FFmpeg would lower it by 3 dB.
const STEREO = 'aresample=48000,pan=stereo|FL=FL+FC|FR=FR+FC';
// Recorded sound always reaches both ears, also when the camera only wrote one side.
const BOTH = ear => `aresample=48000,pan=stereo|${['FL', 'FR'].map(o => `${o}=${ear === 'L' ? 'FL+FC' : ear === 'R' ? 'FR' : '0.5*FL+0.5*FR+FC'}`).join('|')}`;
const range = clips => [Math.min(...clips.map(c => span(c)[0])), Math.max(...clips.map(c => span(c)[1]))];

function exportArgs(clips, o) {
  const type = (/\.(\w+)$/.exec(o.out || '')?.[1] || 'mp4').toLowerCase(), scenes = Edit.play(o.sections, ...range(clips)), dur = Edit.long(scenes);
  const long = o.height * 16 / 9, W = o.tall ? o.height : long, H = o.tall ? long : o.height, even = v => Math.max(2, Math.round(v / 2) * 2);
  const args = ['-y'], f = [], heard = c => type !== 'gif' && c.audio && !silent(c, clips, o.songs) && c.vol > 0, loud = scenes.some(s => !s.gap && clips.some(c => heard({ ...c, vol: Edit.volume(s, c) })));
  let inputs = 0;
  // Every scene opens its files again just before it starts, so nothing has to be decoded or kept in vain.
  const many = scenes.flatMap(s => portions(s, o)).length * clips.length > 6, open = (path, from) => { const at = Math.max(0, Math.floor(from) - 1); if (at) args.push('-ss', String(at)); if (many) args.push('-threads', '2'); args.push('-i', path); return [inputs++, at]; };
  function render(scene, S) {
    // Everything happens on the clock of the videos first; the finished scene is then turned round and played faster or slower.
    const len = scene.b - scene.a, audio = [], { v0, v1, rev } = scene, normal = v0 === 1 && v1 === 1, pace = len / scene.len;
    const fps = normal ? o.fps : +(o.fps / Math.min(v0, v1)).toFixed(4); // slow motion uses the extra pictures of fast cameras
    // Every piece is its own layer; fades belong to the first and the last one only.
    const layers = (scene.gap ? [] : clips).flatMap(c => pieces(c).map(([a, b], i, all) => ({ ...c, vol: Edit.volume(scene, c), in: Math.max(a, toLocal(c, scene.a)), out: Math.min(b, toLocal(c, scene.b)), fi: i || a < toLocal(c, scene.a) ? 0 : c.fi, fo: i < all.length - 1 || b > toLocal(c, scene.b) ? 0 : c.fo })))
      .filter(c => c.out - c.in > .01).flatMap(withClean).filter(c => !c.hide || heard(c)).sort((a, b) => a.z - b.z);
    f.push(`color=black:s=${W}x${H}:r=${fps}:d=${len}[${S}v0]`);
    let last = `${S}v0`, shown = 0;
    layers.forEach((c, i) => {
      const [s, e] = span(c).map(v => v - scene.a), w = even(c.w * W), h = even(c.h * H), id = `${S}c${i}`, base = c.base || 0, [at, skip] = open(c.file || c.path, c.in - base), from = c.in - base - skip, to = c.out - base - skip;
      const clip = cropped(c) ? `crop=w=round(iw*${(1 - (c.cropL + c.cropR) / 100).toFixed(5)}):h=round(ih*${(1 - (c.cropT + c.cropB) / 100).toFixed(5)}):x=round(iw*${c.cropL / 100}):y=round(ih*${c.cropT / 100}):exact=1,` : '';
      const over = c.behind && c.fit !== 'cover', fit = (c.fit === 'cover'
        ? `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`
        : `scale=${w}:${h}:force_original_aspect_ratio=decrease${over ? ':force_divisible_by=2' : `,pad=${w}:${h}:-1:-1`}`)
        + (c.sharp ? `,unsharp=5:5:${sharpOf(c).toFixed(3)}:5:5:0` : '') + (c.blur ? `,gblur=sigma=${(blurOf(c) * H).toFixed(2)}` : '') + (over ? `,format=yuva420p,pad=${w}:${h}:-1:-1:color=black@0` : ''); // see-through instead of black
      const when = t => toTime(c, t) - scene.a, X = Math.round(c.x * W), Y = Math.round(c.y * H);
      let extra = '', x = String(X), y = String(Y), dim = () => '';
      if (Edit.changed(c)) {
        const see = Edit.expression(c, 'opacity', when), size = Edit.expression(c, 'scale', when), turn = Edit.expression(c, 'rot', when), flat = !/t/.test(see);
        if (!flat || +see < 1) {
          dim = id => {
            if (flat) return `,format=yuva420p,colorchannelmixer=aa=${see}`;
            const steps = []; // opacity changes frame by frame
            let was = null;
            for (let k = Math.floor(s * fps); k <= e * fps; k++) { const v = Edit.value(c, 'opacity', toLocal(c, k / fps + scene.a)).toFixed(3); if (v !== was) steps.push(`${((k - .5) / fps).toFixed(4)} colorchannelmixer@${id} aa ${v}`); was = v; }
            return `,format=yuva420p,sendcmd=c='${steps.join(';').replace(/^-[\d.]+/, '0')}',colorchannelmixer@${id}=aa=${Edit.value(c, 'opacity', c.in).toFixed(3)}`;
          };
          extra += dim(id);
        }
        let fw = w, fh = h;
        if (turn !== '0') { fw = fh = even(Math.hypot(w, h) + 2); extra += `${flat && +see === 1 ? ',format=yuva420p' : ''},rotate=a='(${turn})*PI/180':c=black@0:ow=${fw}:oh=${fh}`; }
        if (size !== '1') extra += `,scale=w='max(2,trunc(${fw}*(${size})/2)*2)':h='max(2,trunc(${fh}*(${size})/2)*2)':eval=frame`;
        x = `${X}+(${Edit.expression(c, 'x', when)})*${W}+(${w}-overlay_w)/2`; y = `${Y}+(${Edit.expression(c, 'y', when)})*${H}+(${h}-overlay_h)/2`;
      }
      // Frames keep their own time: moving the first one to the cut would shift the picture by up to a frame.
      const film = `[${at}:v]trim=${from}:${to},setpts=(PTS-${from}/TB)*${rate(c)}+${s}/TB,fps=${fps}:start_time=${s},${gradeFilter(c)}${lensFilter(c)}${clip}`, seen = `enable='between(t,${s},${e})`;
      if (!c.hide && c.behind) { // read once, used twice
        const [bw, bh] = BACK.size(o.tall);
        f.push(`${film}split[${id}f][${id}g]`, `[${id}g]scale=${bw}:${bh}:force_original_aspect_ratio=increase,crop=${bw}:${bh},setsar=1,format=yuv444p,gblur=sigma=${BACK.blur}:steps=6,scale=${W}:${H},format=yuv420p${dim(`${id}b`)}[${id}b]`,
          `[${last}][${id}b]overlay=eof_action=pass:${seen}'[${id}v]`); last = `${id}v`;
      }
      if (!c.hide) f.push(`${c.behind ? `[${id}f]` : film}${fit},setsar=1${extra}[${id}]`);
      const cut = `between(mod(${rev ? `${scene.at + scene.len}-t/${pace}` : `${scene.at}+t/${pace}`},12),${8 - (c.z - 1) * 4 % 8},${11.9 - (c.z - 1) * 4 % 8})`;
      if (!c.hide) f.push(`[${last}][${id}]overlay=x='${x}':y='${y}':eof_action=pass:${seen}${c.cut ? `*${cut}` : ''}'[${S}v${++shown}]`);
      if (!c.hide) last = `${S}v${shown}`;
      if (!heard(c)) return;
      // The audio track may be slid against its picture; it is still cut to the same window.
      const shift = c.shift || 0, a0 = Math.max(0, c.in - shift), a1 = Math.min(c.dur ?? Infinity, c.out - shift);
      if (a1 - a0 < .01) return;
      const [src, gone] = Math.abs(shift) > 1 ? open(c.path, a0) : [at, skip], span_ = (a1 - a0) * rate(c);
      let a = `[${src}:a]atrim=${a0 - gone}:${a1 - gone},asetpts=PTS-STARTPTS,${BOTH(c.ear)}${soundFilter(c)}${rate(c) === 1 ? '' : `,atempo=${1 / rate(c)}`},volume=${c.vol / 100}`;
      // The volume points lie on the picture; second 0 of this sound is second a0 + shift of the file.
      if (c.env?.length) a += `,volume='${Edit.expression({ keys: { e: c.env } }, 'e', t => (t - a0 - shift) * rate(c))}':eval=frame`;
      if (c.fi > 0) a += `,afade=t=in:d=${c.fi}`;
      if (c.fo > 0) a += `,afade=t=out:st=${Math.max(0, span_ - c.fo)}:d=${c.fo}`;
      f.push(`${a},adelay=${Math.round((s + (a0 + shift - c.in) * rate(c)) * 1000)}:all=1[${id}a]`); audio.push(`[${id}a]`);
    });
    const bend = v1 - v0, clockOf = normal ? '' : Math.abs(bend) < 1e-6 ? `setpts=PTS/${v0},` : `setpts='(sqrt(${v0 * v0}+${2 * bend / scene.len}*PTS*TB)-${v0})*${scene.len / bend}/TB',`;
    f.push(`[${last}]${rev ? 'format=yuv420p,reverse,' : ''}${normal ? '' : 'settb=AVTB,'}${clockOf}fps=${o.fps},tpad=stop_mode=clone:stop_duration=1,trim=end=${(scene.len - .2 / o.fps).toFixed(5)},format=yuv420p,settb=AVTB[${S}v]`);
    // Speed of the sound: a filter goes down to half speed, so slow motion takes several. A ramp is followed in small steps.
    const low = Math.min(v0, v1), n = low >= .5 ? 1 : low >= .25 ? 2 : 4, steps = [];
    if (bend) for (let u = 0; u < scene.len; u += .1) for (let i = 0; i < n; i++) steps.push(`${(v0 * u + bend * u * u / 2 / scene.len).toFixed(3)} atempo@${S}${i} tempo ${(Edit.paceAt(scene, Math.min(scene.len, u + .05)) ** (1 / n)).toFixed(4)}`);
    const tempo = (rev ? ',areverse' : '') + (normal ? '' : `${bend ? `,asendcmd=c='${steps.join(';')}'` : ''}${Array.from({ length: n }, (_, i) => `,atempo@${S}${i}=${(v0 ** (1 / n)).toFixed(6)}`).join('')},apad=whole_dur=${scene.len},atrim=0:${scene.len}`);
    if (loud) f.push(audio.length ? `${audio.join('')}amix=inputs=${audio.length}:normalize=0:duration=longest,aformat=channel_layouts=stereo,apad=whole_dur=${len},atrim=0:${len}${tempo}[${S}a]` : `anullsrc=r=48000:cl=stereo:d=${scene.len}[${S}a]`);
  }
  scenes.forEach((scene, n) => {
    const all = portions(scene, o); if (all.length === 1) return render(all[0], `s${n}`);
    all.forEach((p, i) => render(p, `s${n}p${i}`));
    f.push(`${all.map((_, i) => `[s${n}p${i}v]`).join('')}concat=n=${all.length},fps=${o.fps},settb=AVTB[s${n}v]`);
    if (loud) f.push(`${all.map((_, i) => `[s${n}p${i}a]`).join('')}concat=n=${all.length}:v=0:a=1[s${n}a]`);
  });
  // One scene after the other, with or without a transition.
  let last = 's0v', sound = 's0a';
  scenes.slice(1).forEach((s, i) => {
    const n = i + 1;
    f.push(s.tr ? `[${last}][s${n}v]xfade=transition=${s.tr}:duration=${s.d}:offset=${s.at},settb=AVTB[x${n}]` : `[${last}][s${n}v]concat=n=2,settb=AVTB[x${n}]`); last = `x${n}`;
    if (loud) { f.push(s.tr ? `[${sound}][s${n}a]acrossfade=d=${s.d}[y${n}]` : `[${sound}][s${n}a]concat=n=2:v=0:a=1[y${n}]`); sound = `y${n}`; }
  });
  // Music lies on the clock of the finished video, over the sound of the clips.
  const songs = type === 'gif' ? [] : (o.songs || []).filter(s => s.vol > 0 && !silent(s, clips, o.songs) && s.start < dur && s.out - s.in > .05), audible = loud || songs.length > 0;
  if (songs.length) {
    f.push(loud ? `[${sound}]apad[m]` : `anullsrc=r=48000:cl=stereo[m]`);
    songs.forEach((s, i) => {
      const [at, skip] = open(s.path, s.in), len = Math.min(s.out - s.in, dur - s.start), full = s.out - s.in;
      f.push(`[${at}:a]atrim=${s.in - skip}:${s.in - skip + len},asetpts=PTS-STARTPTS,${s.ear === 'L' || s.ear === 'R' ? BOTH(s.ear) : STEREO},volume=${s.vol / 100}${s.fi > 0 ? `,afade=t=in:d=${s.fi}` : ''}${s.fo > 0 && full - s.fo < len ? `,afade=t=out:st=${Math.max(0, full - s.fo)}:d=${s.fo}` : ''},adelay=${Math.round(s.start * 1000)}:all=1[m${i}]`);
    });
    f.push(`[m]${songs.map((_, i) => `[m${i}]`).join('')}amix=inputs=${songs.length + 1}:normalize=0:duration=first,atrim=0:${dur}[mm]`); sound = 'mm';
  }
  // Sponsor layers: transparent frames drawn by the interface, listed in ffconcat files.
  const base = inputs;
  (o.overlay || []).forEach((l, i) => {
    args.push('-f', 'concat', '-safe', '0', '-i', l.list);
    // Logos keep their colours when converted with the HD (BT.709) matrix that players assume.
    // Each still is converted once, then repeated by fps.
    f.push(`[${base + i}:v]scale=out_color_matrix=bt709:out_range=tv,format=yuva420p,fps=${o.fps}[sp${i}]`);
    f.push(`[${last}][sp${i}]overlay=${l.x}:${l.y}:eof_action=pass:enable='between(t,${(l.from - .5) / o.fps},${(l.to - .5) / o.fps})'[vsp${i}]`);
    last = `vsp${i}`;
  });
  if (audible) f.push(`[${sound}]alimiter=limit=0.95:level=false[a]`);
  if (type === 'mp3') {
    if (!audible) throw new Error('No video has sound, so there is nothing to save as MP3.');
    f.push(`[${last}]nullsink`);
    args.push('-filter_complex', f.join(';'), '-map', '[a]', '-c:a', 'libmp3lame', '-b:a', '192k', '-t', String(dur), o.out);
    return { args, dur };
  }
  if (type === 'gif') {
    f.push(`[${last}]fps=15,scale=-2:'min(640,ih)':flags=lanczos,split[g1][g2];[g1]palettegen[pal];[g2][pal]paletteuse[gif]`);
    args.push('-filter_complex', f.join(';'), '-map', '[gif]', '-t', String(dur), o.out);
    return { args, dur };
  }
  args.push('-filter_complex', f.join(';'), '-map', `[${last}]`);
  if (audible) args.push('-map', '[a]', '-c:a', type === 'webm' ? 'libopus' : 'aac', '-b:a', '192k');
  const codec = type === 'webm' ? ['libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '6', '-row-mt', '1'] : [o.encoder];
  args.push('-c:v', ...codec, '-b:v', `${o.mbps}M`, '-pix_fmt', 'yuv420p', '-t', String(dur));
  if (type === 'mp4' || type === 'mov') args.push('-movflags', '+faststart');
  if (o.codec === 'h265' && type !== 'webm') args.push('-tag:v', 'hvc1');
  args.push(o.out);
  return { args, dur };
}
if (typeof module !== 'undefined') module.exports = { lensOf, COLOR, curve, autoGrade, SPOTS, clearest, PICTURE, SOUND, panOf, hush, audible, silent, MINE, LAYOUTS, BACK, layout, track, grade, pieces, exportArgs, span, toTime, toLocal, trimToCommon, range, cleanParts, withClean, uncleaned };
