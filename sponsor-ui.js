// Sponsor overlays in the editor: library, preview editing, properties panel, timeline track, export frames.
// Uses the page's globals (clips, T, playing, total, tall, drag, timeline, say). All names are set as text, never HTML.
window.SponsorUI = (() => {
const S = Sponsor, fs = require('fs'), os = require('os'), nodePath = require('path'), zlib = require('zlib');
const items = [], images = new Map(), boxes = new Map(), open = { Text: true, Sticks: true, General: true, 'Size & position': false, Appearance: true, 'Animation in': false, 'Animation out': false, Timing: true };
const view = { safe: false, grid: false, snap: true, inside: true, step: 5 };
// Logos and images are two libraries that work alike. L: the one that is open.
const library = o => ({ lib: { folders: [], items: [] }, folder: '*', picked: null, ...o });
const LOGOS = library({ channel: 'sponsors', choose: 'open-logos', where: 'open-logo-folder', title: 'Logos', one: 'Logo', all: 'All logos', add: 'Add logos', open: 'Open logo folder', hint: 'PNG or SVG with a transparent background looks best.',
  none: 'No logos in this folder.', empty: 'Import a logo, or drop PNG, SVG or WebP files onto the window.', tip: 'Files you put into sponsor-logos appear here', loose: 'Logos move to Unsorted' });
const IMAGES = library({ channel: 'images', choose: 'open-images', where: 'open-image-folder', title: 'Images', one: 'Image', all: 'All images', add: 'Add images', open: 'Open image folder', hint: 'Photos and pictures to lay over your video: PNG, JPG, WebP or SVG.',
  none: 'No images in this folder.', empty: 'Import an image, or drop JPG files onto the window.', tip: 'Files you put into this folder appear here', loose: 'Images move to Unsorted' });
let L = LOGOS, cur = null, stopAt = null, guides = {}, format = null, cancelled = false;

const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const btn = (text, onclick, props = {}) => h('button', { type: 'button', textContent: text, onclick, ...props });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const item = () => items.find(i => i.id === cur);
const length = () => total() || Math.max(10, ...items.map(i => i.end));
const stage = $('#stage'), canvas = h('canvas', { id: 'spCanvas' }), guideBox = h('div', { id: 'spGuides' });
stage.append(canvas, guideBox);
const exportSize = () => { const s = +$('#height').value, long = s * 16 / 9; return tall() ? [s, long] : [long, s]; };
const free = it => S.freeSpot(it, items.filter(o => o !== it), ...exportSize(), length());

/* ---------- texts ---------- */
// A text is drawn into a picture and then behaves like a logo: moving, turning, animations, timeline and export are the same.
const FONTS = ['Segoe UI', 'Arial Black', 'Impact', 'Bahnschrift', 'Georgia', 'Comic Sans MS', 'Consolas', 'Segoe Script'];
const PLAIN = { value: 'Your text', font: 'Segoe UI', color: '#ffffff', bold: true, italic: false, align: 'center', stroke: 0, strokeColor: '#000000', box: false, boxColor: '#000000', shadow: true };
const STYLES = [{}, { font: 'Impact', bold: false, stroke: 12, shadow: false }, { font: 'Arial Black', color: '#ffe14d', stroke: 10, shadow: false }, { color: '#111111', box: true, boxColor: '#ffffff', shadow: false },
  { box: true, boxColor: '#1cc4f7', color: '#06141a', shadow: false }, { font: 'Bahnschrift', bold: false }, { font: 'Georgia', bold: false, italic: true }, { font: 'Segoe Script', bold: false }];
function typeset(t) {
  const px = 120, lines = String(t.value || ' ').split('\n'), c = h('canvas'), x = c.getContext('2d'), font = `${t.italic ? 'italic ' : ''}${t.bold ? 700 : 400} ${px}px "${t.font}", "Segoe UI Emoji", sans-serif`;
  x.font = font; const wide = Math.max(px / 2, ...lines.map(l => x.measureText(l).width)), pad = 24 + t.stroke + (t.box ? 22 : 0), step = px * 1.18;
  c.width = Math.ceil(Math.min(8000, wide + pad * 2)); c.height = Math.ceil(lines.length * step + pad * 2 - px * .1);
  x.font = font; x.textBaseline = 'middle'; x.textAlign = t.align; x.lineJoin = 'round';
  if (t.box) { x.fillStyle = t.boxColor; x.beginPath(); x.roundRect(4, 4, c.width - 8, c.height - 8, 26); x.fill(); }
  lines.forEach((l, i) => {
    const y = pad + step * (i + .5) - px * .05, at = t.align === 'left' ? pad : t.align === 'right' ? c.width - pad : c.width / 2;
    if (t.shadow) { x.shadowColor = '#000c'; x.shadowBlur = 16; x.shadowOffsetY = 5; }
    if (t.stroke) { x.strokeStyle = t.strokeColor; x.lineWidth = t.stroke * 2; x.strokeText(l, at, y); }
    x.fillStyle = t.color; x.fillText(l, at, y); x.shadowColor = 'transparent';
  });
  return c;
}
/** Redraws texts that changed. The letters keep their size when words are added; the frame grows. */
function texts() {
  for (const it of items) {
    if (it.sticks) { it.logo = `sticks:${it.id}`; if (!images.has(it.logo)) images.set(it.logo, { img: h('canvas', { width: Sticks.W, height: Sticks.H }), ready: true, opaque: false, done: Promise.resolve() }); }
    if (!it.text) continue;
    const { shape, ...look } = it.text, key = JSON.stringify(look); it.logo = `text:${it.id}`;
    if (images.get(it.logo)?.key === key) continue;
    const img = typeset(it.text); images.set(it.logo, { key, img, ready: true, opaque: false, done: Promise.resolve() });
    if (shape && (shape[0] !== img.width || shape[1] !== img.height)) { it.w *= img.width / shape[0]; it.h *= img.height / shape[1]; }
    it.text.shape = [img.width, img.height];
  }
}
function addText(style = {}) {
  if (!clips.length) return say('Add videos first.');
  const end = total(), text = { ...PLAIN, ...style, value: window.tr?.(PLAIN.value) || PLAIN.value }, img = typeset(text), [W, H] = exportSize(), k = Math.min(W, H);
  let start = T; if (end && start > end - 1) start = Math.max(0, end - 5);
  const ht = .13, it = S.create('', { name: 'Text', text: { ...text, shape: [img.width, img.height] }, h: ht, w: ht * img.width / img.height, y: .5, x: .5, start, end: end ? Math.min(start + 5, end) : start + 5 });
  const most = W / k * .9; if (it.w > most) { it.h *= most / it.w; it.w = most; }
  items.push(it); texts(); playing = false; stopAt = null; select(it.id); T = S.restTime(it, length()); timeline(); write();
}
/** Sticks (sticks-ui.js): the picture is drawn anew for every moment, everything else is the same as for a logo. */
function addSticks(sticks, where) {
  const none = { type: 'none', dur: .5, delay: 0, ease: 'smooth' }, it = S.create('', { name: 'Sticks', sticks, w: .5, h: .5 * Sticks.H / Sticks.W, x: .5, y: tall() ? .88 : .84, start: 0, end: length(), continuous: true, in: { ...none }, out: { ...none }, ...where });
  items.push(it); texts(); select(it.id); timeline();
}
const write = () => { const a = $('#spPanel textarea'); a?.focus(); a?.select(); };
const textStyles = () => STYLES.map(st => { const c = typeset({ ...PLAIN, ...st, value: 'Text' }), b = btn('', () => addText(st), { className: 'style', title: 'Add text' }); c.style.cssText = 'height:44px;max-width:100%'; b.append(c); return b; });

/* ---------- library ---------- */
const find = id => [...LOGOS.lib.items, ...IMAGES.lib.items].find(e => e.id === id);
function setLibrary(k, data) {
  k.lib = data;
  if (k.folder !== '*' && k.folder !== '' && !k.lib.folders.includes(k.folder)) k.folder = '*';
  for (const e of k.lib.items) if (images.get(e.id)?.stamp !== e.stamp) load(e); // new or changed on disk
  renderLibrary();
}
function load(entry) {
  const rec = { img: new Image(), ready: false, opaque: false, stamp: entry.stamp };
  images.set(entry.id, rec);
  rec.done = new Promise(ok => {
    rec.img.onload = () => {
      const c = h('canvas', { width: 64, height: 64 }), x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(rec.img, 0, 0, 64, 64);
      const d = x.getImageData(0, 0, 64, 64).data;
      rec.opaque = !d.some((v, i) => i % 4 === 3 && v < 250);
      rec.ready = true; renderLibrary(); ok();
    };
    rec.img.onerror = () => { rec.broken = true; renderLibrary(); ok(); };
  });
  rec.img.src = entry.data || `${pathToFileURL(entry.path).href}?v=${entry.stamp}`;
}
async function bring(k, paths) {
  if (!paths.length) return [];
  const r = await ipc.invoke(k.channel, 'add', paths, k.folder === '*' ? '' : k.folder);
  setLibrary(k, r); k.picked = r.added[0] || k.picked; renderLibrary();
  await Promise.all(r.added.map(id => images.get(id).done));
  const opaque = k === LOGOS ? r.added.filter(id => images.get(id).opaque).length : 0;
  if (r.errors.length) say(`Not imported: ${r.errors.join(' ')}`, true);
  else if (opaque) say(`${opaque} logo(s) have no transparent background and will show as a solid rectangle.`, true);
  else say(k === LOGOS ? `Imported ${r.added.length} logo(s).` : `Imported ${r.added.length} image(s).`);
  return r.added;
}
const importLogos = async paths => { Panes.open('logos'); await bring(LOGOS, paths); }, importImages = async paths => { Panes.open('images'); await bring(IMAGES, paths); };
// Electron has no prompt(), so names are typed into a field in place.
function ask(anchor, value, commit) {
  const input = h('input', { type: 'text', value, maxLength: 60, ariaLabel: 'Name' });
  let done = false;
  const end = ok => { if (done) return; done = true; if (ok && input.value.trim()) commit(input.value.trim()); else renderLibrary(); };
  input.onkeydown = e => { if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); e.stopPropagation(); };
  input.onblur = () => end(true);
  anchor.replaceWith(input); input.focus(); input.select();
}
function renderLibrary() {
  const box = $('#lib'), k = L, { lib, folder } = k, call = (...a) => ipc.invoke(k.channel, ...a), set = data => setLibrary(k, data);
  if (box.contains(document.activeElement) && document.activeElement.type === 'text') return;
  const scroll = box.querySelector('.tiles')?.scrollTop;
  const pick = h('select', { ariaLabel: 'Folder', onchange: e => { k.folder = e.target.value; renderLibrary(); } },
    new Option(k.all, '*'), new Option('Unsorted', ''), ...lib.folders.map(f => new Option(f, f)));
  pick.value = folder;
  const newFolder = btn('New folder', () => ask(newFolder, '', async name => { k.folder = name.slice(0, 60); set(await call('addFolder', name)); }));
  const shown = lib.items.filter(i => folder === '*' || i.folder === folder);
  const tiles = h('div', { className: 'tiles' }, ...shown.map(e => {
    const rec = images.get(e.id);
    const t = btn('', () => { k.picked = e.id; renderLibrary(); }, { className: 'tile', title: `${e.name}\nDrag into the preview or onto the timeline` });
    t.draggable = true; t.setAttribute('aria-pressed', k.picked === e.id);
    t.ondblclick = () => add(e.id);
    t.ondragstart = ev => ev.dataTransfer.setData('application/x-sponsor', e.id);
    t.append(h('span', { className: 'thumb' }, h('img', { src: rec.img.src, alt: '', draggable: false })), h('span', { textContent: e.name }),
      rec.broken ? h('small', { textContent: 'Cannot be read' }) : rec.opaque && k === LOGOS ? h('small', { textContent: 'Has a background' }) : '');
    return t;
  }));
  if (!shown.length) tiles.append(h('p', { className: 'empty', textContent: lib.items.length ? k.none : k.empty }));
  const entry = shown.find(i => i.id === k.picked);
  let actions = null;
  if (entry) {
    const name = btn('Rename', () => ask(name, entry.name, async v => set(await call('rename', entry.id, v))));
    const move = h('select', { ariaLabel: 'Move to folder', onchange: async e => set(await call('move', entry.id, e.target.value)) },
      new Option('Unsorted', ''), ...lib.folders.map(f => new Option(f, f)));
    move.value = entry.folder;
    const del = btn('Delete', async () => {
      const used = items.filter(i => i.logo === entry.id).length;
      if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = used ? `Delete and remove ${used} from video?` : 'Really delete?'; return; }
      for (const i of items.filter(i => i.logo === entry.id)) remove(i.id);
      images.delete(entry.id); k.picked = null; set(await call('remove', entry.id));
    });
    actions = h('div', { className: 'actions' }, btn('Add to video', () => add(entry.id), { className: 'primary' }), name, move, del);
  }
  const dropFolder = folder !== '*' && folder !== '' ? btn('Remove folder', async () => set(await call('removeFolder', folder)), { title: k.loose }) : null;
  box.replaceChildren(h('h2', { textContent: k.title }),
    h('p', { className: 'hint', textContent: k.hint }),
    btn(k.add, async () => bring(k, await ipc.invoke(k.choose))),
    btn(k.open, async () => { const problem = await ipc.invoke(k.where); if (problem) say(problem, true); },
      { title: k.tip }),
    h('div', { className: 'folders' }, pick, newFolder, dropFolder), tiles, actions || '');
  tiles.scrollTop = scroll || 0;
}
/** Opens one of the two libraries in the pane on the left. */
const shelf = kind => { L = kind === 'images' ? IMAGES : LOGOS; renderLibrary(); };
function show(on) {
  $('#lib').hidden = !on;
  $('#spToggle').setAttribute('aria-pressed', on);
}

