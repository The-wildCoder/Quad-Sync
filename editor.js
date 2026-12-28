// Editing like in a video editor (cut, trim, delete), project files and the export format menu.
let picked = null; // { c, i }: the selected piece

/* ---------- projects: see projects.js ---------- */
const SETTINGS = ['format', 'mode', 'height', 'fps', 'codec', 'mbps'];
const plain = ({ el, v, a, gain, ears, wave, draw, strip, posed, gid, reseek, ...c }) => c;
/* ---------- menus and buttons ---------- */
// Opens a small menu under a button. items: [text, action, shortcut] or null for a line.
function popMenu(button, items) {
  Motion.leave(document.querySelector('.menu:not(.leaving)'));
  const menu = document.createElement('div'); menu.className = 'menu'; menu.setAttribute('role', 'menu');
  for (const it of items) {
    if (!it) { menu.append(document.createElement('hr')); continue; }
    const b = document.createElement('button'), key = document.createElement('kbd');
    b.append(Object.assign(document.createElement('span'), { textContent: it[0] })); key.textContent = it[2] || ''; if (it[2]) b.append(key);
    b.setAttribute('role', 'menuitem'); b.onclick = () => { close(); it[1](); };
    menu.append(b);
  }
  document.body.append(menu);
  const r = button.getBoundingClientRect();
  menu.style.left = Math.max(4, Math.min(r.left, innerWidth - menu.offsetWidth - 8)) + 'px'; menu.style.top = r.bottom + 4 + 'px';
  const away = e => { if (e.type === 'keydown' ? e.key === 'Escape' : !menu.contains(e.target)) close(); };
  const close = () => { Motion.leave(menu); removeEventListener('pointerdown', away, true); removeEventListener('keydown', away, true); };
  addEventListener('pointerdown', away, true); addEventListener('keydown', away, true);
  menu.querySelector('button').focus({ focusVisible: false });
}
$('#projectMenu').onclick = () => popMenu($('#projectMenu'), [
  ['Start menu', showStart], ['New project', () => guard(newProject)],
  ['Open…', () => guard(openProject), 'Ctrl+O'], ['Rename…', renameProject], ['Save as…', () => guard(saveProject), 'Ctrl+S'], null, ['Match clips…', () => Finder.open()], null,
  [$('#presets').textContent, () => $('#presets').click()]
]);

