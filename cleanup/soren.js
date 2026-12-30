// Soren works in two steps: the network cleans every picture on its own, then the two pictures before and after repair
// what this one has lost. Used by the desktop app (host.mjs) and by the web version (web-clean-worker.js).
const NEAR = [0, -1, 1, -2, 2, -4, 4];

/** No signal at all: hardly any colour, neighbouring rows have nothing in common, and no large shapes. calm: also noise that is nearly all white or black. */
export function isStatic(d, w, h, calm = false) {
  let colour = 0, rows = 0, n = 0;
  const grey = i => d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114;
  for (let y = 0; y < h - 2; y += 2) for (let x = 0; x < w; x += 2, n++) {
    const i = (y * w + x) * 3, g = grey(i); rows += Math.abs(g - grey(i + w * 6)); colour += Math.abs(d[i] - g) * .713 + Math.abs(d[i + 2] - g) * .564;
  }
  if (colour / n / 2 >= 5 || !calm && rows / n <= 30) return false;
  // A grainy black and white picture gets this far as well, but its shapes survive heavy shrinking.
  const W = 32, H = 24, s = new Float64Array(W * H), c = new Float64Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = (y * H / h | 0) * W + (x * W / w | 0); s[k] += grey((y * w + x) * 3); c[k]++; }
  for (let y = 0; y < H; y++) { let m = 0; for (let x = 0; x < W; x++) m += s[y * W + x] /= c[y * W + x]; for (let x = 0; x < W; x++) s[y * W + x] -= m / W; }
  let own = 0, next = 0; for (let k = 0; k < W * H; k++) { own += s[k] * s[k]; if (k >= W) next += s[k] * s[k - W]; }
  return next / (W * (H - 1)) <= .4 * own / (W * H);
}
/** The seven pictures a network looks at, one after the other. have: number -> picture; there is nothing before first and from end on. */
export function around(k, have, first, end, size) {
  const input = new Uint8Array(size * 7);
  NEAR.forEach((o, n) => input.set(have.get(Math.min(Math.max(k + o, first), end - 1)), n * size));
  return input;
}
/** clean(input) and repair({ was, now, dead }) run the two networks. Answers a function for one picture after the other; the next may begin before the last is done. */
export function soren(w, h, clean, repair) {
  const size = w * h * 3, done = new Map();
  return async (k, have, first, end) => {
    const at = i => Math.min(Math.max(i, first), end - 1), near = [-2, -1, 0, 1, 2].map(o => at(k + o));
    for (const p of done.keys()) if (p < near[0]) done.delete(p);
    for (const p of near) if (!done.has(p)) {
      const was = have.get(p), dead = isStatic(was, w, h); // a short dropout is filled from its neighbours; a longer one stays as it is
      const now = dead ? was : clean(around(p, have, first, end, size)); if (!dead) now.catch(() => {}); // told by whoever needs it
      done.set(p, { was, dead, now });
    }
    const all = await Promise.all(near.map(p => done.get(p)).map(async x => ({ ...x, now: await x.now }))), row = key => { const o = new Uint8Array(size * 5); all.forEach((x, n) => o.set(x[key], n * size)); return o; };
    return repair({ was: row('was'), now: row('now'), dead: Uint8Array.from(all, x => +x.dead) });
  };
}