/* ---------- items ---------- */
async function add(logo, at = {}) {
  const entry = find(logo), rec = images.get(logo), photo = IMAGES.lib.items.includes(entry);
  if (!entry) return;
  if (!clips.length) return say('Add videos first.');
  await rec.done;
  if (rec.broken) return say(`${entry.name} cannot be read as an image.`, true);
  const ratio = rec.img.naturalWidth / rec.img.naturalHeight;
  let w = photo ? .7 : .24, ht = w / ratio; const most = photo ? .7 : .16;
  if (ht > most) { ht = most; w = ht * ratio; }
  const end = total(), same = items.filter(i => i.logo === logo).length;
  let start = at.t ?? T;
  if (end && start > end - 1) start = Math.max(0, end - 5);
  const it = S.create(logo, { ...(photo && { photo }), name: entry.name + (same ? ` ${same + 1}` : ''), w, h: ht, start, end: end ? Math.min(start + 5, end) : start + 5 });
  if (at.x === undefined) { if (!photo) free(it); } else Object.assign(it, { x: at.x, y: at.y });
  items.push(it); playing = false; stopAt = null;
  select(it.id); T = S.restTime(it, length()); timeline();
}
function remove(id) {
  const i = items.findIndex(x => x.id === id);
  if (i < 0) return;
  items.splice(i, 1);
  if (cur === id) deselect(); else { timeline(); sync(); }
}
function duplicate() {
  const it = item(); if (!it) return;
  const copy = JSON.parse(JSON.stringify(it)), len = it.end - it.start, end = total();
  copy.id = S.create().id; copy.name = it.text ? it.name : `${it.name} copy`; texts();
  if (!it.continuous && (!end || it.end + len <= end + .001)) { copy.start = it.end; copy.end = it.end + len; }
  else free(copy);
  items.push(copy); select(copy.id); T = S.restTime(copy, length()); timeline();
}
function select(id) {
  Music.drop();
  if (cur !== id) { cur = id; buildPanel(); } else sync();
  $('#side').hidden = true; $('#spPanel').hidden = false;
  timeline();
}
function deselect() {
  Music.drop();
  if (!cur && !$('#side').hidden) return;
  cur = null; guides = {}; $('#side').hidden = false; $('#spPanel').hidden = true; timeline();
}

