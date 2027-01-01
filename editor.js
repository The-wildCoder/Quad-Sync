// Editing like in a video editor (cut, trim, delete), project files and the export format menu.
let picked = null; // { c, i }: the selected piece

/* ---------- projects: see projects.js ---------- */
const SETTINGS = ['format', 'mode', 'height', 'fps', 'codec', 'mbps'];
const plain = ({ el, v, a, gain, fx, pace, back, ears, wave, draw, strip, posed, gid, reseek, ...c }) => c;
/* ---------- menus and buttons ---------- */
// Opens a small menu under a button or at a point { x, y }. items: [text, action or list of items, shortcut, state] or null for a line.
// state: false = not possible now (grey), 'on' = switched on.
function popMenu(where, items) {
  Motion.leave(document.querySelector('.menu:not(.leaving)'));
  const open = [], home = where.home || document.body, usable = it => it && it[3] !== false && (!Array.isArray(it[1]) || it[1].some(usable));
  const close = () => { open.splice(0).forEach(m => Motion.leave(m)); removeEventListener('pointerdown', away, true); removeEventListener('keydown', keys, true); removeEventListener('blur', close); };
  const drop = level => open.splice(level).forEach(m => { m.owner?.setAttribute('aria-expanded', false); m.remove(); });
  function show(list, box, level, focus) {
    drop(level); const menu = document.createElement('div'); menu.className = 'menu'; menu.setAttribute('role', 'menu'); open.push(menu);
    for (const it of list) {
      if (!it) { menu.append(document.createElement('hr')); continue; }
      const b = document.createElement('button'), key = document.createElement('kbd'), more = Array.isArray(it[1]);
      b.append(Object.assign(document.createElement('span'), { textContent: it[0] })); key.textContent = more ? '▸' : it[2] || ''; if (key.textContent) b.append(key);
      b.setAttribute('role', it[3] === 'on' ? 'menuitemcheckbox' : 'menuitem'); if (it[3] === 'on') b.setAttribute('aria-checked', true); b.disabled = !usable(it);
      if (more) { b.setAttribute('aria-haspopup', 'menu'); const go = f => { if (open[level + 1]?.owner !== b) { show(it[1], b, level + 1, f); open[level + 1].owner = b; b.setAttribute('aria-expanded', true); } }; b.onclick = e => go(!e.detail); b.onpointerenter = () => go(false); b.enter = () => go(true); }
      else { b.onclick = () => { close(); held = false; record(); it[1](); }; // every action is a step of its own to undo
        b.onpointerenter = () => drop(level + 1); }
      menu.append(b);
    }
    home.append(menu);
    const r = box.getBoundingClientRect?.() || { left: box.x, right: box.x, top: box.y, bottom: box.y - 4 }, w = menu.offsetWidth, h = menu.offsetHeight, left = level ? r.right + w + 8 > innerWidth ? r.left - w : r.right : r.left;
    menu.style.left = Math.max(4, Math.min(left, innerWidth - w - 8)) + 'px'; menu.style.top = Math.max(4, Math.min(level ? r.top - 6 : r.bottom + 4, innerHeight - h - 8)) + 'px';
    if (!level || focus) menu.querySelector('button:not(:disabled)')?.focus({ focusVisible: !!focus });
  }
  const away = e => { if (!open.some(m => m.contains(e.target))) close(); };
  const keys = e => {
    const level = Math.max(0, open.findIndex(m => m.contains(document.activeElement))), list = [...open[level].querySelectorAll('button:not(:disabled)')], i = list.indexOf(document.activeElement), to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: -1 }[e.key];
    if (e.key === 'Escape' || e.key === 'ArrowLeft' && level) { if (level) { const b = open[level].owner; drop(level); b.focus(); } else close(); } else if (to !== undefined) list.at(to % list.length)?.focus(); else if (e.key === 'ArrowRight') document.activeElement.enter?.(); else if (!['Enter', ' ', 'Tab'].includes(e.key)) return;
    if (!['Enter', ' ', 'Tab'].includes(e.key)) e.preventDefault(); e.stopPropagation();
  };
  show(items, where, 0);
  addEventListener('pointerdown', away, true); addEventListener('keydown', keys, true); addEventListener('blur', close);
}
$('#projectMenu').onclick = () => popMenu($('#projectMenu'), [
  ['Start menu', showStart], ['New project', () => guard(newProject)],
  ['Open…', () => guard(openProject), 'Ctrl+O'], ['Rename…', renameProject], ['Save as…', () => guard(saveProject), 'Ctrl+S'], null, ['Match clips…', () => Finder.open()], null,
  [$('#presets').textContent, () => $('#presets').click()]
]);

