// Sponsor logo library: copies of the imported files plus an index, kept between projects.
const fs = require('fs'), path = require('path');
const TYPES = ['.png', '.svg', '.webp'], PICTURES = ['.png', '.jpg', '.jpeg', '.webp', '.svg'];

// Vector logos need an explicit size, otherwise the browser cannot draw them reliably on a canvas.
function sizeSvg(text) {
  const tag = /<svg\b(?:[^>"']|"[^"]*"|'[^']*')*>/i.exec(text);
  if (!tag) throw new Error('Not a valid SVG file.');
  const attr = n => (new RegExp(`\\s${n}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag[0]) || [])[1];
  const absolute = v => /^\s*[\d.]+\s*(px|pt|mm|cm|in)?\s*$/.test(v || '');
  if (absolute(attr('width')) && absolute(attr('height'))) return text;
  const box = (attr('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  const [w, h] = box.length === 4 && box[2] > 0 && box[3] > 0 ? [box[2], box[3]] : [300, 150];
  const k = 2000 / Math.max(w, h); // large nominal size keeps edges sharp
  const sized = tag[0].replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/^<svg/i, `<svg width="${Math.round(w * k)}" height="${Math.round(h * k)}"${attr('viewBox') ? '' : ` viewBox="0 0 ${w} ${h}"`}`);
  return text.slice(0, tag.index) + sized + text.slice(tag.index + tag[0].length);
}

// 'dir' is a normal folder the user can open: logo files put there show up in the app, and a
// subfolder becomes the category of the files first found in it. 'legacy' is the old hidden library.
function library(dir, legacy, types = TYPES) {
  const index = path.join(dir, 'library.json');
  const clean = s => String(s || '').trim().slice(0, 60);
  const load = file => {
    let raw;
    try { raw = fs.readFileSync(file, 'utf8'); }
    catch (e) { if (e.code === 'ENOENT') return { folders: [], items: [] }; throw e; }
    try { const d = JSON.parse(raw); if (Array.isArray(d.items) && Array.isArray(d.folders)) return d; } catch {}
    fs.copyFileSync(file, `${file}.damaged-${Date.now()}`); // keep it for recovery
    return { folders: [], items: [] };
  };
  const write = d => {
    fs.writeFileSync(index + '.tmp', JSON.stringify(d, null, 1));
    fs.renameSync(index + '.tmp', index);
  };
  // A file name that is still unused in the folder.
  const unused = (name, ext) => {
    let file = name + ext;
    for (let n = 2; fs.existsSync(path.join(dir, file)); n++) file = `${name} ${n}${ext}`;
    return file;
  };
  const entry = (file, name, folder) => ({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), file, name: clean(name) || (types === TYPES ? 'Logo' : 'Image'), folder });
  // Logo files in the folder and one level of subfolders, as paths relative to it.
  const files = () => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory()
    ? fs.readdirSync(path.join(dir, e.name)).map(f => `${e.name}/${f}`) : [e.name])
    .filter(f => types.includes(path.extname(f).toLowerCase()) && !path.basename(f).startsWith('.') && fs.statSync(path.join(dir, f)).isFile());

  // Take over logos imported before the folder existed, keeping their ids.
  function migrate(d) {
    const old = legacy && path.join(legacy, 'library.json');
    if (!old || !fs.existsSync(old)) return;
    const prev = load(old);
    for (const i of prev.items) {
      const from = path.join(legacy, path.basename(i.file));
      if (!fs.existsSync(from)) continue;
      const ext = path.extname(i.file), file = unused(clean(i.name).replace(/[\\/:*?"<>|.]/g, '_') || 'Logo', ext);
      fs.copyFileSync(from, path.join(dir, file));
      d.items.push({ ...i, file });
    }
    d.folders = [...new Set([...d.folders, ...prev.folders])].sort();
    write(d);
    fs.renameSync(old, old + '.moved');
  }
  // The index brought in line with what is really in the folder.
  const read = () => {
    fs.mkdirSync(dir, { recursive: true });
    const d = load(index);
    migrate(d);
    const found = files(), before = JSON.stringify(d);
    d.items = d.items.filter(i => found.includes(i.file));
    for (const file of found) {
      if (d.items.some(i => i.file === file)) continue;
      const folder = file.includes('/') ? clean(file.split('/')[0]) : '';
      if (folder && !d.folders.includes(folder)) d.folders = [...d.folders, folder].sort();
      d.items.push(entry(file, path.basename(file, path.extname(file)), folder));
    }
    if (JSON.stringify(d) !== before) write(d);
    return d;
  };
  const view = d => ({ folders: d.folders, items: d.items.map(i => {
    const full = path.join(dir, i.file), out = { ...i, path: full };
    try {
      out.stamp = fs.statSync(full).mtimeMs;
      // Size vector logos in memory, so the user's own file stays untouched.
      if (/\.svg$/i.test(full)) out.data = 'data:image/svg+xml;base64,' + Buffer.from(sizeSvg(fs.readFileSync(full, 'utf8'))).toString('base64');
    } catch {} // the interface reports logos it cannot read
    return out;
  }) });
  const change = fn => { const d = read(); fn(d); write(d); return view(d); };
  return {
    list: () => view(read()),
    add(sources, folder = '') {
      const d = read(), added = [], errors = [];
      for (const src of sources) {
        try {
          const ext = path.extname(src).toLowerCase();
          if (!types.includes(ext)) throw new Error(types === TYPES ? 'Only PNG, SVG and WebP are supported.' : 'Only PNG, JPG, WebP and SVG are supported.');
          if (fs.statSync(src).size > 25 * 1024 * 1024) throw new Error('Larger than 25 MB.');
          if (ext === '.svg') sizeSvg(fs.readFileSync(src, 'utf8'));
          // Choosing a file that is already in the logo folder only selects it.
          const own = d.items.find(i => path.resolve(dir, i.file) === path.resolve(src));
          if (own) { added.push(own.id); continue; }
          const name = path.basename(src, path.extname(src)), file = unused(name, ext);
          fs.copyFileSync(src, path.join(dir, file));
          const item = entry(file, name, d.folders.includes(folder) ? folder : '');
          d.items.push(item); added.push(item.id);
        } catch (e) { errors.push(`${path.basename(src)}: ${e.message}`); }
      }
      write(d);
      return { ...view(d), added, errors };
    },
    rename: (id, name) => change(d => { const i = d.items.find(i => i.id === id); if (i && clean(name)) i.name = clean(name); }),
    move: (id, folder) => change(d => { const i = d.items.find(i => i.id === id); if (i && (!folder || d.folders.includes(folder))) i.folder = folder; }),
    remove: id => change(d => {
      const i = d.items.find(i => i.id === id);
      if (!i) return;
      fs.rmSync(path.join(dir, i.file), { force: true });
      d.items.splice(d.items.indexOf(i), 1);
    }),
    addFolder: name => change(d => { if (clean(name) && !d.folders.includes(clean(name))) d.folders.push(clean(name)); d.folders.sort(); }),
    removeFolder: name => change(d => { d.folders = d.folders.filter(f => f !== name); d.items.forEach(i => { if (i.folder === name) i.folder = ''; }); })
  };
}
module.exports = { library, sizeSvg, TYPES, PICTURES };
