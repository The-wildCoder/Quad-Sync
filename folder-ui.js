// "Clean a DVR folder" in the start menu: choose a folder, a model and the videos, then everything is cleaned one after the other.
const FolderClean = (() => {
  if (window.webVersion) return { open() {} }; // browsers cannot write into a folder
  const el = (t, o = {}, ...k) => { const e = Object.assign(document.createElement(t), o); e.append(...k.filter(Boolean)); return e; }, fail = e => e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const { MODELS, label } = CleanUI, time = s => s < 60 ? `${Math.max(5, Math.ceil(s / 5) * 5)} s` : s < 3570 ? `${Math.max(1, Math.round(s / 60))} min` : `${(s / 3600).toFixed(1)} h`, length = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  let d = null, dir = '', place = '', looking = false, files = [], model = localStorage.getItem('folderModel') || 'lux', job = null, count = 0, asking = 0;
  const chosen = () => files.filter(f => f.on && f.dur);
  async function open() { const got = await ipc.invoke('folder-pick'); if (got) await show(got); }
  async function show(got) {
    dir = got; place = await ipc.invoke('folder-place', dir); job = null; files = []; shown();
    if (!d) { d = el('dialog', { id: 'folder', ariaLabel: 'Clean a DVR folder', oncancel: e => { e.preventDefault(); close(); } }); document.body.append(d); }
    draw(); if (!d.open) d.showModal();
    try { files = (await ipc.invoke('folder-videos', dir)).map(f => ({ ...f, on: true, state: '', share: 0 })); } catch (e) { return draw(fail(e)); }
    draw(); await look();
  }
  /** Length of every video, which ones have a clean copy already, and which ones are nothing but noise. */
  async function look() {
    const mine = files; let ready = 0; looking = !!mine.length; await marks(); draw();
    const open = [...mine]; await Promise.all([0, 1, 2, 3].map(async () => { for (let f; mine === files && (f = open.shift());) {
      if (f.dur === undefined) try { const m = await ipc.invoke('probe', f.path); f.fps = m.fps || 30; f.w = m.w; f.h = m.h; f.real = await ipc.invoke('folder-recorded', f.path, m.dur); f.dur = m.dur; if (f.real === null) { f.on = false; f.state ||= 'noise'; } } catch { f.dur = 0; f.on = false; f.state = 'bad'; }
      if (mine !== files) return; row(f); d.querySelector('.time').textContent = `Checking the videos: ${++ready} of ${mine.length}`;
    } })); if (mine === files) { looking = false; draw(); estimate(); }
  }
  async function marks() { const there = await ipc.invoke('folder-there', dir, files.map(({ name, twin }) => ({ name, twin })), model); files.forEach((f, i) => { if (f.state === 'bad') return; f.state = there[i] ? 'there' : f.real === null ? 'noise' : ''; f.on = !f.state; f.share = 0; }); }
  /** Measured once per model with a few pictures (cleanup-main.js), then known at once for every length. */
  async function estimate() {
    const mine = ++asking, list = chosen(), note = d.querySelector('.time'); if (looking) return; if (!list.length || job) { note.textContent = ''; return; }
    note.textContent = 'Estimated time: measuring…'; let sum = 0;
    try { for (const f of list) { if (mine !== asking) return; sum += f.need = await ipc.invoke('cleanup-time', guess(), f.path, 0, f.dur, model, { fps: f.fps, w: f.w, h: f.h }); } if (mine === asking && !job) note.textContent = `Estimated time: about ${time(sum)}`; } catch { if (mine === asking) note.textContent = ''; }
  }
  let guessing = ''; const guess = () => guessing = `folder-time-${++count}`, quiet = () => { asking++; if (guessing) ipc.invoke('cleanup-cancel', guessing); guessing = ''; };
  const STATE = { there: 'Clean copy exists', bad: 'Cannot be read', noise: 'Only noise', wait: 'Waiting', done: 'Clean ✓' };
  function row(f) {
    if (!f.el) { f.box = el('input', { type: 'checkbox', onchange: () => { f.on = f.box.checked; foot(); quiet(); estimate(); } }); f.note = el('small'); f.el = el('label', {}, f.box, el('span', { textContent: f.name, title: f.path }), f.note); }
    f.box.checked = f.on; f.box.disabled = !!job || f.state === 'bad'; f.el.style.setProperty('--p', f.share); f.el.dataset.state = f.state;
    f.note.textContent = f.error || (f.state === 'work' ? `${Math.floor(f.share * 100)}%` : STATE[f.state] || (f.dur ? length(f.dur) : ''));
  }
  function foot() { const n = chosen().length, b = d.querySelector('.primary'); if (b) { b.disabled = !n || looking; b.hidden = !n && files.some(f => f.state === 'done'); b.textContent = n === 1 ? 'Clean 1 video' : `Clean ${n} videos`; } }
  function draw(error) {
    const busy_ = !!job, over = !busy_ && files.some(f => f.state === 'done');
    d.replaceChildren(el('div', { className: 'rest' }, el('h2', { textContent: 'Clean a DVR folder' }), el('p', { className: 'hint', title: place, textContent: `The clean copies go into the folder "${place.split(/[\\/]/).pop()}" beside it. Your original files stay as they are.` }),
      el('div', { className: 'where' }, el('span', { textContent: dir, title: dir }), el('button', { textContent: 'Other folder', disabled: busy_, onclick: () => open() })),
      el('div', { className: 'models', role: 'group', ariaLabel: 'Model selection' }, ...Object.keys(MODELS).map(m => el('button', { ariaPressed: String(m === model), disabled: busy_, onclick: async () => { model = m; localStorage.setItem('folderModel', m); shown(); quiet(); await marks(); draw(); estimate(); } }, ...label(m)))),
      el('div', { className: 'files' }, ...(files.length ? files.map(f => (row(f), f.el)) : [el('p', { className: 'hint', textContent: error || 'No videos in this folder.' })])),
      picture && el('img', { src: picture, alt: 'Before / after', onclick: () => ipc.invoke('folder-show', dir) })), el('div', { className: 'pill', hidden: !busy_ }, el('i'), el('b', { textContent: '0%' })), el('p', { className: 'time', role: 'status' }),
      el('div', { className: 'buttons' }, over && el('button', { textContent: 'Show in folder', onclick: () => ipc.invoke('folder-show', dir) }), el('button', { textContent: busy_ ? 'Cancel' : 'Close', onclick: () => busy_ ? stop() : close() }), !busy_ && el('button', { className: 'primary', onclick: run })));
    foot();
  }
  /** One picture with three random places before and after, saved with the clean copies. */
  let picture = ''; const shown = blob => { if (picture) URL.revokeObjectURL(picture); picture = blob ? URL.createObjectURL(blob) : ''; };
  async function compare() {
    const rows = await ipc.invoke('folder-compare', dir, files.filter(f => f.state === 'done').map(({ name, path, twin, dur, fps, real, from, to }) => ({ name, path, twin, dur, fps, real, from, to })), model); if (!rows.length) return;
    const H = 480, HEAD = 56, GAP = 8, bits = b => createImageBitmap(new Blob([b])), pairs = await Promise.all(rows.map(async r => ({ ...r, a: await bits(r.before), b: await bits(r.after) }))), width = p => Math.round(p.b.width * H / p.b.height), W = Math.max(...pairs.map(width));
    const c = el('canvas', { width: W * 2 + GAP, height: HEAD + pairs.length * (H + GAP) - GAP }), g = c.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, c.width, c.height); g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '600 28px system-ui';
    g.fillText(tr('Before'), W / 2, HEAD / 2); g.fillText(`${tr('After')} (${MODELS[model]})`, W * 1.5 + GAP, HEAD / 2); g.textAlign = 'left'; g.font = '18px system-ui';
    pairs.forEach((p, k) => { const y = HEAD + k * (H + GAP), w = width(p), text = `${p.name}  ${length(p.at)}`; g.drawImage(p.a, (W - w) / 2, y, w, H); g.drawImage(p.b, W + GAP + (W - w) / 2, y, w, H); g.fillStyle = '#000a'; g.fillRect(0, y + H - 30, g.measureText(text).width + 20, 30); g.fillStyle = '#fff'; g.fillText(text, 10, y + H - 15); });
    const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .92)); await ipc.invoke('folder-picture', dir, `Before and after (${MODELS[model]}).jpg`, new Uint8Array(await blob.arrayBuffer())); shown(blob);
  }
  function stop() { if (!job) return; job.off = true; ipc.invoke('cleanup-cancel', job.id); }
  function close() { if (job) return; quiet(); Motion.leave(d); d.close(); d = null; files = []; shown(); }
  async function run() {
    const list = chosen(); if (!list.length || busy) return; quiet(); busy = true; job = { off: false, id: '', left: Edit.remaining() };
    const all = list.reduce((a, f) => a + f.dur, 0); let ready = 0, good = 0; for (const f of list) { f.state = 'wait'; f.error = ''; f.share = 0; } draw();
    const wait = waitPill(t => { d.querySelector('.pill').classList.add('waits'); d.querySelector('.time').textContent = t; }); stage = wait.stage;
    const step = f => { row(f); if (!(ready + f.share > 0)) return; wait.end(); d.querySelector('.pill').classList.remove('waits'); const p = (ready + f.dur * f.share) / all, s = p ? job.left(p, performance.now()) : null; d.style.setProperty('--p', p); d.querySelector('.pill b').textContent = `${Math.floor(p * 100)}%`; d.querySelector('.time').textContent = s === null ? 'Getting ready…' : `About ${time(s)} left`; };
    ipc.invoke('folder-awake', true);
    try {
      for (const f of list) {
        if (job.off) break; f.state = 'work'; job.id = `folder-${++count}`; now = f; report = v => { f.share = v * .98; step(f); }; step(f); f.el.scrollIntoView({ block: 'nearest' });
        try { const [a, b] = await ipc.invoke('folder-signal', f.path, f.dur); if (job.off) throw new Error('Cancelled.');
          const made = await ipc.invoke('cleanup', job.id, f.path, a, b, model); if (job.off) throw new Error('Cancelled.'); await ipc.invoke('folder-save', dir, { name: f.name, twin: f.twin }, model, made); f.from = made.from; f.to = made.to; f.state = 'done'; f.on = false; f.share = 1; good++; }
        catch (e) { f.share = 0; f.state = ''; if (!/Cancelled\./.test(e.message)) { f.error = fail(e); f.state = 'error'; } } // one bad video does not stop the others
        ready += f.dur; row(f);
      }
    } finally { wait.end(); stage = null; d.querySelector('.pill').classList.remove('waits'); ipc.invoke('folder-awake', false); for (const f of list) if (f.state === 'wait') f.state = ''; if (good) await compare().catch(console.warn); busy = false; job = report = null; draw(); }
    d.querySelector('.time').textContent = good === list.length ? 'Your videos are clean!' : `${good} of ${list.length} videos are clean.`; if (good) new Audio('done.ogg').play().catch(() => {});
  }
  let now = null, report = null, stage = null; ipc.on('cleanup-stage', (_, id, s) => { if (job?.id === id) stage?.(s); }); ipc.on('cleanup-progress', (_, id, v) => { if (job?.id === id) report?.(v); });
  $('#startFolder').hidden = false; $('#startFolder').onclick = () => open();
  return { open, show };
})();