const TYPES = { mp4: 'MP4 (plays everywhere)', mov: 'MOV', mkv: 'MKV', webm: 'WebM', gif: 'GIF (no sound)', mp3: 'MP3 (sound only)', reel: 'Instagram Reel' };
for (const [k, n] of Object.entries(TYPES)) $('#fileType').add(new Option(n, k));
// A Reel is an MP4 the way Instagram wants it; its app then takes over (window.exported).
const REEL = { height: 1080, fps: 30, codec: 'h264', mbps: 15 }, reelNow = () => $('#fileType').value === 'reel';
const outTypeNow = () => TYPES[$('#fileType').value] && !reelNow() ? $('#fileType').value : 'mp4';
const EXPORT = ['fileType', 'height', 'fps', 'codec', 'mbps'];
try { const last = JSON.parse(localStorage.getItem('export')) || {}; for (const k of EXPORT) if (last[k]) $('#' + k).value = last[k]; } catch {}
if (!$('#fileType').value) $('#fileType').value = 'mp4';
function exportFields() {
  const q = [...$('#quality').options].find(o => o.value === $('#mbps').value);
  $('#quality').value = q ? q.value : '';
  const reel = reelNow(); for (const id of ['height', 'fps', 'quality']) $('#' + id).closest('label').hidden = reel; $('#exportDialog details').hidden = reel;
  $('#cleanNote').hidden = !clips.some(c => c.clean?.on && uncleaned(c, scenes()).length);
  $('#muteNote').hidden = $('#fileType').value === 'gif' || !clips.some(c => c.audio) || audible(clips, songs);
  $('#reelNote').hidden = !reel; $('#reelWide').hidden = !reel || tall(); $('#export').textContent = reel ? 'Export for Instagram' : 'Export';
}
// The name stays as typed until the project gets another one. Signs that no system takes in a file name are left out.
let named = '';
const cleanName = s => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/^[\s.]+|[\s.]+$/g, '').slice(0, 100), fileNameNow = () => cleanName($('#fileName').value).replace(/\.(mp4|mov|mkv|webm|gif|mp3)$/i, '') || 'fpv-edit';
function openExport() {
  if (busy) return;
  if (!clips.length) return say('Add videos first.');
  exportFields(); const own = cleanName(projectName()); if (named !== own) $('#fileName').value = named = own; $('#exportDialog').showModal(); if (!window.webVersion) $('#fileName').select();
}
$('#exportOpen').onclick = openExport;
$('#unmute').onclick = () => {
  const own = clips.filter(c => c.audio), list = own.some(c => c.role !== 'DVR') ? own.filter(c => c.role !== 'DVR') : own.slice(0, 1);
  for (const c of [...clips, ...songs]) c.solo = false; for (const c of list) { c.mute = c.autoMute = false; if (!(c.vol > 0)) c.vol = 100; } cards(); timeline(); exportFields();
};
$('#exportDialog').onclick = e => { if (e.target.dataset.close !== undefined || e.target === $('#exportDialog')) $('#exportDialog').close(); };
$('#fileName').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#export').click(); } };
$('#exportDialog').onchange = e => {
  if (e.target.id === 'fileName') return;
  if (e.target.id === 'quality') { if (e.target.value) $('#mbps').value = e.target.value; else $('#exportDialog details').open = true; } else exportFields();
  localStorage.setItem('export', JSON.stringify(Object.fromEntries(EXPORT.map(k => [k, $('#' + k).value]))));
};
// The full version number, so it is plain to see whether an update has arrived.
const VERSION = require('../package.json').version;
document.querySelectorAll('[data-version]').forEach(e => e.textContent = `v${VERSION}`);
{
  const last = localStorage.getItem('version'); localStorage.setItem('version', VERSION);
  if (last && last !== VERSION) setTimeout(() => say(`Updated to version ${VERSION}.`), 1200);
}
// The start screen tells whether this is the newest version.
ipc.on('update-state', (_, text, newest) => { const s = $('#updateState'); s.textContent = text; s.classList.toggle('newest', !!newest); });
if (window.Android) $('#github').remove(); // its window cannot open other pages
// A newer version was found (main.js, or the Android app). Asked only when nothing else is going on.
let updateStep = null, updateAsked = null;
ipc.on('update-progress', (_, p) => updateStep?.(p));
ipc.on('update-ready', async (_, version) => {
  // After "Later" the button next to the version number is still there.
  document.querySelectorAll('button.update').forEach(b => { b.textContent = `Update to ${version}`; b.hidden = false; b.onclick = () => { if (!busy) askUpdate(version); }; });
  while (busy || playing || document.querySelector('dialog[open]:not(#start)')) await new Promise(r => setTimeout(r, 2000));
  askUpdate(version);
});
function askUpdate(version) {
  if (updateAsked?.open) return;
  const d = updateAsked = document.createElement('dialog'), mb = b => (b / 1e6).toFixed(0); let running = false, stopped = false;
  d.className = 'bigwork';
  d.innerHTML = '<h2>Update available</h2><div class="pill" role="progressbar" aria-valuemin="0" aria-valuemax="100" hidden><i></i><b>0%</b></div><p role="status"></p><div class="buttons"><button>Later</button><button class="primary">Update now</button></div>';
  const [later, now] = d.querySelectorAll('button'), title = d.querySelector('h2'), pill = d.querySelector('.pill'), note = d.querySelector('p');
  note.textContent = `You have version ${VERSION}. Version ${version} is ready.`;
  const bar = share => { const n = Math.floor(share * 100); d.style.setProperty('--p', share); pill.setAttribute('aria-valuenow', n); pill.querySelector('b').textContent = `${n}%`; };
  updateStep = p => {
    if (p.installing) { bar(1); title.textContent = 'Installing the update'; note.textContent = 'Quad Sync closes now and opens again by itself.'; later.hidden = true; return; }
    bar(p.share); note.textContent = `${mb(p.done)} of ${mb(p.total)} MB`;
  };
  later.onclick = () => { if (!running) return d.close(); stopped = true; ipc.invoke('update-cancel'); };
  d.oncancel = e => { if (running) e.preventDefault(); };
  now.onclick = async () => {
    running = busy = true; stopped = false; now.hidden = true; later.textContent = 'Cancel'; pill.hidden = false; bar(0);
    title.textContent = 'Downloading the update'; note.textContent = 'Connecting…';
    try {
      await saveNow();
      if (await ipc.invoke('update-install') !== 'browser') return; // the app closes in a moment
      pill.hidden = true; title.textContent = 'Download opened in your browser'; note.textContent = 'When it is finished, open the file to install the update.'; later.textContent = 'Close';
    } catch {
      pill.hidden = true; now.hidden = false; later.textContent = 'Later'; title.textContent = 'Update available';
      note.textContent = stopped ? `You have version ${VERSION}. Version ${version} is ready.` : 'The update could not be loaded.'; now.textContent = stopped ? 'Update now' : 'Try again';
    }
    running = busy = false;
  };
  d.onclose = () => { updateStep = null; Motion.leave(d); }; document.body.append(d); d.showModal();
}
window.exported = (file, reel) => {
  if (window.webVersion) return WebExport.offer(reel); // phones save or share through a button
  const d = document.createElement('dialog');
  d.innerHTML = '<h2>Your video is ready</h2><p></p><div class="buttons"><button>Close</button><button class="primary">Show in folder</button></div>';
  d.querySelector('p').textContent = file;
  const [close, show] = d.querySelectorAll('button');
  close.onclick = () => d.close(); show.onclick = () => { ipc.invoke('show-file', file); d.close(); };
  if (reel) {
    d.querySelector('p').after(Object.assign(document.createElement('p'), { className: 'hint', textContent: 'Instagram opens in your browser. Press "Create" there and drag the video in from the folder. It becomes a Reel.' }));
    show.classList.remove('primary');
    d.querySelector('.buttons').append(Object.assign(document.createElement('button'), { className: 'primary', textContent: 'Upload as Instagram Reel', onclick: () => { ipc.invoke('show-file', file); ipc.invoke('instagram'); } }));
  }
  d.onclose = () => Motion.leave(d); document.body.append(d); d.showModal();
};
{
  const add = (text, title, fn, where) => { const b = document.createElement('button'); b.textContent = text; b.title = title; b.onclick = fn; where(b); };
  add('Redo', 'Ctrl+Y', () => redo(), b => $('#undoBox').append(b));
  add('Undo', 'Ctrl+Z', () => undo(), b => $('#undoBox').prepend(b));
}

