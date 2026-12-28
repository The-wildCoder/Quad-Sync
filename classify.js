// Tells goggle recordings, action cams and stick cams apart. A small neural network looks at a few moments of the clip;
// it was trained on 180 goggle, 15 action cam and 1 stick cam recording (weights in classify.json).
const KINDS = ['DVR', 'Action cam', 'Handcam'], W = 96, H = 64, POINTS = 6;
/**
 * frames: RGB pictures W x H, two per moment (0.2 s apart). Returns numbers that describe how the clip behaves:
 * does the background stay, how much does it move, is there an on-screen display, noise, colour, shape of the picture.
 */
function features(frames, w, h) {
  const n = frames.length, P = W * H, grey = frames.map(f => { const g = new Float32Array(P); for (let i = 0; i < P; i++) g[i] = (f[i * 3] * .3 + f[i * 3 + 1] * .59 + f[i * 3 + 2] * .11) / 255; return g; });
  const q = (a, p) => { const s = Float32Array.from(a).sort(); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; }, mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const spread = new Float32Array(P), avg = new Float32Array(P), edge = new Float32Array(P);
  for (let i = 0; i < P; i++) { let m = 0, v = 0; for (const g of grey) m += g[i] / n; for (const g of grey) v += (g[i] - m) ** 2 / n; avg[i] = m; spread[i] = Math.sqrt(v); }
  const step = [], fine = [], flat = [];
  for (let k = 0; k + 1 < n; k += 2) { let d = 0; for (let i = 0; i < P; i++) d += Math.abs(grey[k][i] - grey[k + 1][i]); step.push(d / P); }
  // Small bright details that sit in the same place all the time: the on-screen display.
  let osd = 0, dark = 0, mid = 0, own = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x, e = avg[i] - (avg[i - 1] + avg[i + 1] + avg[i - W] + avg[i + W]) / 4; edge[i] = Math.abs(e);
    if (e > .06 && spread[i] < .2) osd++;
  }
  for (const g of grey) { let s = 0, m = mean(g), v = 0; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; s += Math.abs(g[i] - (g[i - 1] + g[i + 1] + g[i - W] + g[i + W]) / 4); v += (g[i] - m) ** 2; } fine.push(s / P); flat.push(Math.sqrt(v / P)); }
  for (const [y, x] of [[2, 2], [2, W - 3], [H - 3, 2], [H - 3, W - 3]]) dark += avg[y * W + x] / 4;
  for (let y = H / 4; y < H * .75; y++) for (let x = W / 4; x < W * .75; x++) { mid += avg[y * W + x]; own += spread[y * W + x]; }
  let sat = 0, r = 0, b = 0;
  for (const f of frames) for (let i = 0; i < P * 3; i += 9) { const a = Math.max(f[i], f[i + 1], f[i + 2]), z = Math.min(f[i], f[i + 1], f[i + 2]); sat += (a - z) / 255; r += (f[i] - f[i + 1]) / 255; b += (f[i + 2] - f[i + 1]) / 255; }
  const c = n * P / 3;
  return [q(spread, .1), q(spread, .3), q(spread, .5), q(spread, .9), q(step, .2), q(step, .5), q(step, .9), osd / P, mean(edge), q(fine, .5), q(fine, .9), q(flat, .5), mean(avg), dark, mid / (P / 4), own / (P / 4), sat / c, r / c, b / c, h / w, Math.log2(h / 480), w * h < 5e5 ? 1 : 0];
}
/** Probabilities in the order of KINDS. net = { mean, sd, layers: [{ w, b }] }. */
function predict(net, x) {
  let a = x.map((v, i) => Math.max(-6, Math.min(6, (v - net.mean[i]) / net.sd[i])));
  net.layers.forEach((l, k) => { a = l.b.map((b, j) => a.reduce((s, v, i) => s + v * l.w[j][i], b)); if (k < net.layers.length - 1) a = a.map(Math.tanh); });
  const top = Math.max(...a), e = a.map(v => Math.exp(v - top)), sum = e.reduce((p, v) => p + v, 0);
  return e.map(v => v / sum);
}
/** Moments spread over the clip, not at the very ends (camera in the hand). */
const moments = dur => Array.from({ length: POINTS }, (_, i) => Math.max(0, dur * (.12 + .76 * i / (POINTS - 1)) - .1));
module.exports = { KINDS, W, H, POINTS, features, predict, moments };
