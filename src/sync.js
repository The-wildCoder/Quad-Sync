// Finds how recordings of the same flight lie in time. Pure logic, no FFmpeg: runs in the worker, the web version and the tests.
// Every match returns { offset, z, second }: seconds that b starts after a, how far the best position stands out
// (standard deviations over all positions) and the same for the best other position.
const FPS = 30, HOP = .04, RATE = 16000, BINS = 240, LOW = 16;

// The angles of a transform of n values, kept because the same sizes come again and again.
const circles = new Map();
function circle(n) {
  if (!circles.has(n)) circles.set(n, { c: Float64Array.from({ length: n >> 1 }, (_, k) => Math.cos(2 * Math.PI * k / n)), s: Float64Array.from({ length: n >> 1 }, (_, k) => -Math.sin(2 * Math.PI * k / n)) });
  return circles.get(n);
}
function transform(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  const { c: C, s: D } = circle(n);
  for (let len = 2, step = n >> 1; len <= n; len *= 2, step >>= 1) {
    const half = len >> 1;
    for (let i = 0; i < n; i += len) for (let k = 0, w = 0; k < half; k++, w += step) {
      const c = C[w], s = D[w], p = i + k, q = p + half, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c;
      re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y;
    }
  }
}
const pow2 = n => { let s = 1; while (s < n) s *= 2; return s; };
/** sum over t of a(t + lag) * b(t) for pairs of real signals, added into (re, im); result() turns it into lags. */
function correlator(na, nb) {
  const size = pow2(na + nb), re = new Float64Array(size), im = new Float64Array(size), x = new Float64Array(size), y = new Float64Array(size);
  return {
    add(a, b) {
      x.fill(0); y.fill(0); x.set(a); y.set(b); transform(x, y); // two real signals in one transform
      for (let i = 0; i < size; i++) {
        const j = (size - i) & (size - 1), ar = (x[i] + x[j]) / 2, ai = (y[i] - y[j]) / 2, br = (y[i] + y[j]) / 2, bi = (x[j] - x[i]) / 2;
        re[i] += ar * br + ai * bi; im[i] += ai * br - ar * bi;
      }
    },
    result() { transform(im, re); return lag => re[(lag % size + size) % size] / size; } // swapped parts = inverse
  };
}
const running = s => { const c = new Float64Array(s.length + 1); for (let i = 0; i < s.length; i++) c[i + 1] = c[i] + s[i]; return c; };
function smooth(s, w) {
  const c = running(s), n = s.length;
  return Float32Array.from(s, (_, i) => { const a = Math.max(0, i - w), b = Math.min(n, i + w + 1); return (c[b] - c[a]) / (b - a); });
}
const band = (s, lo, hi) => { const a = smooth(smooth(s, lo), lo), b = smooth(a, hi); return a.map((v, i) => v - b[i]); };
// Moving parts get spread 1 and are cut off, so that one crash or one hand in front of the lens cannot decide alone.
function tame(s) {
  const e = smooth(s.map(Math.abs), FPS), top = Float32Array.from(e).sort()[Math.floor(e.length * .85)] * 1.25;
  return s.map(v => top > 1e-6 ? Math.max(-2, Math.min(2, v / top)) : 0);
}
function pick(scores, first, step, gap) {
  const n = scores.length;
  let m = 0, v = 0, best = 0, second = -Infinity;
  for (const s of scores) m += s / n;
  for (const s of scores) v += (s - m) ** 2 / n;
  const sd = Math.sqrt(v) || 1;
  for (let i = 1; i < n; i++) if (scores[i] > scores[best]) best = i;
  for (let i = 0; i < n; i++) if (Math.abs(i - best) * step > gap) second = Math.max(second, scores[i]);
  const l = scores[best - 1] ?? scores[best], r = scores[best + 1] ?? scores[best], d = l - 2 * scores[best] + r;
  return { offset: (first + best + (d < 0 ? Math.max(-.5, Math.min(.5, (l - r) / (2 * d))) : 0)) * step, z: (scores[best] - m) / sd, second: (second - m) / sd };
}
const NONE = { offset: 0, z: 0, second: 0 };