/* ---------- undo / redo ---------- */
const history = [], future = [];
let held = false;
const snapshot = () => ({
  refs: [...clips],
  json: JSON.stringify({ even, sections, markers, magnet, songs, clips: clips.map(plain), sponsors: [...SponsorUI.items], settings: SETTINGS.map(k => $('#' + k).value) })
});
// Every finished change becomes one step.
function record() {
  if (busy || held) return;
  const s = snapshot();
  if (history.at(-1)?.json === s.json) return;
  history.push(s); future.length = 0;
  if (history.length > 100) history.shift();
  window.changed?.();
}
function forgetHistory() { history.length = future.length = 0; }
function restore(s) {
  const data = JSON.parse(s.json);
  playing = false; picked = null;
  for (const c of clips) if (!s.refs.includes(c)) { c.v.pause(); c.a.pause(); c.el.remove(); }
  const gone = s.refs.filter(c => !clips.includes(c));
  clips.splice(0, clips.length, ...s.refs);
  s.refs.forEach((c, i) => { for (const k of ['segs', 'keys', 'tf', 'lane', 'env', 'solo', 'comp', 'den', 'graded', 'autoMute', 'layCrop']) delete c[k]; Object.assign(c, data.clips[i]); c.reseek = true; });
  gone.forEach(mount);
  even = data.even; sections = data.sections || null; markers = data.markers; magnet = data.magnet; Music.load(data.songs); joint = scenePick = null;
  SETTINGS.forEach((k, i) => $('#' + k).value = data.settings[i]);
  $('#stage').classList.toggle('tall', tall());
  SponsorUI.deselect(); SponsorUI.items.splice(0, SponsorUI.items.length, ...data.sponsors);
  if (!clips.includes(sel)) sel = clips[0] || null;
  clips.forEach(applyGrade); cards(); timeline(); window.syncLayoutLabel?.();
}
function undo() { record(); if (busy || history.length < 2) return say('Nothing to undo.'); future.push(history.pop()); restore(history.at(-1)); window.changed?.(); say('Undone.'); }
function redo() { if (busy || !future.length) return say('Nothing to redo.'); const s = future.pop(); history.push(s); restore(s); window.changed?.(); say('Redone.'); }
addEventListener('pointerdown', () => held = true, true);
addEventListener('pointerup', () => held = false, true);
/* A double click or double tap on a slider or its name brings back the usual value. */
{
  const USUAL = { lens: 0, ...COLOR, ...PICTURE, ...SOUND, fi: 0, fo: 0, nudge: 0, shift: 0, in: 0, scale: 100, opacity: 100, x: 0, y: 0, rot: 0, 'text.stroke': 0, 'in.dur': .5, 'out.dur': .5, 'in.delay': 0, 'out.delay': 0, 'sticks.angle': Sticks.PLAIN.angle, 'sticks.travel': Sticks.PLAIN.travel, 'sticks.trail': Sticks.PLAIN.trail, 'sticks.tail': Sticks.PLAIN.tail };
  /** The usual value of a slider, or undefined for one that has none, such as the playhead or the place found by the sync. */
  const usual = i => {
    const d = i.dataset, logo = !!i.closest('#spPanel');
    if (d.usual !== undefined) return +d.usual; if (d.v !== undefined || d.pr) return 50; // volume 100 %, normal speed
    if (d.m) return USUAL[d.m]; if (d.k === 'out') return +i.max;
    return logo && ['x', 'y'].includes(d.k) ? undefined : USUAL[d.k];
  };
  const sliderOf = e => {
    if (e.target.matches('input[type=range]')) return e.target; if (e.target.closest('input,select,textarea,button,summary,.i')) return null;
    const label = e.target.closest('label'); return label && (label.querySelector('input[type=range]') || label.closest('.nv,[data-p],.volume')?.querySelector('input[type=range]'));
  };
  let last = null, from = null;
  addEventListener('pointerdown', e => { from = e.button ? null : [e.clientX, e.clientY]; }, true);
  addEventListener('pointerup', e => {
    const i = from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 5 && e.target.closest ? sliderOf(e) : null, now = performance.now(), twice = i && last?.i === i && now - last.at < 400;
    last = i && !twice ? { i, at: now } : null; if (!twice || i.disabled || usual(i) === undefined) return;
    setTimeout(() => { i.value = usual(i); for (const type of ['input', 'change']) i.dispatchEvent(new Event(type, { bubbles: true })); if (document.activeElement === i) i.blur(); });
  }, true);
  addEventListener('pointerover', e => { if (e.target.matches?.('input[type=range]') && !e.target.title && usual(e.target) !== undefined) e.target.title = 'Double-click: usual value'; }, true);
}
setInterval(record, 400);
record();

