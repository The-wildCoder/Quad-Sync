// Web version: stands in for the desktop parts. Everything runs on the visitor's device, nothing is uploaded.
if (!window.require) (() => {
  window.webVersion = true;
  const files = new Map(), handlers = {}; let count = 0, cancelled = false;
  const register = f => { const p = `${++count}/${f.name}`; files.set(p, { file: f, url: URL.createObjectURL(f) }); return p; };
  const open = () => new Promise(done => {
    const i = Object.assign(document.createElement('input'), { type: 'file', accept: 'video/*', multiple: true });
    i.onchange = () => done([...i.files].map(register));
    i.oncancel = () => done([]);
    i.click();
  });
  // The sound alone, cut out of an MP4/MOV; other files are decoded as a whole, if they fit into memory.
  async function packed(file) {
    const found = await mp4Sound(file).catch(() => null);
    if (found) return found;
    if (file.size > 4e8) throw new Error('This file is too large to read its sound here.');
    return { data: new Uint8Array(await file.arrayBuffer()), skip: 0 };
  }
  async function pcm(p, rate = 8000) {
    const { data, skip } = await packed(files.get(p).file);
    if (!data) throw new Error('No sound.');
    const audio = await new OfflineAudioContext(1, 1, rate).decodeAudioData(data.buffer);
    return Int16Array.from(audio.getChannelData(0).subarray(Math.round(skip * rate)), v => Math.max(-1, Math.min(1, v)) * 32767);
  }
  const probe = p => new Promise((ok, no) => {
    const v = Object.assign(document.createElement('video'), { preload: 'metadata', muted: true, src: files.get(p).url });
    v.onloadedmetadata = async () => {
      const audio = await pcm(p).then(() => true, () => false);
      ok({ dur: v.duration, w: v.videoWidth, h: v.videoHeight, fps: 30, audio });
    };
    v.onerror = () => no(new Error('This browser cannot play the file.'));
  });
  async function wave(p) {
    const s = await pcm(p);
    return Array.from({ length: Math.ceil(s.length / 160) }, (_, i) => s.subarray(i * 160, i * 160 + 160).reduce((m, v) => Math.max(m, Math.abs(v)), 0) / 32767);
  }
  // Sound only: reading every frame of a video is too slow in a browser.
  async function match(list) {
    const found = [], edges = [];
    for (const c of list) {
      say(`Analyzing sound: ${c.name}…`);
      const s = c.audio ? await pcm(c.path, RATE).catch(() => null) : null;
      found.push({ dur: c.dur, still: c.role === 'Handcam', loose: c.role === 'DVR', pcm: s, sound: s && spectrum(s) });
    }
    for (let a = 0; a < found.length; a++) for (let b = a + 1; b < found.length; b++) {
      say('Matching the recordings…'); await new Promise(r => setTimeout(r, 30));
      edges.push({ a, b, ...window.match(found[a], found[b]) });
    }
    return { still: found.map(() => false), edges };
  }
  // Records the running preview, so an export takes as long as the video.
  async function record(o) {
    const h = Math.min(o.height, 1080), w = Math.round(h * 16 / 9);
    const canvas = Object.assign(document.createElement('canvas'), { width: o.tall ? h : w, height: o.tall ? w : h });
    const g = canvas.getContext('2d'), sound = ctx.createMediaStreamDestination(), stream = canvas.captureStream(30);
    clips.forEach(c => c.gain.connect(sound));
    stream.addTrack(sound.stream.getAudioTracks()[0]);
    // AAC first: many apps cannot use Opus sound in an MP4.
    const type = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: Math.min(o.mbps, 12) * 1e6 }), parts = [];
    rec.ondataavailable = e => parts.push(e.data);
    const stopped = new Promise(r => rec.onstop = r);
    cancelled = false; T = 0; await ctx.resume(); playing = true; rec.start(1000);
    await new Promise(done => (function draw() {
      Scene.paint(g, canvas.width, canvas.height); // shortcut: transitions are hard cuts here, draw them on the canvas when the web version needs them
      handlers.progress?.(null, total() ? T / total() : 1);
      if (playing && !cancelled) requestAnimationFrame(draw); else done();
    })());
    playing = false; rec.stop(); await stopped;
    clips.forEach(c => c.gain.disconnect(sound));
    if (cancelled) throw new Error('Export cancelled.');
    const file = new File(parts, `quad-sync.${type.includes("mp4") ? "mp4" : "webm"}`, { type: type.split(";")[0] });
    // Phones only allow saving after a tap, so the result waits behind a button.
    const d = document.createElement('dialog');
    d.innerHTML = '<p>Your video is ready.</p><button>Save video</button> <button>Close</button>';
    const [save, close] = d.querySelectorAll('button');
    save.onclick = async () => {
      if (window.Android) return androidSave(file, save); // the Android app: its web view cannot download or share files
      if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
      Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name }).click();
    };
    close.onclick = () => d.remove();
    document.body.append(d); d.showModal();
    return file.name;
  }
  async function androidSave(file, button) {
    button.disabled = true;
    Android.start(file.name, file.type);
    for (let at = 0; at < file.size; at += 3 << 18) {
      const url = await new Promise(done => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(file.slice(at, at + (3 << 18))); });
      if (!Android.write(url.slice(url.indexOf(',') + 1))) break;
    }
    button.textContent = Android.done() ? 'Saved in Movies/Quad Sync' : 'Saving failed';
    button.disabled = false;
  }
  const desktopOnly = () => { throw new Error('Only available in the desktop app.'); };
  const calls = {
    open, probe, wave, strip: async () => [], ear: async () => 'both', export: (_, o) => record(o), sync: match, 'save-path': () => 'video',
    cancel: () => cancelled = true, proxy: desktopOnly, sponsors: () => ({ items: [], folders: [], templates: [] })
  };
  const modules = {
    electron: { ipcRenderer: { invoke: async (name, ...a) => (calls[name] || desktopOnly)(...a), on: (n, f) => handlers[n] = f }, webUtils: { getPathForFile: register } },
    url: { pathToFileURL: p => ({ href: files.get(p)?.url || p }) }
  };
  window.require = name => modules[name] || {};
  addEventListener('load', () => {
    window.pickSticks = () => say('Clicking the sticks only works in the desktop app. Drag the handcam in the timeline instead.', true);
    document.head.insertAdjacentHTML('beforeend', `<style>#spToggle,#spToggle+.i,.row.sponsors,.sponsor-track,#typeRow,#rail [data-pane=logos]{display:none!important}
      @media(max-width:800px){body,body.lib{display:flex;flex-direction:column;height:auto;min-height:100dvh;overflow:auto}
        header{order:-2;flex-wrap:wrap;row-gap:8px;padding:8px 12px;padding-top:max(8px,env(safe-area-inset-top))}header button{white-space:nowrap}
        main{order:-1;height:62dvh;flex:none}#rail{flex-direction:row;overflow-x:auto;flex:none}#rail button{flex:1 0 64px}
        #pane,#side,#spPanel,#songPanel{flex:none;width:auto;max-height:none;overflow:visible}#tl{flex:none;height:300px}#tools{overflow-x:auto}#tools>*{flex:none}#zoom{width:90px}}
        .box,#tlin .bar,#ruler{touch-action:none}</style>`);
    const inline = () => document.querySelectorAll('video').forEach(v => v.playsInline = true);
    new MutationObserver(inline).observe(document.body, { childList: true, subtree: true });
    addEventListener('pointerdown', () => ctx.resume(), true);
  });
})();
