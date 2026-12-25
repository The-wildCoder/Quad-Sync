// Pure logic: layouts, audio sync, FFmpeg export graph.
const LAYOUTS = { side: 'Main + side', pip: 'Picture in picture', split: 'Equal split', cut: 'Full screen + cutaways', stack: 'Gfil Profile' };

function layout(clips, mode, tall) {
  const order = [...clips].sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0));
  const n = order.length;
  order.forEach((c, i) => {
    let b = [0, 0, 1, 1];
    if (mode === 'side' && n > 1) b = i ? [2 / 3, (i - 1) / (n - 1), 1 / 3, 1 / (n - 1)] : [0, 0, 2 / 3, 1];
    if (mode === 'pip' && i) b = tall ? [.56, .76 - (i - 1) * .24, .42, .22] : [.73, .73 - (i - 1) * .27, .25, .25];
    if (mode === 'split' && n > 1) {
      const rows = Math.ceil(n / 2);
      b = n === 2 ? [i / 2, 0, .5, 1] : [(i % 2) / 2, Math.floor(i / 2) / rows, .5, 1 / rows];
    }
    if (tall && mode === 'side' && n > 1) b = i ? [(i - 1) / (n - 1), 2 / 3, 1 / (n - 1), 1 / 3] : [0, 0, 1, 2 / 3];
    if (tall && mode === 'split' && n > 1) b = [0, i / n, 1, 1 / n];
    // Black strip on top keeps the picture clear of the iPhone notch.
    if (mode === 'stack') {
      const hand = order.find(o => o.role === 'Handcam') || order[1], top = order.find(o => o !== hand);
      const extra = order.filter(o => o !== hand && o !== top).indexOf(c);
      b = c === top ? [0, .055, 1, .485] : c === hand ? [0, .54, 1, .46] : [.7, .07 + extra * .13, .28, .12];
    }
    Object.assign(c, { x: b[0], y: b[1], w: b[2], h: b[3], z: i, cut: mode === 'cut' && i > 0 });
  });
}

function fft(re, im, inv) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len *= 2) {
    const ang = (inv ? 2 : -2) * Math.PI / len;
    for (let k = 0; k < len / 2; k++) {
      const c = Math.cos(ang * k), s = Math.sin(ang * k);
      for (let i = k; i < n; i += len) {
        const j = i + len / 2, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c;
        re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y;
      }
    }
  }
}

// 8 kHz mono -> changes of loudness in six frequency bands, 100 frames/s. Independent of mic gain.
function features(pcm) {
  const N = 256, n = Math.max(0, Math.floor((pcm.length - N) / 80) + 1), edges = [3, 8, 16, 30, 52, 82, 123];
  const logs = edges.slice(1).map(() => new Float32Array(n)), re = new Float64Array(N), im = new Float64Array(N);
  for (let t = 0; t < n; t++) {
    for (let i = 0; i < N; i++) { re[i] = pcm[t * 80 + i] * (.5 - .5 * Math.cos(2 * Math.PI * i / N)); im[i] = 0; }
    fft(re, im);
    logs.forEach((l, b) => { let e = 0; for (let k = edges[b]; k < edges[b + 1]; k++) e += re[k] ** 2 + im[k] ** 2; l[t] = Math.log(e + 1e4); });
  }
  return logs.map(l => {
    const d = l.map((v, t) => t < 5 ? 0 : v - l[t - 5]);
    const mean = d.reduce((a, v) => a + v, 0) / (n || 1);
    const sd = Math.sqrt(d.reduce((a, v) => a + (v - mean) ** 2, 0) / (n || 1));
    return d.map(v => sd > 1e-6 ? (v - mean) / sd : 0);
  });
}