/* ---------- keyboard shortcuts, as in common video editors ---------- */
function seekTo(t) { playing = false; T = Math.max(0, Math.min(total(), t)); }
const SHORTCUTS = [['Space', 'Play or pause'], ['F', 'Full screen'], ['← →', 'One frame back or forward'], ['Shift + ← →', 'One second back or forward'], ['Home / End', 'Go to start or end'],
  ['M', 'Split at the playhead'], ['I / O', 'Cut away what is before or after the playhead'], ['Del', 'Delete the selected scene'], ['Shift + Del', 'Delete it, but leave or close the gap the other way round'], ['V / B / Y / U', 'Tools: select, razor, slip, slide'], ['Shift + M', 'Set a marker or change its note'], ['Ctrl + ← →', 'Previous or next marker'], ['Alt + drag', 'Other moment in the same place (slip)'], ['N', 'Set or remove a keyframe'], ['Wheel', 'Magnify the preview; the video stays the same'], ['Ctrl + wheel', 'Zoom the timeline, or the video under the pointer in the preview'], ['Ctrl+Z / Ctrl+Y', 'Undo or redo'],
  ['Ctrl+I', 'Add videos'], ['Ctrl+S / Ctrl+O', 'Save or open a project'], ['Ctrl+E', 'Export']];