/* ---------- sound ---------- */
// Pitch lines of the motors: spectrum in 40 ms steps without steady tones and without its overall shape.
// The same motors keep the same lines near and far, while loudness says little.
function spectrum(pcm, hop = HOP) {
  const N = 1024, step = Math.round(RATE * hop), n = Math.max(0, Math.floor((pcm.length - N) / step) + 1), raw = new Float32Array(n * BINS), out = new Float32Array(n * BINS);
  const re = new Float64Array(N), im = new Float64Array(N), hann = Float64Array.from(re, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N));
  for (let t = 0; t < n; t++) {
    for (let i = 0; i < N; i++) { re[i] = pcm[t * step + i] * hann[i]; im[i] = 0; }
    transform(re, im);
    for (let k = 0; k < BINS; k++) raw[t * BINS + k] = Math.log(re[k + LOW] ** 2 + im[k + LOW] ** 2 + 100);
  }
  const every = Math.max(1, Math.floor(n / 4000)), col = new Float32Array(Math.ceil(n / every));
  for (let k = 0; k < BINS; k++) {
    for (let i = 0; i < col.length; i++) col[i] = raw[i * every * BINS + k];
    col.sort(); const mid = col[col.length >> 1] || 0;
    for (let t = 0; t < n; t++) raw[t * BINS + k] -= mid;
  }
  const c = new Float64Array(BINS + 1);
  for (let t = 0; t < n; t++) {
    const row = t * BINS; for (let k = 0; k < BINS; k++) c[k + 1] = c[k] + raw[row + k];
    for (let k = 0; k < BINS; k++) { const a = Math.max(0, k - 12), b = Math.min(BINS, k + 13); out[row + k] = Math.max(-3, Math.min(3, raw[row + k] - (c[b] - c[a]) / (b - a))); }
  }
  return { n, out };
}
const energy = s => { const e = new Float64Array(s.n + 1); for (let t = 0; t < s.n; t++) { let v = 0; for (let i = t * BINS; i < (t + 1) * BINS; i++) v += s.out[i] * s.out[i]; e[t + 1] = e[t] + v; } return e; };
function matchAudio(a, b) {
  const min = Math.min(250, a.n >> 1, b.n >> 1);
  if (min < 50) return NONE;
  const c = correlator(a.n, b.n), x = new Float32Array(a.n), y = new Float32Array(b.n), ea = energy(a), eb = energy(b);
  for (let k = 0; k < BINS; k++) {
    for (let t = 0; t < a.n; t++) x[t] = a.out[t * BINS + k];
    for (let t = 0; t < b.n; t++) y[t] = b.out[t * BINS + k];
    c.add(x, y);
  }
  const at = c.result(), first = min - b.n, scores = new Float64Array(a.n - min - first + 1);
  scores.forEach((_, i) => {
    const l = first + i, p = Math.max(0, l), q = Math.min(a.n, b.n + l);
    scores[i] = at(l) / Math.sqrt((ea[q] - ea[p]) * (eb[q - l] - eb[p - l]) + 1) * Math.sqrt(q - p);
  });
  // One shared beep can win the whole comparison. Real matches agree again and again, so the best places are checked in pieces.
  const hit = pick(scores, first, HOP, 1), left = Float64Array.from(scores);
  let best = { ...hit, support: 0, parts: 0 };
  for (let round = 0; round < 5; round++) {
    let top = 0;
    for (let i = 1; i < left.length; i++) if (left[i] > left[top]) top = i;
    const got = evidence(a, b, first + top);
    if (got.support > best.support + (round ? 1 : -1)) best = { ...hit, ...got, offset: round ? (first + top) * HOP : hit.offset, second: round ? hit.z : hit.second };
    left.fill(-Infinity, Math.max(0, top - 25), top + 26);
  }
  return best;
}
const likeness = (a, b, t, len, lag) => {
  let s = 0, u = 1, v = 1;
  for (let i = t; i < t + len; i++) {
    if (i < 0 || i >= a.n || i - lag < 0 || i - lag >= b.n) return 0;
    for (let k = 0, p = i * BINS, q = (i - lag) * BINS; k < BINS; k++) { const x = a.out[p + k], y = b.out[q + k]; s += x * y; u += x * x; v += y * y; }
  }
  return s / Math.sqrt(u * v);
};
// Pieces of 2 s that fit clearly better at this offset than 1 to 5 s beside it.
function evidence(a, b, lag) {
  const from = Math.max(0, lag), to = Math.min(a.n, b.n + lag), step = 50 * Math.max(1, Math.floor((to - from) / 50 / 90));
  let support = 0, parts = 0;
  for (let t = from; t + 50 <= to; t += step) {
    const near = [];
    for (let d = 25; d < 125; d += 9) near.push(likeness(a, b, t, 50, lag + d), likeness(a, b, t, 50, lag - d));
    const m = near.reduce((x, v) => x + v, 0) / near.length, sd = Math.sqrt(near.reduce((x, v) => x + (v - m) ** 2, 0) / near.length) + .004;
    parts++; if ((likeness(a, b, t, 50, lag) - m) / sd > 2) support++;
  }
  return { support, parts };
}
/** Sound needs 3 ms per metre. The offset while the drone is closest to the far microphone is the true one. */
function nearest(a, b, offset, hop) {
  const lag = Math.round(offset / hop), wide = Math.round(.35 / hop), len = Math.round(1.6 / hop), found = [];
  for (let t = Math.max(0, lag); t + len <= Math.min(a.n, b.n + lag); t += len / 2 | 0) {
    let top = 0, at = 0;
    for (let d = -wide; d <= wide; d++) { const r = likeness(a, b, t, len, lag + d); if (r > top) { top = r; at = lag + d; } }
    if (top > .08 && Math.abs(at - lag) < wide) found.push(at * hop);
  }
  found.sort((x, y) => x - y);
  return found.length < 3 ? null : found[Math.floor((found.length - 1) * .9)];
}

