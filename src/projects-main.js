// Project files on disk and the list shown on the start screen. Plain Node, so it can be tested without a window.
const fs = require('fs'), path = require('path');

// 'dir' holds projects the user never saved by hand, plus the list of all known projects.
function projects(dir) {
  const index = path.join(dir, 'recent.json');
  const load = () => { try { const l = JSON.parse(fs.readFileSync(index, 'utf8')); return Array.isArray(l) ? l : []; } catch { return []; } };
  const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.tmp', text); fs.renameSync(file + '.tmp', file); };
  const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  const own = file => same(path.dirname(file), dir);
  const note = entry => write(index, JSON.stringify([entry, ...load().filter(e => !same(e.path, entry.path))].slice(0, 200)));
  return {
    own,
    list: () => load().filter(e => fs.existsSync(e.path)),
    read(file) {
      const text = fs.readFileSync(file, 'utf8'), known = load().find(e => same(e.path, file)), data = JSON.parse(text);
      if (data.app !== 'Quad Sync') throw new Error('This is not a Quad Sync project.');
      note({ path: file, name: data.name || path.basename(file, '.quadsync'), videos: data.clips.length, changed: Date.now(), thumb: known?.thumb || '' });
      return text;
    },
    // Without a file a new one is made up from the name.
    save({ file, name, text, thumb = '' }) {
      if (!file) {
        const base = name.replace(/[\\/:*?"<>|.\x00-\x1f]/g, ' ').trim().slice(0, 60) || 'Project';
        file = path.join(dir, `${base}.quadsync`);
        for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `${base} ${n}.quadsync`);
      }
      write(file, text);
      note({ path: file, name, videos: JSON.parse(text).clips.length, changed: Date.now(), thumb });
      return file;
    },
    // Takes a project off the list; the caller deletes the file only if it lies in the app's own folder.
    forget: file => write(index, JSON.stringify(load().filter(e => !same(e.path, file))))
  };
}
module.exports = { projects };