addEventListener('keydown', e => {
  if (e.defaultPrevented || document.querySelector('dialog[open]')) return;
  if (/^(SELECT|TEXTAREA)$/.test(e.target.tagName) || (e.target.tagName === 'INPUT' && !['range', 'checkbox', 'radio'].includes(e.target.type))) return;
  const key = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, step = e.shiftKey ? 1 : 1 / (sel?.fps || 30);
  const run = ctrl ? {
    z: e.shiftKey ? redo : undo, y: redo, arrowleft: () => Marker.jump(-1), arrowright: () => Marker.jump(1), k: cutAtPlayhead, s: () => guard(saveProject), o: () => guard(openProject),
    i: () => $('#add').click(), e: openExport
  }[key] : {
    ' ': () => $('#play').click(), k: () => $('#play').click(), l: () => playing || $('#play').click(), j: () => seekTo(T - 5),
    arrowleft: () => seekTo(T - step), arrowright: () => seekTo(T + step), home: () => seekTo(0), end: () => seekTo(total()),
    v: () => useTool('select'), b: () => useTool('razor'), y: () => useTool('slip'), u: () => useTool('slide'),
    m: e.shiftKey ? Marker.add : cutAtPlayhead, s: cutAtPlayhead, n: () => Move.toggle(), f: large, i: () => setEdge(0), o: () => setEdge(1), delete: () => deletePiece(e.shiftKey), backspace: () => deletePiece(e.shiftKey)
  }[key];
  if (!run || (e.target.type === 'range' && key.startsWith('arrow'))) return;
  e.preventDefault();
  run();
});
