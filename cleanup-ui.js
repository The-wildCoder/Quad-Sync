// Cleanup pane: repairs analog recordings (see cleanup-main.js) and compares before and after with a divider in the preview.
// The original keeps playing underneath; the clean picture lies on top of it. c.clean = { path, from, to, on, model, others }, times in seconds of the file;
// others: model -> the file made with it before, so changing over takes no time.
window.CleanUI = (() => {
  const el = (t, o = {}, ...k) => { const e = Object.assign(document.createElement(t), o); e.append(...k); return e; };
  const parts = new WeakMap(), jobs = new Map(), checked = new Set(); let from = null, count = 0, compare = true, against = '', split = .5; // against: the model to compare with, or '' for the original
  const MODELS = { lux: 'Lux 1.1', miko: 'Miko 1.1', soren: 'Soren 1.1' }, LEVEL = { lux: 'Weakest', miko: 'Medium', soren: 'Strongest' };
  // From 1 to 3. Lux and Miko are the same network, trained differently: they take equally long.
  const METERS = { Quality: { lux: 1, miko: 2, soren: 3 }, 'PC usage': { lux: 1, miko: 1, soren: 3 }, Time: { lux: 1, miko: 1, soren: 3 } };
  /** What a button for a model says: its name, how good it is and what that costs. */
  const label = m => [el('b', { textContent: MODELS[m] }), el('small', { textContent: LEVEL[m] }), ...Object.entries(METERS).map(([name, v]) => {
    const dots = el('i', { className: name === 'Quality' ? 'meter good' : 'meter', role: 'img', ariaLabel: `${v[m]}/3` }, ...[1, 2, 3].map(n => el('i', { className: n <= v[m] ? 'on' : '' }))); return el('span', { className: 'rate' }, el('small', { textContent: name }), dots); })];
  const wish = new WeakMap(), model = c => wish.get(c) ?? c.clean?.model ?? 'lux', fits = c => c.clean && c.clean.model === model(c);
  /** Projects from before 2.3 knew two models, by the name of what they do. */
  const named = ({ specks, other, ...s }) => ({ ...s, model: specks ? 'miko' : 'lux', others: other ? { [specks ? 'lux' : 'miko']: other } : {} });
  const list = () => clips.filter(c => c.role !== 'Handcam' && !c.sound), current = () => list().find(c => c.uid === from) || list().find(c => c.role === 'DVR') || list()[0];
  const covers = c => c.clean && !uncleaned(c, scenes()).length, part = (s, t) => cleanParts(s).find(p => t < p.to + .05) || cleanParts(s).at(-1), longest = s => cleanParts(s).sort((a, b) => b.to - b.from - (a.to - a.from))[0], fail = e => e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const comparing = c => compare && !busy && Panes.now() === 'cleanup' && c === current();

  /**
   * Before and after come from two players that never run in step to the frame. So their pictures are collected with the time
   * they carry, and only two pictures of the very same moment are shown, both in one go.
   */
  function pairing(box) {
    const taps = [], sheets = [el('canvas'), el('canvas')], KEEP = 24; box.append(...sheets); let shown = null;
    const tap = (v, base) => {
      const t = { v, base, ring: [], off: false };
      const take = (now, { mediaTime }) => {
        if (t.off) return;
        const old = t.ring.length < KEEP ? null : t.ring.shift(), pic = old?.pic || el('canvas'); // pictures are used again and again
        if (pic.width !== v.videoWidth || pic.height !== v.videoHeight) { pic.width = v.videoWidth; pic.height = v.videoHeight; }
        // The player may already be one picture further than the time it was called with: the frame itself knows better.
        let frame = null; try { frame = new VideoFrame(v); } catch {} // not everywhere
        const own = frame ? frame.timestamp / 1e6 : NaN, at = Math.abs(own - mediaTime) < .5 ? own : mediaTime;
        pic.getContext('2d').drawImage(frame || v, 0, 0); frame?.close(); t.ring.push({ t: at + base, pic });
        match(); v.requestVideoFrameCallback(take);
      };
      v.requestVideoFrameCallback(take); return t;
    };
    let half = 1 / 60;
    function match() {
      const [a, b] = taps; if (!a || !b) return;
      const quiet = a.v.paused && !a.v.seeking;
      for (const q of [...b.ring].reverse()) {
        const at = a.ring.filter(p => p.t <= q.t + half).sort((x, y) => y.t - x.t)[0]; if (!at) continue;
        // Players leave out pictures under load. Then the last pair stays until both have the same one again. A paused original
        // that has no picture at this moment (a gap in the recording) shows the one before it.
        if (q.t - at.t > half && !quiet) continue;
        if (shown && shown[0] === at.t && shown[1] === q.t) return;
        [at, q].forEach((p, i) => { const s = sheets[i]; if (s.width !== p.pic.width || s.height !== p.pic.height) { s.width = p.pic.width; s.height = p.pic.height; } s.getContext('2d').drawImage(p.pic, 0, 0); });
        shown = [at.t, q.t]; return;
      }
    }
    return {
      sheets, get shown() { return shown; },
      /** The time of the original's picture on screen: the other player has to go exactly there while paused. */
      get at() { return taps[0]?.ring.at(-1)?.t; },
      run(a, aBase, b, bBase, fps) {
        half = .5 / (fps || 30);
        if (taps[0]?.v === a && taps[1]?.v === b && taps[0].base === aBase && taps[1].base === bBase) return;
        this.stop(); taps.push(tap(a, aBase), tap(b, bBase));
        // A paused player hands out no new picture by itself.
        for (const v of [a, b]) if (v.paused && v.readyState > 1 && !v.seeking) v.currentTime += 1e-4;
      },
      stop() { for (const t of taps.splice(0)) t.off = true; shown = null; }
    };
  }
  /** Lies in its box exactly like the original video. */
  const wear = (e, c) => { for (const k of ['objectFit', 'filter', 'objectViewBox', 'position', 'left', 'top', 'width', 'height']) e.style[k] = c.v.style[k]; };
  function layer(c) {
    let p = parts.get(c); if (p && p.box.parentNode === c.el) return p;
    const sheet = () => { const v = el('video', { muted: true, preload: 'auto' }), still = el('canvas', { hidden: true }); return { v, still, box: el('div', { className: 'cleaned', hidden: true }, v, still), at: null }; }, under = sheet(), top = sheet();
    const wipe = el('div', { className: 'wipe', tabIndex: 0, role: 'slider', ariaLabel: 'Before / after', ariaValueMin: '0', ariaValueMax: '100' }, el('b', { textContent: 'Before' }), el('i', { textContent: '◂ ▸' }), el('b', { textContent: 'After' }));
    const put = x => { split = Math.max(0, Math.min(1, x)); };
    wipe.onpointerdown = e => { e.stopPropagation(); const r = c.el.getBoundingClientRect(), go = x => put((x - r.left) / r.width), x0 = e.clientX; go(x0); drag(e, dx => go(x0 + dx)); wipe.focus(); };
    wipe.onkeydown = e => { const d = { ArrowLeft: -.02, ArrowRight: .02 }[e.key]; if (d) { put(split + d); e.preventDefault(); e.stopPropagation(); } };
    const both = el('div', { className: 'cleaned', hidden: true });
    c.el.querySelector('.grip').before(under.box, top.box, both, wipe); p = { ...top, under, wipe, both, pair: pairing(both) }; parts.set(c, p); return p;
  }
  /** Puts the clean file s, or a single tried picture, on its sheet; answers if there is something to see. */
  function lay(p, s, c, local, on, exact, free = true) {
    const src = s ? pathToFileURL(s.path).href : '', t = s ? Math.max(0, Math.min(s.to - s.from - .01, (exact ?? local) - s.from)) : 0, here = on && s && local > s.from - .05 && local < s.to + .05;
    if (p.src !== src) { p.src = src; p.live = false; if (src) p.v.src = src; else p.v.removeAttribute('src'); }
    if (p.at !== null && (playing || Math.abs(p.at - local) > .001)) { p.at = null; p.still.hidden = true; }
    // A player that seeks has no picture ready for a moment, but still shows the last one: hiding it then would flicker.
    p.live = !!here && !p.v.error && (p.live || p.v.readyState > 1); const video = p.live;
    if (here && p.v.readyState) { if (Math.abs(p.v.currentTime - t) > (playing ? .15 : exact === undefined ? .01 : .002) && free && !p.v.seeking) p.v.currentTime = t; follow(p.v, t, c); if (playing && !c.back && p.v.paused) p.v.play().catch(() => {}); }
    if (!(playing && video && !c.back) && !p.v.paused) p.v.pause();
    p.v.hidden = !video;
    for (const e of [p.v, p.still]) { wear(e, c); e.style.clipPath = c.v.style.clipPath; }
    return video || p.at !== null;
  }
  const rivals = c => Object.keys(MODELS).filter(m => m !== model(c) && (c.clean?.on && c.clean.others[m] || m === 'lux' && (parts.get(c)?.under.at ?? null) !== null));
  const rival = c => rivals(c).includes(against) ? against : '';
  /** Called for every frame of the preview, after the original has been placed. */
  function tick(c, local, on, free) {
    if (!c.clean && !parts.has(c)) return;
    const p = layer(c), s = part(c.clean, local), on_ = !!c.clean?.on, made = p.at !== null ? p.kind === model(c) : fits(c), wish_ = made && comparing(c) && on_ && on, two = wish_ && !!rival(c), old = two ? part(c.clean.others[rival(c)], local) : null, half = .5 / (c.fps || 30);
    // While paused the clean file goes to the middle of exactly the picture the original shows.
    const exact = wish_ && !playing && p.pair.at !== undefined && Math.abs(p.pair.at - local) < 3 * half && !two ? p.pair.at + half : wish_ && !playing ? (Math.floor(local * (c.fps || 30) + .01) + .5) * 2 * half : undefined;
    const seen = lay(p, s, c, local, on && on_, exact, free), wipe = seen && made && comparing(c); // not for a model that has not cleaned this video yet
    p.under.box.hidden = !(lay(p.under, old, c, local, on, exact, free) && two);
    const pairs = wipe && p.at === null && !p.v.hidden && p.v.requestVideoFrameCallback && (!two || !p.under.v.hidden);
    if (pairs) p.pair.run(two ? p.under.v : c.v, old?.from ?? 0, p.v, s.from, c.fps); else p.pair.stop();
    p.both.hidden = !(pairs && p.pair.shown);
    p.both.style.clipPath = c.v.hole || '';
    if (pairs) for (const e of p.pair.sheets) wear(e, c);
    p.pair.sheets[1].style.clipPath = `inset(0 0 0 ${(c.v.across ? c.v.across(split) : split) * 100}%)`;
    p.box.hidden = !seen; p.wipe.hidden = !wipe;
    p.box.style.clipPath = wipe ? `inset(0 0 0 ${split * 100}%)` : ''; p.wipe.style.left = `${split * 100}%`; p.wipe.ariaValueNow = Math.round(split * 100);
  }
  /** Is a clean picture that can be seen still on its way? */
  const seeking = c => { const p = parts.get(c); return !!p && !p.box.hidden && (p.v.seeking || !p.under.box.hidden && p.under.v.seeking); };
  /** The picture to draw where the page itself cannot be used. */
  const picture = c => { const p = parts.get(c); return p && !p.box.hidden && !p.v.hidden && p.v.videoWidth ? p.v : c.v; };

  const bare = ({ path, from, to, more }) => ({ path, from, to, ...more && { more } });
  /** Asks after the cleanup: which of the LOOKS? All play side by side. c.graded = the colours from before, to go back to. */
  const colors = c => Object.fromEntries(Object.keys(COLOR).map(k => [k, c[k] ?? COLOR[k]]));
  function paint(c, auto) {
    if (auto) { const old = c.graded || colors(c); Object.assign(c, auto); c.graded = old; } else if (c.graded) { Object.assign(c, COLOR, c.graded); delete c.graded; }
    applyGrade(c); cards(); timeline(); Panes.refresh();
  }
  const LOOKS = ['Without color grading', 'With color grading', 'With color grading and exposure'], lookOf = c => !c.graded ? 0 : c.high > 0 ? 2 : 1, asked = new WeakMap();
  /** The colours for each of the LOOKS, and where in the video they differ most. */
  const measure = async c => { const best = longest(c.clean), rgb = await ipc.invoke('cleanup-colors', best.path, best.to - best.from); const looks = [null, autoGrade(rgb, false), autoGrade(rgb)]; return { looks, at: SPOTS[clearest(rgb, [c.graded || colors(c), looks[1], looks[2]])] * (best.to - best.from) }; };
  async function colorize(c, n) {
    const turn = {}; asked.set(c, turn); // a later choice wins over one that is still being measured
    try { const look = n ? (await measure(c)).looks[n] : null; if (clips.includes(c) && asked.get(c) === turn) { paint(c, look); say(LOOKS[n]); } } catch (e) { say(`${c.name}: ${fail(e)}`, true); Panes.refresh(); }
  }
  async function choose(c) {
    if (!c.clean || busy || document.querySelector('dialog[open]')) return; playing = false; const s = c.clean, best = longest(s); let looks, at;
    try { ({ looks, at } = await measure(c)); } catch (e) { return say(`${c.name}: ${fail(e)}`, true); }
    if (c.clean !== s || !clips.includes(c) || document.querySelector('dialog[open]')) return;
    const d = el('dialog', { className: 'colorask' }), sides = looks.map((value, i) => {
      const v = el('canvas', { width: 640, height: 480 }), shown = { ...PICTURE, v, ...(value || c.graded || colors(c)) }; // applyGrade puts the colours on this canvas
      applyGrade(shown); return { v, shown, box: el('button', { ariaPressed: String(lookOf(c) === i), onclick: () => { d.close(); asked.delete(c); paint(c, value); } }, v, el('b', { textContent: LOOKS[i] })) };
    });
    // One player for all sides, so they always show the same picture.
    const film = el('video', { muted: true, loop: true, preload: 'auto', playsInline: true, src: pathToFileURL(best.path).href }); film.style.cssText = 'position:absolute;width:2px;height:2px;opacity:0;pointer-events:none';
    const both_ = () => { for (const { v } of sides) { if (v.width !== film.videoWidth) { v.width = film.videoWidth; v.height = film.videoHeight; } v.getContext('2d').drawImage(film, 0, 0); } };
    const each = () => { if (!film.isConnected) return; both_(); film.requestVideoFrameCallback(each); }; film.requestVideoFrameCallback?.(each); film.onseeked = both_;
    const seek = el('input', { type: 'range', min: 0, max: best.to - best.from, step: .01, value: 0, ariaLabel: 'Position', oninput: () => { film.currentTime = +seek.value; } });
    const play = el('button', { textContent: 'Play', onclick: () => { const go = film.paused; play.textContent = go ? 'Pause' : 'Play'; go ? film.play().catch(() => {}) : film.pause(); } });
    film.ontimeupdate = () => { seek.value = film.currentTime; };
    d.append(film);
    d.append(el('h2', { textContent: 'Which colors do you like better?' }), el('div', { className: 'pair' }, ...sides.map(x => x.box)), el('div', { className: 'line2' }, play, seek),
      el('p', { className: 'hint', textContent: 'Click the picture you like better. You can change this later: right-click the video.' }));
    d.onclose = () => { film.pause(); film.removeAttribute('src'); film.load(); for (const { shown } of sides) document.getElementById(shown.gid)?.parentNode.remove(); Motion.leave(d); };
    document.body.append(d); d.showModal(); sides[lookOf(c)].box.focus();
    film.play().catch(() => {}).finally(() => { film.pause(); film.currentTime = at; }); // it stands still where the difference is clearest; phones only draw a picture after play()
  }
  /* How long will the chosen model take for this clip? Known at once after the first time; until then a few pictures are cleaned to find out. */
  let guess = null; const times = new Map();
  const quit = () => { if (guess) { ipc.invoke('cleanup-cancel', guess.id); guess = null; } };
  const span = s => s < 55 ? `Estimated time: about ${Math.max(5, Math.ceil(s / 5) * 5)} seconds` : s < 3570 ? `Estimated time: about ${Math.max(1, Math.round(s / 60))} min` : `Estimated time: about ${(s / 3600).toFixed(1)} h`;
  /** The stretches the button will clean: what the timeline shows and the chosen model has not done yet. */
  const todo = c => uncleaned(c, scenes(), fits(c) ? c.clean : null), sum = list => list.reduce((a, [x, y]) => a + y - x, 0), clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  function time(c) {
    const kind = model(c), list_ = todo(c), from_ = list_[0]?.[0] ?? c.in, to_ = from_ + sum(list_), key = [c.uid, kind, from_.toFixed(1), to_.toFixed(1)].join(), note = el('p', { className: 'hint' });
    if (times.has(key)) { const s = times.get(key); note.textContent = s ? span(s) : ''; return note; }
    if (jobs.size || busy) return note;
    note.textContent = 'Estimated time: measuring…'; if (guess?.key === key) return note;
    quit(); const mine = guess = { id: `cleanup-${++count}`, key };
    ipc.invoke('cleanup-time', mine.id, c.path, from_, to_, kind, { fps: c.fps || 30, w: c.w, h: c.h }).catch(e => /Cancelled/.test(e.message) ? undefined : 0)
      .then(s => { if (s !== undefined) times.set(key, s); if (guess === mine) guess = null; if (Panes.now() === 'cleanup' && !guess) Panes.refresh(); });
    return note;
  }
  async function create(c, list_ = todo(c), large = true, kind = model(c)) {
    if (jobs.has(c) || !list_.length) return;
    quit();
    const job = { id: '', share: 0, left: Edit.remaining(), box: null, off: false, done: 0, len: 0 }, all = sum(list_); jobs.set(c, job); playing = false;
    job.stop = () => { job.off = true; ipc.invoke('cleanup-cancel', job.id); };
    const words = s => s === null ? 'Getting ready…' : s < 60 ? `About ${Math.ceil(s / 5) * 5} seconds left` : `About ${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')} min left`;
    job.wait = waitPill(t => { job.note = t; const bar = $('#pane .cleaning'); if (job.box) { job.box.d.querySelector('.pill').classList.add('waits'); job.box.step(0, t); } if (bar && current() === c) show(bar, job); });
    job.step = part_ => { if (part_ > 0 && job.wait) { job.wait.end(); job.wait = null; job.box?.d.querySelector('.pill').classList.remove('waits'); } const v = (job.done + part_ * job.len) / all; job.share = v; job.note = words(v ? job.left(v, performance.now()) : null); job.box?.step(v, job.note); const bar = $('#pane .cleaning'); if (bar && current() === c) show(bar, job); };
    if (large) job.box = bigProgress('Cleaning up the video', [c], { 'Continue in the background': () => { job.box.close(); job.box = null; Panes.refresh(); }, Cancel: () => job.stop() });
    Panes.refresh();
    try {
      for (const [a, b] of list_) {
        if (job.off) throw new Error('Cancelled.');
        job.id = `cleanup-${++count}`; job.len = b - a;
        const made = await ipc.invoke('cleanup', job.id, c.path, a, b, kind); checked.add(made.path); job.done += b - a;
        if (clips.includes(c)) { add(c, made, kind); if (parts.has(c)) parts.get(c).src = parts.get(c).under.src = null; timeline(); } // the player may have failed on the missing file
      }
      job.wait?.end(); jobs.delete(c); times.clear();
      if (job.box) await job.box.done('Your video is clean!'); else say(`${c.name} is clean.`);
      if (large && clips.includes(c)) choose(c); // not when a file is only made again
    } catch (e) { job.wait?.end(); jobs.delete(c); job.box?.close(); if (!/Cancelled\./.test(e.message)) say(`${c.name}: ${fail(e)}`, true); }
    Panes.refresh();
  }
  /** Puts a new clean stretch beside those of the same model; stretches it holds anyway go. */
  function add(c, made, kind) {
    const s = c.clean, same = s?.model === kind, { [kind]: other, ...others } = s ? { ...s.others, ...!same && { [s.model]: bare(s) } } : {};
    const list_ = [...cleanParts(same ? s : other).filter(p => p.path !== made.path && !(p.from >= made.from - .1 && p.to <= made.to + .1)), { path: made.path, from: made.from, to: made.to }], [first, ...more] = list_;
    c.clean = { ...first, ...more.length && { more }, on: true, model: kind, others }; wish.delete(c); compare = true;
  }
  async function test(c, button) {
    quit();
    playing = false; const at = localNow(c), shown = Math.floor(at * (c.fps || 30) + .01) / (c.fps || 30); button.disabled = true; button.textContent = 'Cleaning…';
    try {
      const p = layer(c), draw = async (q, kind) => {
        const r = await ipc.invoke('cleanup-still', `cleanup-${++count}`, c.path, shown, kind), im = new ImageData(r.w, r.h); q.still.width = r.w; q.still.height = r.h;
        for (let i = 0, k = 0; i < im.data.length; i += 4) { im.data[i] = r.data[k++]; im.data[i + 1] = r.data[k++]; im.data[i + 2] = r.data[k++]; im.data[i + 3] = 255; }
        q.still.getContext('2d').putImageData(im, 0, 0);
      }, kind = model(c), ai = kind !== 'lux';
      if (ai) await draw(p.under, 'lux');
      await draw(p, kind);
      for (const q of ai ? [p.under, p] : [p]) { q.at = at; q.still.hidden = false; }
      p.kind = kind;
      if (!ai) { p.under.at = null; p.under.still.hidden = true; }
      compare = true;
    } catch (e) { say(`${c.name}: ${fail(e)}`, true); }
    Panes.refresh();
  }
  function show(bar, job) { bar.classList.toggle('waits', !!job.wait); bar.style.setProperty('--p', job.share); bar.querySelector('b').textContent = `${Math.floor(job.share * 100)}%`; bar.note.textContent = job.note || 'Getting ready…'; }
  function pane() {
    const c = current(), out = [el('p', { className: 'hint', textContent: 'Removes lines, noise and wrong colours from analog recordings with machine learning. Your original file stays as it is.' })];
    if (!c) return [...out, el('button', { className: 'primary', textContent: 'Clean up video', disabled: true })];
    if (list().length > 1) out.push(el('select', { ariaLabel: 'Video', onchange: e => { from = e.target.value; Panes.refresh(); } }, ...list().map(x => new Option(x.name, x.uid, false, x === c))));
    const tick_ = (text, value, set) => { const i = el('input', { type: 'checkbox', checked: value, onchange: e => { set(e.target.checked); Panes.refresh(); } }); return el('label', { className: 'check' }, i, text); };
    const job = jobs.get(c);
    if (job) { const bar = el('div', { className: 'pill cleaning' }, el('i'), el('b')), note = bar.note = el('p', { className: 'hint' }); out.push(bar, note, el('button', { textContent: 'Cancel', onclick: () => job.stop() })); show(bar, job); return out; }
    if (c.h > 1200) out.push(el('p', { className: 'hint', textContent: 'This video is sharper than the cleanup can draw, so it would lose detail.' }));
    if (c.clean) out.push(tick_('Use the clean video', c.clean.on, on => { c.clean = { ...c.clean, on }; }), tick_('Compare before and after', compare, on => compare = on), el('b', { textContent: 'Automatic colors' }),
      el('select', { ariaLabel: 'Automatic colors', onchange: e => colorize(c, +e.target.value) }, ...LOOKS.map((text, i) => new Option(text, i, false, i === lookOf(c)))), el('button', { textContent: 'Compare automatic colors…', onclick: () => choose(c) }));
    const now = model(c), change = m => {
      const s = c.clean; wish.delete(c);
      if (s?.others[m]) { const { [m]: file, ...rest } = s.others; c.clean = { ...file, on: s.on, model: m, others: { ...rest, [s.model]: bare(s) } }; } else if ((s?.model ?? 'lux') !== m) wish.set(c, m);
      Panes.refresh();
    };
    const ids = Object.keys(MODELS), browser = window.webVersion && !window.Android; // Soren is left to the downloaded apps
    out.push(el('div', { className: 'strength' }, el('b', { textContent: 'Model selection' }), el('input', { type: 'range', min: 0, max: 2, step: 1, value: ids.indexOf(now), ariaLabel: 'Model selection', ariaValueText: MODELS[now], onchange: e => { e.target.value = Math.min(e.target.value, browser ? 1 : 2); ids[e.target.value] === now || change(ids[e.target.value]); } }),
      ...ids.map(m => el('button', { ariaPressed: String(m === now), disabled: browser && m === 'soren', onclick: () => m === now || change(m) }, ...label(m)))),
      ...(now === 'lux' ? [el('p', { className: 'hint', textContent: 'The lightest and weakest model. It keeps the picture natural, but black and white specks can stay.' })] : []));
    if (now === 'soren') out.push(el('p', { className: 'hint', textContent: 'The newest and best model. It also repairs badly damaged spots with the pictures before and after. It takes the longest.' }));
    if (browser) out.push(el('p', { className: 'hint', textContent: 'Soren 1.1 only works in the downloaded version.' }),
      el('p', { className: 'hint' }, el('a', { href: 'https://github.com/The-wildCoder/Quad-Sync/releases/latest', target: '_blank', rel: 'noopener', textContent: 'Download the live version on GitHub' })));
    if (compare && rivals(c).length) out.push(el('select', { ariaLabel: 'Compare with', onchange: e => { against = e.target.value; Panes.refresh(); } }, new Option('Compare with the original', '', false, !rival(c)), ...rivals(c).map(m => new Option(`Compare with ${MODELS[m]}`, m, false, m === rival(c)))));
    if (c.clean && fits(c) && !covers(c)) out.push(el('p', { className: 'hint', textContent: 'A part of this video is not cleaned yet.' }));
    const some = sum(todo(c));
    if ((!covers(c) || !fits(c)) && some < c.dur - 1.5) out.push(el('p', { className: 'hint', textContent: `${clock(some)} of ${clock(c.dur)} will be cleaned` }));
    if (!covers(c) || !fits(c)) out.push(time(c), el('button', { className: 'primary', textContent: 'Clean up video', onclick: () => create(c) }));
    if (!fits(c)) { const b = el('button', { textContent: 'Try it on this picture', onclick: () => test(c, b) }); out.push(b); }
    return out;
  }
  /** A project or an undo step can point to a file that has been tidied away: make it again. */
  async function check(c) {
    const s = c.clean; if (!s) return;
    const lost = async p => { if (checked.has(p.path)) return false; checked.add(p.path); if (await ipc.invoke('cleanup-exists', p.path)) return false; checked.delete(p.path); return true; };
    for (const [m, o] of Object.entries(s.others)) for (const p of cleanParts(o)) if (await lost(p)) { if (c.clean === s) { const { [m]: _, ...others } = s.others; c.clean = { ...s, others }; } return check(c); }
    if (c.clean !== s || jobs.has(c)) return;
    const gone = []; for (const p of cleanParts(s)) if (await lost(p)) gone.push([p.from, p.to]);
    if (!gone.length || c.clean !== s) return;
    say(`Cleaning up ${c.name} again…`); create(c, gone, false, s.model);
  }
  /** Before an export: everything that is switched on has to be there. */
  async function ready() {
    for (const c of clips) if (c.clean?.on) {
      if (jobs.has(c)) throw new Error(`${c.name} is still being cleaned up.`);
      for (const p of cleanParts(c.clean)) if (!await ipc.invoke('cleanup-exists', p.path)) { checked.delete(p.path); check(c); throw new Error(`${c.name} is still being cleaned up.`); }
    }
  }
  const rebuild = cards; cards = () => { for (const c of clips) c.clean = c.clean && !c.clean.model ? named(c.clean) : c.clean ?? null; rebuild(); clips.forEach(check); for (const [c, j] of jobs) if (!clips.includes(c)) j.stop(); };
  ipc.on('cleanup-progress', (_, id, v) => { for (const j of jobs.values()) if (j.id === id) j.step(v); });
  ipc.on('cleanup-stage', (_, id, s) => { for (const j of jobs.values()) if (j.id === id) j.wait?.stage(s); });
  return { MODELS, label, tick, seeking, picture, pane, ready, choose, colorize, LOOKS, lookOf, shown: c => parts.get(c)?.pair.shown };
})();