// offset = seconds that b starts after a. Reliable only if one peak clearly beats all others.
function correlate(a, b) {
  const na = a[0].length, nb = b[0].length, min = Math.max(100, Math.min(800, Math.floor(Math.min(na, nb) / 2)));
  if (Math.min(na, nb) < min) return { offset: 0, score: 0, ratio: 0, reliable: false };
  let size = 1; while (size < na + nb) size *= 2;
  const cr = new Float64Array(size), ci = new Float64Array(size);
  a.forEach((band, k) => {
    const ar = new Float64Array(size), ai = new Float64Array(size), br = new Float64Array(size), bi = new Float64Array(size);
    ar.set(band); br.set(b[k]); fft(ar, ai); fft(br, bi);
    for (let i = 0; i < size; i++) { cr[i] += ar[i] * br[i] + ai[i] * bi[i]; ci[i] += ai[i] * br[i] - ar[i] * bi[i]; }
  });
  fft(cr, ci, true);
  const at = lag => cr[(lag + size) % size] / size / a.length / Math.sqrt(Math.min(nb, na - lag) - Math.max(0, -lag));
  let best = min - nb, score = -Infinity, second = 0;
  for (let l = min - nb; l <= na - min; l++) if (at(l) > score) { score = at(l); best = l; }
  for (let l = min - nb; l <= na - min; l++) if (Math.abs(l - best) > 50) second = Math.max(second, at(l));
  const y0 = at(best - 1), y2 = at(best + 1), curve = y0 - 2 * score + y2;
  const shift = curve < 0 ? Math.max(-.5, Math.min(.5, (y0 - y2) / (2 * curve))) : 0;
  const ratio = score / (second || 1e-9);
  const r = score / Math.sqrt(Math.min(nb, na - best) - Math.max(0, -best));
  return { offset: (best + shift) / 100, score, ratio, r, reliable: score >= 5 && ratio >= 1.3 };
}

// Camera motion (sideways, up/down, roll) from 64x36 grey frames at 25 fps, returned at 100 values/s.
// Cameras on the same drone turn together, so this works when the audio is unusable.
function motion(px) {
  const W = 64, H = 36, S = W * H, n = Math.max(0, Math.floor(px.length / S) - 1);
  const raw = [0, 1, 2].map(() => new Float64Array(n));
  for (let t = 0; t < n; t++) {
    const a = t * S, m = [0, 0, 0, 0, 0, 0], v = [0, 0, 0];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = a + y * W + x, j = i + S;
      const gx = (px[i + 1] - px[i - 1] + px[j + 1] - px[j - 1]) / 4, gy = (px[i + W] - px[i - W] + px[j + W] - px[j - W]) / 4;
      const gr = (gy * (x - W / 2) - gx * (y - H / 2)) / 20, d = px[i] - px[j];
      m[0] += gx * gx; m[1] += gx * gy; m[2] += gx * gr; m[3] += gy * gy; m[4] += gy * gr; m[5] += gr * gr;
      v[0] += gx * d; v[1] += gy * d; v[2] += gr * d;
    }
    const [p, q, r, s, u, w] = m, k = 1 + (p + s + w) * .01;
    const A = p + k, D = s + k, F = w + k;
    const c0 = D * F - u * u, c1 = u * r - q * F, c2 = q * u - D * r, det = A * c0 + q * c1 + r * c2;
    raw[0][t] = (c0 * v[0] + c1 * v[1] + c2 * v[2]) / det;
    raw[1][t] = (c1 * v[0] + (A * F - r * r) * v[1] + (q * r - A * u) * v[2]) / det;
    raw[2][t] = (c2 * v[0] + (q * r - A * u) * v[1] + (A * D - q * q) * v[2]) / det;
  }
  return raw.map(c => {
    const mean = c.reduce((a, v) => a + v, 0) / (n || 1), sd = Math.sqrt(c.reduce((a, v) => a + (v - mean) ** 2, 0) / (n || 1)) || 1;
    return Float32Array.from({ length: n * 4 }, (_, i) => {
      const t = i / 4, k = Math.floor(t), val = c[k] + (c[Math.min(n - 1, k + 1)] - c[k]) * (t - k);
      return Math.max(-3, Math.min(3, (val - mean) / sd));
    });
  });
}

// Follows the two stick tips in 320x180 grey frames. pts = [[x, y] left, [x, y] right] as 0..1, picked in frame `at`.
// Returns left x, left y, right x, right y, one value per frame.
function track(px, pts, at) {
  const W = 320, H = 180, n = Math.floor(px.length / (W * H)), R = 8, Q = 20, out = [];
  for (const [fx, fy] of pts) {
    const x0 = Math.max(R + Q, Math.min(W - 1 - R - Q, Math.round(fx * W))), y0 = Math.max(R + Q, Math.min(H - 1 - R - Q, Math.round(fy * H)));
    const base = Math.min(n - 1, Math.max(0, at)) * W * H, tpl = [];
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) tpl.push(px[base + (y0 + y) * W + x0 + x]);
    const mt = tpl.reduce((a, v) => a + v, 0) / tpl.length, sx = new Float32Array(n), sy = new Float32Array(n);
    for (let t = 0; t < n; t++) {
      let best = Infinity, bx = 0, by = 0;
      for (let dy = -Q; dy <= Q; dy++) for (let dx = -Q; dx <= Q; dx++) {
        const c = t * W * H + (y0 + dy) * W + x0 + dx;
        let e = 0, k = 0;
        // Every second pixel is enough and four times faster.
        for (let y = -R; y <= R && e < best; y += 2) for (let x = -R; x <= R; x += 2, k += 2) {
          const d = px[c + y * W + x] - tpl[(y + R) * (2 * R + 1) + x + R]; e += d * d;
        }
        if (e < best) { best = e; bx = dx; by = dy; }
      }
      sx[t] = bx; sy[t] = by;
    }
    out.push(sx, sy);
  }
  return out;
}

