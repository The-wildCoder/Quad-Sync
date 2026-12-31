// Sticks pane: reads turning and battery voltage from a video (see flight/sticks.mjs) and adds the overlay, which then behaves like a logo.
window.StickUI = (() => {
  const known = new Map(), el = (t, o = {}, ...k) => { const e = Object.assign(document.createElement(t), o); e.append(...k); return e; };
  const ids = c => c.uid, clipOf = it => clips.find(c => ids(c) === it.sticks.clip);
  let from = null, count = 0;
  const SHARE = { 'Looking for the on-screen display': [0, .08], 'Reading the video': [.08, .87], 'Calculating the sticks': [.95, .05] };
  /** Flight data of a clip. Kept in the data folder, so only the first time takes long. */
  function load(c, box) {
    const old = known.get(c.path);
    if (old && !old.failed) return old.done;
    const job = { id: `sticks-${++count}`, box, data: null, failed: null };
    job.done = ipc.invoke('sticks', job.id, c.path).then(d => job.data = d, e => { job.failed = e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); throw new Error(job.failed); });
    job.done.catch(() => {}); known.set(c.path, job);
    return job.done;
  }
  ipc.on('flight-progress', (_, id, m) => { for (const j of known.values()) if (j.id === id && j.box) { const [a, w] = SHARE[m.stage] || [0, 0]; j.box.step(a + w * (m.value || 0), m.stage || ''); } });
  /** Second of the file that is on at time t of the finished video. */
  const fileTime = (c, t, list = scenes()) => list.length ? toLocal(c, Edit.toShared(list, t)) : t;
  /** Stick positions of an overlay at time t; null = nothing to show. Data that is missing is fetched on the way. */
  function live(it, t, list) {
    const c = clipOf(it); if (!c) return null;
    const j = known.get(c.path); if (!j) { load(c).catch(e => say(`${c.name}: ${e.message}`, true)); return null; }
    const at = fileTime(c, t, list); return j.data && at > -1e6 ? Sticks.live(j.data, at, it.sticks) : null; // far below: a gap
  }
  /** A tile can be clicked, or dragged onto the picture: then the sticks land where it was let go. */
  function draggable(tile, style) {
    let dragged = false;
    tile.onclick = () => dragged ? dragged = false : add(style);
    tile.onpointerdown = e => {
      dragged = false; if (e.button || tile.disabled) return;
      let ghost = null;
      const move = m => {
        if (!ghost && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 6) return;
        if (!ghost) { const c = tile.querySelector('canvas'); ghost = el('canvas', { width: c.width, height: c.height, className: 'dragsticks' }); ghost.getContext('2d').drawImage(c, 0, 0); document.body.append(ghost); }
        Object.assign(ghost.style, { left: `${m.clientX}px`, top: `${m.clientY}px` });
      };
      const end = u => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
        if (!ghost) return;
        ghost.remove(); dragged = true;
        const r = $('#stage').getBoundingClientRect(), x = (u.clientX - r.left) / r.width, y = (u.clientY - r.top) / r.height;
        if (u.type === 'pointerup' && x >= 0 && x <= 1 && y >= 0 && y <= 1) add(style, { x, y });
      };
      addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
    };
    return tile;
  }

  async function add(style, where) {
    const list = clips.filter(c => c.role !== 'Handcam' && !c.sound), c = list.find(x => ids(x) === from) || list.find(x => x.role === 'DVR') || list[0];
    if (!c) return say('Add a video from the drone first.');
    if (!known.get(c.path)?.data) {
      let box = bigProgress('Calculating the sticks', [c], { Cancel: () => ipc.invoke('flight-cancel', known.get(c.path).id) });
      try { const d = load(c, box); known.get(c.path).box = box; await d; await box.done('Your sticks are ready!'); }
      catch (e) { box.close(); return /Cancelled\./.test(e.message) ? undefined : say(`${c.name}: ${e.message}`, true); }
    }
    if (!clips.includes(c)) return;
    SponsorUI.addSticks({ ...Sticks.PLAIN, ...style, clip: ids(c) }, where);
    if (note(c)) say(note(c), true);
  }
  const note = c => ({ bild: 'No readable battery voltage in this video, so the throttle is only guessed.' })[known.get(c?.path)?.data?.mode] || '';
  function pane() {
    const list = clips.filter(c => c.role !== 'Handcam' && !c.sound), now = list.find(c => ids(c) === from) || list.find(c => c.role === 'DVR') || list[0];
    const pick = el('select', { ariaLabel: 'Video', onchange: e => from = e.target.value }, ...list.map(c => new Option(c.name, ids(c), false, c === now)));
    return [el('p', { className: 'hint', textContent: 'Shows your stick movements. They are calculated from how the quad turns and how the battery voltage drops.' }), ...(list.length > 1 ? [pick] : []),
      el('div', { className: 'tilesx' }, ...Object.entries(Sticks.LOOKS).map(([look, n]) => { const c = el('canvas', { width: Sticks.W, height: Sticks.H }), b = el('button', { className: 'fx', disabled: !list.length }, c, el('span', { textContent: n })); c.style.width = '100%'; if (look === 'plain') Object.assign(c.style, { background: '#46525f', borderRadius: '8px' }); Sticks.draw(c.getContext('2d'), [-.25, .3, .55, .4], { ...Sticks.PLAIN, look }); return draggable(b, { look }); }))];
  }
  /** Export: every overlay needs its data first. */
  const ready = items => Promise.all(items.filter(i => i.sticks && i.visible && clipOf(i)).map(i => load(clipOf(i))));
  return { live, pane, ready, warn: it => clipOf(it) ? note(clipOf(it)) : 'The video of these sticks is no longer in the project.' };
})();