/* ---------- picture ---------- */
function solve(M, v, n) {
  const a = Array.from({ length: n }, (_, i) => Float64Array.from({ length: n + 1 }, (_, j) => j < n ? M[i * n + j] : v[i]));
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
    [a[i], a[p]] = [a[p], a[i]];
    const d = a[i][i] || 1e-12;
    for (let j = i; j <= n; j++) a[i][j] /= d;
    for (let r = 0; r < n; r++) if (r !== i && a[r][i]) { const f = a[r][i]; for (let j = i; j <= n; j++) a[r][j] -= f * a[i][j]; }
  }
  return a.map(r => r[n]);
}
// Movement of the whole picture between neighbouring grey frames: sideways, up/down, roll, zoom (in half picture widths).
// Works from coarse to fine, so quick rolls and flips are followed too. push(frame) for every frame, then done().
function motionTracker(W, H) {
  const rows = [], levels = f => {
    const list = [{ w: W, h: H, p: Float32Array.from(f) }];
    for (let k = 0; k < 2; k++) {
      const a = list[k], w = a.w >> 1, h = a.h >> 1, p = new Float32Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = 2 * y * a.w + 2 * x; p[y * w + x] = (a.p[i] + a.p[i + 1] + a.p[i + a.w] + a.p[i + a.w + 1]) / 4; }
      list.push({ w, h, p });
    }
    for (const l of list) {
      let m = 0, s = 0;
      for (const v of l.p) m += v / l.p.length;
      for (const v of l.p) s += (v - m) ** 2 / l.p.length;
      s = Math.sqrt(s) + 1;
      for (let i = 0; i < l.p.length; i++) l.p[i] = (l.p[i] - m) / s;
    }
    return list;
  };
  let last = null;
  return {
    push(frame) {
      const now = levels(frame), q = [0, 0, 0, 0];
      if (last) for (let k = 2; k >= 0; k--) for (let round = k ? 5 : 2; round--;) {
        const a = last[k].p, b = now[k].p, { w, h } = now[k], c = w / 2, M = new Float64Array(16), v = new Float64Array(4);
        for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
          const X = (x - w / 2) / c, Y = (y - h / 2) / c, fx = x + (q[0] - q[2] * Y + q[3] * X) * c, fy = y + (q[1] + q[2] * X + q[3] * Y) * c;
          if (!(fx >= 0 && fy >= 0 && fx < w - 1 && fy < h - 1)) continue;
          const ix = fx | 0, iy = fy | 0, s = fx - ix, u = fy - iy, j = iy * w + ix, i = y * w + x;
          const d = a[i] - (b[j] * (1 - s) + b[j + 1] * s) * (1 - u) - (b[j + w] * (1 - s) + b[j + w + 1] * s) * u, t = 1 / (1 + 4 * d * d);
          const gx = (a[i + 1] - a[i - 1]) / 2 * c, gy = (a[i + w] - a[i - w]) / 2 * c, r = gy * X - gx * Y, z = gx * X + gy * Y, g = t * d;
          v[0] += g * gx; v[1] += g * gy; v[2] += g * r; v[3] += g * z;
          M[0] += t * gx * gx; M[1] += t * gx * gy; M[2] += t * gx * r; M[3] += t * gx * z; M[5] += t * gy * gy;
          M[6] += t * gy * r; M[7] += t * gy * z; M[10] += t * r * r; M[11] += t * r * z; M[15] += t * z * z;
        }
        for (let i = 0; i < 4; i++) { M[i * 5] = M[i * 5] * 1.001 + 1e-3 + w * h * .01; for (let j = 0; j < i; j++) M[i * 4 + j] = M[j * 4 + i]; }
        solve(M, v, 4).forEach((s, i) => q[i] += Math.max(-.3, Math.min(.3, s)));
      }
      last = now; rows.push(q);
    },
    done: () => [0, 1, 2, 3].map(i => Float32Array.from(rows, r => r[i]))
  };
}
const turns = move => move.slice(0, 3).map(s => tame(band(s, 2, 45)));

// The camera of a stick video sits still over the radio, so what changes in its small grey pictures is the hands.
// The strongest common patterns of change follow the sticks, whatever the stick mode, the side or the angle.
function hands(frames, size, count = 10) {
  const n = Math.floor(frames.length / size);
  if (n < 60) return [];
  const spread = Array.from({ length: size }, (_, i) => {
    // The usual change counts, not the mean: reaching for the radio once is far bigger than any stick movement.
    const d = [];
    for (let t = 15; t < n; t += 7) d.push(Math.abs(frames[t * size + i] - frames[(t - 15) * size + i]));
    d.sort((x, y) => x - y);
    return d[Math.floor(d.length * .6)] ** 2;
  });
  const px = [...spread.keys()].sort((a, b) => spread[b] - spread[a]).slice(0, 500)
    .map(i => tame(band(Float32Array.from({ length: n }, (_, t) => frames[t * size + i]), 2, 45)).map(v => v * Math.sqrt(Math.sqrt(spread[i]))));
  let parts = Array.from({ length: count }, (_, k) => { let s = 7919 * (k + 1); return Float32Array.from({ length: n }, () => (s = s * 48271 % 2147483647) / 1073741823 - 1); });
  for (let round = 0; round < 10; round++) {
    const next = parts.map(() => new Float32Array(n));
    for (const x of px) parts.forEach((p, k) => {
      let s = 0; for (let t = 0; t < n; t++) s += x[t] * p[t];
      const o = next[k]; for (let t = 0; t < n; t++) o[t] += s * x[t];
    });
    next.forEach((p, a) => {
      for (let b = 0; b < a; b++) { let s = 0; for (let t = 0; t < n; t++) s += p[t] * next[b][t]; for (let t = 0; t < n; t++) p[t] -= s * next[b][t]; }
      let e = 0; for (const v of p) e += v * v; e = Math.sqrt(e) || 1; for (let t = 0; t < n; t++) p[t] /= e;
    });
    parts = next;
  }
  return parts.map(tame);
}