/* ---------- properties panel ---------- */
// Every field: how to read it from the item and how to write it back. Pixel values refer to the export size.
function field(it, key) {
  const [W, H] = exportSize(), k = Math.min(W, H), sc = it.scale / 100, end = total();
  const [group, name] = key.split('.');
  if (group === 'sticks') return [() => it.sticks[name] ?? Sticks.PLAIN[name], v => it.sticks[name] = typeof Sticks.PLAIN[name] === 'number' ? +v : v]; // older projects do not know all of them
  if (name) return [() => it[group][name], v => it[group][name] = typeof it[group][name] === 'number' ? clamp(v, 0, 60) : v];
  const size = (main, other) => [() => Math.round(it[main] * k), v => {
    if (v < 4) return;
    const next = v / k;
    if (it.lock) it[other] *= next / it[main];
    it[main] = next;
  }];
  return {
    name: [() => it.name, v => it.name = v],
    logo: [() => it.logo, v => {
      const img = images.get(v)?.img;
      it.logo = v;
      if (img?.naturalWidth) it.h = it.w * img.naturalHeight / img.naturalWidth;
    }],
    visible: [() => it.visible, v => it.visible = v],
    x: [() => Math.round(it.x * W - it.w * k * sc / 2), v => it.x = clamp((v + it.w * k * sc / 2) / W, 0, 1)],
    y: [() => Math.round(it.y * H - it.h * k * sc / 2), v => it.y = clamp((v + it.h * k * sc / 2) / H, 0, 1)],
    w: size('w', 'h'), h: size('h', 'w'),
    lock: [() => it.lock, v => it.lock = v],
    scale: [() => Math.round(it.scale), v => { if (v >= 1) it.scale = Math.min(v, 500); }],
    rot: [() => Math.round(it.rot), v => it.rot = clamp(v, -180, 180)],
    opacity: [() => Math.round(it.opacity), v => it.opacity = clamp(v, 0, 100)],
    continuous: [() => it.continuous, v => { it.continuous = v; if (!v && end) it.end = Math.min(it.end, end); }],
    start: [() => +S.timing(it, length())[0].toFixed(2), v => { const d = it.end - it.start; it.start = clamp(v, 0, end ? Math.max(0, end - .1) : 36000); it.end = it.start + d; }],
    end: [() => +S.timing(it, length())[1].toFixed(2), v => it.end = Math.max(it.start + .1, v)],
    duration: [() => { const [s, e] = S.timing(it, length()); return +(e - s).toFixed(2); }, v => { if (v >= .1) it.end = it.start + v; }]
  }[key];
}
// Number field for exact entry, with a slider for the same value underneath.
const num = (label, key, step = 1, unit = '') => {
  const slider = h('input', { type: 'range', step, ariaLabel: `${label} slider` });
  slider.dataset.k = key;
  return h('div', { className: 'nv' }, keyed(h('label', { className: 'f' }, h('span', { textContent: label }),
    h('input', { type: 'number', step, ariaLabel: label }), h('em', { textContent: unit })), key), slider);
};
// Slider limits for the number fields, widened if the current value lies outside.
function limits(it, key, v) {
  const [W, H] = exportSize(), k = Math.min(W, H) * it.scale / 100, len = length(), [s] = S.timing(it, len);
  const [min, max] = {
    x: [-it.w * k / 2, W - it.w * k / 2], y: [-it.h * k / 2, H - it.h * k / 2],
    w: [4, W], h: [4, H], start: [0, len], end: [0, len], duration: [.1, len - s]
  }[key] || [0, 10];
  return [Math.floor(Math.min(min, v)), Math.ceil(Math.max(max, v))];
}
const range = (label, key, min, max) => keyed(h('label', { className: 'f wide' }, h('span', { textContent: label }),
  h('input', { type: 'range', min, max, step: 1, ariaLabel: label }), h('output')), key);