const TYPES = { mp4: 'MP4 (plays everywhere)', mov: 'MOV', mkv: 'MKV', webm: 'WebM', gif: 'GIF (no sound)', mp3: 'MP3 (sound only)' };
for (const [k, n] of Object.entries(TYPES)) $('#fileType').add(new Option(n, k));
const outTypeNow = () => TYPES[$('#fileType').value] ? $('#fileType').value : 'mp4';
const EXPORT = ['fileType', 'height', 'fps', 'codec', 'mbps'];
try { const last = JSON.parse(localStorage.getItem('export')) || {}; for (const k of EXPORT) if (last[k]) $('#' + k).value = last[k]; } catch {}
if (!$('#fileType').value) $('#fileType').value = 'mp4';
function exportFields() {
  const q = [...$('#quality').options].find(o => o.value === $('#mbps').value);
  $('#quality').value = q ? q.value : '';
}
function openExport() {
  if (busy) return;
  if (!clips.length) return say('Add videos first.');
  exportFields(); $('#exportDialog').showModal();
}
$('#exportOpen').onclick = openExport;
$('#exportDialog').onclick = e => { if (e.target.dataset.close !== undefined || e.target === $('#exportDialog')) $('#exportDialog').close(); };
$('#exportDialog').onchange = e => {
  if (e.target.id === 'quality') { if (e.target.value) $('#mbps').value = e.target.value; else $('#exportDialog details').open = true; } else exportFields();
  localStorage.setItem('export', JSON.stringify(Object.fromEntries(EXPORT.map(k => [k, $('#' + k).value]))));
};
// A newer version was found (main.js, or the Android app). Asked only when nothing else is going on.
ipc.on('update-ready', async (_, version) => {
  while (busy || playing || document.querySelector('dialog[open]:not(#start)')) await new Promise(r => setTimeout(r, 2000));
  const d = document.createElement('dialog');
  d.innerHTML = '<h2>Update available</h2><p></p><div class="buttons"><button>Later</button><button class="primary">Update now</button></div>';
  d.querySelector('p').textContent = `Quad Sync ${version} is ready.`;
  const [later, now] = d.querySelectorAll('button');
  later.onclick = () => d.close();
  now.onclick = () => guard(async () => { d.close(); await saveNow(); say('Getting the update…'); await ipc.invoke('update-install'); });
  d.onclose = () => Motion.leave(d); document.body.append(d); d.showModal();
});
window.exported = file => {
  if (window.webVersion) return WebExport.offer(); // phones save or share through a button
  const d = document.createElement('dialog');
  d.innerHTML = '<h2>Your video is ready</h2><p></p><div class="buttons"><button>Close</button><button class="primary">Show in folder</button></div>';
  d.querySelector('p').textContent = file;
  const [close, show] = d.querySelectorAll('button');
  close.onclick = () => d.close(); show.onclick = () => { ipc.invoke('show-file', file); d.close(); };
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
  json: JSON.stringify({ even, sections, songs, clips: clips.map(plain), sponsors: [...SponsorUI.items], settings: SETTINGS.map(k => $('#' + k).value) })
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
  s.refs.forEach((c, i) => { for (const k of ['segs', 'keys', 'tf', 'lane']) delete c[k]; Object.assign(c, data.clips[i]); c.reseek = true; });
  gone.forEach(mount);
  even = data.even; sections = data.sections || null; Music.load(data.songs); joint = scenePick = null;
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
setInterval(record, 400);
record();

/* ---------- keyboard shortcuts, as in common video editors ---------- */
function seekTo(t) { playing = false; T = Math.max(0, Math.min(total(), t)); }
const SHORTCUTS = [['Space', 'Play or pause'], ['← →', 'One frame back or forward'], ['Shift + ← →', 'One second back or forward'], ['Home / End', 'Go to start or end'],
  ['M', 'Split at the playhead'], ['I / O', 'Cut away what is before or after the playhead'], ['Del', 'Delete the selected scene'], ['N', 'Set or remove a keyframe'], ['Ctrl + wheel', 'Zoom the timeline'], ['Ctrl+Z / Ctrl+Y', 'Undo or redo'],
  ['Ctrl+I', 'Add videos'], ['Ctrl+S / Ctrl+O', 'Save or open a project'], ['Ctrl+E', 'Export']];
addEventListener('keydown', e => {
  if (e.defaultPrevented || document.querySelector('dialog[open]')) return;
  if (/^(SELECT|TEXTAREA)$/.test(e.target.tagName) || (e.target.tagName === 'INPUT' && !['range', 'checkbox', 'radio'].includes(e.target.type))) return;
  const key = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, step = e.shiftKey ? 1 : 1 / (sel?.fps || 30);
  const run = ctrl ? {
    z: e.shiftKey ? redo : undo, y: redo, k: cutAtPlayhead, s: () => guard(saveProject), o: () => guard(openProject),
    i: () => $('#add').click(), e: openExport
  }[key] : {
    ' ': () => $('#play').click(), k: () => $('#play').click(), l: () => playing || $('#play').click(), j: () => seekTo(T - 5),
    arrowleft: () => seekTo(T - step), arrowright: () => seekTo(T + step), home: () => seekTo(0), end: () => seekTo(total()),
    m: cutAtPlayhead, s: cutAtPlayhead, n: () => Move.toggle(), i: () => setEdge(0), o: () => setEdge(1), delete: deletePiece, backspace: deletePiece
  }[key];
  if (!run || (e.target.type === 'range' && key.startsWith('arrow'))) return;
  e.preventDefault();
  run();
});