// Remove slow drift (4 s window), then scale to unit spread. 25 values/s.
function level(s) {
  const n = s.length, sum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + s[i];
  const d = Float64Array.from(s, (v, i) => { const a = Math.max(0, i - 50), b = Math.min(n, i + 50); return v - (sum[b] - sum[a]) / (b - a); });
  const sd = Math.sqrt(d.reduce((a, v) => a + v * v, 0) / (n || 1));
  return d.map(v => sd > 1e-6 ? v / sd : 0);
}

// Mode 2 sticks against the drone: throttle~loudness, yaw~sideways, pitch~up/down, roll~roll of the picture.
// offset = seconds that the stick video starts after the drone video.
function stickSync([lx, ly, rx, ry], loud, move) {
  const slow = m => Float32Array.from({ length: Math.floor(m.length / 4) }, (_, i) => m[i * 4]);
  const pairs = [[loud, ly], [slow(move[0]), lx], [slow(move[1]), ry], [slow(move[2]), rx]].map(p => p.map(level))
    .filter(p => p[0].some(v => v)); // a silent DVR has no loudness to compare
  if (!pairs.length) return { offset: 0, r: 0, ratio: 0, reliable: false };
  const na = Math.min(...pairs.map(p => p[0].length)), nb = lx.length, min = Math.max(200, Math.floor(Math.min(na, nb) / 2));
  if (Math.min(na, nb) < min) return { offset: 0, r: 0, ratio: 0, reliable: false };
  let size = 1; while (size < na + nb) size *= 2;
  const sum = new Float64Array(size);
  for (const [a, b] of pairs) {
    const ar = new Float64Array(size), ai = new Float64Array(size), br = new Float64Array(size), bi = new Float64Array(size);
    ar.set(a.subarray(0, na)); br.set(b); fft(ar, ai); fft(br, bi);
    const cr = ar.map((v, i) => v * br[i] + ai[i] * bi[i]), ci = ai.map((v, i) => v * br[i] - ar[i] * bi[i]);
    fft(cr, ci, true);
    // Sign depends on how the camera looks at the sticks, so only the strength counts.
    cr.forEach((v, i) => sum[i] += Math.abs(v) / size / pairs.length);
  }
  const over = l => Math.min(nb, na - l) - Math.max(0, -l), at = l => sum[(l + size) % size] / Math.sqrt(over(l));
  let best = min - nb, score = -Infinity, second = 0;
  for (let l = min - nb; l <= na - min; l++) if (at(l) > score) { score = at(l); best = l; }
  for (let l = min - nb; l <= na - min; l++) if (Math.abs(l - best) > 50) second = Math.max(second, at(l));
  const r = score / Math.sqrt(over(best)), ratio = score / (second || 1e-9);
  return { offset: best / 25, r, ratio, reliable: r >= .2 && ratio >= 1.25 };
}

// Colour grading as two RGB matrices, used by both the preview (SVG) and the export (FFmpeg).
function grade(c) {
  const br = (c.br ?? 100) / 100, ct = (c.ct ?? 100) / 100, s = (c.sat ?? 100) / 100, t = (c.temp || 0) / 500;
  if (br === 1 && ct === 1 && s === 1 && !t) return null;
  return {
    gain: [1 + t, 1, 1 - t].map(g => g * br * ct), lift: .5 - .5 * ct,
    mix: [0, 1, 2].map(i => [.213, .715, .072].map((l, j) => l * (1 - s) + (i === j ? s : 0)))
  };
}
function gradeFilter(c) {
  const g = grade(c);
  if (!g) return '';
  const lut = ['r', 'g', 'b'].map((n, i) => `${n}='clip(val*${g.gain[i].toFixed(4)}+${(g.lift * 255).toFixed(3)},0,255)'`).join(':');
  const mix = ['r', 'g', 'b'].flatMap((o, i) => ['r', 'g', 'b'].map((n, j) => `${o}${n}=${g.mix[i][j].toFixed(4)}`)).join(':');
  return `format=rgb24,lutrgb=${lut},colorchannelmixer=${mix},format=yuv420p,`;
}