const check = (label, key) => keyed(h('label', { className: 'check' }, h('input', { type: 'checkbox' }), label), key);
const choice = (label, key, options) => keyed(h('label', { className: 'f wide' }, h('span', { textContent: label }),
  h('select', { ariaLabel: label }, ...options.map(([v, n]) => new Option(n, v)))), key);
const keyed = (el, key) => { el.querySelector('input,select').dataset.k = key; return el; };
const row = (...k) => h('div', { className: 'row2' }, ...k);
const viewCheck = (label, key) => h('label', { className: 'check' },
  h('input', { type: 'checkbox', checked: view[key], onchange: e => view[key] = e.target.checked }), label);
function arrange(hor, ver) { const it = item(); S.align(it, hor, ver, ...exportSize(), view.inside); sync(); }

function buildPanel() {
  const it = item(), panel = $('#spPanel');
  const section = (title, ...kids) => {
    const d = h('details', { open: open[title] }, h('summary', { textContent: title }), h('div', { className: 'body' }, ...kids));
    d.ontoggle = () => open[title] = d.open;
    return d;
  };
  const text = h('label', { className: 'f wide' }, h('span', { textContent: 'Name' }), h('input', { type: 'text', maxLength: 60 }));
  keyed(text, 'name');
  const anim = (side, delayLabel) => section(`Animation ${side}`,
    choice('Type', `${side}.type`, Object.entries(S.TYPES)),
    row(num('Duration', `${side}.dur`, .1, 's'), num(delayLabel, `${side}.delay`, .1, 's')),
    choice('Speed curve', `${side}.ease`, Object.entries(S.EASE).map(([v, [n]]) => [v, n])),
    btn(`Preview animation ${side}`, () => preview(side)));
  const group = (label, ...kids) => h('div', { className: 'seg', role: 'group', ariaLabel: label }, ...kids);
  const color = (label, key) => keyed(h('label', { className: 'f wide' }, h('span', { textContent: label }), h('input', { type: 'color', ariaLabel: label })), key);
  const words = h('textarea', { ariaLabel: 'Text', rows: 3 }); words.dataset.k = 'text.value';
  const stroke = keyed(h('label', { className: 'f wide' }, h('span', { textContent: 'Outline' }), h('input', { type: 'range', min: 0, max: 30, step: 1, ariaLabel: 'Outline' }), h('output')), 'text.stroke');
  panel.replaceChildren(
    h('div', { className: 'panelHead' }, btn('Back to videos', deselect), h('strong', { textContent: it.text ? 'Text' : it.sticks ? 'Sticks' : it.photo ? 'Image' : 'Logo' })),
    h('div', { className: 'scroll' },
      h('div', { id: 'spWarn' }),
      it.text ? section('Text', words, choice('Font', 'text.font', FONTS.map(f => [f, f])), color('Color', 'text.color'), row(check('Bold', 'text.bold'), check('Italic', 'text.italic')),
        choice('Align', 'text.align', [['left', 'Left'], ['center', 'Center'], ['right', 'Right']]), stroke, color('Outline color', 'text.strokeColor'), check('Shadow', 'text.shadow'), check('Background', 'text.box'), color('Background color', 'text.boxColor')) : null,
      it.sticks ? section('Sticks', choice('Look', 'sticks.look', Object.entries(Sticks.LOOKS)), color('Color', 'sticks.color'), choice('Stick mode', 'sticks.mode', [1, 2, 3, 4].map(m => [m, `Mode ${m}`])),
        range('Camera angle', 'sticks.angle', 0, 60), range('Stick travel', 'sticks.travel', 40, 250), choice('Behind the stick tip', 'sticks.show', [['line', 'Stick to the center'], ['trail', 'Trail']]), range('Trail strength', 'sticks.trail', 0, 100), range('Trail length', 'sticks.tail', 1, 30)) : null,
      section('General', it.text ? null : text, it.text || it.sticks ? null : it.photo ? choice('Image', 'logo', IMAGES.lib.items.map(e => [e.id, e.name])) : choice('Logo', 'logo', LOGOS.lib.items.map(e => [e.id, e.name])), check('Visible', 'visible'),
        row(btn('Duplicate', duplicate), btn('Delete', () => remove(cur)))),
      section('Size & position',
        row(num('X', 'x', 1, 'px'), num('Y', 'y', 1, 'px')), row(num('Width', 'w', 1, 'px'), num('Height', 'h', 1, 'px')),
        check('Keep aspect ratio', 'lock'),
        btn(it.photo ? 'Restore image shape' : 'Restore logo shape', () => { const img = images.get(it.logo).img; it.h = it.w * (img.naturalHeight || img.height) / (img.naturalWidth || img.width); sync(); }),
        range('Scale', 'scale', 10, 300), range('Rotation', 'rot', -180, 180),
        h('span', { className: 'sub', textContent: 'Align' }),
        group('Horizontal alignment', ...['left', 'center', 'right'].map(a => btn(a[0].toUpperCase() + a.slice(1), () => arrange(a, null)))),
        group('Vertical alignment', ...['top', 'middle', 'bottom'].map(a => btn(a[0].toUpperCase() + a.slice(1), () => arrange(null, a)))),
        h('span', { className: 'sub', textContent: 'Corners and center' }),
        h('div', { className: 'corners' }, btn('Top left', () => arrange('left', 'top')), btn('Top right', () => arrange('right', 'top')),
          btn('Center', () => arrange('center', 'middle'), { className: 'mid' }), btn('Bottom left', () => arrange('left', 'bottom')), btn('Bottom right', () => arrange('right', 'bottom'))),
        viewCheck('Keep distance to the edge', 'inside'), viewCheck('Show edge guides', 'safe'),
        viewCheck('Snap to edges (Alt: off)', 'snap'), viewCheck('Snap to grid', 'grid'),
        h('label', { className: 'f wide' }, h('span', { textContent: 'Grid size' }),
          h('select', { ariaLabel: 'Grid size', onchange: e => view.step = +e.target.value },
            ...[2.5, 5, 10].map(v => new Option(`${v}% of short side`, v, false, v === view.step))))),
      section('Appearance', range('Opacity', 'opacity', 0, 100)),
      anim('in', 'Delay'), anim('out', 'End early'),
      section('Timing', check('Visible for the whole video', 'continuous'),
        row(num('Start', 'start', .1, 's'), num('End', 'end', .1, 's')), num('Visible for', 'duration', .1, 's'),
        btn('Start at current time', () => { field(it, 'start')[1](T); sync(); timeline(); }))));
  panel.oninput = e => {
    const k = e.target.dataset.k;
    if (!k) return;
    const el = e.target, v = el.type === 'checkbox' ? el.checked : el.type === 'number' || el.type === 'range' ? el.valueAsNumber : el.value;
    if (Number.isNaN(v)) return;
    const it = item(); field(it, k)[1](v);
    sync(el);
    if (it.text) { texts(); it.name = it.text.value.split('\n')[0].slice(0, 40) || 'Text'; }
    if (['name', 'text.value', 'start', 'end', 'duration', 'continuous', 'visible'].includes(k) || /^(in|out)\./.test(k)) timeline();
  };
  panel.onfocusout = () => setTimeout(() => sync());
  sync();
}
// Refresh the field values, leaving the one being typed in alone.
function sync(typing = document.activeElement) {
  const it = item(); if (!it) return;
  for (const el of $('#spPanel').querySelectorAll('[data-k]')) {
    const k = el.dataset.k, v = field(it, k)[0]();
    const output = el.nextElementSibling?.tagName === 'OUTPUT' ? el.nextElementSibling : null;
    // Not while the slider is in use, or its scale would move under the pointer.
    if (el.type === 'range' && !output && el !== typing) [el.min, el.max] = limits(it, k, v);
    if (el.type === 'checkbox') el.checked = v;
    else if (el !== typing || el.type === 'range') el.value = v;
    if (output) output.textContent = k === 'text.stroke' ? v : k === 'sticks.tail' ? `${(v / 10).toFixed(1)} s` : v + (k === 'rot' || k === 'sticks.angle' ? '°' : '%');
    const [group, name] = k.split('.'); if (name === 'trail' || name === 'tail') el.closest('label').style.display = field(it, 'sticks.show')[0]() === 'trail' ? '' : 'none';
    el.disabled = it.continuous && ['start', 'end', 'duration'].includes(k) || !!name && name !== 'type' && it[group].type === 'none';
  }
  warnings(it);
}
function warnings(it) {
  const [W, H] = exportSize(), len = length(), [s, e] = S.timing(it, len), out = [];
  const hits = items.filter(o => S.collides(it, o, W, H, len));
  if (hits.length) out.push(h('p', { textContent: `Overlaps ${hits.map(o => o.name).join(', ')} while both are on screen.` }),
    btn('Move to free spot', () => { if (!free(it)) say('No free position at this size. Make a logo smaller or change the timing.', true); sync(); }));
  const need = ['in', 'out'].reduce((a, k) => a + (it[k].type === 'none' ? 0 : it[k].dur + it[k].delay), 0);
  if (need > e - s + .001) out.push(h('p', { textContent: `Animations need ${need.toFixed(1)} s, but the logo is only on screen for ${(e - s).toFixed(1)} s.` }));
  if (total() && !it.continuous && e > total() + .001) out.push(h('p', { textContent: `The video ends at ${total().toFixed(2)} s; the rest is cut off.` }));
  if (it.sticks && StickUI.warn(it)) out.push(h('p', { textContent: StickUI.warn(it) }));
  if (images.get(it.logo)?.opaque && !it.photo) out.push(h('p', { textContent: 'This logo has no transparent background.' }));
  const box = $('#spWarn'), key = out.map(o => o.textContent).join();
  if (box && box.dataset.key !== key) { box.dataset.key = key; box.replaceChildren(...out); }
}
function preview(side) {
  const it = item(), len = length(), [s, e] = S.timing(it, len), a = it[side];
  if (a.type === 'none') return say(`Choose an animation type for "${side}" first.`);
  const from = side === 'in' ? s : e - a.delay - a.dur, to = side === 'in' ? s + a.delay + a.dur : e;
  T = clamp(from - .4, 0, len); stopAt = { at: Math.min(to + .4, len), back: it };
  ctx.resume(); playing = true;
}

