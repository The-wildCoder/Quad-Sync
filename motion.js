// Buttons grow a little under the pointer and lean towards it. Every button is a damped spring that keeps its speed,
// so a movement can turn around at any moment. Everything else moves with CSS transitions, which also start from where they are.
const Motion = (() => {
  const LEAN = 3, NEAR = 12, GROW = .05, STIFF = 320, DAMP = 24; // px, px around the button, scale, spring (slightly underdamped, settles in about 0.3 s)
  const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  /** One step of a spring s = { x, v } towards goal. Small inner steps keep it stable when frames are late. */
  function spring(s, goal, dt) {
    for (let left = Math.min(dt, .1); left > 1e-6; left -= .004) { const h = Math.min(.004, left); s.v += (STIFF * (goal - s.x) - DAMP * s.v) * h; s.x += s.v * h; }
    return Math.abs(goal - s.x) < .002 && Math.abs(s.v) < .02;
  }
  /** Where a button with the resting box r wants to be for a pointer at x, y; null = the pointer is too far away. */
  function aim(r, x, y, down) {
    const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom), far = Math.hypot(dx, dy);
    if (far > NEAR) return null;
    const inside = far === 0, pull = LEAN * (1 - far / NEAR * .5);
    let a = (x - (r.left + r.right) / 2) / (r.width / 2 + NEAR) * pull, b = (y - (r.top + r.bottom) / 2) / (r.height / 2 + NEAR) * pull;
    const l = Math.hypot(a, b); if (l > LEAN) { a *= LEAN / l; b *= LEAN / l; }
    return { x: a, y: b, s: inside ? down ? .96 : 1 + Math.min(GROW, 6 / Math.max(r.width, r.height)) : 1 }; // wide buttons grow by at most 6 px
  }
  if (typeof document === 'undefined') return { spring, aim };

  const WHAT = 'button:not(.tabs button,.menu button,#tlin button,:disabled),select,.i', live = new Map();
  let mouse = null, down = false, last = 0, running = false;
  const rest = (el, s) => { const r = el.getBoundingClientRect(), w = r.width / s.s.x, h = r.height / s.s.x, cx = (r.left + r.right) / 2 - s.x.x, cy = (r.top + r.bottom) / 2 - s.y.x; return { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2, width: w, height: h }; };
  function frame(now) {
    const dt = (now - last) / 1000; last = now;
    for (const [el, s] of live) {
      const covered = !el.isConnected || el.closest('[inert]') || el.matches(':disabled,:open');
      const to = !covered && mouse && s.near && aim(rest(el, s), mouse.x, mouse.y, down) || { x: 0, y: 0, s: 1 };
      const still = [spring(s.x, to.x, dt), spring(s.y, to.y, dt), spring(s.s, to.s, dt)].every(Boolean);
      if (!el.isConnected || still && !to.x && !to.y && to.s === 1) { el.style.translate = el.style.scale = ''; live.delete(el); continue; }
      el.style.translate = `${s.x.x.toFixed(2)}px ${s.y.x.toFixed(2)}px`; el.style.scale = s.s.x.toFixed(4);
    }
    if (live.size) requestAnimationFrame(frame); else running = false;
  }
  function look() { // which buttons the pointer is on or next to
    const near = new Set();
    if (mouse && !calm?.matches) for (const [dx, dy] of [[0, 0], [NEAR, 0], [-NEAR, 0], [0, NEAR], [0, -NEAR]]) {
      const el = document.elementFromPoint(mouse.x + dx, mouse.y + dy)?.closest(WHAT);
      if (el) near.add(el);
    }
    for (const [el, s] of live) s.near = near.has(el);
    for (const el of near) if (!live.has(el)) live.set(el, { x: { x: 0, v: 0 }, y: { x: 0, v: 0 }, s: { x: 1, v: 0 }, near: true });
    if (live.size && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  }
  addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; mouse = e.buttons && !down ? null : { x: e.clientX, y: e.clientY }; look(); }, { passive: true, capture: true });
  addEventListener('pointerdown', e => { down = !!e.target.closest?.(WHAT); look(); }, true);
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { down = false; look(); }, true);
  document.documentElement.addEventListener('pointerleave', () => { mouse = null; down = false; look(); });
  /** Removes an element after its closing transition. */
  function leave(el) {
    if (!el) return;
    el.classList.add('leaving'); el.inert = true;
    Promise.allSettled(el.getAnimations({ subtree: false }).map(a => a.finished)).then(() => el.remove());
  }
  return { spring, aim, leave };
})();
if (typeof module !== 'undefined') module.exports = Motion;
