// Web and Android: the export of core.js (exportArgs), drawn on a canvas and encoded by the device's own video hardware.
const WebExport = (() => {
  if (!window.webVersion) return null;
  const RATE_OUT = 48000;
  let cancelled = false, result = null;
  const stop = () => { if (cancelled) throw new Error('Export cancelled.'); };
  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const even = v => Math.max(2, Math.round(v / 2) * 2);

  /** Every piece of every clip in every scene is its own layer; fades belong to the first and the last one only. */
  const layersOf = (scene, clips) => clips.flatMap(c => pieces(c).map(([a, b], i, all) => ({ ...c, vol: Edit.volume(scene, c), in: Math.max(a, toLocal(c, scene.a)), out: Math.min(b, toLocal(c, scene.b)),
    fi: i || a < toLocal(c, scene.a) ? 0 : c.fi, fo: i < all.length - 1 || b > toLocal(c, scene.b) ? 0 : c.fo }))).filter(c => c.out - c.in > .01).sort((a, b) => a.z - b.z);

  /* ---------- sound ---------- */
  async function soundtrack(scenes, clips, o, dur) {
    const out = new OfflineAudioContext(2, Math.max(1, Math.ceil(dur * RATE_OUT)), RATE_OUT), cache = new Map(), made = new Map();
    const channels = p => cache.get(p) || cache.set(p, WebMedia.decode(p, RATE_OUT).catch(() => null)).get(p);
    // ear 'L', 'R' or 'both' puts that side on both ears; null keeps stereo.
    async function source(p, ear) {
      const key = `${p}|${ear}`;
      if (!made.has(key)) {
        const c = await channels(p);
        if (!c) return made.set(key, null).get(key);
        const L = c[0], R = c[1] || c[0], b = out.createBuffer(2, Math.max(1, L.length), RATE_OUT);
        const both = ear === 'L' ? L : ear === 'R' ? R : ear === null ? null : L.map((v, i) => (v + R[i]) / 2);
        b.copyToChannel(both || L, 0); b.copyToChannel(both || R, 1);
        made.set(key, b);
      }
      return made.get(key);
    }
    let heard = false;
    function play(buffer, to, { at, from, len, speed = 1, vol, fi, fo, full = len }) {
      const s = out.createBufferSource(), g = out.createGain();
      s.buffer = buffer; s.playbackRate.value = speed; s.connect(g).connect(to);
      g.gain.setValueAtTime(fi > 0 ? 0 : vol, at);
      if (fi > 0) g.gain.linearRampToValueAtTime(vol, at + Math.min(fi, full));
      if (fo > 0 && full - fo < len + fo) { g.gain.setValueAtTime(vol, at + Math.max(fi || 0, full - fo)); g.gain.linearRampToValueAtTime(0, at + full); }
      s.start(at, from, len * speed);
      heard = true;
    }
    for (const [n, scene] of scenes.entries()) {
      const len = scene.b - scene.a, next = scenes[n + 1], bus = out.createGain();
      bus.connect(out.destination);
      // A transition fades the old scene out while the new one comes in.
      bus.gain.setValueAtTime(scene.tr ? 0 : 1, scene.at);
      if (scene.tr) bus.gain.linearRampToValueAtTime(1, scene.at + scene.d);
      if (next?.tr) { bus.gain.setValueAtTime(1, Math.max(scene.at + scene.d, next.at)); bus.gain.linearRampToValueAtTime(0, scene.at + len); }
      bus.gain.setValueAtTime(0, scene.at + len);
      for (const c of layersOf(scene, clips)) {
        if (!c.audio || c.mute || !(c.vol > 0)) continue;
        // The audio track may be slid against its picture; it is still cut to the same window.
        const shift = c.shift || 0, a0 = Math.max(0, c.in - shift), a1 = Math.min(c.dur ?? Infinity, c.out - shift);
        if (a1 - a0 < .01) continue;
        const buffer = await source(c.path, c.ear || 'both'), s = toTime(c, c.in) - scene.a, at = scene.at + Math.max(0, s + (a0 + shift - c.in) * rate(c));
        if (buffer && a0 < buffer.duration) play(buffer, bus, { at, from: a0, len: (a1 - a0) * rate(c), speed: 1 / rate(c), vol: c.vol / 100, fi: c.fi, fo: c.fo });
        stop();
      }
    }
    // Music lies on the clock of the finished video, over the sound of the clips.
    for (const s of (o.songs || []).filter(s => s.vol > 0 && s.start < dur && s.out - s.in > .05)) {
      const buffer = await source(s.path, s.ear === 'L' || s.ear === 'R' ? s.ear : null);
      if (buffer && s.in < buffer.duration) play(buffer, out.destination, { at: s.start, from: s.in, len: Math.min(s.out - s.in, dur - s.start), full: s.out - s.in, vol: s.vol / 100, fi: s.fi, fo: s.fo });
    }
    if (!heard) return null;
    const mix = await out.startRendering(), L = mix.getChannelData(0), R = mix.getChannelData(1);
    // Limiter at 0.95: down at once, back within a tenth of a second.
    let gain = 1; const release = 1 - Math.exp(-1 / (.1 * RATE_OUT));
    for (let i = 0; i < L.length; i++) {
      const peak = Math.max(Math.abs(L[i]), Math.abs(R[i])), want = peak * gain > .95 ? .95 / peak : null;
      gain = want ?? gain + (1 - gain) * release;
      L[i] *= gain; R[i] *= gain;
    }
    return mix;
  }

  /* ---------- picture ---------- */
  // Colour grading with the same two matrices as the FFmpeg export (see grade in core.js).
  let gl = null;
  function graded(image, g) {
    if (!gl) {
      const c = canvas(2, 2), x = c.getContext('webgl', { premultipliedAlpha: false });
      const make = (type, src) => { const s = x.createShader(type); x.shaderSource(s, src); x.compileShader(s); return s; }, p = x.createProgram();
      x.attachShader(p, make(x.VERTEX_SHADER, 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x+1.,1.-a.y)/2.;gl_Position=vec4(a,0.,1.);}'));
      x.attachShader(p, make(x.FRAGMENT_SHADER, 'precision mediump float;varying vec2 v;uniform sampler2D t;uniform vec3 gain;uniform float lift;uniform mat3 mixer;void main(){vec4 s=texture2D(t,v);gl_FragColor=vec4(mixer*clamp(s.rgb*gain+lift,0.,1.),s.a);}'));
      x.linkProgram(p); x.useProgram(p);
      x.bindBuffer(x.ARRAY_BUFFER, x.createBuffer()); x.bufferData(x.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), x.STATIC_DRAW);
      x.enableVertexAttribArray(0); x.vertexAttribPointer(0, 2, x.FLOAT, false, 0, 0);
      x.bindTexture(x.TEXTURE_2D, x.createTexture());
      for (const [k, v] of [[x.TEXTURE_WRAP_S, x.CLAMP_TO_EDGE], [x.TEXTURE_WRAP_T, x.CLAMP_TO_EDGE], [x.TEXTURE_MIN_FILTER, x.LINEAR]]) x.texParameteri(x.TEXTURE_2D, k, v);
      gl = { c, x, p };
    }
    const { c, x, p } = gl, u = n => x.getUniformLocation(p, n);
    if (c.width !== image.width || c.height !== image.height) { c.width = image.width; c.height = image.height; x.viewport(0, 0, c.width, c.height); }
    x.texImage2D(x.TEXTURE_2D, 0, x.RGBA, x.RGBA, x.UNSIGNED_BYTE, image);
    x.uniform3fv(u('gain'), g.gain); x.uniform1f(u('lift'), g.lift);
    x.uniformMatrix3fv(u('mixer'), false, [0, 1, 2].flatMap(col => g.mix.map(row => row[col])));
    x.drawArrays(x.TRIANGLES, 0, 3);
    return c;
  }

  /** Draws the two halves of a transition; p 0..1: how far the new scene is in. Named like FFmpeg's xfade. */
  function blend(g, W, H, type, p, old, now) {
    g.save();
    if (type === 'fade') { g.drawImage(old, 0, 0); g.globalAlpha = p; g.drawImage(now, 0, 0); }
    else if (type === 'fadeblack' || type === 'fadewhite') {
      g.drawImage(p < .5 ? old : now, 0, 0); g.globalAlpha = p < .5 ? 2 * p : 2 - 2 * p; g.fillStyle = type === 'fadeblack' ? '#000' : '#fff'; g.fillRect(0, 0, W, H);
    } else if (type === 'wipeleft') { g.drawImage(old, 0, 0); g.beginPath(); g.rect(W * (1 - p), 0, W * p, H); g.clip(); g.drawImage(now, 0, 0); }
    else if (type === 'slideleft') { g.drawImage(old, -p * W, 0); g.drawImage(now, (1 - p) * W, 0); }
    else if (type === 'slideup') { g.drawImage(old, 0, -p * H); g.drawImage(now, 0, (1 - p) * H); }
    else if (type === 'circleopen') { g.drawImage(old, 0, 0); g.beginPath(); g.arc(W / 2, H / 2, p * Math.hypot(W, H) / 2, 0, 2 * Math.PI); g.clip(); g.drawImage(now, 0, 0); }
    else { // zoomin
      const s = 1 + Math.min(1, p * 2) * 1.5;
      g.drawImage(now, 0, 0); g.globalAlpha = 1 - Math.max(0, p * 2 - 1); g.drawImage(old, W / 2 * (1 - s), H / 2 * (1 - s), W * s, H * s);
    }
    g.restore();
  }

  /** Draws the finished video frame by frame and hands every one to each(canvas, number). */
  async function render(scenes, clips, o, W, H, fps, count, each) {
    const plans = scenes.map(scene => layersOf(scene, clips).filter(c => !c.hide).map(c => {
      const [s, e] = span(c).map(v => v - scene.a), from = Math.ceil((scene.at + Math.max(0, s)) * fps - 1e-6), to = Math.ceil((scene.at + Math.min(scene.b - scene.a, e)) * fps - 1e-6);
      const times = Array.from({ length: Math.max(0, to - from) }, (_, i) => toLocal(c, (from + i) / fps - scene.at + scene.a));
      return { c, from, to, times, w: even(c.w * W), h: even(c.h * H), frames: null };
    }));
    const stage = canvas(W, H), out = stage.getContext('2d'), sides = [canvas(W, H), canvas(W, H)];
    async function paint(target, n, k) {
      const g = target.getContext('2d'), scene = scenes[n], t = k / fps - scene.at;
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      for (const l of plans[n]) {
        if (k < l.from || k >= l.to) { if (k >= l.to && l.frames) { l.frames.return(); l.frames = null; } continue; }
        const { c, w, h } = l;
        l.frames ||= WebMedia.frames((await Web.load(c.path)).blob, l.times.slice(k - l.from), { width: w, height: h, fit: c.fit === 'cover' ? 'cover' : 'contain' });
        const image = (await l.frames.next()).value;
        // A cutaway shows for a few seconds out of every twelve.
        const first = 8 - (c.z - 1) * 4 % 8, at = ((t + scene.at) % 12 + 12) % 12;
        if (!image || c.cut && !(at >= first && at <= first + 3.9)) continue;
        const local = l.times[k - l.from], value = prop => Edit.value(c, prop, local), s = value('scale'), grading = grade(c);
        const x = Math.round(c.x * W) + value('x') * W + w / 2, y = Math.round(c.y * H) + value('y') * H + h / 2;
        g.save(); g.globalAlpha = value('opacity'); g.translate(x, y); g.scale(s, s);
        g.fillStyle = '#000'; g.fillRect(-w / 2, -h / 2, w, h);
        g.drawImage(grading ? graded(image, grading) : image, -w / 2, -h / 2, w, h);
        g.restore();
      }
    }
    // Logo layers: transparent pictures made by the interface, listed like for FFmpeg.
    const logos = await Promise.all((o.overlay || []).map(async l => {
      const stills = [], folder = l.list.slice(0, l.list.lastIndexOf('/'));
      let at = 0, name = null;
      for (const line of Web.fs.readFileSync(l.list, 'utf8').split('\n')) {
        const [key, value] = line.split(' ');
        if (key === 'file') name = `${folder}/${value}`;
        if (key === 'duration') stills.push({ name, to: at += +value });
      }
      return { ...l, stills, images: new Map() };
    }));
    for (let k = 0; k < count; k++) {
      stop();
      const t = k / fps;
      let n = 0; while (n < scenes.length - 1 && scenes[n + 1].at <= t + 1e-6) n++;
      const scene = scenes[n];
      if (scene.tr && t < scene.at + scene.d) {
        await paint(sides[0], n - 1, k); await paint(sides[1], n, k);
        out.fillStyle = '#000'; out.fillRect(0, 0, W, H);
        blend(out, W, H, scene.tr, (t - scene.at) / scene.d, ...sides);
      } else await paint(stage, n, k);
      const frame = Math.floor(t * o.fps + 1e-6); // logos are planned at the export's frame rate
      for (const l of logos) {
        if (frame < l.from || frame >= l.to) continue;
        const still = l.stills.find(s => (frame - l.from) / o.fps < s.to - 1e-6) || l.stills.at(-1);
        if (!l.images.has(still.name)) l.images.set(still.name, await createImageBitmap(new Blob([Web.fs.readFileSync(still.name)], { type: 'image/png' })));
        out.drawImage(l.images.get(still.name), l.x, l.y);
      }
      await each(stage, k);
      if (k % 10 === 0) Web.handlers.progress?.(null, k / count * .98);
    }
    for (const plan of plans) for (const l of plan) l.frames?.return();
  }

  // The file grows on the device's storage rather than in memory; the muxer may go back to fill in sizes.
  function collect() {
    const parts = []; let size = 0;
    const stream = new WritableStream({ write({ data, position }) {
      const bytes = new Blob([data.slice()]);
      if (position >= size) { if (position > size) parts.push(new Blob([new Uint8Array(position - size)])); parts.push(bytes); size = position + bytes.size; return; }
      const whole = new Blob(parts);
      parts.length = 0; parts.push(whole.slice(0, position), bytes, whole.slice(position + bytes.size));
      size = Math.max(size, position + bytes.size);
    } });
    return { stream, parts };
  }

  async function gif(scenes, clips, o, W, H, dur) {
    await WebMedia.script('vendor/gifenc.js');
    const h = even(Math.min(640, H)), w = even(W * h / H), small = canvas(w, h), g = small.getContext('2d', { willReadFrequently: true }), enc = gifenc.GIFEncoder(), fps = 15;
    await render(scenes, clips, o, W, H, fps, Math.round(dur * fps), stage => {
      g.drawImage(stage, 0, 0, w, h);
      const { data } = g.getImageData(0, 0, w, h), palette = gifenc.quantize(data, 256);
      enc.writeFrame(gifenc.applyPalette(data, palette), w, h, { palette, delay: 1000 / fps });
    });
    enc.finish();
    return [enc.bytes()];
  }

  const KINDS = { mp4: 'video/mp4', mov: 'video/quicktime', mkv: 'video/x-matroska', webm: 'video/webm', gif: 'image/gif', mp3: 'audio/mpeg' };
  async function run(clips, o) {
    cancelled = false;
    for (let tries = 0; ; tries++) {
      const sleeps = Web.sleeps();
      try { return await make(clips, o); } catch (e) {
        // iOS may take the encoder away in the background; a half-written video cannot be continued, so it starts again.
        if (cancelled || sleeps === Web.sleeps() && !document.hidden || tries > 1) throw e;
        await Web.visible();
      }
    }
  }
  async function make(clips, o) {
    result = null; gl = null;
    const M = await WebMedia.bunny(), type = (/\.(\w+)$/.exec(o.out)?.[1] || 'mp4').toLowerCase(), scenes = Edit.play(o.sections, ...range(clips)), dur = Edit.long(scenes);
    let height = o.height, fps = o.fps, codec = type === 'webm' ? 'vp9' : o.codec === 'h265' ? 'hevc' : 'avc', fullCodecString;
    const sizeOf = () => o.tall ? [height, even(height * 16 / 9)] : [even(height * 16 / 9), height];
    if (type !== 'mp3' && type !== 'gif') {
      if (!window.VideoEncoder) throw new Error('Exporting needs a newer system (iOS 17 or Android 10).');
      const can = async () => {
        const [width, h] = sizeOf();
        if (codec !== 'avc') return M.canEncodeVideo(codec, { width, height: h, bitrate: o.mbps * 1e6 });
        return fullCodecString = await WebMedia.h264(width, h, o.mbps * 1e6, fps);
      };
      if (!await can() && codec === 'hevc') codec = 'avc';
      // Weaker encoders: first fewer frames per second, then Full HD instead of 4K.
      if (!await can() && fps > 30) { fps = 30; if (await can()) say('This device cannot save 60 fps here; saving with 30.', true); }
      if (!await can() && height > 1080) { height = 1080; say('This device cannot save 4K; saving Full HD.', true); }
      if (!await can()) throw new Error('This device cannot save this format.');
    }
    const [W, H] = sizeOf();
    // Logo pictures were drawn for the chosen height.
    const overlay = height === o.height ? o.overlay : null;
    let parts;
    if (type === 'gif') parts = await gif(scenes, clips, { ...o, overlay }, W, H, dur);
    else {
      const sound = await soundtrack(scenes, clips, o, dur);
      if (type === 'mp3' && !sound) throw new Error('No video has sound, so there is nothing to save as MP3.');
      if (type === 'mp3') { await WebMedia.script('vendor/mediabunny-mp3-encoder.js'); if (!await M.canEncodeAudio('mp3')) MediabunnyMp3Encoder.registerMp3Encoder(); }
      const Format = { mp4: M.Mp4OutputFormat, mov: M.MovOutputFormat, mkv: M.MkvOutputFormat, webm: M.WebMOutputFormat, mp3: M.Mp3OutputFormat }[type];
      const file = collect(), out = new M.Output({ format: new Format(type === 'mp4' || type === 'mov' ? { fastStart: false } : {}), target: new M.StreamTarget(file.stream, { chunked: true }) });
      const stage = canvas(W, H);
      let video = null, audio = null;
      if (type !== 'mp3') { video = new M.CanvasSource(stage, { codec, bitrate: o.mbps * 1e6, ...(codec === 'avc' && { fullCodecString }) }); out.addVideoTrack(video, { frameRate: fps }); }
      if (sound) {
        const kind = type === 'webm' ? 'opus' : type === 'mp3' ? 'mp3' : 'aac';
        if (kind === 'aac') await WebMedia.aac(M);
        audio = new M.AudioBufferSource({ codec: kind, bitrate: 192000 }); out.addAudioTrack(audio);
      }
      await out.start();
      try {
        const g = stage.getContext('2d');
        // Sound goes in piece by piece along with the pictures, so neither has to wait in memory.
        let sent = 0;
        const feed = async until => {
          while (audio && sent < Math.min(sound.length, until * RATE_OUT)) {
            const n = Math.min(RATE_OUT, sound.length - sent), part = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: RATE_OUT });
            for (const ch of [0, 1]) part.copyToChannel(sound.getChannelData(ch).subarray(sent, sent + n), ch);
            await audio.add(part); sent += n;
          }
        };
        if (video) await render(scenes, clips, { ...o, overlay }, W, H, fps, Math.round(dur * fps), async (picture, k) => {
          g.drawImage(picture, 0, 0);
          await Web.alive(video.add(k / fps, 1 / fps));
          await feed((k + 1) / fps);
        });
        await feed(dur);
        stop();
        await Web.alive(out.finalize());
      } catch (e) { await out.cancel().catch(() => {}); throw e; }
      parts = file.parts;
    }
    result = new File(parts, o.out, { type: KINDS[type] });
    return result.name;
  }

  /* ---------- handing over the finished file ---------- */
  async function androidSave(file, button) {
    button.disabled = true;
    Android.start(file.name, file.type);
    for (let at = 0; at < file.size; at += 3 << 18) {
      const url = await new Promise(done => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(file.slice(at, at + (3 << 18))); });
      if (!Android.write(url.slice(url.indexOf(',') + 1))) break;
    }
    button.textContent = Android.done() ? 'Saved' : 'Saving failed';
    button.disabled = false;
  }
  // Phones only allow saving after a tap, so the result waits behind a button.
  function offer() {
    const file = result;
    if (!file) return;
    const d = document.createElement('dialog');
    d.innerHTML = '<h2>Your video is ready</h2><p></p><div class="buttons"><button>Close</button><button class="primary">Save</button></div>';
    d.querySelector('p').textContent = `${file.name}, ${(file.size / 1048576).toFixed(1)} MB`;
    const [close, save] = d.querySelectorAll('button');
    save.onclick = () => {
      if (window.Android) return androidSave(file, save); // the Android app: its web view cannot download or share files
      if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
      Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name }).click();
    };
    close.onclick = () => d.close(); d.onclose = () => d.remove();
    document.body.append(d); d.showModal();
  }

  return { run, offer, cancel: () => cancelled = true };
})();