// How well can the signals of b explain those of a, at every offset? A small linear fit per offset finds the
// axes, signs and camera angles by itself.
function compare(a, b, near) {
  const na = a[0]?.length || 0, nb = b[0]?.length || 0, K = b.length, min = Math.min(300, na >> 1, nb >> 1);
  if (min < 90) return { ...NONE, fit: [] };
  const cross = a.map(y => b.map(x => { const c = correlator(na, nb); c.add(y, x); return c.result(); }));
  const own = b.map((x, i) => b.slice(0, i + 1).map(z => running(x.map((v, t) => v * z[t])))), power = a.map(y => running(y.map(v => v * v)));
  // This runs for every possible offset, so the three axes share one Cholesky factor (own is symmetric and has 80 added to its diagonal).
  const first = min - nb, scores = new Float64Array(na - min - first + 1), F = new Float64Array(K * K), y = new Float64Array(K);
  const weigh = (l, fit) => {
    const p = Math.max(0, l) - l, q = Math.min(na, nb + l) - l;
    for (let i = 0; i < K; i++) for (let j = 0; j <= i; j++) {
      let v = own[i][j][q] - own[i][j][p] + (i === j ? 80 : 0);
      for (let k = 0; k < j; k++) v -= F[i * K + k] * F[j * K + k];
      F[i * K + j] = i === j ? Math.sqrt(Math.max(v, 1e-9)) : v / F[j * K + j];
    }
    let sum = 0;
    for (let r = 0; r < a.length; r++) {
      const yy = power[r][q + l] - power[r][p + l] + 2; let good = 0;
      for (let i = 0; i < K; i++) { let v = cross[r][i](l); for (let k = 0; k < i; k++) v -= F[i * K + k] * y[k]; y[i] = v / F[i * K + i]; good += y[i] * y[i]; }
      sum -= yy * Math.log(1 - Math.max(0, Math.min(.98, good / yy)));
      if (fit) { const c = new Array(K); for (let i = K - 1; i >= 0; i--) { let v = y[i]; for (let k = i + 1; k < K; k++) v -= F[k * K + i] * c[k]; c[i] = v / F[i * K + i]; } fit.push(c); }
    }
    return Math.sqrt(sum);
  };
  const p = near ? Math.max(0, Math.min(scores.length - 1, Math.round((near[0] - near[1]) * FPS) - first)) : 0, q = near ? Math.max(p + 1, Math.round((near[0] + near[1]) * FPS) - first) : scores.length;
  for (let s = p; s < Math.min(q, scores.length); s++) scores[s] = weigh(first + s);
  const hit = pick(scores.subarray(p, q), first + p, 1 / FPS, 1), fit = [];
  weigh(Math.round(hit.offset * FPS), fit);
  return { ...hit, fit };
}
const stretch = (s, rate) => rate === 1 ? s : Float32Array.from({ length: Math.floor((s.length - 1) * rate) }, (_, i) => {
  const t = i / rate, k = Math.floor(t); return s[k] + ((s[k + 1] ?? s[k]) - s[k]) * (t - k);
});
/**
 * Offset, clock rate (true seconds per second of b) and evidence. loose: one of the clocks may be far off.
 * Goggle recorders run up to about 0.5 % wrong, which is a second in four minutes.
 */