/* ---------- preview ---------- */
function hitBox(it) {
  if (boxes.has(it)) return boxes.get(it);
  const box = h('div', { className: 'sp' }, ...['nw', 'ne', 'sw', 'se', 'rot'].map(c => h('i', { className: c })));
  box.onpointerdown = e => press(e, it); box.ondblclick = () => it.text && write();
  stage.append(box); boxes.set(it, box);
  return box;
}
function press(e, it) {
  e.stopPropagation(); document.activeElement?.blur(); playing = false; stopAt = null; select(it.id);
  const r = stage.getBoundingClientRect(), W = r.width, H = r.height, p = S.rest(it, W, H), handle = e.target === e.currentTarget ? '' : e.target.className;
  const end = () => { guides = {}; sync(); timeline(); };
  if (handle === 'rot') {
    drag(e, () => {}, end);
    const move = onpointermove;
    onpointermove = m => {
      move(m);
      let a = Math.atan2(m.clientY - r.top - p.cy, m.clientX - r.left - p.cx) * 180 / Math.PI + 90;
      if (a > 180) a -= 360;
      if (m.shiftKey) a = Math.round(a / 15) * 15; else if (Math.abs(a - Math.round(a / 90) * 90) < 3) a = Math.round(a / 90) * 90;
      it.rot = Math.round(a); sync();
    };
  } else if (handle) { // resize from a corner; the opposite corner stays put
    const sx = handle[1] === 'e' ? 1 : -1, sy = handle[0] === 's' ? 1 : -1, cos = Math.cos(p.rot), sin = Math.sin(p.rot);
    const turn = (x, y) => [x * cos - y * sin, x * sin + y * cos];
    const [ox, oy] = turn(-sx * p.w / 2, -sy * p.h / 2), ax = p.cx + ox, ay = p.cy + oy, k = Math.min(W, H) * it.scale / 100;
    drag(e, () => {}, end);
    const move = onpointermove;
    onpointermove = m => {
      move(m);
      const dx = m.clientX - r.left - ax, dy = m.clientY - r.top - ay;
      let w = Math.max(12, (dx * cos + dy * sin) * sx), ht = Math.max(12, (-dx * sin + dy * cos) * sy);
      if (it.lock) { const f = Math.max(w / p.w, ht / p.h); w = p.w * f; ht = p.h * f; }
      const [cx, cy] = turn(sx * w / 2, sy * ht / 2);
      Object.assign(it, { w: w / k, h: ht / k, x: clamp((ax + cx) / W, 0, 1), y: clamp((ay + cy) / H, 0, 1) }); sync();
    };
  } else {
    drag(e, () => {}, end);
    const move = onpointermove;
    onpointermove = m => {
      move(m);
      const q = { ...p, cx: p.cx + m.clientX - e.clientX, cy: p.cy + m.clientY - e.clientY };
      guides = {};
      if (!m.altKey) magnet(it, q, W, H);
      it.x = clamp(q.cx / W, 0, 1); it.y = clamp(q.cy / H, 0, 1); sync();
    };
  }
}
function magnet(it, q, W, H) {
  const b = S.bounds(q), m = Math.min(W, H) * S.SAFE, xs = [], ys = [];
  if (view.snap) {
    xs.push(0, W / 2, W, m, W - m); ys.push(0, H / 2, H, m, H - m);
    for (const c of clips) if (c.el.style.visibility !== 'hidden') { xs.push(c.x * W, (c.x + c.w) * W); ys.push(c.y * H, (c.y + c.h) * H); }
    for (const o of items) if (o !== it && S.pose(o, previewTime(), W, H, length())) { const a = S.bounds(S.rest(o, W, H)); xs.push(a.l, a.r, (a.l + a.r) / 2); ys.push(a.t, a.b, (a.t + a.b) / 2); }
  }
  const hit = S.snap(b, xs, ys, 8), step = Math.min(W, H) * view.step / 100;
  if (hit.x) { q.cx += hit.x.d; guides.x = hit.x.at; } else if (view.grid) q.cx += Math.round(b.l / step) * step - b.l;
  if (hit.y) { q.cy += hit.y.d; guides.y = hit.y.at; } else if (view.grid) q.cy += Math.round(b.t / step) * step - b.t;
}
// The last instant still belongs to the video, so parking the playhead at the end shows the final frame.
const previewTime = () => total() ? Math.min(T, total() - 1e-3) : T;
function frame() {
  if (stopAt && (!playing || T >= stopAt.at)) {
    if (playing) { playing = false; T = S.restTime(stopAt.back, length()); }
    stopAt = null;
  }
  texts();
  const W = stage.clientWidth, H = stage.clientHeight, dpr = Math.min(devicePixelRatio, Math.sqrt(12e6 / (W * H || 1))), len = length(), t = previewTime();
  const now = tall(), [ew, eh] = exportSize();
  if (format !== null && format !== now) { for (const i of items) S.reframe(i, eh, ew, ew, eh); sync(); }
  format = now;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) Object.assign(canvas, { width: Math.round(W * dpr), height: Math.round(H * dpr) });
  const x = canvas.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, canvas.width, canvas.height); x.scale(canvas.width / W, canvas.height / H);
  // Projects, presets and undo replace the items; frames of items that are gone go with them.
  for (const [it, box] of boxes) if (!items.includes(it)) { box.remove(); boxes.delete(it); }
  for (const it of items) {
    const rec = images.get(it.logo), p = S.pose(it, t, W, H, len), selected = it.id === cur, box = hitBox(it);
    const editable = !playing && (p || selected), ghost = editable && selected && !p;
    if (it.sticks && rec && (p || ghost)) Sticks.draw(rec.img.getContext('2d'), StickUI.live(it, t) || [0, 0, 0, 0], it.sticks);
    if (rec?.ready && (p || ghost)) S.draw(x, rec.img, p || { ...S.rest(it, W, H), alpha: .3 });
    box.hidden = !editable;
    if (!editable) continue;
    const q = S.rest(it, W, H);
    Object.assign(box.style, { left: q.cx - q.w / 2 + 'px', top: q.cy - q.h / 2 + 'px', width: q.w + 'px', height: q.h + 'px', transform: `rotate(${it.rot}deg)` });
    box.classList.toggle('on', selected); box.classList.toggle('ghost', ghost);
    box.classList.toggle('clash', selected && items.some(o => S.collides(it, o, ew, eh, len)));
    box.dataset.note = ghost ? (it.visible ? 'Not on screen at this time' : 'Hidden') : '';
  }
  const g = guideBox, m = Math.min(W, H) * S.SAFE, line = (cls, style) => { const e = h('div', { className: cls }); Object.assign(e.style, style); return e; };
  const key = [W, H, view.safe, view.grid, view.step, guides.x, guides.y].join();
  if (g.dataset.key !== key) {
    g.dataset.key = key;
    const step = Math.min(W, H) * view.step / 100;
    g.style.backgroundSize = `${step}px ${step}px`; g.classList.toggle('grid', view.grid);
    g.replaceChildren(...[view.safe && line('safe', { inset: m + 'px' }), guides.x !== undefined && line('gx', { left: guides.x + 'px' }),
      guides.y !== undefined && line('gy', { top: guides.y + 'px' })].filter(Boolean));
  }
}

