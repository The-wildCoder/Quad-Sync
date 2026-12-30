// Music: a library of the user's own audio files and a track under the videos. Songs lie on the clock of the finished video.
const songs = []; // { id, path, name, dur, start, in, out, vol, fi, fo }
const Music = (() => {
  const AUDIO = /\.(mp3|m4a|aac|wav|flac|ogg|opus)$/i, players = new Map(), waves = new Map();
  let cur = null, library = [], fresh = [], query = '', trying = null;
  const el = (t, o = {}, ...k) => { const e = Object.assign(document.createElement(t), o); e.append(...k.filter(x => x != null)); return e; };
  const long = s => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`, end = s => s.start + s.out - s.in, song = () => songs.find(s => s.id === cur);
  const url = p => pathToFileURL(p).href;

  /* ---------- library ---------- */
  async function reload() { ({ library, fresh } = await ipc.invoke('music', 'list')); if (Panes.now() === 'music') Panes.refresh(); }
  async function bring(paths, use) {
    const r = await ipc.invoke('music', 'add', paths); ({ library, fresh } = r); if (Panes.now() !== 'music') Panes.open('music'); else Panes.refresh();
    if (r.errors.length) say(`Cannot be read: ${r.errors.join(', ')}`, true); else say(r.added.length === 1 ? 'Added to your music.' : `${r.added.length} songs added to your music.`);
    if (use && clips.length) for (const p of r.added) put(library.find(l => l.path === p));
  }
  function put(l) {
    if (!l) return; if (!clips.length) return say('Add videos first.');
    const all = total(), last = Math.max(0, ...songs.map(end)), start = last < all - 1 ? last : Math.min(T, Math.max(0, all - 1));
    const s = { id: Math.random().toString(36).slice(2, 10), path: l.path, name: l.name, dur: l.dur, start, in: 0, out: Math.min(l.dur, all - start), vol: 100, fi: 0, fo: Math.min(2, (all - start) / 4) };
    songs.push(s); hush(); select(s.id);
  }
  function hush() { trying?.pause(); trying = null; document.querySelectorAll('.song .try').forEach(b => b.textContent = '▶'); }
  function listen(l, b) { const same = trying?.path === l.path; hush(); if (same) return; playing = false; trying = Object.assign(new Audio(url(l.path)), { path: l.path, onended: hush }); trying.play().catch(() => {}); b.textContent = '❚❚'; }
  const row = l => { const kill = el('button', { className: 'x', textContent: '×', title: 'Remove from library', onblur: () => { delete kill.dataset.sure; kill.textContent = '×'; }, onclick: async () => {
      if (!kill.dataset.sure) { kill.dataset.sure = 1; kill.textContent = 'Remove?'; return; } if (songs.some(s => s.path === l.path)) { say('This song is used in your video. Remove it there first.', true); return; } hush(); ({ library, fresh } = await ipc.invoke('music', 'remove', l.path)); Panes.refresh(); } });
    const tryIt = el('button', { className: 'try', textContent: '▶', title: 'Listen', onclick: () => listen(l, tryIt) });
    return el('div', { className: 'song' }, tryIt, el('span', { title: l.name }, el('b', { textContent: l.name }), el('small', { textContent: long(l.dur) })), el('button', { className: 'plus', textContent: '+', title: 'Add to video', onclick: () => put(l) }), kill); };
  function pane() {
    const list = el('div', { className: 'songs' }), fill = () => { const f = library.filter(l => l.name.toLowerCase().includes(query.toLowerCase())); list.replaceChildren(...(f.length ? f.map(row) : [el('p', { className: 'hint', textContent: library.length ? 'Nothing found.' : 'Your music appears here. Add files or drop them onto the window.' })])); }; fill();
    const search = el('input', { type: 'text', placeholder: 'Search your music', value: query, ariaLabel: 'Search your music', oninput: () => { query = search.value; fill(); } });
    return [el('button', { className: 'primary', textContent: '+ Add music', onclick: async () => { const p = await ipc.invoke('music', 'pick'); if (p.length) bring(p); } }), library.length > 6 ? search : null,
      fresh.length ? el('h3', { textContent: 'New in your downloads' }) : null, ...fresh.map(f => el('div', { className: 'song' }, el('span', { title: f.name }, el('b', { textContent: f.name })), el('button', { className: 'plus', textContent: '+', title: 'Add to your music', onclick: () => bring([f.path]) }))),
      el('h3', { textContent: 'Your music' }), list, el('h3', { textContent: 'Find music' }), el('div', { className: 'tilesx' }, ...[['youtube', 'YouTube Audio Library'], ['soundcloud', 'SoundCloud'], ['pixabay', 'Pixabay Music']].map(([k, n]) => el('button', { textContent: n, onclick: () => ipc.invoke('music', 'site', k) }))),
      el('p', { className: 'hint', textContent: window.webVersion ? 'Opens in your browser. Download a song there, then add it with "+ Add music". Only use music you are allowed to use.' : 'Opens in your browser. Download a song there and it shows up here. Only use music you are allowed to use.' })].filter(Boolean);
  }

  /* ---------- selected song ---------- */
  function select(id) { SponsorUI.deselect(); cur = id; $('#side').hidden = true; $('#songPanel').hidden = false; panel(); timeline(); }
  function drop() { cur = null; $('#songPanel').hidden = true; }
  function remove() { const i = songs.findIndex(s => s.id === cur); if (i >= 0) songs.splice(i, 1); drop(); $('#side').hidden = false; timeline(); }
  function panel() {
    const s = song(), box = $('#songPanel'); if (!s) return; const flip = (k, name) => el('label', { className: 'ctl' }, el('input', { type: 'checkbox', checked: !!s[k], onchange: e => { s[k] = e.target.checked; timeline(); } }), name);
    const slide = (name, min, max, step, get, set, show) => { const out = el('output', { textContent: show(get()) }), i = el('input', { type: 'range', min, max, step, value: get(), oninput: () => { set(+i.value); out.textContent = show(get()); }, onchange: () => timeline() }); i.dataset.usual = 0; return el('label', { className: 'ctl' }, `${name} `, out, i); }, sec = v => `${(+v).toFixed(1)} s`, len = () => s.out - s.in;
    const num = el('input', { type: 'number', min: 0, max: 1000, step: 10, value: s.vol, ariaLabel: 'Volume in percent', oninput: () => { if (num.value === '') return; s.vol = Math.max(0, Math.min(1000, +num.value)); bar.value = Volume.toPos(s.vol); }, onchange: () => timeline() }), bar = el('input', { type: 'range', min: 0, max: 100, step: .5, ariaLabel: 'Volume', oninput: () => { s.vol = Volume.toVol(+bar.value); num.value = s.vol; }, onchange: () => timeline() }); bar.value = Volume.toPos(s.vol);
    bar.dataset.usual = 50;
    box.replaceChildren(el('div', { className: 'panelHead' }, el('button', { textContent: 'Back to videos', onclick: () => { drop(); $('#side').hidden = false; timeline(); } }), el('strong', { textContent: 'Music' })), el('div', { className: 'songBody' }, el('b', { textContent: s.name }),
      el('div', { className: 'volume' }, el('label', { className: 'ctl', textContent: 'Volume' }), el('div', { className: 'line' }, bar, num), el('div', { className: 'ticks' }, el('span', { textContent: '0%' }), el('span', { textContent: '100%' }), el('span', { textContent: '1000%' }))),
      flip('mute', 'Mute'), flip('solo', 'Solo'), slide('Fade in', 0, 10, .1, () => s.fi, v => s.fi = Math.min(v, len()), sec), slide('Fade out', 0, 10, .1, () => s.fo, v => s.fo = Math.min(v, len()), sec), slide('Begin of the song', 0, Math.max(0, s.dur - 1), .1, () => s.in, v => { const l = len(); s.in = v; s.out = Math.min(s.dur, v + l); }, sec),
      el('button', { textContent: 'From start to end of the video', onclick: whole }), el('button', { className: 'danger', textContent: 'Remove from video', onclick: remove })));
  }

  function whole() { const s = song(); if (!s) return; s.start = 0; s.out = Math.min(s.dur, s.in + total()); panel(); timeline(); }

  /* ---------- track ---------- */
  function paint(s, cv) {
    const w = cv.width = Math.max(1, Math.min(6000, cv.clientWidth)), h = cv.height = 34, g = cv.getContext('2d'), wave = waves.get(s.path); g.fillStyle = '#ffffffb0';
    if (wave === undefined) { waves.set(s.path, null); ipc.invoke('wave', s.path).then(p => { waves.set(s.path, p); timeline(); }).catch(() => {}); return; }
    for (let x = 0; wave && x < w; x++) { const at = x / w * (s.out - s.in), k = Math.min(1, s.fi ? at / s.fi : 1, s.fo ? (s.out - s.in - at) / s.fo : 1), v = Math.min(1, (wave[Math.floor((s.in + at) * 50)] || 0) * k * Math.min(1.6, s.vol / 100)) * h * .85; g.fillRect(x, (h - v) / 2, 1, Math.max(1, v)); }
  }
  function track(len) {
    const box = el('div', { id: 'songTrack' }), lanes = [], draws = [];
    for (const s of [...songs].sort((a, b) => a.start - b.start)) {
      let n = lanes.findIndex(e => e <= s.start + .01); if (n < 0) n = lanes.length; lanes[n] = end(s);
      const cv = el('canvas'), bar = el('div', { className: 'bar music', title: s.name }, cv, el('span', { className: 'name', textContent: `♪ ${s.name}` }), el('i', { className: 'edge l' }), el('i', { className: 'edge r' }));
      const place = () => Object.assign(bar.style, { left: s.start / len * 100 + '%', width: (s.out - s.in) / len * 100 + '%', top: n * 40 + 3 + 'px' }); place(); bar.classList.toggle('on', s.id === cur); bar.classList.toggle('off', silent(s, clips, songs));
      bar.onpointerdown = e => {
        const edge = e.target.classList.contains('edge') ? e.target.classList[1] : '', o = { ...s }, px = pxPerSecond(), marks = Snap.marks([s.start, end(s)]), stick = v => Snap.near(marks, v); let moved = false;
        if (cur !== s.id) { SponsorUI.deselect(); cur = s.id; $('#side').hidden = true; $('#songPanel').hidden = false; panel(); document.querySelectorAll('.bar.music').forEach(b => b.classList.toggle('on', b.title === s.name)); }
        if (e.button === 2) return;
        drag(e, dx => {
          if (!moved && Math.abs(dx) < 3) return; moved = true; const d = dx / px;
          if (!edge) { const a = stick(o.start + d), b = stick(o.start + d + o.out - o.in) - (o.out - o.in); s.start = Math.max(0, a !== o.start + d ? a : b); }
          else if (edge === 'l') { const at = Math.max(o.start - o.in, 0, Math.min(end(o) - .5, stick(o.start + d))); s.start = at; s.in = o.in + at - o.start; }
          else s.out = Math.max(s.in + .5, Math.min(s.dur, o.in + stick(end(o) + d) - o.start));
          place();
        }, () => { panel(); timeline(); });
      };
      draws.push(() => paint(s, cv)); box.append(bar);
    }
    box.style.height = Math.max(1, lanes.length) * 40 + 'px'; if (!songs.length) box.append(el('span', { className: 'empty', textContent: 'Music appears here' }));
    return { box, draw: () => draws.forEach(f => f()) };
  }

  /* ---------- preview ---------- */
  function tick(run) {
    for (const [id, p] of players) if (!songs.some(s => s.id === id)) { p.a.pause(); p.a.removeAttribute('src'); p.gain.disconnect(); players.delete(id); }
    for (const s of songs) {
      let p = players.get(s.id);
      if (!p) { p = { a: new Audio(url(s.path)), gain: ctx.createGain() }; p.gain.connect(master); p.ears = bothEars(ctx.createMediaElementSource(p.a), p.gain); players.set(s.id, p); if (!s.ear) ipc.invoke('ear', s.path).then(e => s.ear = e).catch(() => {}); }
      p.ears(s.ear === 'L' || s.ear === 'R' ? s.ear : null);
      const at = T - s.start, t = s.in + at, on = at >= 0 && t < s.out;
      p.gain.gain.value = on && !silent(s, clips, songs) ? s.vol / 100 * Math.max(0, Math.min(1, s.fi ? at / s.fi : 1, s.fo ? (s.out - t) / s.fo : 1)) : 0;
      if (on && p.a.readyState && Math.abs(p.a.currentTime - t) > (playing ? .15 : .05) && !p.a.seeking) p.a.currentTime = t;
      if (on) follow(p.a, t, {});
      if (run && on) { if (p.a.paused) p.a.play().catch(() => {}); } else if (!p.a.paused) p.a.pause();
    }
  }
  /** Replaces all songs (undo, project). */
  function load(list = []) { songs.splice(0, songs.length, ...list.map(s => ({ ...s }))); if (!song()) { if (cur) $('#side').hidden = false; drop(); } else panel(); }
  async function missing() { const gone = []; for (const s of songs) if (!await ipc.invoke('music', 'exists', s.path)) gone.push(s.name); return gone; }
  addEventListener('focus', () => { if (Panes.now() === 'music') reload(); });
  return { AUDIO, pane, reload, bring, track, tick, load, drop, remove, missing, cur: () => cur, song, select, whole };
})();