function matchMoves(a, b, loose, near) {
  if (!a.length || !b.length) return { ...NONE, rate: 1, support: 0, parts: 0 };
  let best = null;
  for (let k = loose ? -7 : 0; k <= (loose ? 7 : 0); k++) {
    const rate = 1 + k / 1000, c = b.map(s => stretch(s, rate)), m = compare(a, c, near);
    // A changed clock has to earn its place, otherwise chance picks one.
    if (!best || m.z - (k ? .15 : 0) > best.z) best = { ...m, rate, c };
  }
  if (!loose) return inPieces(a, best);
  // Once the clock is roughly right, the fit gets sharper and shows the rest of the error.
  const first = best;
  let end = inPieces(a, best, true);
  for (let round = 0; round < 2 && end.support > 4 && Math.abs(end.rate - best.rate) > 5e-5; round++) {
    const c = b.map(s => stretch(s, end.rate));
    best = { ...compare(a, c, near), rate: end.rate, c };
    if (Math.abs(best.offset - end.offset) > .5) break;
    end = inPieces(a, best, true);
  }
  return { ...end, z: first.z, second: first.second };
}
function inPieces(a, best, loose) {
  const { fit, c, rate } = best, lag = Math.round(best.offset * FPS), n = a[0].length, spots = [];
  if (!fit.length) return { ...NONE, rate: 1, support: 0, parts: 0 };
  const guess = fit.map(w => { const o = new Float32Array(c[0].length); w.forEach((v, i) => { for (let t = 0; t < o.length; t++) o[t] += v * c[i][t]; }); return o; });
  // The same comparison in pieces of 6 s: do they agree, and does the offset wander?
  const from = Math.max(0, lag), to = Math.min(n, guess[0].length + lag), W = 180, R = 20;
  let parts = 0;
  for (let t = from; t + W <= to; t += W / 2) {
    let power = 0, top = -1, at = 0; const r = [];
    a.forEach(y => { for (let i = t; i < t + W; i++) power += y[i] * y[i]; });
    if (power < W * .3) continue;
    parts++;
    for (let d = -R; d <= R; d++) {
      let s = 0, e = 1e-6;
      a.forEach((y, q) => { const g = guess[q]; for (let i = t; i < t + W; i++) { const v = g[i - lag - d] || 0; s += y[i] * v; e += v * v; } });
      r.push(s / Math.sqrt(power * e)); if (r.at(-1) > top) { top = r.at(-1); at = d; }
    }
    const l = r[at + R - 1], h = r[at + R + 1];
    if (top > .3 && l !== undefined && h !== undefined) spots.push({ t: (t + W / 2) / FPS, d: at + (l - h) / (2 * (l - 2 * top + h)), w: top });
  }
  const mid = v => [...v].sort((x, y) => x - y)[v.length >> 1] ?? 0;
  // Slope from pairs far apart; single wrong pieces do not matter.
  const slopes = []; spots.forEach((p, i) => spots.slice(i + 1).forEach(q => { if (q.t - p.t > (to - from) / FPS / 3) slopes.push((q.d - p.d) / (q.t - p.t)); }));
  let slope = loose && slopes.length > 5 ? mid(slopes) : 0, base = spots.length > 2 ? mid(spots.map(s => s.d - slope * s.t)) : best.offset * FPS - lag;
  if (slope) {
    const good = spots.filter(s => Math.abs(s.d - slope * s.t - base) < 1.5), sum = f => good.reduce((x, s) => x + s.w * s.w * f(s), 0);
    const n = sum(() => 1), t = sum(s => s.t) / n, d = sum(s => s.d) / n, tt = sum(s => (s.t - t) ** 2);
    if (good.length > 4) { slope = sum(s => (s.t - t) * (s.d - d)) / tt; base = d - slope * t; }
  }
  const support = spots.filter(s => Math.abs(s.d - slope * s.t - base) < 3).length;
  // a = offset + rate * b, with the wandering part included: a - (base + slope * a) / FPS = lag / FPS + rate * b
  const k = 1 - slope / FPS;
  return { offset: (lag + base) / FPS / k, rate: rate / k, z: best.z, second: best.second, support, parts };
}

/* ---------- take-off ---------- */
const mean = (s, a, b) => { let m = 0; for (let i = a; i < b; i++) m += s[i] / (b - a); return m; };
/** Second at which a drone that first stood still starts to move, or null. */
function takeoff(move) {
  const v = move[0].map((x, i) => Math.hypot(x, move[1][i], move[2][i]));
  for (let t = FPS; t + 2 * FPS < v.length; t++) if (v[t] > .01 && mean(v, t - FPS, t) < .006 && mean(v, t, t + 2 * FPS) > .02) return t / FPS;
  return null;
}
/** Second at which motors get loud beside the radio, or null. Only the high part of the sound counts. */
function motorStart(pcm) {
  const step = RATE / 10, level = [];
  for (let t = 0; (t + 1) * step <= pcm.length; t++) {
    let e = 0;
    for (let i = Math.max(2, t * step); i < (t + 1) * step; i++) e += (pcm[i] - 2 * pcm[i - 1] + pcm[i - 2]) ** 2;
    level.push(10 * Math.log10(e / step + 1));
  }
  const s = level.filter(v => v > 1).sort((a, b) => a - b), low = s[Math.floor(s.length * .2)], high = s[Math.floor(s.length * .95)], limit = low + .65 * (high - low);
  if (!(high - low > 10)) return null;
  for (let t = 5; t + 13 < level.length; t++) if (level[t] > limit && mean(level, t, t + 13) > limit) return t / 10;
  return null;
}
/** Second at which the hands have reached the sticks and stay there, or null. */
function grab(frames, size) {
  const n = Math.min(1200, Math.floor(frames.length / size)); // the camera drifts, so only the first 40 s
  if (n < 600) return null;
  const usual = Float32Array.from({ length: size }, (_, i) => { const d = []; for (let t = 240; t < Math.min(n, 1200); t += 10) d.push(frames[t * size + i]); return d.sort((x, y) => x - y)[d.length >> 1]; });
  const far = []; for (let t = 0; t < n; t += 3) { let d = 0; for (let i = 0; i < size; i++) d += Math.abs(frames[t * size + i] - usual[i]) / size; far.push(d); }
  const limit = [...far].sort((x, y) => x - y)[far.length >> 1] * 1.5 + 1;
  for (let t = 5; t + 20 < far.length; t++) if (mean(far, 0, 5) > limit && far.slice(t, t + 20).every(d => d < limit)) return t / 10;
  return null;
}
const without = (s, gaps) => { const o = Array.from(s); [...gaps].sort((x, y) => y.at - x.at).forEach(g => o.splice(Math.round(g.at * FPS), Math.round(g.len * FPS))); return Float32Array.from(o); };
/** What was read from a recording, as if its clock had not jumped. */
const whole = c => c.gaps?.length ? { ...c, gaps: null, turns: c.turns?.map(s => without(s, c.gaps)), hands: c.hands?.map(s => without(s, c.gaps)), dur: c.dur - c.gaps.reduce((x, g) => x + g.len, 0) } : c;

