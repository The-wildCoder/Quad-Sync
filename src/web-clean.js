// Web and Android: the cleanup and the stick overlay, the jobs of cleanup-main.js and flight-main.js. Loaded when first needed.
// The page decodes and encodes; the network (web-clean-worker.js) and the analysis (flight/host.js) run in workers beside it.
const WebClean = (() => {
  const H = 480, REACH = 4, PIECE = 20, AHEAD = 3;
  const dropped = new Set(), active = new Map(); let idle = 0;
  const gone = () => new Error('Cancelled.');
  /** One after the other. fn gets the job; job.stop is called when it is cancelled. */
  function queue() {
    let line = Promise.resolve();
    return (id, fn) => {
      const run = line.then(async () => {
        if (dropped.delete(id)) throw gone();
        const job = { off: false, stop: null }; active.set(id, job);
        try { return await fn(job); } catch (e) { throw job.off ? gone() : e; } finally { active.delete(id); dropped.delete(id); }
      });
      line = run.catch(() => {});
      return run;
    };
  }
  const work = queue();
  function cancel(id) { const job = active.get(id); if (!job) dropped.add(id); else { job.off = true; job.stop?.(); } }

  /** A worker that answers every message once, in the order they were sent. */
  function helper(src) {
    const w = new Worker(src, { type: 'module' }), open = [];
    const settle = (k, v) => open.shift()?.[k](v), fail = e => { while (open.length) settle('no', e); };
    w.onmessage = ({ data }) => data.error ? fail(new Error(data.error)) : settle('ok', data.answer);
    w.onerror = e => { e.preventDefault(); fail(new Error(e.message || 'A part of Quad Sync could not be loaded.')); };
    return { ask: (m, give = []) => new Promise((ok, no) => { open.push({ ok, no }); w.postMessage(m, give); }), end() { w.terminate(); fail(new Error('Stopped.')); } };
  }

  /* ---------- pictures of a video ---------- */
  async function look(p) {
    const e = await Web.load(p);
    if (WebMedia.isAvi(e)) { // the pictures are taken from the recording itself, not from the copy the player shows
      const a = await WebMedia.aviOf(e), b = await jpeg(e, a.video.find(v => v[1])), i = { e, avi: a, w: b.width, h: b.height, fps: a.fps, count: a.video.length, matrix: 'smpte170m', first: 0 };
      b.close(); return shape(i);
    }
    const track = await (await WebMedia.inputOf(e.blob)).getPrimaryVideoTrack();
    if (!track) throw new Error('This video cannot be read.');
    const fps = (await track.computePacketStats()).averagePacketRate, { matrix } = await track.getColorSpace();
    return shape({ e, w: await track.getDisplayWidth(), h: await track.getDisplayHeight(), fps, count: Math.round(await track.computeDuration() * fps), matrix: matrix || 'smpte170m', first: Math.max(0, await track.getFirstTimestamp()) });
  }
  const shape = i => ({ ...i, W: Math.max(16, Math.round(i.w * H / i.h / 16) * 16) });
  const jpeg = (e, [at, n]) => createImageBitmap(e.file.slice(at, at + n, 'image/jpeg'));
  /** Pictures at these times, the way FFmpeg's fps filter numbers them if the times come from numbered(). */
  async function* pictures(i, times) {
    if (!i.avi) { for await (const f of WebMedia.frames(i.e.blob, times, { raw: true })) { if (!f) throw new Error('This video cannot be read.'); yield f; } return; }
    for (const t of times) {
      let k = Math.min(i.count - 1, Math.floor(t * i.fps + 1e-3)), b = null;
      while (!b && k >= 0) { if (i.avi.video[k][1]) b = await jpeg(i.e, i.avi.video[k]).catch(() => null); k--; } // a lost picture shows the one before
      yield b || await jpeg(i.e, i.avi.video.find(v => v[1]));
    }
  }
  // A picture belongs to the closest step of the output, so number n shows the last one that begins before n + 1/2.
  const numbered = (from, to, fps) => Array.from({ length: Math.max(0, to - from) }, (_, k) => (from + k + .5) / fps - 1e-4);

  /* ---------- cleanup ---------- */
  let net = null, key = ''; // the worker with its network stays for a minute, in case more is to do
  const rest = () => { net?.end(); net = null; key = ''; };
  // How fast each model runs on this device: { [model]: { start: seconds until the first picture, each: seconds per picture and pixel of its width } }.
  const paces = () => { try { return JSON.parse(localStorage.cleanupSpeed) || {}; } catch { return {}; } };
  const learn = (model, pace) => { try { localStorage.cleanupSpeed = JSON.stringify({ ...paces(), [model]: pace }); } catch {} };
  /** Clean pictures number from … to - 1. yuv: { w, matrix } answers I420, otherwise RGB. */
  async function* clean(job, i, from, to, model, yuv) {
    clearTimeout(idle); job.stop = rest;
    const begun = performance.now(), warm = key === `${i.W} ${model}`, sleeps = Web.sleeps(); let first = 0, n = 0;
    const seen = () => { if (!n++) first = performance.now(); };
    try { for (let k = from, tries = 0, slow = false; k < to;) try {
      const first = Math.max(0, k - REACH), last = Math.min(i.count, to + REACH), kind = `${i.W} ${model}`;
      if (key !== kind || slow) { rest(); net = helper('web-clean-worker.js'); key = kind; }
      const how = await net.ask({ start: { W: i.W, first, from: k, to, ...yuv, slow, runtime: `vendor/ort.bin?v=${Web.build}`, build: Web.build, model } });
      if (how === 'wasm') say('This device cannot use its graphics chip here, so the cleanup takes very long.', true);
      // Some pictures are always under way, so the graphics chip has no pause while others are read, converted and saved.
      const open = [], give = f => { const a = net.ask({ picture: f }, f ? [f] : []); a.catch(() => {}); open.push(a); };
      const take = async () => { const got = await Web.alive(open.shift()); if (job.off) throw gone(); if (got) { k++; tries = 0; } return got; };
      for await (const f of pictures(i, numbered(first, last, i.fps))) { give(f); if (open.length > AHEAD) { const got = await take(); if (got) { seen(); yield got; } } }
      for (let n = REACH + AHEAD; k < to;) { while (n && open.length <= AHEAD) { n--; give(); } if (!open.length) throw new Error('This video cannot be read.'); const got = await take(); if (got) { seen(); yield got; } }
    } catch (e) {
      // The graphics chip may have been taken away in the background or be out of memory: go on from here with a new worker, at last without it.
      rest(); if (job.off || ++tries > 2) throw e;
      console.warn(e); slow = tries > 1; await Web.visible();
    } } finally {
      idle = setTimeout(rest, 6e4);
      if (n > 5 && sleeps === Web.sleeps()) learn(model, { start: warm ? paces()[model]?.start ?? 5 : (first - begun) / 1e3, each: (performance.now() - first) / 1e3 / (n - 1) / i.W });
    }
  }
  async function format(w, h, fps) {
    if (!window.VideoEncoder) throw new Error('The cleanup needs a newer system (iOS 17 or Android 10).');
    const M = await WebMedia.bunny(), bitrate = Math.round(w * h * fps * .25), fullCodecString = await WebMedia.h264(w, h, bitrate, fps);
    if (fullCodecString) return { type: 'mp4', format: new M.Mp4OutputFormat({ fastStart: false }), video: { codec: 'avc', bitrate, fullCodecString } };
    if (await M.canEncodeVideo('vp9', { width: w, height: h, bitrate })) return { type: 'webm', format: new M.WebMOutputFormat(), video: { codec: 'vp9', bitrate } };
    throw new Error('This device cannot save the clean video.');
  }
  const run = (id, p, from, to, model) => work(id, async job => {
    Web.handlers['cleanup-stage']?.(null, id, 'load');
    const i = await look(p), start = Math.floor(from * i.fps + 1e-6), end = Math.min(i.count, Math.ceil(to * i.fps - 1e-6)), path = `clean${{ lux: '', miko: '-specks', soren: '-soren' }[model]}1/${start}-${end}/${p}`, made = { path, from: start / i.fps, to: end / i.fps };
    if (end <= start) throw new Error('This video cannot be read.');
    if (await Web.load(path).then(() => true, () => false)) return made;
    const M = await WebMedia.bunny(), w = Math.round(i.w * H * 2 / i.h / 2) * 2, h = H * 2, kind = await format(w, h, i.fps);
    // Piece by piece, each stored at once: after a fault or a closed page the work goes on where it was, and a long video does not fill the memory.
    const step = Math.max(1, Math.round(PIECE * i.fps)), pieces = [];
    for (let a = start; a < end; a += step) pieces.push([a, end - a < step * 1.5 ? end : a + step]), a = pieces.at(-1)[1] - step;
    const name = ([a, b]) => `part/${a}-${b}/${path}`, save = (parts, to) => Web.register(new File(parts, `clean.${kind.type}`, { type: `video/${kind.type}` }), to);
    const tell = n => Web.handlers['cleanup-progress']?.(null, id, n / (end - start));
    for (const piece of pieces) if (!await Web.load(name(piece)).then(() => true, () => false)) { save(await make(...piece), name(piece)); await Web.stow(name(piece)); } else tell(piece[1] - start);
    if (pieces.length === 1) save([(await Web.load(name(pieces[0]))).file], path);
    else {
      const file = WebMedia.collect(), out = new M.Output({ format: kind.format, target: new M.StreamTarget(file.stream, { chunked: true }) }), video = new M.EncodedVideoPacketSource(kind.video.codec); out.addVideoTrack(video); await out.start();
      for (const piece of pieces) {
        const track = await (await WebMedia.inputOf((await Web.load(name(piece))).file)).getPrimaryVideoTrack(), decoderConfig = await track.getDecoderConfig(), late = (piece[0] - start) / i.fps;
        for await (const x of new M.EncodedPacketSink(track).packets()) await video.add(x.clone({ timestamp: x.timestamp + late }), { decoderConfig });
      }
      await out.finalize(); save(file.parts, path);
    }
    Web.keep(path); await Web.kept(); for (const piece of pieces) Web.drop(name(piece));
    return made;
    /** The clean pictures a … b - 1 as the parts of a file. */
    async function make(a, b) { for (let tries = 0; ; tries++) {
      const sleeps = Web.sleeps(), file = WebMedia.collect(), out = new M.Output({ format: kind.format, target: new M.StreamTarget(file.stream, { chunked: true }) }), video = new M.VideoSampleSource({ ...kind.video, keyFrameInterval: 1 });
      out.addVideoTrack(video);
      try {
        await out.start(); let n = 0;
        for await (const { data, space } of clean(job, i, a, b, model, { w, matrix: i.matrix })) {
          // The colours carry the same label as in the original, so the player shows both alike.
          const colorSpace = { primaries: 'bt709', transfer: 'bt709', matrix: i.matrix, ...space, fullRange: false };
          const s = new M.VideoSample(data, { format: 'I420', codedWidth: w, codedHeight: h, timestamp: n / i.fps, duration: 1 / i.fps, colorSpace });
          try { await Web.alive(video.add(s)); } finally { s.close(); }
          if (++n % 5 === 0) tell(a - start + n);
        }
        await Web.alive(out.finalize());
        return file.parts;
      } catch (e) {
        await out.cancel().catch(() => {});
        if (job.off || sleeps === Web.sleeps() && !document.hidden || tries > 1) throw e;
        await Web.visible();
      }
    } }
  });
  /** Seconds the cleanup of from … to will take. The first time, a few pictures are cleaned to find out. */
  async function time(id, p, from, to, model) {
    const i = await look(p); let pace = paces()[model];
    if (!pace) {
      const test = model === 'soren' ? 'lux' : model; // shortcut: Soren takes 2.3 times as long as Lux (RTX 3080), measuring it would load 110 MB unasked; its first real run corrects this
      if (!paces()[test]) await work(id, async job => {
        const a = Math.floor(from * i.fps), until = Math.min(i.count, a + 12); let begun = 0;
        for await (const _ of clean(job, i, a, until, test, { w: Math.round(i.w * H * 2 / i.h / 2) * 2, matrix: i.matrix })) { begun ||= performance.now(); if (performance.now() - begun > 2e4) break; }
      });
      const known = paces()[test]; if (!known) return 0;
      pace = test === model ? known : { start: known.start * 1.5, each: known.each * 2.3 };
    }
    return pace.start + pace.each * i.W * (to - from) * i.fps;
  }
  const still = (id, p, at, model) => work(id, async job => {
    const i = await look(p), k = Math.max(0, Math.min(i.count - 1, Math.round(at * i.fps)));
    for await (const { data } of clean(job, i, k, k + 1, model)) return { w: i.W * 2, h: H * 2, data };
  });
  /** Small pictures from all over the video, to work out the automatic colours. */
  async function colors(p, len) {
    const w = 96, h = 72, out = new Uint8Array(SPOTS.length * w * h * 3); let o = 0;
    for await (const c of WebMedia.frames((await Web.load(p)).blob, SPOTS.map(k => k * len), { width: w, height: h, fit: 'fill' })) {
      if (!c) throw new Error('The colors of this video could not be read.');
      const { data } = c.getContext('2d').getImageData(0, 0, w, h);
      for (let i = 0; i < data.length; i += 4) { out[o++] = data[i]; out[o++] = data[i + 1]; out[o++] = data[i + 2]; }
    }
    return out;
  }

  /* ---------- stick overlay ---------- */
  const flights = queue();
  async function sticks(id, p) {
    const known = `seen-sticks2/${p}`, old = await Web.recall(known);
    if (old) return old;
    return flights(id, async job => {
      const i = await look(p), w = new Worker('flight/host.js', { type: 'module' }); let source = null;
      const asked = {
        probe: () => ({ meta: { duration: i.count / i.fps - i.first, width: i.w, height: i.h, fps: i.fps, offset: i.first } }),
        async pictures({ fps, minGap }) {
          let times;
          if (fps) times = numbered(Math.round(i.first * fps), Math.round(i.count / i.fps * fps), fps);
          else { let last = -1; times = (await WebMedia.stamps(p)).filter(t => t > -.001 && (last < 0 || t - last >= minGap - .001) && (last = t, true)); }
          source = { list: pictures(i, times.map(t => t + 1e-6)), times, n: 0 };
          return asked.next();
        },
        async next() { const r = await source.list.next(); return r.done ? {} : { picture: r.value, t: source.times[source.n++] - source.times[0] }; }
      };
      try {
        const data = await new Promise((ok, no) => {
          job.stop = () => no(gone());
          w.onerror = e => { e.preventDefault(); no(new Error('Reading the video stopped unexpectedly. Please try again.')); };
          w.onmessage = async ({ data: m }) => {
            if (m.data) ok(m.data);
            else if (m.error) no(new Error(m.error));
            else if (!m.ask) Web.handlers['flight-progress']?.(null, id, m);
            else try { const r = await asked[m.ask](m); w.postMessage({ reply: true, ...r }, r.picture ? [r.picture] : []); } catch (e) { w.postMessage({ reply: true, error: e.message }); }
          };
          w.postMessage({ video: p, out: 'sticks' });
        });
        Web.remember(known, data);
        return data;
      } finally { w.terminate(); source?.list.return(); }
    });
  }
  return { run, time, still, colors, sticks, cancel };
})();
