// Magnifier for the preview: mouse wheel, two fingers or the buttons. Only the view grows, the video and its export stay the same.
const Magnify = (() => {
  const view = $('#view'), stage = $('#stage'), MOST = 8, el = (t, o = {}, ...k) => { const e = Object.assign(document.createElement(t), o); e.append(...k); return e; };
  let z = 1, x = 0, y = 0, hand = true; // x, y: how far the middle of the picture lies beside the middle of the view, in pixels
  const share = el('button', { title: 'Whole picture', onclick: () => to(1) }), grab = el('button', { textContent: '✋', title: 'Move the view by dragging. Off: move videos, logos and texts', ariaLabel: 'Move the view', onclick: () => { hand = !hand; put(); } });
  const bar = el('div', { id: 'near' }, el('button', { textContent: '−', title: 'Preview smaller', ariaLabel: 'Preview smaller', onclick: () => to(z / 1.5) }), share, el('button', { textContent: '+', title: 'Preview larger (mouse wheel). The video stays the same', ariaLabel: 'Preview larger', onclick: () => to(z * 1.5) }), grab);
  bar.setAttribute('role', 'group'); bar.ariaLabel = 'Magnifier'; view.before(bar);
  function put() {
    const on = z > 1; stage.style.transition = on ? 'none' : ''; stage.style.setProperty('--near', z); view.classList.toggle('near', on); view.classList.toggle('hand', on && hand);
    const room = size => size * (1 - 1 / z) / 2, w = room(stage.offsetWidth), h = room(stage.offsetHeight);
    x = Math.max(-w, Math.min(w, x)); y = Math.max(-h, Math.min(h, y)); stage.style.translate = on ? `${x}px ${y}px` : '';
    share.textContent = `${Math.round(z * 100)}%`; grab.hidden = !on; grab.setAttribute('aria-pressed', hand);
  }
  /** Magnifies to f; the point px, py of the window stays where it is. */
  function to(f, px, py) {
    if (!clips.length) f = 1; f = Math.max(1, Math.min(MOST, f)); if (f < 1.02) f = 1;
    const r = view.getBoundingClientRect(), cx = px === undefined ? 0 : px - r.left - r.width / 2, cy = py === undefined ? 0 : py - r.top - r.height / 2;
    x = cx - (cx - x) * f / z; y = cy - (cy - y) * f / z; z = f; put();
  }
  view.addEventListener('wheel', e => { if (e.ctrlKey || !clips.length) return; e.preventDefault(); to(z * Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) / 400), e.clientX, e.clientY); }, { passive: false });
  const free = e => !e.target.closest('button,input,.wipe');
  view.addEventListener('pointerdown', e => {
    if (z === 1 || !(e.button === 1 || hand && e.button === 0 && free(e))) return;
    e.stopPropagation(); const [a, b] = [x, y]; drag(e, (dx, dy) => { x = a + dx; y = b + dy; put(); });
  }, true);
  view.addEventListener('mousedown', e => { if (e.button === 1 && z > 1) e.preventDefault(); }); // no scrolling by the middle button
  // Two fingers: apart and together, and moving both moves the view.
  let pinch = null; const middle = t => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2, Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1];
  view.addEventListener('touchstart', e => { if (e.touches.length !== 2 || !clips.length) return; e.preventDefault(); onpointerup?.(); onpointermove = onpointerup = null; pinch = middle(e.touches); }, { passive: false, capture: true });
  view.addEventListener('touchmove', e => {
    if (!pinch || e.touches.length !== 2) return; e.preventDefault(); onpointermove = null;
    const now = middle(e.touches); x += now[0] - pinch[0]; y += now[1] - pinch[1]; to(z * now[2] / pinch[2], now[0], now[1]); pinch = now;
  }, { passive: false, capture: true });
  for (const type of ['touchend', 'touchcancel']) view.addEventListener(type, e => { if (e.touches.length < 2) pinch = null; }, true);
  // The playback bar lies right below the picture and is as wide as it.
  const seek = $('#seek'), below = new ResizeObserver(() => {
    const w = stage.offsetWidth, h = stage.offsetHeight; seek.style.setProperty('--wide', `${Math.min(w, view.clientWidth * .94)}px`); seek.style.setProperty('--up', `${Math.max(0, (view.clientHeight - h) / 2)}px`);
  }); below.observe(view); below.observe(stage);
  new ResizeObserver(() => { if (z > 1) put(); }).observe(view); put();
  return { to, get now() { return z; } };
})();
