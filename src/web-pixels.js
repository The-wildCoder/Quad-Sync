// Web and Android: reads the pixels of a decoded picture the way FFmpeg does. Used by the workers of the cleanup and the stick overlay.
// A canvas would guess the colour matrix and scale in its own way, and the network was trained on FFmpeg's pictures.
const filters = new Map();
/** Weights that turn n values into m: covered area when shrinking, straight lines when growing (FFmpeg's "area" scaler). */
function filter(n, m) {
  const key = `${n} ${m}`; if (filters.has(key)) return filters.get(key);
  const k = n / m, size = k > 1 ? Math.ceil(k) + 1 : 2, at = new Int32Array(m), w = new Float32Array(m * size);
  for (let i = 0; i < m; i++) {
    const first = k > 1 ? Math.floor(i * k + 1e-6) : Math.floor((i + .5) * k - .5); at[i] = Math.max(0, Math.min(n - size, first));
    for (let j = 0; j < size; j++) {
      const p = first + j, v = k > 1 ? Math.max(0, Math.min(p + 1, (i + 1) * k) - Math.max(p, i * k)) / k : 1 - Math.abs((i + .5) * k - .5 - p);
      if (v > 0) w[i * size + Math.max(0, Math.min(n - 1, p)) - at[i]] += v; // beyond the edge: the last pixel again
    }
  }
  const f = { size, at, w }; filters.set(key, f); return f;
}
/** A plane { data, at, stride, step, w, h } as w x h numbers. */
export function scale(p, w, h, out = new Float32Array(w * h)) {
  const { data, at, stride, step } = p, V = filter(p.h, h), U = filter(p.w, w), row = new Float32Array(p.w);
  for (let y = 0; y < h; y++) {
    row.fill(0);
    for (let j = 0; j < V.size; j++) { const f = V.w[y * V.size + j]; if (f) for (let x = 0, q = at + (V.at[y] + j) * stride; x < p.w; x++, q += step) row[x] += data[q] * f; }
    if (p.w === w) { out.set(row, y * w); continue; }
    for (let x = 0, k = 0, o = y * w; x < w; x++) { let s = 0; for (let j = 0, q = U.at[x]; j < U.size; j++) s += row[q + j] * U.w[k++]; out[o + x] = s; }
  }
  return out;
}
function nearest({ data, at, stride, step, w: n, h: m }, w, h) {
  const out = new Float32Array(w * h);
  for (let y = 0, o = 0; y < h; y++) for (let x = 0, q = at + (y * m / h | 0) * stride; x < w; x++) out[o++] = data[q + (x * n / w | 0) * step];
  return out;
}
let store = new Uint8Array(0), screen = null;
/** The planes of a VideoFrame or ImageBitmap: { y, u, v, full } or { r, g, b }. They are only good until the next call. */
async function planes(f) {
  const nv = f.format === 'NV12', [sx, sy] = { NV12: [1, 1], I420: [1, 1], I422: [1, 0], I444: [0, 0] }[f.format] || [];
  if (sx !== undefined) try {
    if (store.length < f.allocationSize()) store = new Uint8Array(f.allocationSize());
    const l = await f.copyTo(store), { width: w, height: h } = f.visibleRect, cw = w + sx >> sx, ch = h + sy >> sy, plane = (i, add, step, w, h) => ({ data: store, at: l[i].offset + add, stride: l[i].stride, step, w, h });
    return { y: plane(0, 0, 1, w, h), u: plane(1, 0, nv ? 2 : 1, cw, ch), v: nv ? plane(1, 1, 2, cw, ch) : plane(2, 0, 1, cw, ch), full: !!f.colorSpace.fullRange };
  } catch {} // some phones keep the pixels to themselves
  const w = f.displayWidth || f.width, h = f.displayHeight || f.height;
  if (screen?.canvas.width !== w || screen.canvas.height !== h) screen = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  screen.drawImage(f, 0, 0, w, h);
  const { data } = screen.getImageData(0, 0, w, h), part = at => ({ data, at, stride: w * 4, step: 4, w, h });
  return { r: part(0), g: part(1), b: part(2) };
}
export const weights = matrix => /2020/.test(matrix) ? [.2627, .0593] : matrix === 'bt709' ? [.2126, .0722] : [.299, .114]; // red and blue share of the brightness; files that say nothing: BT.601, like FFmpeg
/** RGB bytes, w x h. */
export async function rgb(f, w, h, matrix) {
  const p = await planes(f), out = new Uint8ClampedArray(w * h * 3);
  if (p.r) { [p.r, p.g, p.b].forEach((c, k) => { const v = scale(c, w, h); for (let i = 0; i < v.length; i++) out[i * 3 + k] = v[i]; }); return new Uint8Array(out.buffer); }
  if (p.y.w === w && p.y.h === h && p.u.w * 2 === w && p.u.h * 2 === h) return plain(p, out, w, h, matrix);
  // Where colours are stored coarser, FFmpeg gives two neighbours the same one, and rounds down after scaling and while converting.
  const coarse = p.u.w < p.y.w, same = p.y.w === w && p.y.h === h, down = c => { if (coarse && !same) for (let i = 0; i < c.length; i++) c[i] = Math.floor(c[i]); return c; };
  const colour = c => !coarse ? scale(c, w, h) : nearest(same ? c : { data: down(scale(c, w / 2, h)), at: 0, stride: w / 2, step: 1, w: w / 2, h }, w, h);
  const Y = down(scale(p.y, w, h)), U = colour(p.u), V = colour(p.v), [lr, lg, lb] = !coarse ? [0, 0, 0] : same ? [1, 1.5, 1] : matrix === 'bt709' ? [2.3, 1.8, 2.1] : [1.9, 1.2, 1.5];
  const [kr, kb] = weights(matrix), kg = 1 - kr - kb, low = p.full ? 0 : 16, a = p.full ? 1 : 255 / 219, c = p.full ? 1 : 255 / 224, rv = 2 * (1 - kr) * c, bu = 2 * (1 - kb) * c, gv = rv * kr / kg, gu = bu * kb / kg;
  for (let i = 0, o = 0; i < Y.length; i++, o += 3) { const y = (Y[i] - low) * a, u = U[i] - 128, v = V[i] - 128; out[o] = y + rv * v - lr; out[o + 1] = y - gu * u - gv * v - lg; out[o + 2] = y + bu * u - lb; }
  return new Uint8Array(out.buffer);
}
/** rgb() for the recorders' own case, colours halved both ways and nothing to scale, without the steps in between: 2 x 2 pixels share the colour. */
function plain({ y: Y, u: U, v: V, full }, out, w, h, matrix) {
  const [kr, kb] = weights(matrix), kg = 1 - kr - kb, low = full ? 0 : 16, a = full ? 1 : 255 / 219, c = full ? 1 : 255 / 224, rv = 2 * (1 - kr) * c, bu = 2 * (1 - kb) * c, gv = rv * kr / kg, gu = bu * kb / kg;
  const data = Y.data;
  for (let row = 0; row < h; row++) {
    let o = row * w * 3, q = Y.at + row * Y.stride, iu = U.at + (row >> 1) * U.stride, iv = V.at + (row >> 1) * V.stride;
    for (let x = 0; x < w; x += 2, iu += U.step, iv += V.step) {
      const u = U.data[iu] - 128, v = V.data[iv] - 128, r = rv * v, g1 = gu * u, g2 = gv * v, b = bu * u;
      for (let k = 0; k < 2; k++, q++, o += 3) { const y = (data[q] - low) * a; out[o] = y + r - 1; out[o + 1] = y - g1 - g2 - 1.5; out[o + 2] = y + b - 1; }
    }
  }
  return new Uint8Array(out.buffer);
}
/** Grey bytes, w x h. */
export async function grey(f, w, h) {
  const p = await planes(f), out = new Uint8ClampedArray(w * h);
  if (p.r) { const [R, G, B] = [p.r, p.g, p.b].map(c => scale(c, w, h)); for (let i = 0; i < out.length; i++) out[i] = R[i] * .299 + G[i] * .587 + B[i] * .114; }
  else { const Y = scale(p.y, w, h), low = p.full ? 0 : 16, a = p.full ? 1 : 255 / 219; for (let i = 0; i < out.length; i++) out[i] = (Y[i] - low) * a; }
  return new Uint8Array(out.buffer);
}
/** RGB bytes, w x h, as an I420 picture (video range) that is W wide. */
export function i420(d, w, h, W, matrix) {
  const out = new Uint8Array(W * h * 3 / 2), [kr, kb] = weights(matrix), kg = 1 - kr - kb, y1 = 219 / 255, cu = 224 / 255 / 2 / (1 - kb), cv = 224 / 255 / 2 / (1 - kr);
  if (W !== w) { const wide = new Uint8Array(W * h * 3); for (let k = 0; k < 3; k++) { const v = scale({ data: d, at: k, stride: w * 3, step: 3, w, h }, W, h); for (let i = 0; i < v.length; i++) wide[i * 3 + k] = v[i] + .5; } d = wide; }
  for (let y = 0, u = W * h, v = u * 5 / 4; y < h; y += 2) for (let x = 0, p = y * W * 3, q = p + W * 3, o = y * W; x < W; x += 2, p += 6, q += 6, u++, v++) {
    let r = 0, g = 0, b = 0;
    for (let k = 0; k < 4; k++) {
      const s = (k > 1 ? q : p) + (k & 1) * 3, R = d[s], G = d[s + 1], B = d[s + 2]; r += R; g += G; b += B;
      out[o + x + (k & 1) + (k > 1 ? W : 0)] = 16.5 + (kr * R + kg * G + kb * B) * y1;
    }
    const l = (kr * r + kg * g + kb * b) / 4; out[u] = 128.5 + (b / 4 - l) * cu; out[v] = 128.5 + (r / 4 - l) * cv;
  }
  return out;
}
