// Web and Android version: stands in for the desktop parts, so the interface is the same as on a computer.
// Everything runs and is stored on the visitor's device, nothing is uploaded.
if (!window.require) (() => {
  window.webVersion = true;
  const handlers = {};

  /* ---------- storage on the device ---------- */
  const opened = new Promise((ok, no) => {
    const r = indexedDB.open('quadsync', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('files'); r.result.createObjectStore('media'); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  async function db(store, mode, fn) {
    const t = (await opened).transaction(store, mode), req = fn(t.objectStore(store));
    return new Promise((ok, no) => { t.oncomplete = () => ok(req?.result); t.onerror = t.onabort = () => no(t.error || new Error('Storage failed.')); });
  }
  const full = e => say(`Not saved on this device: ${e.name === 'QuotaExceededError' ? 'not enough free space.' : e.message}`, true);

  // A small file system, so the desktop code for projects and logos runs unchanged. /app stays, /tmp is forgotten.
  const mem = new Map();
  const persist = p => p.startsWith('/app/') && db('files', 'readwrite', s => mem.has(p) ? s.put(mem.get(p), p) : s.delete(p)).catch(full);
  const gone = p => Object.assign(new Error(`ENOENT: ${p}`), { code: 'ENOENT' });
  const under = dir => [...mem.keys()].filter(k => k.startsWith(dir + '/'));
  const path = {
    join: (...a) => a.filter(Boolean).join('/').replace(/\/+/g, '/'),
    dirname: p => p.slice(0, p.lastIndexOf('/')) || '/',
    basename: (p, ext) => { const b = p.slice(p.lastIndexOf('/') + 1); return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b; },
    extname: p => /(?!^)\.[^./]*$/.exec(p.slice(p.lastIndexOf('/') + 1))?.[0] || '',
    resolve: (...a) => path.join(...a)
  };
  const fs = {
    readFileSync(p, enc) { const e = mem.get(p); if (!e) throw gone(p); return !enc ? e.data : typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data); },
    writeFileSync(p, data) { mem.set(p, { data, time: Date.now() }); persist(p); },
    renameSync(a, b) { const e = mem.get(a); if (!e) throw gone(a); mem.set(b, e); mem.delete(a); persist(a); persist(b); },
    copyFileSync(a, b) { fs.writeFileSync(b, fs.readFileSync(a)); },
    existsSync: p => mem.has(p) || under(p).length > 0,
    mkdirSync() {},
    mkdtempSync: prefix => prefix + Math.random().toString(36).slice(2, 8),
    rmSync(p, o) { for (const k of [p, ...o?.recursive ? under(p) : []]) if (mem.delete(k)) persist(k); },
    statSync(p) { const e = mem.get(p); if (!e && !under(p).length) throw gone(p); return { size: e?.data.length || 0, mtimeMs: e?.time || 0, isFile: () => !!e }; },
    readdirSync(dir, o) {
      const names = new Map();
      for (const k of under(dir)) { const rest = k.slice(dir.length + 1), name = rest.split('/')[0]; names.set(name, names.get(name) || rest.includes('/')); }
      return [...names].map(([name, folder]) => o?.withFileTypes ? { name, isDirectory: () => folder, isFile: () => !folder } : name);
    }
  };
  window.Buffer = { from: x => typeof x === 'string' ? { toString: () => btoa(Array.from(new TextEncoder().encode(x), b => String.fromCharCode(b)).join('')) } : new Uint8Array(x) };

  /* ---------- videos and songs ---------- */
  // path -> { file: what the user chose, blob: what is played (a converted copy for AVI), url }
  const files = new Map();
  function register(file, p = `media/${file.size}-${file.lastModified}/${file.name}`) {
    if (!files.has(p)) files.set(p, { file, blob: file, url: URL.createObjectURL(file) });
    return p;
  }
  async function load(p) {
    if (!files.has(p)) { const f = await db('media', 'readonly', s => s.get(p)).catch(() => null); if (f) register(f, p); }
    if (!files.has(p)) throw new Error('The file is not on this device any more.');
    return files.get(p);
  }
  // Videos of a project are copied into the app's storage, so the project opens again without choosing them anew.
  let copying = Promise.resolve();
  const keep = p => copying = copying.then(async () => {
    if (!files.has(p) || await db('media', 'readonly', s => s.count(p))) return;
    navigator.storage?.persist?.();
    await db('media', 'readwrite', s => s.put(files.get(p).file, p));
  }).catch(full);
  const readProject = f => { try { const d = JSON.parse(fs.readFileSync(f, 'utf8')); return [...d.clips, ...d.songs || []].map(x => x.path); } catch { return []; } };
  const songsFile = '/app/music.json', songList = () => { try { return JSON.parse(fs.readFileSync(songsFile, 'utf8')); } catch { return []; } };
  // Copies that no project and no song needs any more are removed.
  async function sweep() {
    await copying;
    const used = new Set([...under('/app/projects').flatMap(readProject), ...songList().map(s => s.path)]);
    for (const k of await db('media', 'readonly', s => s.getAllKeys())) if (k.startsWith('seen/') ? (await db('media', 'readonly', s => s.get(k))).at < Date.now() - 7 * 864e5 : !used.has(k)) await db('media', 'readwrite', s => s.delete(k));
  }

  const recall = p => db('media', 'readonly', s => s.get(`seen/${p}`)).then(r => r?.seen, () => undefined);
  const remember = (p, seen) => db('media', 'readwrite', s => s.put({ at: Date.now(), seen }, `seen/${p}`)).catch(() => {});

  /* ---------- working on while the browser is in the background ---------- */
  // iOS stops pages it does not see, except when they play something: an all but silent loop runs during long work.
  // Where the system still takes the decoder away, the work goes on from the same place afterwards (see frames in web-media.js).
  const hum = (() => {
    const n = 16000, d = new DataView(new ArrayBuffer(44 + n * 2)), text = (at, s) => [...s].forEach((c, i) => d.setUint8(at + i, c.charCodeAt(0)));
    text(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); text(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
    d.setUint32(24, 8000, true); d.setUint32(28, 16000, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); text(36, 'data'); d.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) d.setInt16(44 + i * 2, i % 2 ? 2 : -2, true);
    return Object.assign(new Audio(URL.createObjectURL(new Blob([d.buffer], { type: 'audio/wav' }))), { loop: true });
  })();
  let jobs = 0, screenLock = null, sleeps = 0, woke = 0;
  const awake = async () => { hum.play().catch(() => {}); screenLock = await navigator.wakeLock?.request('screen').catch(() => null); if (!jobs) screenLock?.release(); };
  async function job(fn) {
    if (!jobs++) {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
      if (navigator.mediaSession) {
        navigator.mediaSession.metadata = new MediaMetadata({ title: 'Quad Sync is working', artwork: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }] });
        try { navigator.mediaSession.setActionHandler('pause', () => {}); } catch {} // the lock screen must not stop the work
      }
      window.Android?.work?.(true); awake();
    }
    try { return await fn(); } finally {
      if (!--jobs) { hum.pause(); screenLock?.release(); screenLock = null; window.Android?.work?.(false); if (navigator.mediaSession) navigator.mediaSession.metadata = null; if (navigator.audioSession) navigator.audioSession.type = 'auto'; }
    }
  }
  // Phones only let a page play after a touch, so the loop is allowed at the first one.
  addEventListener('pointerup', () => hum.play().then(() => jobs || hum.pause(), () => {}), { once: true, capture: true });
  addEventListener('visibilitychange', () => { if (document.hidden) sleeps++; else { woke = performance.now(); if (jobs) awake(); } });
  const visible = () => new Promise(done => { const look = () => { if (document.hidden) return; removeEventListener('visibilitychange', look); setTimeout(done, 500); }; addEventListener('visibilitychange', look); look(); });
  /** Gives up on something that died in the background and never answers again. */
  const alive = promise => new Promise((ok, no) => {
    const before = sleeps, timer = setInterval(() => { if (sleeps !== before && !document.hidden && performance.now() - woke > 10000) { clearInterval(timer); no(new Error('Stopped in the background.')); } }, 1000);
    promise.then(ok, no).finally(() => clearInterval(timer));
  });

  const choose = (accept, multiple = true) => new Promise(done => {
    const i = Object.assign(document.createElement('input'), { type: 'file', accept, multiple });
    i.onchange = () => done([...i.files]);
    i.oncancel = () => done([]);
    i.click();
  });

  /* ---------- projects, logos, music ---------- */
  // Desktop files that are plain Node modules.
  async function cjs(name) {
    const module = { exports: {} };
    new Function('module', 'exports', 'require', await (await fetch(name)).text())(module, module.exports, window.require);
    return module.exports;
  }
  let store, logos;
  const ready = (async () => {
    const keys = await db('files', 'readonly', s => s.getAllKeys()), values = await db('files', 'readonly', s => s.getAll());
    keys.forEach((k, i) => mem.set(k, values[i]));
    const [P, L] = await Promise.all([cjs('projects-main.js'), cjs('library.js')]);
    store = P.projects('/app/projects');
    logos = L.library('/app/sponsor-logos');
  })();
  ready.catch(full);

  const logoUrls = new Map();
  const withUrls = v => ({ ...v, items: v.items.map(i => {
    const key = `${i.path}?${i.stamp}`;
    if (!i.data && mem.has(i.path) && !logoUrls.has(key)) logoUrls.set(key, URL.createObjectURL(new Blob([mem.get(i.path).data], { type: /webp$/i.test(i.path) ? 'image/webp' : 'image/png' })));
    return { ...i, data: i.data || logoUrls.get(key) };
  }) });
  // Chosen or dropped logo files are put where the library can read them.
  async function stage(file) {
    const p = `/tmp/pick/${Math.random().toString(36).slice(2, 8)}/${file.name}`;
    fs.writeFileSync(p, new Uint8Array(await file.arrayBuffer()));
    return p;
  }
  async function sponsors(action, ...a) {
    if (action === 'add') a[0] = await Promise.all(a[0].map(async p => files.has(p) ? stage(files.get(p).file) : p));
    return withUrls(logos[action](...a));
  }

  const songLength = p => new Promise((ok, no) => {
    const a = new Audio();
    a.preload = 'metadata'; a.onloadedmetadata = () => ok(a.duration); a.onerror = () => no(new Error('No sound')); a.src = files.get(p).url;
  });
  const SITES = { youtube: 'https://www.youtube.com/audiolibrary', soundcloud: 'https://soundcloud.com/search/sounds?q=fpv&filter.license=to_share', pixabay: 'https://pixabay.com/music/' };
  async function music(action, arg) {
    if (action === 'site') return void open(SITES[arg], '_blank');
    if (action === 'pick') return (await choose('audio/*')).map(f => register(f));
    await ready;
    if (action === 'exists') return load(arg).then(() => true, () => false);
    const list = songList();
    const view = async () => { const l = songList(); await Promise.all(l.map(s => load(s.path).catch(() => {}))); return { library: l.filter(s => files.has(s.path)), fresh: [] }; };
    if (action === 'add') {
      const added = [], errors = [];
      for (const p of arg) try {
        const { file } = await load(p), dur = await songLength(p);
        if (!(dur > 0)) throw new Error('No sound');
        if (!list.some(s => s.path === p)) list.push({ path: p, name: file.name.replace(/\.\w+$/, ''), dur, size: file.size });
        added.push(p); keep(p);
      } catch { errors.push(p.split('/').pop()); }
      fs.writeFileSync(songsFile, JSON.stringify(list.sort((a, b) => a.name.localeCompare(b.name))));
      return { added, errors, ...await view() };
    }
    if (action === 'remove') { fs.writeFileSync(songsFile, JSON.stringify(list.filter(s => s.path !== arg))); sweep(); }
    return view();
  }

  const projectFile = name => `/app/projects/${name.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Project'}.quadsync`;
  function write(p) {
    const file = store.save(p), d = JSON.parse(p.text);
    for (const c of [...d.clips, ...d.songs || []]) keep(c.path);
    return file;
  }

  /* ---------- what the desktop app does in its main process ---------- */
  const calls = {
    open: async () => (await choose('video/*,.avi,.mkv,.ts')).map(f => register(f)),
    'open-logos': async () => Promise.all((await choose('.png,.svg,.webp')).map(stage)),
    'open-logo-folder': async () => 'Logos are stored inside the app. Use "Add logos".',
    sponsors: async (...a) => { await ready; return sponsors(...a); },
    music,
    probe: async p => WebMedia.probe(p),
    projects: async () => { await ready; return store.list(); },
    'project-read': async file => {
      await ready;
      await Promise.all(readProject(file).map(p => load(p).catch(() => {})));
      return store.read(file);
    },
    'project-write': async p => { await ready; return write(p); },
    'project-remove': async file => { await ready; store.forget(file); if (store.own(file)) fs.rmSync(file); sweep(); },
    'project-pick': async () => {
      const [f] = await choose('.quadsync,application/json', false);
      if (!f) return null;
      await ready;
      let file = projectFile(f.name.replace(/\.quadsync$/i, ''));
      for (let n = 2; mem.has(file); n++) file = projectFile(`${f.name.replace(/\.quadsync$/i, '')} ${n}`);
      fs.writeFileSync(file, await f.text());
      return file;
    },
    'project-target': async name => { const n = await askText('Save project as', name); return n && projectFile(n); },
    'save-path': async (_, type = 'mp4') => `fpv-edit.${type}`,
    'show-file': async () => {},
    'update-install': async () => { Android.installUpdate(); return 'browser'; },
    cancel: async () => WebExport.cancel(),
    export: async (clips, o) => job(() => WebExport.run(clips, o)),
    sync: async list => job(() => WebMedia.sync(list)),
    'stick-sync': async (...a) => job(() => WebMedia.stickSync(...a)),
    find: async (ref, list) => job(() => WebMedia.find(ref, list)),
    'find-stop': async () => WebMedia.stop(),
    kind: async (...a) => WebMedia.kind(...a),
    wave: async p => WebMedia.wave(p),
    ear: async p => WebMedia.ear(p),
    loudness: async (...a) => WebMedia.loudness(...a),
    strip: async (...a) => WebMedia.strip(...a),
    still: async p => WebMedia.still(p),
    proxy: async p => WebMedia.proxy(p)
  };
  const modules = {
    electron: {
      ipcRenderer: {
        invoke: async (name, ...a) => { if (!calls[name]) throw new Error('Not available here.'); return calls[name](...a); },
        sendSync: (name, p) => { if (name === 'project-write-now' && store) write(p); },
        on: (n, f) => handlers[n] = f
      },
      webUtils: { getPathForFile: f => register(f) },
      webFrame: { setZoomFactor: z => document.documentElement.style.zoom = z }
    },
    url: { pathToFileURL: p => ({ href: files.get(p)?.url || p }) },
    fs, path, os: { tmpdir: () => '/tmp' }, '../package.json': { version: '__VERSION__' } // filled in by build-web.js
  };
  window.require = name => modules[name] || {};
  window.Web = { files, load, register, handlers, fs, cjs, recall, remember, visible, alive, sleeps: () => sleeps };

  addEventListener('load', () => {
    modules.electron.webFrame.setZoomFactor(+Settings.size);
    // Phones: one column, preview first, tools as a row that scrolls sideways.
    document.head.insertAdjacentHTML('beforeend', `<style>
      @media(max-width:800px){body,body.lib{display:flex;flex-direction:column;height:auto;min-height:100dvh;overflow:auto}
        header{order:-2;flex-wrap:wrap;row-gap:8px;padding:8px 12px;padding-top:max(8px,env(safe-area-inset-top))}header button{white-space:nowrap}
        main{order:-1;height:62dvh;flex:none}#rail{flex-direction:row;overflow-x:auto;flex:none}#rail button{flex:1 0 64px}
        #pane,#side,#spPanel,#songPanel{flex:none;width:auto;max-height:none;overflow:visible}#tl{flex:none;height:300px}#tools{overflow-x:auto}#tools>*{flex:none}#zoom{width:90px}
        dialog{max-width:100vw;max-height:100dvh;overflow:auto}
        #match .flow{display:flex;flex-direction:column;overflow:auto}#match section{flex:none;min-height:180px}#match .flow>.link{display:none}#match .many .list{grid-template-columns:1fr}
        #layEdit .work{grid-template-columns:1fr}#layEdit .hold{height:44dvh}
        dialog .line{grid-template-columns:1fr;gap:5px;margin-bottom:20px}dialog .line:has([type=checkbox]){grid-template-columns:1fr auto;gap:12px}dialog h3{margin-top:26px}}
        .box,#tlin .bar,#ruler{touch-action:none}</style>`);
    const inline = () => document.querySelectorAll('video').forEach(v => v.playsInline = true);
    new MutationObserver(inline).observe(document.body, { childList: true, subtree: true });
    addEventListener('pointerdown', () => ctx.resume(), true);
    // A phone may end the app at any time once it is out of sight.
    addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
    ready.then(sweep).catch(() => {});
    window.Android?.checkUpdate?.();
  });
})();