/* ---------- decisions ---------- */
// Pilot and drone answer each other late: radio link, motors and inertia. Measured on a real pair against the sound of close passes.
const REACTION = .1, PASS = .03; // PASS: closest pass about 10 m away
/**
 * What two recordings say about each other. f = { sound: spectrum, pcm, turns, hands, still, loose, dur }.
 * still: camera over the radio. loose: recorder with an inexact clock.
 * Limits come from 150 wrong hand pairs (best lead 1.2) and 153 pairs of sound (at most 4 of 12 pieces agree by chance).
 */
function judge(a, b) {
  if (a.still && !b.still) {
    const m = judge(b, a);
    return { ...m, offset: -m.offset / m.rate, rate: 1 / m.rate };
  }
  // Some recorders write a gap into their clock that never happened. Then everything fits better without it.
  if (a.gaps?.length || b.gaps?.length) {
    const plain = judge({ ...a, gaps: null }, { ...b, gaps: null }), cut = judge(whole(a), whole(b));
    return cut.ok && (cut.seen || 0) > (plain.ok ? plain.seen || 0 : 0) + .3 ? { ...cut, cut: [!!a.gaps?.length, !!b.gaps?.length] } : plain;
  }
  const loose = !!(a.loose || b.loose), none = { ...NONE, rate: 1, support: 0, parts: 0 };
  const heard = a.sound && b.sound ? matchAudio(a.sound, b.sound) : none;
  const seen = a.still || !a.turns || !(b.still ? b.hands : b.turns) ? { ...none } : matchMoves(a.turns, b.still ? b.hands : b.turns, loose);
  if (b.still) seen.offset -= REACTION;
  const lead = seen.z - seen.second, share = m => m.support / Math.max(1, m.parts);
  // A drone that is near the radio only now and then agrees in few pieces, but its place still stands far out
  // (true pairs with the drone 20 to 44 dB down: z 17 to 30; 60 wrong pairs: z at most 4.8, lead 1.2).
  const clear = heard.z >= 8 && heard.z - heard.second >= 3 && heard.support >= 4;
  const hear = clear || heard.z >= 5 && heard.z - heard.second >= 1.5 && heard.support >= 5 && share(heard) >= .25;
  // Wrong pairs lead by .9 at most (83 pairs), so a clear lead needs fewer pieces: some flights hover a lot.
  // Goggles against a stick cam: 15 clocks and many patterns are tried, so chance leads by up to 2.1.
  let see = !(loose && b.still && lead < 2.5) && (lead >= 1.35 && share(seen) >= .7 || lead >= 2 && share(seen) >= .5) && (b.still ? seen.z >= 3.3 && seen.parts >= 3 : seen.z >= 4 && seen.parts >= (lead > 2.5 ? 2 : 4));
  const mid = Math.max(0, Math.min(b.dur, (a.dur - seen.offset) / seen.rate)) / 2, gap = Math.abs(heard.offset + mid - seen.offset - seen.rate * mid);
  const out = { offset: 0, rate: 1, ok: false, strength: 0, seen: lead, tested: heard.z > 0 || seen.parts > 2 };
  // Last resort: line up the take-off, and let the sticks choose the best place around it.
  if (b.still && a.turns && a.start != null && b.start != null) {
    const near = a.start - b.start, fine = matchMoves(a.turns, b.hands, false, [near, 2.5]);
    out.start = fine.parts > 5 && share(fine) >= .6 ? fine.offset - REACTION : near;
  } else if (!b.still && a.start != null && b.start != null) out.start = a.start - b.start;
  const off = hear && see && gap > .6;
  if (off && !clear) return { ...out, conflict: true, guess: seen.offset };
  if (off) see = false; // the sticks point elsewhere, but the sound is beyond doubt
  // Two weak hints at the same place are one strong hint: chance puts them there once in 200 tries.
  const both = !hear && !see && gap < .25 && heard.support >= 3 && share(heard) >= .15 && share(seen) >= .7;
  if (!hear && !see && !both) return lead > .7 && share(seen) >= .7 && seen.parts > 3 ? { ...out, guess: seen.offset } : heard.support >= 4 ? { ...out, guess: heard.offset } : out;
  let offset = see || both ? seen.offset : heard.offset, rate = see || both ? seen.rate : 1;
  if (hear && b.still && !loose && a.pcm) {
    // Fine steps need memory, so the first ten shared minutes have to do.
    const p = Math.max(0, heard.offset), cut = (s, t) => spectrum(s.subarray(Math.round(t * RATE), Math.round((t + 600) * RATE)), .01);
    const close = nearest(cut(a.pcm, p), cut(b.pcm, p - heard.offset), 0, .01);
    if (close !== null) offset = see ? (offset + heard.offset + close + PASS) / 2 : heard.offset + close + PASS;
  }
  if (Math.abs(rate - 1) * Math.min(a.dur, b.dur) < .5 / FPS) { offset += (rate - 1) * mid; rate = 1; }
  return { ...out, offset, rate, ok: true, strength: (hear ? heard.z / 5 : 0) + (see ? lead / 1.45 : 0) + (both ? .5 : 0), how: hear && (see || both) ? 'picture and sound' : see ? 'picture' : both ? 'faint picture and sound' : 'sound', tested: true };
}
/* ---------- short clips and faint hints ---------- */
// What follows only runs when judge() finds nothing. It looks at all evidence together, so a few seconds are often enough, and it always
// names the best places, even where nobody could be sure. A curve is { first, step, s }: how well every offset (first + i) * step fits.
const share = (na, nb, most, least) => Math.min(na, nb, most, Math.max(least, Math.round(Math.min(na, nb) * .6))); // what two recordings have to share
function soundCurve(a, b) {
  const min = share(a.n, b.n, 250, 25), c = correlator(a.n, b.n), x = new Float32Array(a.n), y = new Float32Array(b.n), ea = energy(a), eb = energy(b);
  for (let k = 0; k < BINS; k++) {
    for (let t = 0; t < a.n; t++) x[t] = a.out[t * BINS + k];
    for (let t = 0; t < b.n; t++) y[t] = b.out[t * BINS + k];
    c.add(x, y);
  }
  const at = c.result(), first = min - b.n;
  return { first, step: HOP, s: Float64Array.from({ length: a.n - min - first + 1 }, (_, i) => {
    const l = first + i, p = Math.max(0, l), q = Math.min(a.n, b.n + l);
    return at(l) / Math.sqrt((ea[q] - ea[p]) * (eb[q - l] - eb[p - l]) + 1) * Math.sqrt(q - p);
  }) };
}
/**
 * Like compare(), but a short clip cannot teach how the two cameras are turned against each other. alike: how much axis r of a is expected
 * to look like axis r of b (two cameras on one drone); calm: how strongly the fit is held back from inventing something else.
 */
