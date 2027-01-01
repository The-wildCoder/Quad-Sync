// Web and Android: what the desktop app asks FFmpeg for, done with the browser's own decoders.
const WebMedia = (() => {
  if (!window.webVersion) return null;
  const scripts = new Map();
  const script = src => scripts.get(src) || scripts.set(src, new Promise((ok, no) => {
    document.head.append(Object.assign(document.createElement('script'), { src, onload: ok, onerror: () => { scripts.delete(src); no(new Error(`Could not load ${src}`)); } }));
  })).get(src);
  const bunny = async () => { await script('vendor/mediabunny.js'); return Mediabunny; };
  const inputOf = async blob => { const M = await bunny(); return new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS }); };
  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

  /** Pictures of a video at the given times (ascending), scaled to w x h. raw: as VideoFrames in their own size and colours, to be closed by the caller. */
  async function* frames(blob, times, { raw, ...options }) {
    const M = await bunny();
    for (let k = 0, tries = 0; k < times.length;) {
      const sleeps = Web.sleeps();
      let list = null;
      try {
        const track = await (await inputOf(blob)).getPrimaryVideoTrack();
        if (!track || !await track.canDecode()) throw new Error('This device cannot decode the video.');
        // Times are those of the player. A shortened video keeps older pictures before its start (negative times), another one may start late.
        const first = Math.max(0, await track.getFirstTimestamp());
        const at = times.slice(k).map(t => Math.max(t, first)), plain = raw && !track.rotation; // a turned picture has to go over a canvas
        list = plain ? new M.VideoSampleSink(track).samplesAtTimestamps(at) : new M.CanvasSink(track, { poolSize: 2, ...options }).canvasesAtTimestamps(at);
        for (let r; !(r = await Web.alive(list.next())).done;) {
          const v = r.value; k++; tries = 0;
          yield !v ? null : plain ? sampleFrame(v) : raw ? new VideoFrame(v.canvas, { timestamp: 0 }) : v.canvas;
        }
        return;
      } catch (e) {
        // iOS may take the decoder away while the browser is in the background: go on from here afterwards.
        if (sleeps === Web.sleeps() && !document.hidden || ++tries > 3) throw e;
        await Web.visible();
      } finally { list?.return?.().catch?.(() => {}); }
    }
  }
  const sampleFrame = s => { const f = s.toVideoFrame(); s.close(); return f; };
  // A new file grows on the device's storage rather than in memory; the muxer may go back to fill in sizes.
  function collect() {
    const parts = []; let size = 0;
    const stream = new WritableStream({ write({ data, position }) {
      const bytes = new Blob([data.slice()]);
      if (position === size) { parts.push(bytes); size += bytes.size; return; }
      const whole = new Blob(parts), gap = new Uint8Array(Math.max(0, position - size));
      parts.splice(0, parts.length, whole.slice(0, position), gap, bytes, whole.slice(position + bytes.size)); size = Math.max(size, position + bytes.size);
    } });
    return { stream, parts };
  }
  async function size(p) {
    const t = await (await inputOf((await Web.load(p)).blob)).getPrimaryVideoTrack();
    return [t.displayWidth, t.displayHeight];
  }

  /* ---------- goggle recordings (AVI with MJPEG), which browsers cannot play ---------- */
  async function readAvi(file) {
    const text = (d, at) => String.fromCharCode(d.getUint8(at), d.getUint8(at + 1), d.getUint8(at + 2), d.getUint8(at + 3));
    const view = async (at, n) => new DataView(await file.slice(at, at + n).arrayBuffer());
    const video = [], audio = [], movies = []; let index = null, fps = 30, codec = '', sound = null, kind = '';
    // Goggles fill every block up to 512 bytes without saying so: the next chunk is searched from where it should be.
    async function next(at, to) {
      for (const step = 65536; at + 8 <= to; at += step) {
        const d = new Uint8Array(await file.slice(at, Math.min(to, at + step + 10)).arrayBuffer()), digit = c => c > 47 && c < 58;
        for (let i = 0; i + 8 <= d.length && i < step; i++) if (digit(d[i]) && digit(d[i + 1]) && (d[i + 2] === 119 && d[i + 3] === 98 || d[i + 2] === 100 && (d[i + 3] === 99 || d[i + 3] === 98)) // wb, dc, db
          && d[i + 7] === 0 && (d[i + 2] === 119 || d[i + 8] === 255 && d[i + 9] === 216 || !(d[i + 4] | d[i + 5] | d[i + 6]))) return at + i; // pictures begin with FF D8, lost ones are empty
      }
      return to;
    }
    async function walk(from, to) {
      for (let at = from; at + 12 <= to;) {
        const h = await view(at, 12), id = text(h, 0), n = h.getUint32(4, true), list = id === 'RIFF' || id === 'LIST';
        if (!/^(RIFF|LIST|JUNK|idx1|hdrl|avih|str[hfdn]|vprp|ISFT|\d\d(d[cb]|wb|ix)|ix\d\d)$/.test(id) || !list && at + 8 + n > file.size) { at = await next(at + 1, to); continue; }
        if (list && !n) { if (text(h, 8) === 'movi') movies.push([at + 8, to]); else await walk(at + 12, to); return; } // the recorder lost power before it wrote the length
        if (list && text(h, 8) === 'movi') movies.push([at + 8, Math.min(to, at + 8 + n)]);
        else if (list) await walk(at + 12, Math.min(to, at + 8 + n));
        else if (id === 'idx1') index = [at + 8, n];
        else if (id === 'strh') { const d = await view(at + 8, Math.min(n, 56)); kind = text(d, 0); if (kind === 'vids') { codec = text(d, 4).toUpperCase(); fps = d.getUint32(24, true) / d.getUint32(20, true) || 30; } }
        else if (id === 'strf' && kind === 'auds') { const d = await view(at + 8, 16); sound = { format: d.getUint16(0, true), channels: d.getUint16(2, true), rate: d.getUint32(4, true), bits: d.getUint16(14, true) }; }
        else if (/^\d\dd[cb]$/.test(id)) video.push([at + 8, n]); // an empty one stands for a lost picture and still takes its time
        else if (/^\d\dwb$/.test(id) && n) audio.push([at + 8, n]);
        at += 8 + n + n % 2;
      }
    }
    /** The list of all chunks at the end of the file. It names a picture twice where one was lost, so the clock stays right. */
    async function listed() {
      if (!index || movies.length !== 1) return false;
      const d = await view(...index), all = [], n = Math.floor(d.byteLength / 16); let base = 0;
      for (let i = 0; i < n; i++) all.push([text(d, i * 16), d.getUint32(i * 16 + 8, true), d.getUint32(i * 16 + 12, true)]);
      const fits = async ([id, at]) => at + base + 8 <= file.size && text(await view(at + base, 4), 0) === id;
      const some = [all[0], all[n >> 1], all[n - 1]]; if (!n) return false;
      for (base of [movies[0][0], 0]) if ((await Promise.all(some.map(fits))).every(Boolean)) { video.length = audio.length = 0;
        for (const [id, at, size] of all) if (/^\d\dd[cb]$/.test(id)) video.push([at + base + 8, size]); else if (/^\d\dwb$/.test(id) && size) audio.push([at + base + 8, size]);
        return video.length > 0;
      }
      return false;
    }
    await walk(0, file.size); if (!await listed()) for (const [a, b] of movies) await walk(a + 4, b);
    if (!(fps >= 1 && fps <= 240)) fps = 30;
    if (!video.some(v => v[1]) || !/MJPG|JPEG/.test(codec)) throw new Error('Only MJPEG AVI files can be read here.');
    return { video, audio, fps, sound: sound?.format === 1 && sound.bits === 16 ? sound : null };
  }
  const isAvi = e => /\.avi$/i.test(e.file.name), aviOf = async e => e.avi ||= await readAvi(e.file);
  /** The recording as MP4. gaps: jumps in its clock that are left out (see jumps). */
  async function aviVideo(e, gaps = []) {
    const M = await bunny(), avi = await aviOf(e);
    const jpeg = i => createImageBitmap(e.file.slice(avi.video[i][0], avi.video[i][0] + avi.video[i][1], 'image/jpeg'));
    const file = collect(), first = await jpeg(avi.video.findIndex(v => v[1])), c = canvas(first.width & ~1, first.height & ~1), g = c.getContext('2d');
    const out = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: false }), target: new M.StreamTarget(file.stream, { chunked: true }) });
    const pictures = new M.CanvasSource(c, { codec: 'avc', bitrate: 6e6, fullCodecString: await h264(c.width, c.height, 6e6) }); out.addVideoTrack(pictures);
    let tone = null, speak = async () => {};
    if (avi.sound && avi.audio.length) {
      const parts = await Promise.all(avi.audio.map(([at, n]) => e.file.slice(at, at + n).arrayBuffer()));
      const all = new Int16Array(await new Blob(parts).arrayBuffer()), ch = avi.sound.channels, n = Math.floor(all.length / ch);
      // Goggles record 8000 values per second, which the AAC encoders of browsers refuse. Ten seconds at a time, so a long recording fits into the memory.
      const from = avi.sound.rate, rate = from < 44100 ? 48000 : from, total = Math.floor(n * rate / from); let done = 0;
      speak = async until => {
        while (done < total && done / rate <= until) {
          const length = Math.min(rate * 10, total - done), part = new AudioBuffer({ length, numberOfChannels: ch, sampleRate: rate });
          for (let k = 0; k < ch; k++) { const d = part.getChannelData(k); for (let i = 0; i < length; i++) { const x = (done + i) * from / rate, j = Math.floor(x), a = all[j * ch + k], b = all[Math.min(n - 1, j + 1) * ch + k]; d[i] = (a + (b - a) * (x - j)) / 32768; } }
          done += length; await tone.add(part);
        }
      };
      tone = new M.AudioBufferSource({ codec: 'aac', bitrate: 192000 }); out.addAudioTrack(tone);
      await aac(M);
    }
    await out.start();
    for (let i = 0; i < avi.video.length; i++) {
      const t = i / avi.fps; if (!avi.video[i][1] && gaps.some(g => t < g.at - .001 && t > g.at - g.len - .5 / avi.fps)) continue;
      await speak(t); const b = avi.video[i][1] ? await jpeg(i).catch(() => null) : null;
      if (b) { g.drawImage(b, 0, 0); b.close(); }
      await pictures.add(t - missed(gaps, t), 1 / avi.fps);
      if (i % 60 === 0) say(`Converting ${e.file.name}: ${Math.round(i / avi.video.length * 100)}%`);
    }
    await speak(Infinity); await out.finalize();
    return new Blob(file.parts, { type: 'video/mp4' });
  }
  async function convertAvi(p) {
    const e = Web.files.get(p);
    e.blob = await aviVideo(e); URL.revokeObjectURL(e.url); e.url = URL.createObjectURL(e.blob);
  }

  /* ---------- the clock of a recording ---------- */
  /** When the pictures of a file begin, in seconds. */
  async function stamps(p) {
    const e = await Web.load(p), out = [];
    if (isAvi(e)) { const a = await aviOf(e); return a.video.flatMap((v, i) => v[1] ? [i / a.fps] : []); }
    const M = await bunny(), track = await (await inputOf(e.blob)).getPrimaryVideoTrack();
    if (track) for await (const x of new M.EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) out.push(x.timestamp);
    return out.sort((a, b) => a - b);
  }
  /** Jumps in the clock of a recording without sound: [{ at, len }] in seconds. With sound the clock can be trusted. */
  async function jumps(p) {
    const t = await stamps(p), steps = t.slice(1).map((v, i) => v - t[i]), usual = [...steps].sort((a, b) => a - b)[steps.length >> 1];
    const found = steps.flatMap((v, i) => v > Math.max(.1, 4 * usual) ? [{ at: t[i + 1], len: v - usual }] : []);
    // More than that is a camera that films whenever it likes. A shortened video (negative times) cannot be packed anew without encoding.
    return found.length <= 3 && found.every(g => g.len < 5) && t[0] > -.001 ? found : [];
  }
  const missed = (gaps, t) => gaps.reduce((s, g) => t >= g.at - .001 ? s + g.len : s, 0);
  /** A copy without the jumps in its clock. Nothing is encoded again, except for AVI, which has to be converted anyway. */
  async function repair(p) {
    const made = `made/repaired/${p}`;
    if (await Web.load(made).then(() => true, () => false)) return made;
    const e = await Web.load(p), gaps = await jumps(p); let parts;
    if (isAvi(e)) parts = [await aviVideo(e, gaps)];
    else {
      const M = await bunny(), track = await (await inputOf(e.blob)).getPrimaryVideoTrack(), file = collect(), config = await track.getDecoderConfig();
      const out = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: false }), target: new M.StreamTarget(file.stream, { chunked: true }) }), pictures = new M.EncodedVideoPacketSource(await track.getCodec());
      out.addVideoTrack(pictures); await out.start();
      for await (const x of new M.EncodedPacketSink(track).packets()) {
        const less = missed(gaps, x.timestamp);
        await pictures.add(x.clone({ timestamp: Math.max(0, x.timestamp - less), duration: x.duration - missed(gaps, x.timestamp + x.duration) + less }), { decoderConfig: config });
      }
      await out.finalize(); parts = file.parts;
    }
    Web.register(new File(parts, e.file.name.replace(/\.\w+$/, '') + '.mp4', { type: 'video/mp4', lastModified: e.file.lastModified }), made); Web.keep(made);
    return made;
  }
  // Some devices take only some profiles of H.264. Gives the first codec string that works, or undefined.
  async function h264(width, height, bitrate, framerate = 30) {
    const level = width * height > 2.3e6 || bitrate > 2e7 ? '33' : framerate > 30 ? '2a' : '28';
    for (const profile of ['6400', '4d00', '4200']) {
      const codec = `avc1.${profile}${level}`;
      if ((await VideoEncoder.isConfigSupported({ codec, width, height, bitrate, framerate })).supported) return codec;
    }
  }
  // Older systems have no AAC encoder of their own.
  async function aac(M) {
    if (await M.canEncodeAudio('aac')) return;
    await script('vendor/mediabunny-aac-encoder.js'); MediabunnyAacEncoder.registerAacEncoder();
  }

  /* ---------- sound ---------- */
  // The sound alone, cut out of an MP4/MOV; other files are decoded as a whole, if they fit into memory.
  async function packed(blob) {
    const found = await mp4Sound(blob).catch(() => null);
    if (found) return found;
    if (blob.size > 4e8) throw new Error('This file is too large to read its sound here.');
    return { data: new Uint8Array(await blob.arrayBuffer()), skip: 0 };
  }
  /** Float channels at the given rate, without the encoder's lead-in. */
  async function decode(p, rate, channels = 2) {
    const { data, skip } = await packed((await Web.load(p)).blob);
    if (!data) throw new Error('No sound.');
    const b = await new OfflineAudioContext(channels, 1, rate).decodeAudioData(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
    const cut = Math.round(skip * rate);
    return Array.from({ length: b.numberOfChannels }, (_, i) => {
      const d = b.getChannelData(i);
      if (cut >= 0) return d.subarray(cut);
      const all = new Float32Array(d.length - cut); all.set(d, -cut); return all;
    });
  }
  const int16 = x => Int16Array.from(x, v => Math.max(-1, Math.min(1, v)) * 32767);
  async function mono(p, rate) {
    const c = await decode(p, rate);
    return c.length < 2 ? int16(c[0]) : int16(c[0].map((v, i) => (v + c[1][i]) / 2));
  }
  async function wave(p) {
    const s = await mono(p, 8000);
    const peaks = Array.from({ length: Math.ceil(s.length / 160) }, (_, i) => s.subarray(i * 160, i * 160 + 160).reduce((m, v) => Math.max(m, Math.abs(v)), 0));
    const top = peaks.reduce((m, v) => Math.max(m, v), 1);
    return peaks.map(v => v / top);
  }
  async function ear(p) {
    const c = await decode(p, 8000);
    if (c.length < 2) return 'L';
    let l = 0, r = 0;
    for (let i = 0; i < c[0].length; i += 3) { l += c[0][i] ** 2; r += c[1][i] ** 2; }
    return l > r * 100 ? 'L' : r > l * 100 ? 'R' : 'both'; // 20 dB apart
  }
  async function loudness(p, side, parts) {
    const c = await decode(p, 8000), L = c[0], R = c[1] || c[0];
    const mix = L.map((v, i) => side === 'L' ? v : side === 'R' ? R[i] : (v + R[i]) / 2);
    // High-pass at 120 Hz, as on the desktop: rumble does not count.
    const w = 2 * Math.PI * 120 / 8000, a = Math.sin(w) / Math.SQRT2, k = Math.cos(w), a0 = 1 + a, b0 = (1 + k) / 2 / a0, a1 = -2 * k / a0, a2 = (1 - a) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < mix.length; i++) { const x = mix[i], y = b0 * (x - 2 * x1 + x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; mix[i] = y; }
    const all = int16(mix);
    return parts.map(([from, to]) => Edit.loudness(all.subarray(Math.round(from * 8000), Math.round(to * 8000))));
  }

  /* ---------- what a video is ---------- */
  async function probe(p) {
    const e = await Web.load(p);
    if (isAvi(e) && e.blob === e.file) await convertAvi(p);
    const input = await inputOf(e.blob), track = await input.getPrimaryVideoTrack().catch(() => null);
    const v = Object.assign(document.createElement('video'), { preload: 'metadata', muted: true });
    const seen = await new Promise(ok => { v.onloadedmetadata = () => ok(true); v.onerror = () => ok(false); v.src = e.url; });
    const sound = !track && !v.videoWidth && !!await input.getPrimaryAudioTrack().catch(() => null); // only a sound recording
    if (!track && !(seen && v.videoWidth) && !sound) throw new Error('This browser cannot read the file.');
    const dur = seen && isFinite(v.duration) ? v.duration : await input.computeDuration();
    const fps = track ? await track.computePacketStats(120).then(s => s.averagePacketRate, () => 30) : 30;
    const audio = await packed(e.blob).then(s => !!s.data, () => false);
    // Recording time by the camera's own clock; goggle recorders have none and write 1979.
    const made = await mp4Created(e.file).catch(() => null), saved = e.file.lastModified - dur * 1e3;
    const start = made > Date.UTC(2010, 0) ? made : saved < Date.UTC(2010, 0) ? null : saved - new Date(saved).getTimezoneOffset() * 6e4;
    const w = v.videoWidth || track?.displayWidth || 0, h = v.videoHeight || track?.displayHeight || 0, cam = [e.file.name.replace(/\d.*$/, ''), track?.codec, w, h].join('|'); // the same for all recordings of one camera
    return { cam, start, dur, w, h, fps: fps || 30, audio: audio || sound, ...sound && { sound } };
  }
  async function picture(p, at, height) {
    const [w, h] = await size(p), H = Math.min(height, h), W = Math.round(w * H / h / 2) * 2;
    const out = [];
    for await (const c of frames((await Web.load(p)).blob, at, { width: W, height: H, fit: 'fill' })) out.push(c ? c.toDataURL('image/jpeg', .75) : null);
    return out;
  }
  const still = async p => (await picture(p, [0], 540))[0];
  async function strip(p, dur) {
    const n = Math.max(6, Math.min(40, Math.round(dur / 4)));
    return (await picture(p, Array.from({ length: n }, (_, i) => dur * (i + .5) / n), 72)).filter(Boolean);
  }
  // A preview copy for videos the player cannot show.
  async function proxy(p) {
    const e = await Web.load(p), M = await bunny(), mp4 = await M.canEncodeVideo('avc', { width: 960, height: 540 });
    const out = new M.Output({ format: mp4 ? new M.Mp4OutputFormat({ fastStart: 'in-memory' }) : new M.WebMOutputFormat(), target: new M.BufferTarget() });
    if (mp4) await aac(M);
    await (await M.Conversion.init({ input: await inputOf(e.blob), output: out, video: { height: 540, codec: mp4 ? 'avc' : 'vp9' }, audio: { codec: mp4 ? 'aac' : 'opus' } })).execute();
    const type = mp4 ? 'mp4' : 'webm';
    return Web.register(new File([out.target.buffer], `${e.file.name}.preview.${type}`, { type: `video/${type}` }));
  }

  /* ---------- synchronization: the same steps as sync-worker.js ---------- */
  const LIMIT = 1800, cores = navigator.hardwareConcurrency || 4, phone = /Android|iPhone|iPad/.test(navigator.userAgent) || navigator.maxTouchPoints > 2 && /Mac/.test(navigator.platform);
  let halted = false, S = null, V = null;
  // A copy of its own: other scripts of the page use some of the same names (grab in timeline.js).
  const begin = async () => { halted = false; [S, V] = await Promise.all([S || Web.cjs('sync.js'), V || Web.cjs('web-watch.js')]); };
  const grey = (g, w, h) => { const d = g.getImageData(0, 0, w, h).data, out = new Uint8Array(w * h); for (let i = 0; i < out.length; i++) out[i] = d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114; return out; };
  /** At most n at once; the others wait in line. */
  const gate = n => { const line = []; return async (job, first) => { if (n) n--; else await new Promise(ok => first ? line.unshift(ok) : line.push(ok)); try { return await job(); } finally { if (line.length) line.shift()(); else n++; } }; };
  // Phones have few decoders and little memory. A sound is unpacked as a whole, so only few of them at a time.
  const LANES = phone ? 2 : Math.max(2, Math.min(4, cores >> 1)), watching = gate(LANES), listening = gate(phone ? 1 : 2), thinking = gate(phone ? 1 : 2);
  /** One job for web-watch.js in a worker of its own. of: the clip it is for. */
  const threads = new Set();
  const thread = (job, tell, of) => new Promise((ok, no) => {
    const w = new Worker('web-watch.js'), sleeps = Web.sleeps();
    const again = () => { if (!document.hidden) Web.visible().then(() => w.postMessage('again')); }, end = (f, v) => { removeEventListener('visibilitychange', again); w.terminate(); threads.delete(t); f(v); }, t = { of, stop: () => end(no, new Error('Stopped.')) };
    threads.add(t); addEventListener('visibilitychange', again); let tries = 0;
    w.onmessage = ({ data: d }) => {
      if (d.progress !== undefined) { tries = 0; tell?.(d.progress); }
      else if (d.lost !== undefined) { if (sleeps === Web.sleeps() && !document.hidden || ++tries > 3) end(no, new Error(d.lost)); else Web.visible().then(() => w.postMessage('again')); }
      else if (d.error !== undefined) end(no, new Error(d.error)); else end(ok, d.answer);
    };
    w.onerror = e => { e.preventDefault(); end(no, new Error(e.message || 'A part of Quad Sync could not be loaded.')); };
    w.postMessage(job);
  });
  /** In a worker, or on the page where that does not work (Safari before 16.4). */
  const beside = async (line, job, here, tell, of, first) => line(async () => {
    if (halted) throw new Error('Stopped.');
    try { return await thread(job, tell, of); } catch (e) { if (halted || e.message === 'Stopped.') throw e; console.warn(e); return here(); }
  }, first);
  async function soundOf(p) {
    const pcm = (await mono(p, S.RATE)).subarray(0, LIMIT * S.RATE);
    let sum = 0, power = 0;
    for (const v of pcm) { sum += v; power += v * v; }
    // Goggle recorders without a microphone write a constant.
    return Math.sqrt(Math.max(0, power / pcm.length - (sum / pcm.length) ** 2)) > 3 ? pcm : null;
  }
  // What was seen is kept for a while: a search that iOS broke off does not start from zero.
  async function movement(p, dur, tell, of, first) {
    const key = `seen-move2/${p}`, known = await Web.recall(key); // the number changes with what watch() answers
    if (known) { tell(1); return known; }
    const { blob } = await Web.load(p), times = Array.from({ length: Math.floor(Math.min(dur, LIMIT) * S.FPS) }, (_, i) => i / S.FPS);
    const seen = await beside(watching, { blob, times }, () => watch(p, times, tell), tell, of, first);
    Web.remember(key, seen);
    return seen;
  }
  async function watch(p, times, tell) {
    let eye = null;
    try {
      eye = V.watcher(S, canvas, ...await size(p));
      for await (const c of frames((await Web.load(p)).blob, times, eye.size)) {
        if (halted) throw new Error('Stopped.');
        eye.see(c); if (eye.n % 60 === 0) tell(eye.n / times.length);
      }
    } catch (e) {
      if (halted) throw e;
      if (!(eye?.n > 3 * S.FPS)) { console.warn(e); return watchPlayer(p, times, tell); } // otherwise a damaged end: what came before it counts
    }
    return eye.done();
  }
  /** The last way: the browser plays the video, twice as fast, and every picture it shows is looked at. */
  async function watchPlayer(p, times, tell) {
    const v = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto' }), end = Math.min(times.length, 600 * S.FPS);
    if (!v.requestVideoFrameCallback) throw new Error('This device cannot decode the video.');
    await new Promise(async (ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('This browser cannot read the file.')); setTimeout(() => no(new Error('This browser cannot read the file.')), 60e3); v.src = (await Web.load(p)).url; v.load(); });
    const eye = V.watcher(S, canvas, v.videoWidth, v.videoHeight), { width, height } = eye.size, c = canvas(width, height), g = c.getContext('2d'); let last = performance.now(), timer = 0;
    try {
      await new Promise((ok, no) => {
        const look = (_, m) => {
          last = performance.now(); g.drawImage(v, 0, 0, width, height);
          const n = Math.min(end, Math.round(m.mediaTime * S.FPS) + 1); while (eye.n < n - 1) eye.see(null); if (eye.n < n) { eye.see(c); if (eye.n % 60 === 0) tell(eye.n / end); }
          if (eye.n >= end) ok(); else v.requestVideoFrameCallback(look);
        };
        v.requestVideoFrameCallback(look); v.onended = ok; v.playbackRate = 2; v.play().catch(no);
        timer = setInterval(() => { if (halted) no(new Error('Stopped.')); else if (document.hidden) last = performance.now(); else { if (v.paused && !v.ended) v.play().catch(() => {}); if (performance.now() - last > 15e3) no(new Error('This device cannot decode the video.')); } }, 1000);
      }).catch(e => { if (halted || eye.n < 3 * S.FPS) throw e; });
      return eye.done();
    } finally { clearInterval(timer); v.pause(); v.removeAttribute('src'); v.load(); }
  }
  async function listen(c) {
    const pcm = c.audio ? await listening(() => soundOf(c.path)).catch(() => null) : null;
    return { pcm, ...pcm && await beside(thinking, { pcm }, () => V.hear(S, pcm)).catch(e => { if (halted) throw e; console.warn(e); }) };
  }
  /** heard: what listen() answered before. */
  async function read(c, tell, quick, heard, of, first, sync) {
    const { pcm, sound, start } = heard || await listen(c);
    const seen = quick || c.sound ? { still: false, turns: null, hands: null, start: null } : { ...await movement(c.path, c.dur, tell, of, first).catch(e => { if (halted || !sync || !sound) throw e; console.warn(e); return { still: false, turns: null, hands: null, start: null }; }) }; // without a picture the sound may still do
    if (seen.still) seen.start = start ?? (seen.start === null ? null : seen.start + 1); // hands on the sticks, a moment later it flies
    return { dur: c.dur, loose: c.role === 'DVR' && !seen.still, pcm, sound: sound ?? null, gaps: c.silent && !quick ? await jumps(c.path).catch(() => []) : [], ...seen };
  }
  const pause = () => new Promise(r => setTimeout(r, 30)); // lets the screen follow between heavy steps
  const relate = (found, quick) => beside(thinking, { found, quick }, () => V.relate(S, found, pause, quick));
  async function sync(list) {
    await begin();
    const tell = text => Web.handlers['sync-progress']?.(null, text), share = list.map(() => 0);
    const found = await Promise.all(list.map((c, i) => read({ ...c, silent: !c.audio }, p => { share[i] = p; tell(`Analyzing sound and movement: ${Math.round(share.reduce((a, v) => a + v, 0) / list.length * 100)}%`); }, false, null, undefined, false, true).catch(e => { if (halted) throw e; console.warn(c.name, e); return { dur: c.dur, unread: true }; }))); // an unreadable video must not stop the others
    tell('Matching the recordings…');
    return { ...await relate(found), unread: found.map(f => !!f.unread) };
  }

  /* ---------- Match clips: the same order of work as in main.js ---------- */
  async function find(ref, list) {
    await begin();
    const answers = list.map(() => ({})), open = list.map((c, i) => i), tell = (i, value) => Web.handlers['find-progress']?.(null, i, value);
    const model = c => [c.role, c.name.replace(/\d.*/, ''), c.w, c.h, Math.round(c.fps)].join();
    const loud = c => c.audio && c.role !== 'DVR' && ref.role !== 'DVR', of = c => ({ ...c, silent: !c.audio, audio: loud(c) });
    // done, hits: see main.js
    const done = new Map(), hits = new Map(), over = i => { const m = model(list[i]), h = hits.get(m); return done.get(m) || !!h && h.i !== i && !Finder.canShare(ref, h, list[i]); };
    const drop = i => { answers[i] = { skipped: true }; tell(i, 1); };
    // Sound alone takes seconds. Often it already names the clip.
    const ear = loud(ref) ? await listen(of(ref)) : { pcm: null }, ears = ear.pcm && await read(of(ref), null, true, ear);
    const drone = read(of(ref), p => tell(-1, p), false, ear, -1, true).catch(e => { if (halted) return null; throw e; }); drone.catch(() => {});
    const look = async i => {
      const c = list[i], camera = model(c); let sure = null, heard = { pcm: null };
      if (over(i)) return drop(i);
      if (ears && loud(c)) {
        heard = await listen(of(c)); if (heard.pcm) { const m = await relate([ears, await read(of(c), null, true, heard)], true); if (m.edges[0].ok) answers[i] = sure = { still: false, edge: m.edges[0], cut: m.cut }; }
      }
      if (!sure && done.has(camera) || over(i)) return drop(i);
      const seen = await read(of(c), p => tell(i, p), false, heard, i, !!sure); tell(i, null); // what was heard is watched before the others
      const flown = await drone; if (!flown) return;
      const m = await relate([flown, seen]);
      answers[i] = { still: m.still[1], cut: m.cut, edge: m.edges[0].ok || !sure ? m.edges[0] : sure.edge };
      if (!m.still[1] && c.role !== 'DVR') return;
      const { edge } = answers[i]; if (!edge.ok || edge.strength < 2) return;
      if (Finder.covers(ref, { ...c, edge })) done.set(camera, true); else if (sure && edge.strength >= 3 && !done.has(camera)) done.set(camera, false);
      if (edge.strength > (hits.get(camera)?.edge.strength ?? 0)) hits.set(camera, { ...c, edge, i });
      for (const t of [...threads]) if (t.of >= 0 && t.of !== i && over(t.of)) t.stop();
    };
    // One more than can be watched: it listens and compares meanwhile.
    await Promise.all(Array.from({ length: LANES + 1 }, async () => { for (let i; !halted && (i = open.shift()) !== undefined;) await look(i).catch(() => { if (!halted && over(i)) drop(i); }); })); // unreadable or stopped: counts as not checked
    await drone;
    return answers;
  }

  async function stickSync(stick, drone, pts, at) {
    await begin();
    const W = 480, H = 270, s = await Web.load(stick);
    const dur = await (await inputOf(s.blob)).computeDuration();
    // shortcut: two minutes of stick pictures at most (the desktop takes five), more when a phone's memory allows it.
    const long = Math.min(dur, Math.max(120, Math.ceil(at) + 1)), times = Array.from({ length: Math.floor(long * S.FPS) }, (_, i) => i / S.FPS);
    const px = new Uint8Array(times.length * W * H), g = canvas(W, H).getContext('2d', { willReadFrequently: true });
    let n = 0;
    for await (const c of frames(s.blob, times, { width: W, height: H, fit: 'fill' })) {
      if (c) g.drawImage(c, 0, 0);
      px.set(grey(g, W, H), n * W * H);
      if (++n % 90 === 0) say(`Analyzing stick movements: ${Math.round(n / times.length * 50)}%`);
    }
    const moved = S.sticks(track(px.subarray(0, n * W * H), pts, Math.round(at * S.FPS)));
    const turned = (await movement(drone.path, drone.dur, p => say(`Analyzing stick movements: ${Math.round(50 + p * 50)}%`))).turns;
    await pause();
    return turned ? S.match({ still: false, turns: turned, dur: drone.dur, loose: drone.role === 'DVR' }, { still: true, hands: moved, dur: Math.min(long, moved[0].length / S.FPS) }) : { ok: false };
  }

  /* ---------- which camera filmed this (classify.js) ---------- */
  let net = null;
  async function kind(p, dur, w, h) {
    net ||= Promise.all([Web.cjs('classify.js'), fetch('classify.json').then(r => r.json())]);
    const [C, weights] = await net, times = C.moments(dur).flatMap(t => [t, t + .2]);
    const g = canvas(C.W, C.H).getContext('2d', { willReadFrequently: true }), shots = [];
    for await (const c of frames((await Web.load(p)).blob, times, { width: C.W, height: C.H, fit: 'fill' })) {
      if (!c) continue;
      g.drawImage(c, 0, 0);
      const d = g.getImageData(0, 0, C.W, C.H).data, rgb = new Uint8Array(C.W * C.H * 3);
      for (let i = 0; i < C.W * C.H; i++) rgb.set(d.subarray(i * 4, i * 4 + 3), i * 3);
      shots.push(rgb);
    }
    if (shots.length < 6) return null;
    return [...C.predict(weights, C.features(shots.slice(0, shots.length & ~1), w, h))];
  }

  return { script, bunny, inputOf, frames, collect, isAvi, aviOf, stamps, repair, decode, aac, h264, probe, proxy, still, strip, wave, ear, loudness, sync, find, stickSync, kind, stop: () => { halted = true; for (const t of [...threads]) t.stop(); } };
})();