/* ---------- timeline ---------- */
function track(len) {
  const lanes = [], el = h('div', { id: 'spTrack' });
  for (const it of [...items].sort((a, b) => S.timing(a, len)[0] - S.timing(b, len)[0])) {
    const [s, e] = S.timing(it, len);
    let n = lanes.findIndex(end => end <= s + .001);
    if (n < 0) n = lanes.length;
    lanes[n] = e;
    const ramp = side => h('span', { className: `ramp ${side}` });
    const bar = h('div', { className: 'bar sponsor', title: `${it.name}\nDrag to move, drag the ends to change duration` },
      ramp('in'), ramp('out'), h('span', { textContent: it.name }), h('i', { className: 'edge l' }), h('i', { className: 'edge r' }));
    bar.classList.toggle('on', it.id === cur); bar.classList.toggle('text', !!it.text); bar.classList.toggle('photo', !!it.photo); bar.classList.toggle('off', !it.visible);
    const place = () => {
      const [a, b] = S.timing(it, len), d = Math.max(.001, b - a);
      Object.assign(bar.style, { left: a / len * 100 + '%', width: d / len * 100 + '%', top: n * 30 + 3 + 'px' });
      ['in', 'out'].forEach((k, i) => bar.children[i].style.width = it[k].type === 'none' ? 0 : Math.min(100, it[k].dur / d * 100) + '%');
    };
    place();
    bar.onpointerdown = ev => {
      const edge = ev.target.classList.contains('edge') ? ev.target.classList[1] : '';
      playing = false; stopAt = null;
      Music.drop(); if (cur !== it.id) { cur = it.id; buildPanel(); }
      $('#side').hidden = true; $('#spPanel').hidden = false;
      el.querySelectorAll('.bar').forEach(b => b.classList.toggle('on', b === bar));
      const [s0, e0] = S.timing(it, len), width = el.clientWidth, max = total() || Infinity;
      if (ev.button === 2) return;
      const marks = Snap.marks([s0, e0]), stick = v => Snap.near(marks, v);
      let moved = false;
      drag(ev, dx => {
        if (!moved && Math.abs(dx) < 3) return;
        if (it.continuous) { if (!edge) return; Object.assign(it, { continuous: false, start: 0, end: len }); }
        moved = true;
        const d = dx / width * len;
        if (edge === 'l') it.start = clamp(stick(s0 + d), 0, e0 - .1);
        else if (edge === 'r') it.end = clamp(stick(e0 + d), s0 + .1, max);
        else {
          let a = stick(s0 + d);
          if (a === s0 + d) a = stick(e0 + d) - (e0 - s0);
          a = clamp(a, 0, Math.max(0, max - (e0 - s0)));
          it.start = a; it.end = a + e0 - s0;
        }
        place(); sync();
      }, () => {
        const [a, b] = S.timing(it, len);
        if (!moved && (T < a || T >= b)) T = S.restTime(it, len);
        timeline(); sync();
      });
    };
    el.append(bar);
  }
  el.style.height = Math.max(1, lanes.length) * 30 + 'px';
  if (!items.length) el.append(h('span', { className: 'empty', textContent: 'Texts, logos and images appear here' }));
  return el;
}