function moveCurve(a, b, calm, alike) {
  const na = a[0].length, nb = b[0].length, K = b.length, min = share(na, nb, 300, 45), first = min - nb;
  const cross = a.map(y => b.map(x => { const c = correlator(na, nb); c.add(y, x); return c.result(); })), power = a.map(y => running(y.map(v => v * v)));
  const own = b.map((x, i) => b.slice(0, i + 1).map(z => running(x.map((v, t) => v * z[t])))), F = new Float64Array(K * K), y = new Float64Array(K);
  return { first, step: 1 / FPS, s: Float64Array.from({ length: na - min - first + 1 }, (_, o) => {
    const l = first + o, p = Math.max(0, l) - l, q = Math.min(na, nb + l) - l, both = (i, j) => i >= j ? own[i][j][q] - own[i][j][p] : own[j][i][q] - own[j][i][p];
    for (let i = 0; i < K; i++) for (let j = 0; j <= i; j++) {
      let v = both(i, j) + (i === j ? calm : 0);
      for (let k = 0; k < j; k++) v -= F[i * K + k] * F[j * K + k];
      F[i * K + j] = i === j ? Math.sqrt(Math.max(v, 1e-9)) : v / F[j * K + j];
    }
    let sum = 0;
    for (let r = 0; r < a.length; r++) {
      const yy = power[r][q + l] - power[r][p + l] + 2; let rest = alike ? yy - 2 * alike * cross[r][r](l) + alike * alike * both(r, r) : yy;
      for (let i = 0; i < K; i++) { let v = cross[r][i](l) - (alike ? alike * both(i, r) : 0); for (let k = 0; k < i; k++) v -= F[i * K + k] * y[k]; y[i] = v / F[i * K + i]; rest -= y[i] * y[i]; }
      sum += yy * Math.log(yy / Math.max(yy * .02, rest));
    }
    return Math.sign(sum) * Math.sqrt(Math.abs(sum));
  }) };
}
function level(c) { // in standard deviations above the usual
  let m = 0, v = 0; for (const x of c.s) m += x / c.s.length; for (const x of c.s) v += (x - m) ** 2 / c.s.length;
  const d = Math.sqrt(v) || 1; return { ...c, s: c.s.map(x => (x - m) / d) };
}
/** late: seconds by which the second one lags behind, because hands act before the drone sounds. */
function together(c, d, weight, late) {
  const p = level(c), q = level(d), at = t => { const x = t / q.step - q.first, i = Math.floor(x); return i < 0 || i + 1 >= q.s.length ? 0 : q.s[i] * (1 - x + i) + q.s[i + 1] * (x - i); };
  return { ...p, s: p.s.map((v, i) => { const t = (p.first + i) * p.step - late; return v + weight * Math.max(at(t - .033), at(t), at(t + .033)); }) };
}
/** The best places, best first: { places: [offset], lead, how }. m: what judge() said. */
function search(a, b, m) {
  if (a.still && !b.still) { const r = search(b, a, { start: m.start === undefined ? undefined : -m.start }); return { ...r, places: r.places.map(v => -v) }; }
  const heard = a.sound?.n >= 25 && b.sound?.n >= 25 ? soundCurve(a.sound, b.sound) : null, ok = s => s?.length && s[0].length >= 45;
  let curve = null;
  if (a.still && b.still ? ok(a.hands) && ok(b.hands) : ok(a.turns) && ok(b.still ? b.hands : b.turns)) {
    curve = a.still ? moveCurve(a.hands.slice(0, 3), b.hands.slice(0, 4), 80, 0) : b.still ? moveCurve(a.turns, b.hands.slice(0, 4), 80, 0) : moveCurve(a.turns, b.turns, 1000, .3);
  }
  const flat = c => c && Math.max(...level(c).s) < 1e-3 ? null : c; curve = flat(curve); const sound = flat(heard); // a picture without any movement, or silence
  const how = curve && sound ? 'picture and sound' : curve ? 'picture' : 'sound', hands = b.still && !a.still;
  // The movement of two drone cameras says much more than the sound of goggles, which is often only hiss.
  if (curve && sound) curve = together(curve, sound, b.still ? 1 : .3, hands ? REACTION + .08 : 0); // and the sound takes .08 s to the radio, measured on five flights
  curve = curve || sound; if (!curve) return { places: m.start === undefined ? [] : [m.start], lead: 0, how: 'take-off' };
  const { s, first, step } = level(curve), late = hands && ok(a.turns) ? REACTION : 0, gap = Math.round(.5 / step), found = [], plain = s.slice();
  if (m.start !== undefined) { const p = Math.round((m.start + late) / step) - first, w = Math.round(.7 / step); for (let i = Math.max(0, p - w); i <= Math.min(s.length - 1, p + w); i++) s[i] += 1.5; }
  while (found.length < 6) {
    let top = 0; for (let i = 1; i < s.length; i++) if (s[i] > s[top]) top = i;
    if (!(s[top] > -Infinity)) break;
    const l = s[top - 1], r = s[top + 1], d = l - 2 * s[top] + r, fine = d < 0 && isFinite(d) ? Math.max(-.5, Math.min(.5, (l - r) / (2 * d))) : 0;
    found.push({ offset: (first + top + fine) * step - late, z: s[top] }); s.fill(-Infinity, Math.max(0, top - gap), top + gap + 1);
  }
  // The take-off may choose the order, but it does not count as evidence.
  const best = Math.round((found[0].offset + late) / step) - first; let other = -Infinity; plain.forEach((v, i) => { if (Math.abs(i - best) > gap) other = Math.max(other, v); });
  return { places: found.map(f => f.offset), lead: other > -Infinity ? (plain[best] ?? 0) - other : 0, how };
}
const SURE = 2.8; // 700 wrong pairs of short clips stay below
/** judge(), and where it finds nothing the best places. faint: found by them alone. */
function match(a, b) {
  const m = judge(a, b); if (m.ok) return m;
  const { places, lead, how } = search(a, b, m);
  return lead >= SURE && !m.conflict ? { ...m, ok: true, faint: true, offset: places[0], rate: 1, strength: lead / SURE / 2, how, places, tested: true } : { ...m, places, lead };
}
/**
 * Places n recordings around ref. edges = [{ a, b, ...match }]. Strongest matches first; the others are used as a check.
 * Returns per recording { offset, rate, ok, from, how, conflict, guess, tested, other }. weak: only the best guess; places: this and the next best.
 */