// 'offset' comes from synchronization; 'nudge' is the user's fine adjustment on top of it.
const startAt = c => c.offset + (c.nudge || 0);
const span = c => [startAt(c) + c.in, startAt(c) + c.out];

// Cut every video to the time all of them cover, so they start and end together.
function trimToCommon(clips) {
  const start = Math.max(...clips.map(startAt)), end = Math.min(...clips.map(c => startAt(c) + c.dur));
  const overlap = end - start >= .1;
  for (const c of clips) { c.in = overlap ? start - startAt(c) : 0; c.out = overlap ? end - startAt(c) : c.dur; }
  return overlap;
}

function exportArgs(clips, o) {
  const t0 = Math.min(...clips.map(c => span(c)[0]));
  const dur = Math.max(...clips.map(c => span(c)[1])) - t0;
  const long = o.height * 16 / 9, W = o.tall ? o.height : long, H = o.tall ? long : o.height, even = v => Math.max(2, Math.round(v / 2) * 2);
  const args = ['-y'], f = [`color=black:s=${W}x${H}:r=${o.fps}:d=${dur}[v0]`], audio = [];
  clips.forEach(c => args.push('-i', c.path));
  let last = 'v0';
  [...clips.keys()].sort((a, b) => clips[a].z - clips[b].z).forEach((i, k) => {
    const c = clips[i], [s, e] = span(c).map(v => v - t0), w = even(c.w * W), h = even(c.h * H);
    const fit = c.fit === 'cover'
      ? `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`
      : `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:-1:-1`;
    f.push(`[${i}:v]trim=${c.in}:${c.out},setpts=PTS-STARTPTS+${s}/TB,fps=${o.fps},${gradeFilter(c)}${fit},setsar=1[c${i}]`);
    const when = `between(t,${s},${e})` + (c.cut ? `*between(mod(t,12),${8 - (c.z - 1) * 4 % 8},${11.9 - (c.z - 1) * 4 % 8})` : '');
    f.push(`[${last}][c${i}]overlay=${Math.round(c.x * W)}:${Math.round(c.y * H)}:eof_action=pass:enable='${when}'[v${k + 1}]`);
    last = `v${k + 1}`;
    if (c.audio && !c.mute && c.vol > 0) {
      // The audio track may be slid against its picture; it is still cut to the same window.
      const shift = c.shift || 0, from = Math.max(0, c.in - shift), to = Math.min(c.dur ?? Infinity, c.out - shift);
      if (to - from < .01) return;
      const len = to - from;
      let a = `[${i}:a]atrim=${from}:${to},asetpts=PTS-STARTPTS,aresample=48000,volume=${c.vol / 100}`;
      if (c.fi > 0) a += `,afade=t=in:d=${c.fi}`;
      if (c.fo > 0) a += `,afade=t=out:st=${Math.max(0, len - c.fo)}:d=${c.fo}`;
      f.push(`${a},adelay=${Math.round((s + from + shift - c.in) * 1000)}:all=1[a${i}]`); audio.push(`[a${i}]`);
    }
  });
  // Sponsor layers: transparent frames drawn by the interface, listed in ffconcat files.
  (o.overlay || []).forEach((l, i) => {
    args.push('-f', 'concat', '-safe', '0', '-i', l.list);
    // Logos keep their colours when converted with the HD (BT.709) matrix that players assume.
    // Each still is converted once, then repeated by fps.
    f.push(`[${clips.length + i}:v]scale=out_color_matrix=bt709:out_range=tv,format=yuva420p,fps=${o.fps}[sp${i}]`);
    f.push(`[${last}][sp${i}]overlay=${l.x}:${l.y}:eof_action=pass:enable='between(t,${(l.from - .5) / o.fps},${(l.to - .5) / o.fps})'[vsp${i}]`);
    last = `vsp${i}`;
  });
  if (audio.length) f.push(`${audio.join('')}amix=inputs=${audio.length}:normalize=0:duration=longest,alimiter=limit=0.95:level=false[a]`);
  args.push('-filter_complex', f.join(';'), '-map', `[${last}]`);
  if (audio.length) args.push('-map', '[a]', '-c:a', 'aac', '-b:a', '192k');
  args.push('-c:v', o.encoder, '-b:v', `${o.mbps}M`, '-pix_fmt', 'yuv420p', '-t', String(dur), '-movflags', '+faststart');
  if (o.codec === 'h265') args.push('-tag:v', 'hvc1');
  args.push(o.out);
  return { args, dur };
}
if (typeof module !== 'undefined') module.exports = { LAYOUTS, layout, features, motion, correlate, track, stickSync, grade, exportArgs, span, trimToCommon };
