// Bildbewegung zwischen Nachbarbildern: Drehung, Verschiebung, Zoom. Daraus grobe Drehraten.
const H = 36, VFOV = 95; // angenommener vertikaler Bildwinkel in Grad

/** Aktiver Bildbereich ohne schwarze Balken, aus zeitlicher Schwankung der Stichprobe. */
export function activeRect(samples, w, h) {
  const col = new Float64Array(w), row = new Float64Array(h);
  for (let k = 1; k < samples.length; k++) for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) {
    const d = Math.abs(samples[k][y * w + x] - samples[k - 1][y * w + x]);
    col[x] += d; row[y] += d;
  }
  const span = (a, n) => {
    const v = [...a].filter((_, i) => i % 4 === 0), lim = Math.max(...v) * .15;
    const i0 = v.findIndex(x => x > lim), i1 = v.length - 1 - [...v].reverse().findIndex(x => x > lim);
    return i0 < 0 || (i1 - i0) * 4 < n / 4 ? [0, n] : [i0 * 4, Math.min(n, i1 * 4 + 4)];
  };
  const [x0, x1] = span(col, w), [y0, y1] = span(row, h);
  return { x0, x1, y0, y1 };
}

/** shrink: verkleinertes Graubild; match: Bewegung zwischen zwei verkleinerten Nachbarbildern. */
export function createMotion(rect, w) {
  const step = (rect.y1 - rect.y0) / H, W = Math.max(16, Math.min(96, Math.floor((rect.x1 - rect.x0) / step)));
  const n = W * H, cx = (W - 1) / 2, cy = (H - 1) / 2, rot = new Float32Array(n);
  const shrink = img => {
    const o = new Float32Array(n);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const xa = Math.round(rect.x0 + x * step), xb = Math.round(rect.x0 + (x + 1) * step), ya = Math.round(rect.y0 + y * step), yb = Math.round(rect.y0 + (y + 1) * step);
      let s = 0, c = 0;
      for (let j = ya; j < yb; j += 2) for (let i = xa; i < xb; i += 2) { s += img[j * w + i]; c++; }
      o[y * W + x] = c ? s / c : 0;
    }
    return o;
  };
  const blur = a => {
    const o = new Float32Array(n);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let q = 0, c = 0;
      for (let j = Math.max(0, y - 1); j <= Math.min(H - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(W - 1, x + 1); i++) { q += a[j * W + i]; c++; }
      o[y * W + x] = q / c;
    }
    return o;
  };
  const warp = (a, th, dx, dy, s) => { // NaN = außerhalb
    const c = Math.cos(th) / s, q = Math.sin(th) / s;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x - cx - dx, v = y - cy - dy, fx = c * u + q * v + cx, fy = -q * u + c * v + cy;
      if (fx < 0 || fy < 0 || fx >= W - 1 || fy >= H - 1) { rot[y * W + x] = NaN; continue; }
      const i = fx | 0, j = fy | 0, p = fx - i, r = fy - j, o = j * W + i;
      rot[y * W + x] = (a[o] * (1 - p) + a[o + 1] * p) * (1 - r) + (a[o + W] * (1 - p) + a[o + W + 1] * p) * r;
    }
  };
  const ncc = (b, dx, dy, st) => {
    let sa = 0, sb = 0, aa = 0, bb = 0, ab = 0, k = 0;
    for (let y = Math.max(0, dy); y < Math.min(H, H + dy); y += st) for (let x = Math.max(0, dx); x < Math.min(W, W + dx); x += st) {
      const p = rot[(y - dy) * W + x - dx];
      if (p !== p) continue;
      const q = b[y * W + x]; sa += p; sb += q; aa += p * p; bb += q * q; ab += p * q; k++;
    }
    if (k < n / st / st * .3) return -1;
    const va = aa - sa * sa / k, vb = bb - sb * sb / k;
    // kleine Strafe für wenig Überdeckung, sonst gewinnen zufällige Randtreffer
    return va > k && vb > k ? (ab - sa * sb / k) / Math.sqrt(va * vb) - .1 * (1 - k * st * st / n) : -1;
  };
  const match = (a, cur, t, dt) => {
    if (!a || !(dt > 0)) return { t, roll: 0, pitch: 0, yaw: 0, zoom: 0, shift: 0, conf: 0 };
    const test = c => { warp(a, c.th, c.dx, c.dy, c.s); return ncc(cur, 0, 0, 1); };
    const refine = (best, from = 1) => {
      best.v = test(best);
      for (let k = from; k > .1; k /= 2) for (let moved = true, i = 0; moved && i < 4; i++) {
        moved = false;
        for (const [p, d] of [['th', .06], ['dx', 1], ['dy', 1], ['s', .04]]) for (const sg of [-1, 1]) {
          const c = { ...best, [p]: best[p] + sg * d * k };
          c.v = test(c);
          if (c.v > best.v + 1e-5) { best = c; moved = true; }
        }
      }
      return best;
    };
    // Erst nahe Null suchen; die teure Rastersuche nur, wenn das nicht passt (schnelle Rolle, Flip)
    let best = refine({ th: 0, dx: 0, dy: 0, s: 1 });
    if (best.v < .85) {
      // Grobraster auf geglätteten Bildern: weniger Rauschen, daher reichen weite Schritte
      let far = { v: -1 };
      const sa = blur(a), sb = blur(cur);
      for (let d = -36; d <= 36; d += 8) {
        warp(sa, d * Math.PI / 180, 0, 0, 1);
        for (let dy = -15; dy <= 15; dy += 3) for (let dx = -18; dx <= 18; dx += 3) {
          const v = ncc(sb, dx, dy, 3);
          if (v > far.v) far = { th: d * Math.PI / 180, dx, dy, s: 1, v };
        }
      }
      if (far.v > 0) { far = refine(far, 2); if (far.v > best.v + .02) best = far; }
    }
    const deg = VFOV / H / dt;
    return {
      t, roll: -best.th * 180 / Math.PI / dt, pitch: best.dy * deg, yaw: -best.dx * deg, zoom: Math.log(best.s) / dt,
      shift: (Math.hypot(best.dx, best.dy) + Math.abs(best.th) * H / 3) / H, conf: Math.min(1, Math.max(0, (best.v - .35) / .4)),
    };
  };
  let prev = null, prevT = 0;
  const track = (img, t) => { const cur = shrink(img), r = match(prev, cur, t, t - prevT); prev = cur; prevT = t; return r; };
  return Object.assign(track, { shrink, match });
}

/**
 * Median über rund 0,2 s: Einzelspitzen aus Bildfehlern oder Schnitten verschwinden, echte Rollen und Flips
 * dauern länger. Unsichere Bilder werden nicht als Bewegung gewertet.
 */
export function cleanMotion(m) {
  const step = m.length > 1 ? (m.at(-1).t - m[0].t) / (m.length - 1) : 1, w = Math.max(1, Math.min(4, Math.round(.09 / step)));
  const v = Object.fromEntries(['roll', 'pitch', 'yaw', 'zoom'].map(k => [k, m.map(s => s.conf > .25 ? s[k] : 0)]));
  return m.map((s, i) => ({ ...s, ...Object.fromEntries(Object.entries(v).map(([k, a]) => {
    const near = a.slice(Math.max(0, i - w), i + w + 1).sort((x, y) => x - y);
    return [k, near[near.length >> 1]];
  })) }));
}
