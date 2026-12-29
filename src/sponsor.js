// Pure sponsor-overlay logic, shared by the preview, the export and the tests.
// Positions are the logo centre as a fraction of the frame. Sizes are fractions of the frame's
// short side, so a logo keeps its shape and size when switching between 9:16 and 16:9.
(() => {
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// 'smooth', 'glide' and 'depart' are G2 continuous where they meet the resting logo.
const EASE = {
  smooth: ['Smooth', t => t * t * t * (t * (t * 6 - 15) + 10)],
  glide: ['Slow end', t => 1 - (1 - t) ** 3],
  depart: ['Slow start', t => t * t * t],
  linear: ['Even', t => t]
};
const TYPES = { none: 'None', fade: 'Fade', 'slide-left': 'From left', 'slide-right': 'From right',
  'slide-top': 'From top', 'slide-bottom': 'From bottom', scale: 'Scale' };
const SAFE = .05;

const create = (logo, o = {}) => ({
  id: Math.random().toString(36).slice(2, 10), logo, name: 'Logo',
  x: .5, y: .5, w: .18, h: .18, lock: true, scale: 100, rot: 0, opacity: 100, visible: true,
  start: 0, end: 5, continuous: false,
  in: { type: 'fade', dur: .5, delay: 0, ease: 'smooth' },
  out: { type: 'fade', dur: .5, delay: 0, ease: 'smooth' }, ...o
});

const timing = (it, total) => it.continuous ? [0, total] : [it.start, it.end];

// Resting geometry in pixels of a W x H frame, ignoring time.
function rest(it, W, H) {
  const k = Math.min(W, H) * it.scale / 100;
  return { cx: it.x * W, cy: it.y * H, w: it.w * k, h: it.h * k, rot: it.rot * Math.PI / 180, alpha: it.opacity / 100 };
}
// Axis-aligned bounds of a rotated pose.
function bounds(p) {
  const c = Math.abs(Math.cos(p.rot)), s = Math.abs(Math.sin(p.rot));
  const w = p.w * c + p.h * s, h = p.w * s + p.h * c;
  return { l: p.cx - w / 2, t: p.cy - h / 2, r: p.cx + w / 2, b: p.cy + h / 2, w, h };
}

// What to draw at time t (seconds on the finished video), or null if nothing is visible.
function pose(it, t, W, H, total) {
  if (!it.visible) return null;
  const [start, end] = timing(it, total), EPS = 1e-7;
  const from = start + (it.in.type === 'none' ? 0 : it.in.delay);
  const to = end - (it.out.type === 'none' ? 0 : it.out.delay);
  if (t < from - EPS || t >= to - EPS) return null;
  const p = rest(it, W, H), b = bounds(p);
  const apply = (type, v) => { // v: 0 = fully gone, 1 = at rest
    if (type === 'fade') p.alpha *= v;
    else if (type === 'scale') { p.w *= v; p.h *= v; }
    else if (type === 'slide-left') p.cx -= (1 - v) * b.r;
    else if (type === 'slide-right') p.cx += (1 - v) * (W - b.l);
    else if (type === 'slide-top') p.cy -= (1 - v) * b.b;
    else if (type === 'slide-bottom') p.cy += (1 - v) * (H - b.t);
  };
  const ease = a => EASE[a.ease] ? EASE[a.ease][1] : EASE.smooth[1];
  if (it.in.type !== 'none' && it.in.dur > 0) {
    const u = (t - from) / it.in.dur;
    if (u < 1) apply(it.in.type, ease(it.in)(clamp(u, 0, 1)));
  }
  if (it.out.type !== 'none' && it.out.dur > 0) {
    const u = (t - (to - it.out.dur)) / it.out.dur;
    if (u > 0) apply(it.out.type, 1 - ease(it.out)(clamp(u, 0, 1)));
  }
  return p.alpha > .001 && p.w > .5 && p.h > .5 ? p : null;
}

// A moment inside the item's time range at which the logo is fully at rest, if there is one.
function restTime(it, total) {
  const [s, e] = timing(it, total);
  const a = s + (it.in.type === 'none' ? 0 : it.in.delay + it.in.dur);
  const b = e - (it.out.type === 'none' ? 0 : it.out.delay + it.out.dur);
  return a <= b ? Math.min(a, Math.max(s, b - 1e-3)) : (s + e) / 2;
}

function draw(ctx, img, p) {
  ctx.save();
  ctx.globalAlpha = p.alpha; ctx.imageSmoothingQuality = 'high';
  ctx.translate(p.cx, p.cy); ctx.rotate(p.rot);
  ctx.drawImage(img, -p.w / 2, -p.h / 2, p.w, p.h);
  ctx.restore();
}

// Export plan. Logos whose paths never cross get separate small layers, which is far cheaper to
// render and composite than one layer spanning the frame. Each layer is a list of runs of identical
// frames, its even-aligned rectangle and the frame range [from, to) in which it shows anything.
// live(item, t): for sticks, what the picture shows at time t; null = nothing.
function plan(items, total, fps, W, H, live) {
  const frames = Math.ceil(total * fps - 1e-6);
  const visible = (it, n) => {
    const p = pose(it, n / fps, W, H, total);
    if (!p || it.sticks && !(p.live = live(it, n / fps))) return null;
    const q = bounds(p);
    return q.r <= 0 || q.b <= 0 || q.l >= W || q.t >= H ? null : { p, q }; // null while still off screen
  };
  let groups = [];
  for (const [order, it] of items.entries()) {
    let l = W, t = H, r = 0, b = 0, from = frames, to = 0;
    for (let n = 0; n < frames; n++) {
      const v = visible(it, n);
      if (!v) continue;
      l = Math.min(l, v.q.l); t = Math.min(t, v.q.t); r = Math.max(r, v.q.r); b = Math.max(b, v.q.b);
      from = Math.min(from, n); to = n + 1;
    }
    if (!to) continue;
    let g = { members: [{ it, order }], l: Math.max(0, Math.floor((l - 2) / 2) * 2), t: Math.max(0, Math.floor((t - 2) / 2) * 2),
      r: Math.min(W, Math.ceil((r + 2) / 2) * 2), b: Math.min(H, Math.ceil((b + 2) / 2) * 2), from, to };
    // Merging can make a group reach another one, so repeat until nothing touches.
    for (let hit; (hit = groups.find(o => o.l < g.r && g.l < o.r && o.t < g.b && g.t < o.b));) {
      groups = groups.filter(o => o !== hit);
      g = { members: [...g.members, ...hit.members], l: Math.min(g.l, hit.l), t: Math.min(g.t, hit.t), r: Math.max(g.r, hit.r), b: Math.max(g.b, hit.b),
        from: Math.min(g.from, hit.from), to: Math.max(g.to, hit.to) };
    }
    groups.push(g);
  }
  return groups.map(g => {
    g.members.sort((a, b) => a.order - b.order); // same stacking as in the preview
    const runs = [];
    let prev;
    for (let n = 0; n < g.to; n++) {
      const poses = [];
      for (const { it } of g.members) { const v = n >= g.from && visible(it, n); if (v) poses.push({ logo: it.logo, ...v.p }); }
      const key = poses.map(p => [p.logo, ...[p.cx, p.cy, p.w, p.h, p.rot, p.alpha].map(v => v.toFixed(3)), p.live].join()).join('|');
      if (key === prev) runs[runs.length - 1].count++;
      else runs.push({ poses, count: 1 });
      prev = key;
    }
    return { x: g.l, y: g.t, w: g.r - g.l, h: g.b - g.t, from: g.from, to: g.to, runs };
  });
}

// The ffconcat list for one layer, from [file, frameCount] pairs. FFmpeg ignores the duration of the
// final entry and shows it for one frame only, so a longer last hold is split to end on a single frame.
function concatList(stills, fps) {
  const [file, count] = stills[stills.length - 1];
  const all = count > 1 ? [...stills.slice(0, -1), [file, count - 1], [file, 1]] : stills;
  // The framerate option keeps each still on the output frame grid instead of the default 25 fps.
  return ['ffconcat version 1.0', ...all.map(([f, n]) => `file ${f}\noption framerate ${fps}\nduration ${(n / fps).toFixed(6)}`)].join('\n') + '\n';
}

// Two items collide if they are on screen at the same time and their resting bounds intersect.
function collides(a, b, W, H, total) {
  if (a === b || !a.visible || !b.visible) return false;
  const [as, ae] = timing(a, total), [bs, be] = timing(b, total);
  if (as >= be || bs >= ae) return false;
  const p = bounds(rest(a, W, H)), q = bounds(rest(b, W, H));
  return p.l < q.r - .5 && q.l < p.r - .5 && p.t < q.b - .5 && q.t < p.b - .5;
}

// h: 'left' | 'center' | 'right', v: 'top' | 'middle' | 'bottom'; either may be null.
function align(it, h, v, W, H, safe) {
  const b = bounds(rest(it, W, H)), m = safe ? Math.min(W, H) * SAFE : 0;
  if (h) it.x = ({ left: m + b.w / 2, center: W / 2, right: W - m - b.w / 2 })[h] / W;
  if (v) it.y = ({ top: m + b.h / 2, middle: H / 2, bottom: H - m - b.h / 2 })[v] / H;
}

// Switching 9:16 <-> 16:9: a logo near an edge keeps its pixel distance to that edge.
function reframe(it, W, H, newW, newH) {
  const axis = (f, size, next) => f < 1 / 3 ? f * size / next : f > 2 / 3 ? 1 - (1 - f) * size / next : f;
  it.x = clamp(axis(it.x, W, newW), 0, 1); it.y = clamp(axis(it.y, H, newH), 0, 1);
}

// Move to the first corner or edge position that no other logo uses at the same time.
function freeSpot(it, others, W, H, total) {
  const old = [it.x, it.y];
  const spots = [['right', 'top'], ['left', 'top'], ['right', 'bottom'], ['left', 'bottom'],
    ['center', 'top'], ['center', 'bottom'], ['left', 'middle'], ['right', 'middle'], ['center', 'middle']];
  for (const [h, v] of spots) {
    align(it, h, v, W, H, true);
    if (!others.some(o => collides(it, o, W, H, total))) return true;
  }
  [it.x, it.y] = old;
  return false;
}

// Snap a moving box (bounds b) to edge/centre lines. Returns the correction and the lines hit.
function snap(b, xs, ys, near) {
  const best = (points, lines) => {
    let hit = null;
    for (const p of points) for (const l of lines)
      if (Math.abs(l - p) <= near && (!hit || Math.abs(l - p) < Math.abs(hit.d))) hit = { d: l - p, at: l };
    return hit;
  };
  return { x: best([b.l, (b.l + b.r) / 2, b.r], xs), y: best([b.t, (b.t + b.b) / 2, b.b], ys) };
}

const api = { EASE, TYPES, SAFE, create, timing, rest, bounds, pose, restTime, draw, plan, concatList, collides, align, reframe, freeSpot, snap };
// The renderer also has `module` (Node integration), so set the global whenever there is a window.
if (typeof window !== 'undefined') window.Sponsor = api;
if (typeof module !== 'undefined') module.exports = api;
})();
