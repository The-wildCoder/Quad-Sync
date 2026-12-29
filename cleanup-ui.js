// Cleanup pane: repairs analog recordings (see cleanup-main.js) and compares before and after with a divider in the preview.
// The original keeps playing underneath; the clean picture lies on top of it. c.clean = { path, from, to, on, specks, other }, times in seconds of the file;
// specks: black and white specks are removed as well, other: the file made with the opposite choice, so changing over takes no time.
window.CleanUI = (() => {
  const el = (t, o = {}, ...k) => { const e = Object.assign(document.createElement(t), o); e.append(...k); return e; };
  const parts = new WeakMap(), jobs = new Map(), checked = new Set(); let from = null, count = 0, compare = true, against = false, split = .5; // against: compares with the clean picture that still has its specks
  const wish = new WeakMap(), specks = c => wish.get(c) ?? !!c.clean?.specks, fits = c => c.clean && !!c.clean.specks === specks(c);
  const list = () => clips.filter(c => c.role !== 'Handcam'), current = () => list().find(c => c.uid === from) || list().find(c => c.role === 'DVR') || list()[0];
  const covers = c => c.clean && c.clean.from <= c.in + .05 && c.clean.to >= c.out - .05, fail = e => e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const comparing = c => compare && !busy && Panes.now() === 'cleanup' && c === current();

  function layer(c) {
    let p = parts.get(c); if (p && p.box.parentNode === c.el) return p;
    const sheet = () => { const v = el('video', { muted: true, preload: 'auto' }), still = el('canvas', { hidden: true }); return { v, still, box: el('div', { className: 'cleaned', hidden: true }, v, still), at: null }; }, under = sheet(), top = sheet();
    const wipe = el('div', { className: 'wipe', tabIndex: 0, role: 'slider', ariaLabel: 'Before / after', ariaValueMin: '0', ariaValueMax: '100' }, el('b', { textContent: 'Before' }), el('i', { textContent: '◂ ▸' }), el('b', { textContent: 'After' }));
    const put = x => { split = Math.max(0, Math.min(1, x)); };
    wipe.onpointerdown = e => { e.stopPropagation(); const r = c.el.getBoundingClientRect(), go = x => put((x - r.left) / r.width), x0 = e.clientX; go(x0); drag(e, dx => go(x0 + dx)); wipe.focus(); };
    wipe.onkeydown = e => { const d = { ArrowLeft: -.02, ArrowRight: .02 }[e.key]; if (d) { put(split + d); e.preventDefault(); e.stopPropagation(); } };
    c.el.querySelector('.grip').before(under.box, top.box, wipe); p = { ...top, under, wipe }; parts.set(c, p); return p;
  }
  /** Puts the clean file s, or a single tried picture, on its sheet; answers if there is something to see. */
  function lay(p, s, c, local, on) {
    const src = s ? pathToFileURL(s.path).href : '', t = s ? local - s.from : 0, here = on && s && t >= 0 && local < s.to;
    if (p.src !== src) { p.src = src; if (src) p.v.src = src; else p.v.removeAttribute('src'); }
    if (p.at !== null && (playing || Math.abs(p.at - local) > .001)) { p.at = null; p.still.hidden = true; }
    const video = !!here && p.v.readyState > 1;
    if (here && p.v.readyState) { if (Math.abs(p.v.currentTime - t) > (playing ? .15 : .01) && !p.v.seeking) p.v.currentTime = t; follow(p.v, t, c); if (playing && !c.back && p.v.paused) p.v.play().catch(() => {}); }
    if (!(playing && video && !c.back) && !p.v.paused) p.v.pause();
    p.v.hidden = !video;
    for (const e of [p.v, p.still]) { e.style.objectFit = c.v.style.objectFit; e.style.filter = c.v.style.filter; e.style.objectViewBox = c.v.style.objectViewBox; }
    return video || p.at !== null;
  }
  const both = c => !!(c.clean?.on && c.clean.specks && c.clean.other) || (parts.get(c)?.under.at ?? null) !== null;
  /** Called for every frame of the preview, after the original has been placed. */
  function tick(c, local, on) {
    if (!c.clean && !parts.has(c)) return;
    const p = layer(c), s = c.clean, seen = lay(p, s, c, local, on && s?.on), wipe = seen && comparing(c), two = wipe && against && both(c);
    p.under.box.hidden = !(lay(p.under, two && s?.specks ? s.other : null, c, local, on) && two);
    p.box.hidden = !seen; p.wipe.hidden = !wipe;
    p.box.style.clipPath = wipe ? `inset(0 0 0 ${split * 100}%)` : ''; p.wipe.style.left = `${split * 100}%`; p.wipe.ariaValueNow = Math.round(split * 100);
  }
  /** The picture to draw where the page itself cannot be used. */
  const picture = c => { const p = parts.get(c); return p && !p.box.hidden && !p.v.hidden && p.v.videoWidth ? p.v : c.v; };

  const bare = ({ path, from, to }) => ({ path, from, to });
  /** Asks after the cleanup: with or without automatic colours? Both play side by side. c.graded = the colours from before, to go back to. */
  const COLORS = ['br', 'ct', 'sat', 'temp'], colors = c => Object.fromEntries(COLORS.map(k => [k, c[k]])), blank = { br: 100, ct: 100, sat: 100, temp: 0 };
  function paint(c, auto) {
    if (auto) { const old = c.graded || colors(c); Object.assign(c, auto); c.graded = old; } else if (c.graded) { Object.assign(c, blank, c.graded); delete c.graded; }
    applyGrade(c); cards(); timeline(); Panes.refresh();
  }
  const measure = async c => autoGrade(await ipc.invoke('cleanup-colors', c.clean.path, c.clean.to - c.clean.from));
  async function colorize(c) { try { const auto = await measure(c); if (clips.includes(c)) { paint(c, auto); say('Automatic colors are on.'); } } catch (e) { say(`${c.name}: ${fail(e)}`, true); } }
  async function choose(c) {
    if (!c.clean || busy || document.querySelector('dialog[open]')) return; playing = false; const s = c.clean; let auto;
    try { auto = await measure(c); } catch (e) { return say(`${c.name}: ${fail(e)}`, true); }
    if (c.clean !== s || !clips.includes(c) || document.querySelector('dialog[open]')) return;
    const d = el('dialog', { className: 'colorask' }), sides = [[c.graded || colors(c), 'Without automatic colors', null], [auto, 'With automatic colors', auto]].map(([look, text, value], i) => {
      const v = el('video', { muted: true, loop: true, preload: 'auto', src: pathToFileURL(s.path).href }), shown = { ...PICTURE, v, ...look };
      applyGrade(shown); return { v, shown, box: el('button', { ariaPressed: String(!!c.graded === !!i), onclick: () => { d.close(); paint(c, value); } }, v, el('b', { textContent: text })) };
    });
    const [a, b] = sides.map(x => x.v), seek = el('input', { type: 'range', min: 0, max: s.to - s.from, step: .01, value: 0, ariaLabel: 'Position', oninput: () => { a.currentTime = b.currentTime = +seek.value; } });
    const play = el('button', { textContent: 'Pause', onclick: () => { const go = a.paused; play.textContent = go ? 'Pause' : 'Play'; for (const v of [a, b]) go ? v.play().catch(() => {}) : v.pause(); } });
    a.ontimeupdate = () => { seek.value = a.currentTime; if (Math.abs(a.currentTime - b.currentTime) > .1 && !b.seeking) b.currentTime = a.currentTime; };
    d.append(el('h2', { textContent: 'Which colors do you like better?' }), el('div', { className: 'pair' }, ...sides.map(x => x.box)), el('div', { className: 'line2' }, play, seek),
      el('p', { className: 'hint', textContent: 'Click the picture you like better. You can change this later: right-click the video.' }));
    d.onclose = () => { for (const { v, shown } of sides) { v.pause(); v.removeAttribute('src'); v.load(); document.getElementById(shown.gid)?.parentNode.remove(); } Motion.leave(d); };
    document.body.append(d); d.showModal(); sides[+!!c.graded].box.focus(); for (const v of [a, b]) v.play().catch(() => {});
  }
  async function create(c, a = c.in, b = c.out, large = true, dots = specks(c)) {
    if (jobs.has(c)) return;
    const job = { id: `cleanup-${++count}`, share: 0, left: Edit.remaining(), box: null }; jobs.set(c, job); playing = false;
    const words = s => s === null ? 'Getting ready…' : s < 60 ? `About ${Math.ceil(s / 5) * 5} seconds left` : `About ${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')} min left`;
    job.step = v => { job.share = v; job.note = words(job.left(v, performance.now())); job.box?.step(v, job.note); const bar = $('#pane .cleaning'); if (bar && current() === c) show(bar, job); };
    if (large) job.box = bigProgress('Cleaning up the video', [c], { 'Continue in the background': () => { job.box.close(); job.box = null; Panes.refresh(); }, Cancel: () => ipc.invoke('cleanup-cancel', job.id) });
    Panes.refresh();
    try {
      const made = await ipc.invoke('cleanup', job.id, c.path, a, b, dots); checked.add(made.path); jobs.delete(c);
      if (clips.includes(c)) {
        const s = c.clean, other = s && (!!s.specks === dots ? s.other : bare(s));
        c.clean = { ...bare(made), on: true, ...(dots && { specks: true }), ...(other && { other }) }; wish.delete(c); compare = true; if (parts.has(c)) parts.get(c).src = parts.get(c).under.src = null; timeline();
      } // the player may have failed on the missing file
      if (job.box) await job.box.done('Your video is clean!'); else say(`${c.name} is clean.`);
      if (large && clips.includes(c)) choose(c); // not when a file is only made again
    } catch (e) { jobs.delete(c); job.box?.close(); if (!/Cancelled\./.test(e.message)) say(`${c.name}: ${fail(e)}`, true); }
    Panes.refresh();
  }
  async function test(c, button) {
    playing = false; const at = localNow(c); button.disabled = true; button.textContent = 'Cleaning…';
    try {
      const p = layer(c), draw = async (q, dots) => {
        const r = await ipc.invoke('cleanup-still', `cleanup-${++count}`, c.path, at, dots), im = new ImageData(r.w, r.h); q.still.width = r.w; q.still.height = r.h;
        for (let i = 0, k = 0; i < im.data.length; i += 4) { im.data[i] = r.data[k++]; im.data[i + 1] = r.data[k++]; im.data[i + 2] = r.data[k++]; im.data[i + 3] = 255; }
        q.still.getContext('2d').putImageData(im, 0, 0);
      }, dots = specks(c);
      if (dots) await draw(p.under, false);
      await draw(p, dots);
      for (const q of dots ? [p.under, p] : [p]) { q.at = at; q.still.hidden = false; }
      if (!dots) { p.under.at = null; p.under.still.hidden = true; }
      compare = true;
    } catch (e) { say(`${c.name}: ${fail(e)}`, true); }
    Panes.refresh();
  }
  function show(bar, job) { bar.style.setProperty('--p', job.share); bar.querySelector('b').textContent = `${Math.floor(job.share * 100)}%`; bar.note.textContent = job.note || 'Getting ready…'; }
  function pane() {
    const c = current(), out = [el('p', { className: 'hint', textContent: 'Removes lines, noise and wrong colours from analog recordings with machine learning. Your original file stays as it is.' })];
    if (!c) return [...out, el('button', { className: 'primary', textContent: 'Clean up video', disabled: true })];
    if (list().length > 1) out.push(el('select', { ariaLabel: 'Video', onchange: e => { from = e.target.value; Panes.refresh(); } }, ...list().map(x => new Option(x.name, x.uid, false, x === c))));
    const tick_ = (text, value, set) => { const i = el('input', { type: 'checkbox', checked: value, onchange: e => { set(e.target.checked); Panes.refresh(); } }); return el('label', { className: 'check' }, i, text); };
    const job = jobs.get(c);
    if (job) { const bar = el('div', { className: 'pill cleaning' }, el('i'), el('b')), note = bar.note = el('p', { className: 'hint' }); out.push(bar, note, el('button', { textContent: 'Cancel', onclick: () => ipc.invoke('cleanup-cancel', job.id) })); show(bar, job); return out; }
    if (c.h > 1200) out.push(el('p', { className: 'hint', textContent: 'This video is sharper than the cleanup can draw, so it would lose detail.' }));
    if (c.clean) out.push(tick_('Use the clean video', c.clean.on, on => { c.clean = { ...c.clean, on }; }), tick_('Compare before and after', compare, on => compare = on), tick_('Automatic colors', !!c.graded, on => on ? colorize(c) : paint(c)), el('button', { textContent: 'Compare automatic colors…', onclick: () => choose(c) }));
    const high = specks(c), change = on => {
      const s = c.clean; wish.delete(c);
      if (s?.other && !!s.specks !== on) c.clean = { ...s.other, on: s.on, ...(on && { specks: true }), other: bare(s) }; else if (!!s?.specks !== on) wish.set(c, on); Panes.refresh(); if (on) { document.querySelector('#pane .ailook')?.classList.add('pop'); say('High clean can look AI-generated.', true); }
    };
    out.push(el('div', { className: 'strength' }, el('input', { type: 'range', min: 0, max: 1, step: 1, value: +high, ariaLabel: 'Cleanup strength', ariaValueText: high ? 'High clean' : 'Low clean', onchange: e => change(e.target.value === '1') }),
      ...['Low clean', 'High clean'].map((n, i) => el('button', { textContent: n, ariaPressed: String(high === !!i), onclick: () => high === !!i || change(!!i) }))),
      high ? el('div', { className: 'ailook', role: 'note' }, el('i', { textContent: '⚠', ariaHidden: 'true' }), el('b', { textContent: 'Can look AI-generated!' }), el('span', { textContent: 'In return, static and black and white specks are removed much better.' }))
        : el('p', { className: 'hint', textContent: 'Keeps the picture natural, but black and white specks can stay.' }));
    if (compare && both(c)) out.push(el('select', { ariaLabel: 'Compare with', onchange: e => { against = e.target.value === '1'; Panes.refresh(); } }, new Option('Compare with the original', '0', false, !against), new Option('Compare with Low clean', '1', false, against)));
    if (c.clean && fits(c) && !covers(c)) out.push(el('p', { className: 'hint', textContent: 'A part of this video is not cleaned yet.' }));
    if (!covers(c) || !fits(c)) out.push(el('button', { className: 'primary', textContent: 'Clean up video', onclick: () => create(c) }));
    if (!fits(c)) { const b = el('button', { textContent: 'Try it on this picture', onclick: () => test(c, b) }); out.push(b); }
    return out;
  }
  /** A project or an undo step can point to a file that has been tidied away: make it again. */
  async function check(c) {
    const s = c.clean; if (!s) return;
    const o = s.other; if (o && !checked.has(o.path)) { checked.add(o.path); if (!await ipc.invoke('cleanup-exists', o.path)) { checked.delete(o.path); if (c.clean === s) { const { other, ...rest } = s; c.clean = rest; } return check(c); } }
    if (c.clean !== s || checked.has(s.path) || jobs.has(c)) return;
    checked.add(s.path); if (await ipc.invoke('cleanup-exists', s.path) || c.clean !== s) return;
    checked.delete(s.path); say(`Cleaning up ${c.name} again…`); create(c, s.from, s.to, false, !!s.specks);
  }
  /** Before an export: everything that is switched on has to be there. */
  async function ready() {
    for (const c of clips) if (c.clean?.on) {
      if (jobs.has(c)) throw new Error(`${c.name} is still being cleaned up.`);
      if (!await ipc.invoke('cleanup-exists', c.clean.path)) { checked.delete(c.clean.path); check(c); throw new Error(`${c.name} is still being cleaned up.`); }
    }
  }
  const rebuild = cards; cards = () => { for (const c of clips) c.clean ??= null; rebuild(); clips.forEach(check); for (const [c, j] of jobs) if (!clips.includes(c)) ipc.invoke('cleanup-cancel', j.id); };
  ipc.on('cleanup-progress', (_, id, v) => { for (const j of jobs.values()) if (j.id === id) j.step(v); });
  return { tick, picture, pane, ready, choose, colorize, paint };
})();