function connect(n, edges, ref) {
  const all = edges.flatMap(e => [e, { ...e, a: e.b, b: e.a, offset: -e.offset / e.rate, rate: 1 / e.rate, guess: e.guess === undefined ? undefined : -e.guess, start: e.start === undefined ? undefined : -e.start, places: e.places?.map(v => -v / e.rate) }]);
  const at = Array.from({ length: n }, () => ({ offset: 0, rate: 1, ok: false }));
  at[ref].ok = true;
  const chain = () => { for (;;) {
    const e = all.filter(e => e.ok && at[e.a].ok && !at[e.b].ok).sort((x, y) => y.strength - x.strength)[0];
    if (!e) break;
    const p = at[e.a];
    Object.assign(at[e.b], { offset: p.offset + p.rate * e.offset, rate: p.rate * e.rate, ok: true, from: e.a, how: e.how, ...(p.weak && { weak: true }) });
  } };
  chain();
  for (const e of edges) if (e.ok && !e.faint && at[e.a].ok && at[e.b].ok) {
    const p = at[e.a], q = at[e.b], off = q.offset - p.offset - p.rate * e.offset;
    if (Math.abs(off) > .25) for (const c of [p, q]) c.conflict = true;
  }
  // Whatever is left goes to the best place anyone names for it, or to the take-off, if both show one.
  // What clearly belongs to such a recording comes along with it.
  for (const firm = at.map(c => c.ok);;) {
    const e = all.filter(e => firm[e.a] && !at[e.b].ok && (e.start !== undefined || e.places?.length)).sort((x, y) => (y.start !== undefined) - (x.start !== undefined) || (y.lead || 0) - (x.lead || 0))[0]; if (!e) break;
    const c = at[e.b], p = at[e.a], list = e.places?.length ? e.places : [e.start], off = e.start !== undefined && Math.abs(list[0] - e.start) < .8;
    Object.assign(c, { offset: p.offset + p.rate * list[0], rate: p.rate, ok: true, weak: true, from: e.a, how: off ? 'take-off' : 'best guess', places: list.map(v => p.offset + p.rate * v), apart: !!e.tested && !e.conflict && !off });
    chain();
  }
  at.forEach((c, i) => {
    if (c.ok) return;
    const mine = all.filter(e => e.b === i);
    c.tested = mine.some(e => e.tested);
    c.conflict = mine.some(e => e.conflict);
    c.other = mine.find(e => e.ok)?.a;
    const hint = mine.find(e => at[e.a].ok && e.guess !== undefined);
    if (hint) c.guess = at[hint.a].offset + at[hint.a].rate * hint.guess;
  });
  return at;
}

// The tips of both sticks, followed by hand-picked points (see track in core.js), instead of the hands.
const sticks = tracks => tracks.map(s => tame(band(s, 2, 45)));
if (typeof module !== 'undefined') module.exports = { FPS, RATE, spectrum, matchAudio, nearest, motionTracker, turns, hands, sticks, takeoff, motorStart, grab, whole, matchMoves, judge, match, connect };