/* ---------- layouts with logos, images and texts (layout-editor.js) ---------- */
/** What can be put into a layout: [{ id, name, img, ratio }]. */
const shelfOf = kind => (kind === 'image' ? IMAGES : LOGOS).lib.items.filter(e => images.get(e.id)?.ready).map(e => { const { img } = images.get(e.id); return { id: e.id, name: e.name, img, ratio: img.naturalWidth / img.naturalHeight }; });
const chooseFor = async kind => { const k = kind === 'image' ? IMAGES : LOGOS; return bring(k, await ipc.invoke(k.choose)); };
/** The picture of a layout part { logo } or { text }, or null when the file is gone. */
const face = e => e.text ? typeset({ ...PLAIN, ...e.text }) : images.get(e.logo)?.ready ? images.get(e.logo).img : null;
/** What lies on the video now, as parts for a layout: [{ it, part }]. Sticks belong to one recording and stay out. */
function parts() {
  const [W, H] = exportSize();
  return items.filter(i => !i.sticks).map(it => {
    const { id, layout, logo, name, photo, text, x, y, w, h: high, ...look } = structuredClone(it), q = S.rest(it, W, H);
    return { it, part: { kind: text ? 'text' : photo ? 'image' : 'logo', name, ...(text ? { text } : { logo }), x: x - q.w / W / 2, y: y - q.h / H / 2, w: q.w / W, h: q.h / H, look: { ...look, scale: 100 } } };
  });
}
/** Puts the parts of a layout into the video, in place of those of the layout before. x, y, w, h: share of the picture. */
function dress(list = []) {
  const old = items.filter(i => i.layout), [W, H] = exportSize(), k = Math.min(W, H), none = { type: 'none', dur: .5, delay: 0, ease: 'smooth' };
  if (!old.length && !list.length) return;
  for (const i of old) { items.splice(items.indexOf(i), 1); if (cur === i.id) cur = null; }
  for (const e of list) {
    const img = face(e); if (!img) continue;
    items.push(S.create(e.logo || '', { name: e.name || 'Text', layout: true, ...(e.kind === 'image' && { photo: true }), ...(e.text && { text: { ...PLAIN, ...e.text, shape: [img.width, img.height] } }),
      x: e.x + e.w / 2, y: e.y + e.h / 2, w: e.w * W / k, h: e.h * H / k, continuous: true, start: 0, end: length(), in: { ...none }, out: { ...none }, ...structuredClone(e.look || {}) }));
    const it = items.at(-1), len = length(); if (!it.continuous && it.end > len) { it.start = Math.max(0, it.start - (it.end - len)); it.end = len; } // a shorter video
  }
  texts(); if (!cur) { $('#side').hidden = false; $('#spPanel').hidden = true; } timeline();
}

/* ---------- drag and drop, keyboard ---------- */
const logoDrag = e => e.dataTransfer.types.includes('application/x-sponsor');
for (const zone of [stage, $('#tlin')]) {
  zone.addEventListener('dragover', e => { if (logoDrag(e)) e.preventDefault(); });
  zone.addEventListener('drop', e => {
    if (!logoDrag(e)) return;
    e.preventDefault(); e.stopPropagation();
    const r = zone.getBoundingClientRect(), fx = clamp((e.clientX - r.left) / r.width, 0, 1), fy = clamp((e.clientY - r.top) / r.height, 0, 1);
    add(e.dataTransfer.getData('application/x-sponsor'), zone === stage ? { x: fx, y: fy } : { t: fx * length() });
  });
}
addEventListener('keydown', e => {
  const it = item();
  if (!it || /^(INPUT|SELECT|TEXTAREA|OPTION)$/.test(e.target.tagName)) return;
  const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], [W, H] = exportSize();
  if (e.key === 'Delete') remove(cur);
  else if (e.key === 'Escape') deselect();
  else if (e.ctrlKey && e.key.toLowerCase() === 'd') duplicate();
  else if (move) { const n = e.shiftKey ? 10 : 1; it.x = clamp(it.x + move[0] * n / W, 0, 1); it.y = clamp(it.y + move[1] * n / H, 0, 1); sync(); }
  else return;
  e.preventDefault();
});

/* ---------- export ---------- */
/** ImageData as a PNG file. The browser's own encoder waits for idle time, which makes thousands of stick pictures several times slower. */
async function png({ data, width, height }) {
  const line = width * 4, raw = Buffer.alloc((line + 1) * height), head = Buffer.alloc(13); // every line starts with a 0: no filter
  for (let y = 0; y < height; y++) raw.set(data.subarray(y * line, (y + 1) * line), y * (line + 1) + 1);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 6], 8); // 8 bit RGBA
  const part = (type, body) => { const b = Buffer.concat([Buffer.alloc(4), Buffer.from(type), body, Buffer.alloc(4)]); b.writeUInt32BE(body.length, 0); b.writeUInt32BE(zlib.crc32(b.subarray(4, -4)), b.length - 4); return b; };
  const packed = await new Promise((ok, no) => zlib.deflate(raw, { level: 1 }, (e, b) => e ? no(e) : ok(b)));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', packed), part('IEND', Buffer.alloc(0))]);
}
// Draws only the frames that differ. Returns null when no logo appears, otherwise the FFmpeg overlay layers.
async function render(o, duration, progress) {
  cancelled = false; texts();
  if (items.some(i => i.sticks)) await StickUI.ready(items);
  const list = JSON.parse(JSON.stringify(items)), cut = scenes(), looks = new Map(list.map(i => [i.logo, i.sticks]));
  for (const it of list) {
    const rec = images.get(it.logo);
    await rec?.done;
    if (it.visible && !rec?.ready) throw new Error(`The logo for "${it.name}" cannot be read.`);
  }
  const long = o.height * 16 / 9, [W, H] = o.tall ? [o.height, long] : [long, o.height];
  // Sticks move 30 times per second; every step is a picture on disk.
  const layers = S.plan(list, duration, o.fps, W, H, (it, t) => StickUI.live(it, Math.floor(t * 30 + .01) / 30, cut));
  if (!layers.length) return null;
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'fpv-sponsor-'));
  try {
    const count = layers.reduce((a, l) => a + l.runs.length, 0);
    let done = 0;
    const out = [];
    for (const [n, l] of layers.entries()) {
      const c = new OffscreenCanvas(l.w, l.h), x = c.getContext('2d', { willReadFrequently: true }), stills = [];
      let blank = null; const packing = [];
      for (const [i, run] of l.runs.entries()) {
        if (cancelled) throw new Error('Export cancelled.');
        let file = !run.poses.length && blank;
        if (!file) {
          x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, l.w, l.h); x.translate(-l.x, -l.y);
          for (const q of run.poses) { const { img } = images.get(q.logo); if (q.live) Sticks.draw(img.getContext('2d'), q.live, looks.get(q.logo)); S.draw(x, img, q); }
          file = `${n}-${i}.png`;
          const to = nodePath.join(dir, file); // the picture is taken at once, only packing it takes time: several together
          packing.push(png(x.getImageData(0, 0, l.w, l.h)).then(b => fs.promises.writeFile(to, b)));
          if (packing.length >= 32) await Promise.all(packing.splice(0));
          if (!run.poses.length) blank = file;
        }
        stills.push([file, run.count]);
        if (done++ % 10 === 0) progress(done / count);
      }
      await Promise.all(packing);
      const listFile = nodePath.join(dir, `${n}.txt`);
      fs.writeFileSync(listFile, S.concatList(stills, o.fps));
      out.push({ list: listFile, x: l.x, y: l.y, from: l.from, to: l.to });
    }
    out.dir = dir;
    return out;
  } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; }
}

$('#spToggle').onclick = () => show($('#lib').hidden);
$('#height').addEventListener('change', () => sync());
const reload = () => { for (const k of [LOGOS, IMAGES]) ipc.invoke(k.channel, 'list').then(d => setLibrary(k, d)).catch(e => say(`${k.title}: ${e.message}`, true)); };
reload();
addEventListener('focus', reload); // picks up files copied into the logo folder
return { addText, addSticks, textStyles, items, frame, track, length, item, write, deselect, render, importLogos, importImages, shelf, shelfOf, chooseFor, face, dress, parts, FONTS, PLAIN, add, select, remove, duplicate,
  cancel: () => cancelled = true, cleanup: o => o && fs.rmSync(o.dir, { recursive: true, force: true }), stopPreview: () => stopAt = null };
})();
