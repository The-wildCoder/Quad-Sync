// Web and Android: the export of core.js (exportArgs), drawn on a canvas and encoded by the device's own video hardware.
const WebExport = (() => {
  if (!window.webVersion) return null;
  const RATE_OUT = 48000;
  let cancelled = false, result = null;
  const stop = () => { if (cancelled) throw new Error('Export cancelled.'); };
  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const even = v => Math.max(2, Math.round(v / 2) * 2);

  const plain = s => s.v0 === 1 && s.v1 === 1 && !s.rev, heard = (c, clips, songs) => c.audio && !silent(c, clips, songs) && c.vol > 0;

  /** Every piece of every clip in every scene is its own layer; fades belong to the first and the last one only. */
  const layersOf = (scene, clips) => (scene.gap ? [] : clips).flatMap(c => pieces(c).map(([a, b], i, all) => ({ ...c, vol: Edit.volume(scene, c), in: Math.max(a, toLocal(c, scene.a)), out: Math.min(b, toLocal(c, scene.b)),
    fi: i || a < toLocal(c, scene.a) ? 0 : c.fi, fo: i < all.length - 1 || b > toLocal(c, scene.b) ? 0 : c.fo }))).filter(c => c.out - c.in > .01).flatMap(withClean).sort((a, b) => a.z - b.z);

  /* ---------- sound ---------- */
  const breathe = () => new Promise(r => setTimeout(r)); // lets the screen follow between heavy steps
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let m = 2; m <= n; m *= 2) {
      const h = m / 2, step = -2 * Math.PI / m;
      for (let k = 0; k < h; k++) {
        const c = Math.cos(step * k), s = Math.sin(step * k);
        for (let i = k; i < n; i += m) { const j = i + h, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; }
      }
    }
  }
  /** Noise reduction by the rule of FFmpeg's afftdn=nr=14:nf=-20: a Wiener filter against even noise that spares what a louder sound next to it covers anyway. */
  async function denoise(x, rate) {
    const HOP = Math.floor(rate / 80), L = HOP * 3, N = 2 ** Math.ceil(Math.log2(L + 1)), K = N / 2 + 1, most = 10 ** (14 / 20), wide = 1.25;
    const win = Float64Array.from({ length: L }, (_, i) => Math.sin(Math.PI * i / L) ** 2), noise = 2 * win.reduce((a, w) => a + w * w, 0) * 10 ** (-20 / 10);
    // Bands as wide as the ear hears them, and how far a sound in one of them covers its neighbours.
    const band = Array.from({ length: K }, (_, i) => { const f = i * rate / N; return Math.round(wide * (13 * Math.atan(7.6e-4 * f) + 3.5 * Math.atan((f / 7500) ** 2))); }), B = band[K - 1] + 1, bins = new Float64Array(B);
    for (const b of band) bins[b]++;
    const spread = Array.from({ length: B }, (_, p) => {
      const row = Array.from({ length: B }, (_, q) => 10 ** (q < p ? (q - p) / wide : 2.5 * (p - q) / wide)), sum = row.reduce((a, v, q) => a + v * bins[q], 0);
      const own = Math.max(10 ** -2.5, Math.min(.1, 10 ** -(p < Math.round(12 * wide) ? 1.45 + .1 * p / wide : 2.5 - .2 * (p / wide - 14))));
      return row.map(v => v * own / sum);
    });
    const fade = Array.from({ length: B }, (_, b) => Math.exp(-HOP / rate / Math.min(.03, .008 + 2.2 / (Math.max(1, band.lastIndexOf(b)) * rate / N))));
    const limit = (a, b) => a === 1 ? 1 : (b * a - 2 * a + 1) / (b - a), out = new Float32Array(x.length), re = new Float64Array(N), im = new Float64Array(N), prior = new Float64Array(K), gain = new Float64Array(K), power = new Float64Array(B), before = new Float64Array(B);
    for (let at = HOP - L, n = 0; at < x.length; at += HOP, n++) {
      if (n % 800 === 799) { await breathe(); stop(); }
      re.fill(0); im.fill(0); power.fill(0);
      for (let i = Math.max(0, -at); i < L && at + i < x.length; i++) re[i] = x[at + i] * win[i];
      fft(re, im);
      for (let i = 0; i < K; i++) {
        const p = re[i] * re[i] + im[i] * im[i], seen = p / noise, r = n ? .5 : 1, snr = r * prior[i] + (1 - r) * Math.max(0, seen - 1), g = gain[i] = snr / (1 + snr);
        prior[i] = seen * g * g; power[band[i]] += p * g * g;
      }
      for (let b = 0; b < B; b++) before[b] = power[b] = Math.max(power[b], fade[b] * power[b] + (1 - fade[b]) * before[b]);
      const least = spread.map(row => { let a = 0; for (let q = 0; q < B; q++) a += row[q] * power[q]; return a > noise ? 0 : Math.min(most, Math.sqrt(noise / a)); }); // 0: covered, stays as it is
      for (let i = 0; i < K; i++) {
        const b = least[band[i]], g = b ? limit(gain[i], b) : 1;
        re[i] *= g; im[i] *= -g; // turned round, so the same transform leads back
        if (i && i < K - 1) { re[N - i] = re[i]; im[N - i] = -im[i]; }
      }
      fft(re, im);
      for (let i = Math.max(0, -at); i < L && at + i < x.length; i++) out[at + i] += re[i] * win[i] * 8 / 9 / N;
    }
    return out;
  }
  /** Plays the sound of a scene at its speed without changing the pitch: overlapping windows are taken from where they continue the last one best. */
  async function stretch(from, s, rate) {
    const W = 2048, H = W / 2, S = 512, n = Math.ceil(s.len * rate), len = from[0].length, out = from.map(() => new Float32Array(n)), tone = from[0].map((v, i) => v + from[1][i]);
    const win = Float32Array.from({ length: W }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / W)), get = i => i < 0 || i >= len ? 0 : tone[i];
    for (let o = -H, last = 0, turn = 0; o < n; o += H, turn++) {
      if (turn % 1000 === 999) { await breathe(); stop(); }
      const u = Math.min(s.len, (o + H) / rate), want = Math.round((s.v0 * u + (s.v1 - s.v0) * u * u / 2 / s.len) * rate) - H;
      let best = 0, top = -Infinity;
      const test = (d, step) => {
        let xy = 0, yy = 1e-9;
        for (let i = 0; i < H; i += step) { const y = get(want + d + i); xy += y * get(last + H + i); yy += y * y; }
        const score = xy / Math.sqrt(yy); if (score > top + 1e-9) { top = score; best = d; }
      };
      if (turn) { test(0, 4); for (let d = -S; d <= S; d += 8) test(d, 4); const c = best; top = -Infinity; for (let d = c - 8; d <= c + 8; d++) test(d, 1); }
      last = want + best;
      from.forEach((x, ch) => { for (let i = Math.max(0, -o, -last); i < W && o + i < n && last + i < len; i++) out[ch][o + i] += x[last + i] * win[i]; });
    }
    return out;
  }
  async function soundtrack(scenes, clips, o, dur) {
    const out = new OfflineAudioContext(2, Math.max(1, Math.ceil(dur * RATE_OUT)), RATE_OUT), made = new Map();
    // ear 'L', 'R' or 'both' puts that side on both ears, so one channel is enough; null keeps stereo.
    async function source(p, ear) {
      const key = `${p}|${ear}`;
      if (!made.has(key)) {
        const c = await WebMedia.decode(p, RATE_OUT).catch(() => null);
        if (!c) return made.set(key, null).get(key);
        const [L, R = L] = c, b = out.createBuffer(ear === null ? 2 : 1, Math.max(1, L.length), RATE_OUT);
        if (ear === 'both' && R !== L) for (let i = 0; i < L.length; i++) L[i] = (L[i] + R[i]) / 2;
        b.copyToChannel(ear === 'R' ? R : L, 0); if (ear === null) b.copyToChannel(R, 1);
        made.set(key, b);
      }
      return made.get(key);
    }
    let any = false;
    /** c: the clip, for its sound tools; line: its volume points as [second after the start, share]. */
    function play(buffer, to, { at, from, len, speed = 1, vol, fi, fo, full = len, c = {}, line = [] }) {
      const room = to.context, s = new AudioBufferSourceNode(room, { buffer, playbackRate: speed }), chain = [s], stereo = { channelCount: 2, channelCountMode: 'explicit' }, level = () => { const g = new GainNode(room, stereo); chain.push(g); return g.gain; };
      // The same tools as soundTools() in index.html and soundFilter() in core.js.
      if (c.eqL) chain.push(new BiquadFilterNode(room, { type: 'lowshelf', frequency: 150, gain: c.eqL, ...stereo }));
      if (c.eqM) chain.push(new BiquadFilterNode(room, { type: 'peaking', frequency: 1200, Q: .8, gain: c.eqM, ...stereo }));
      if (c.eqH) chain.push(new BiquadFilterNode(room, { type: 'highshelf', frequency: 5000, gain: c.eqH, ...stereo }));
      if (c.pan) { level(); chain.push(new StereoPannerNode(room, { pan: c.pan / 100 })); }
      if (c.comp) chain.push(new DynamicsCompressorNode(room, COMP));
      level().value = vol;
      if (line.length) { const g = level(); line.forEach(([t, v], i) => i ? g.linearRampToValueAtTime(v, at + t) : g.setValueAtTime(v, at + t)); }
      if (fi > 0) { const g = level(); g.setValueAtTime(0, at); g.linearRampToValueAtTime(1, at + fi); }
      if (fo > 0 && full - fo < len) { const g = level(), t = at + Math.max(0, full - fo); g.setValueAtTime(1, t); g.linearRampToValueAtTime(0, t + fo); }
      chain.reduce((a, b) => a.connect(b)).connect(to);
      s.start(at, from, len * speed);
      any = true;
    }
    for (const [n, scene] of scenes.entries()) {
      const { len } = scene, next = scenes[n + 1], bus = out.createGain(), straight = plain(scene), list = layersOf(scene, clips).filter(c => heard(c, clips, o.songs));
      if (!list.length) continue;
      bus.connect(out.destination);
      // A transition fades the old scene out while the new one comes in.
      bus.gain.setValueAtTime(scene.tr ? 0 : 1, scene.at);
      if (scene.tr) bus.gain.linearRampToValueAtTime(1, scene.at + scene.d);
      if (next?.tr) { bus.gain.setValueAtTime(1, Math.max(scene.at + scene.d, next.at)); bus.gain.linearRampToValueAtTime(0, scene.at + len); }
      bus.gain.setValueAtTime(0, scene.at + len);
      // Another speed or direction: the scene is mixed on the clock of the videos first, then turned round and stretched as a whole.
      const room = straight ? out : new OfflineAudioContext(2, Math.ceil((scene.b - scene.a) * RATE_OUT), RATE_OUT), start = straight ? scene.at : 0;
      let found = false;
      for (const c of list) {
        // The audio track may be slid against its picture; it is still cut to the same window.
        const shift = c.shift || 0, a0 = Math.max(0, c.in - shift), a1 = Math.min(c.dur ?? Infinity, c.out - shift);
        if (a1 - a0 < .01) continue;
        let buffer = await source(c.path, c.ear || 'both'), from = a0; const at = start + Math.max(0, toTime(c, a0 + shift) - scene.a), line = [];
        if (!buffer || a0 >= buffer.duration) continue;
        if (c.den) {
          const x = await denoise(buffer.getChannelData(0).subarray(Math.round(a0 * RATE_OUT), Math.round(a1 * RATE_OUT)), RATE_OUT);
          buffer = out.createBuffer(1, x.length, RATE_OUT); buffer.copyToChannel(x, 0); from = 0;
        }
        // The volume points lie on the picture.
        if (c.env?.length) for (const t of [a0 + shift, ...c.env.map(p => p[0]).filter(t => t > a0 + shift && t < a1 + shift), a1 + shift]) line.push([Math.max(0, t - a0 - shift) * rate(c), Edit.envelope(c, t)]);
        play(buffer, straight ? bus : room.destination, { at, from, len: (a1 - a0) * rate(c), speed: 1 / rate(c), vol: c.vol / 100, fi: c.fi, fo: c.fo, c, line });
        found = true; stop();
      }
      if (straight || !found) continue;
      let mix = await room.startRendering();
      if (scene.rev) for (const ch of [0, 1]) mix.getChannelData(ch).reverse();
      if (scene.v0 !== 1 || scene.v1 !== 1) { const parts = await stretch([0, 1].map(ch => mix.getChannelData(ch)), scene, RATE_OUT); mix = out.createBuffer(2, parts[0].length, RATE_OUT); parts.forEach((p, ch) => mix.copyToChannel(p, ch)); }
      play(mix, bus, { at: scene.at, from: 0, len, vol: 1 });
    }
    // Music lies on the clock of the finished video, over the sound of the clips.
    for (const s of (o.songs || []).filter(s => s.vol > 0 && !silent(s, clips, o.songs) && s.start < dur && s.out - s.in > .05)) {
      const buffer = await source(s.path, s.ear === 'L' || s.ear === 'R' ? s.ear : null);
      if (buffer && s.in < buffer.duration) play(buffer, out.destination, { at: s.start, from: s.in, len: Math.min(s.out - s.in, dur - s.start), full: s.out - s.in, vol: s.vol / 100, fi: s.fi, fo: s.fo });
    }
    if (!any) return null;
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
  // Colours with the same two matrices as the FFmpeg export (see grade in core.js), its unsharp (5 x 5) and its gblur, on the graphics chip: canvas filters are missing in Safari.
  const SHADERS = {
    corner: 'in vec2 a;out vec2 v;uniform float flip;void main(){v=vec2(a.x+1.,1.+a.y*flip)/2.;gl_Position=vec4(a,0.,1.);}',
    // 1 4 6 4 1 in both directions: the samples between two pixels read both at once. Borders around the picture are see-through and stay black.
    look: `in vec2 v;out vec4 o;uniform sampler2D t;uniform vec3 gain;uniform float lift,sharp,knee,power,pop;uniform mat3 mixer;uniform vec2 px;
      vec3 at(float x,float y){vec4 s=texture(t,v+vec2(x,y)*px);vec3 l=max(s.rgb*gain+lift,0.);if(knee<1.)l=mix(l,1.-(1.-knee)*exp((knee-l)/(1.-knee)),step(knee,l));vec3 c=pow(min(l,1.),vec3(power));return mixer*(c+pop*(c*c*(3.-2.*c)-c))*s.a;}
      void main(){vec3 c=at(0.,0.);if(sharp>0.){vec3 s=c*.140625+(at(-1.2,0.)+at(1.2,0.)+at(0.,-1.2)+at(0.,1.2))*.1171875+(at(-1.2,-1.2)+at(1.2,-1.2)+at(-1.2,1.2)+at(1.2,1.2))*.09765625;c+=sharp*dot(c-s,vec3(.2126,.7152,.0722));}o=vec4(c,1.);}`,
    blur: `in vec2 v;out vec4 o;uniform sampler2D t;uniform vec2 px;uniform float fall,bell;
      void main(){vec3 s=texture(t,v).rgb;float w=1.,n=1.;for(int i=1;i<=16;i++){w=bell>0.?pow(fall,float(i*i)):w*fall;s+=w*(texture(t,v+px*float(i)).rgb+texture(t,v-px*float(i)).rgb);n+=2.*w;}o=vec4(s/n,1.);}`
  };
  const gls = {};
  function setup() {
    const c = canvas(2, 2), x = c.getContext('webgl2', { premultipliedAlpha: false });
    if (!x) throw new Error('This device cannot draw colors, blur or sharpness.');
    const make = (type, src) => { const s = x.createShader(type); x.shaderSource(s, `#version 300 es\nprecision highp float;${src}`); x.compileShader(s); return s; };
    const program = name => { const p = x.createProgram(); x.attachShader(p, make(x.VERTEX_SHADER, SHADERS.corner)); x.attachShader(p, make(x.FRAGMENT_SHADER, SHADERS[name])); x.bindAttribLocation(p, 0, 'a'); x.linkProgram(p); return n => n ? x.getUniformLocation(p, n) : x.useProgram(p); };
    x.bindBuffer(x.ARRAY_BUFFER, x.createBuffer()); x.bufferData(x.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), x.STATIC_DRAW);
    x.enableVertexAttribArray(0); x.vertexAttribPointer(0, 2, x.FLOAT, false, 0, 0);
    const sheet = small => { const t = x.createTexture(); x.bindTexture(x.TEXTURE_2D, t); for (const [k, v] of [[x.TEXTURE_WRAP_S, x.CLAMP_TO_EDGE], [x.TEXTURE_WRAP_T, x.CLAMP_TO_EDGE], [x.TEXTURE_MIN_FILTER, small]]) x.texParameteri(x.TEXTURE_2D, k, v); return t; };
    return { c, x, look: program('look'), blur: program('blur'), image: sheet(x.LINEAR), full: sheet(x.LINEAR_MIPMAP_LINEAR), low: sheet(x.LINEAR), frame: x.createFramebuffer() };
  }
  /** g: grade() or null, sharp: as FFmpeg counts it, sigma: blur in pixels, bell: even blur like gblur with many steps. The answer is overwritten by the next call with the same slot. */
  function treated(image, { g, sharp, sigma, bell }, slot = 'front') {
    const { c, x, look, blur, ...own } = gls[slot] ||= setup(), { width: w, height: h } = image;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    // Draws into a texture of that size, or onto the canvas.
    const draw = (to, tw, th, use) => {
      if (to) { x.bindTexture(x.TEXTURE_2D, to); x.texImage2D(x.TEXTURE_2D, 0, x.RGBA, tw, th, 0, x.RGBA, x.UNSIGNED_BYTE, null); x.bindFramebuffer(x.FRAMEBUFFER, own.frame); x.framebufferTexture2D(x.FRAMEBUFFER, x.COLOR_ATTACHMENT0, x.TEXTURE_2D, to, 0); }
      else x.bindFramebuffer(x.FRAMEBUFFER, null);
      x.viewport(0, 0, tw, th); use(); x.drawArrays(x.TRIANGLES, 0, 3);
    };
    x.bindTexture(x.TEXTURE_2D, own.image); x.texImage2D(x.TEXTURE_2D, 0, x.RGBA, x.RGBA, x.UNSIGNED_BYTE, image);
    draw(sigma ? own.full : null, w, h, () => {
      look(); x.bindTexture(x.TEXTURE_2D, own.image); x.uniform1f(look('flip'), sigma ? 1 : -1); x.uniform2f(look('px'), 1 / w, 1 / h); x.uniform1f(look('sharp'), sharp);
      x.uniform3fv(look('gain'), g?.gain || [1, 1, 1]); x.uniform1f(look('lift'), g?.lift || 0); x.uniform1f(look('knee'), g?.knee ?? 1); x.uniform1f(look('power'), g?.power ?? 1); x.uniform1f(look('pop'), g?.pop || 0);
      x.uniformMatrix3fv(look('mixer'), false, g ? [0, 1, 2].flatMap(col => g.mix.map(row => row[col])) : [1, 0, 0, 0, 1, 0, 0, 0, 1]);
    });
    if (!sigma) return c;
    // A wide blur works on a smaller copy. One pass of gblur falls off evenly to both sides, unlike a bell curve.
    const [sw, sh] = [w, h].map(v => Math.ceil(v / Math.max(1, sigma / 3)));
    const pass = (from, flip, px, py, s) => () => { const l = s * s / 2; blur(); x.bindTexture(x.TEXTURE_2D, from); x.uniform1f(blur('flip'), flip); x.uniform2f(blur('px'), px, py); x.uniform1f(blur('bell'), bell ? 1 : 0); x.uniform1f(blur('fall'), bell ? Math.exp(-1 / (2 * s * s)) : (1 + 2 * l - Math.sqrt(1 + 4 * l)) / (2 * l)); };
    x.bindTexture(x.TEXTURE_2D, own.full); x.generateMipmap(x.TEXTURE_2D);
    draw(own.low, sw, sh, pass(own.full, 1, 1 / sw, 0, sigma * sw / w));
    draw(null, w, h, pass(own.low, -1, 0, 1 / sh, sigma * sh / h));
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

  /**
   * The clock inside a scene, counted like the FFmpeg export: gives for picture k of the finished video the second after scene.a that it shows.
   * The scene first has its own even row of pictures, f per second; slow motion uses the extra pictures of fast cameras.
   */
  function clock(s, fps) {
    const f = s.v0 === 1 && s.v1 === 1 ? fps : fps / Math.min(s.v0, s.v1), n = Math.max(1, Math.ceil((s.b - s.a) * f - 1e-6));
    return { f, at: k => { const u = Math.min(s.len, (k + .5) / fps - s.at), p = s.v0 * u + (s.v1 - s.v0) * u * u / 2 / s.len, j = Math.max(0, Math.min(n - 1, Math.ceil(p * f - 1e-6) - 1)); return (s.rev ? n - 1 - j : j) / f; } };
  }
  /** Pictures in the order they are shown. Files are only read forwards: what plays backwards comes in short pieces, each handed out from its end. */
  async function* pictures(blob, times, options, rev) {
    if (!rev) return yield* WebMedia.frames(blob, times, options);
    const n = Math.max(4, Math.min(60, Math.floor(3e7 / options.width / options.height))); // 120 MB at most
    for (let k = 0; k < times.length; k += n) {
      const part = [];
      try {
        for await (const c of WebMedia.frames(blob, times.slice(k, k + n).reverse(), options)) part.push(c && await createImageBitmap(c));
        while (part.length) { yield part.at(-1); part.pop()?.close(); }
      } finally { part.forEach(b => b?.close()); }
    }
  }
  async function open(l) {
    const { c, w, h } = l, { blob } = await Web.load(c.file || c.path), options = { width: w, height: h, fit: c.fit === 'cover' ? 'cover' : 'contain', alpha: !!l.look.g };
    if (cropped(c) || c.behind) {
      const t = await (await WebMedia.inputOf(blob)).getPrimaryVideoTrack(), part = (size, a, b) => [Math.round(size * a / 100), Math.max(2, Math.round(size * (1 - (a + b) / 100)))];
      const [left, width] = part(t.displayWidth, c.cropL, c.cropR), [top, height] = part(t.displayHeight, c.cropT, c.cropB); if (cropped(c)) options.crop = { left, top, width, height };
      // The whole picture without borders: the blurred one behind it is made of the same.
      if (c.behind) { const k = Math[c.fit === 'cover' ? 'max' : 'min'](w / width, h / height); Object.assign(options, { width: even(width * k), height: even(height * k), fit: 'fill' }); l.whole = [options.width, options.height]; }
    }
    // The lens is straightened in the whole picture, so cutting and fitting come after it.
    if (lensOf(c)) {
      const t = await (await WebMedia.inputOf(blob)).getPrimaryVideoTrack(), W = t.displayWidth, H = t.displayHeight, q = Math.min(1, 2048 / Math.max(W, H)), { left, top, width, height } = options.crop || { left: 0, top: 0, width: W, height: H };
      l.bent = { to: canvas(options.width, options.height), from: [left / W, top / H, width / W, height / H], fit: options.fit }; return [blob, { width: even(W * q), height: even(H * q), fit: 'fill', alpha: false }];
    }
    return [blob, options];
  }
  /** Straightens the lens and then does what the decoder does otherwise: cuts the picture and fits it into its size. */
  function unbent(image, { c, bent: { to, from, fit } }) {
    const v = Lens.straight(image, c, image.width, image.height), [x, y, w, h] = from.map((f, i) => f * (i % 2 ? image.height : image.width)), g = to.getContext('2d'), kx = to.width / w, ky = to.height / h;
    const k = fit === 'cover' ? Math.max(kx, ky) : Math.min(kx, ky), dw = fit === 'fill' ? to.width : w * k, dh = fit === 'fill' ? to.height : h * k;
    g.fillStyle = '#000'; g.fillRect(0, 0, to.width, to.height); g.drawImage(v, x, y, w, h, (to.width - dw) / 2, (to.height - dh) / 2, dw, dh); return to;
  }

  /** Draws the finished video frame by frame and hands every one to each(canvas, number). */
  async function render(scenes, clips, o, W, H, fps, count, each) {
    const plans = scenes.map(scene => {
      // A GIF, or a device that saves fewer pictures, takes some out of the row of the chosen frame rate.
      const { f, at } = clock(scene, o.fps), first = Math.ceil(scene.at * fps - 1e-6), moments = Array.from({ length: Math.ceil((scene.at + scene.len) * fps - 1e-6) - first }, (_, i) => at(Math.ceil((first + i + .5) * o.fps / fps - 1e-6) - 1));
      return layersOf(scene, clips).filter(c => !c.hide).map(c => {
        const [s, e] = span(c).map(v => v - scene.a), on = t => t >= s - 1e-6 && t < e - 1e-6; let a = 0, b = moments.length;
        while (a < b && !on(moments[a])) a++; while (b > a && !on(moments[b - 1])) b--;
        // Like FFmpeg, takes the picture that is nearest and none from behind the cut.
        const times = moments.slice(a, b).map(t => toLocal(c, t + scene.a)), shots = times.map(t => Math.min(t + .5 / f / rate(c) - 1e-4, c.out - 1e-3) - (c.base || 0)), g = grade(c), sharp = sharpOf(c), sigma = blurOf(c) * H;
        return { c, from: first + a, to: first + b, times, shots, rev: scene.rev, w: even(c.w * W), h: even(c.h * H), look: { on: g || sharp || sigma, g, sharp, sigma }, frames: null };
      });
    });
    const small = canvas(...BACK.size(o.tall)), sg = small.getContext('2d');
    const stage = canvas(W, H), out = stage.getContext('2d'), sides = [canvas(W, H), canvas(W, H)];
    async function paint(target, n, k) {
      const g = target.getContext('2d');
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      for (const l of plans[n]) {
        if (k < l.from || k >= l.to) { if (k >= l.to && l.frames) { l.frames.return(); l.frames = null; } continue; }
        const { c, w, h } = l;
        if (!l.frames) { const [blob, options] = await open(l); l.frames = pictures(blob, l.shots.slice(k - l.from), options, l.rev); }
        const raw = (await l.frames.next()).value, image = raw && l.bent ? unbent(raw, l) : raw;
        // A cutaway shows for a few seconds out of every twelve.
        const first = 8 - (c.z - 1) * 4 % 8, at = k / fps % 12;
        if (!image || c.cut && !(at >= first && at <= first + 3.9)) continue;
        const value = prop => Edit.value(c, prop, l.times[k - l.from]), s = value('scale');
        const [iw, ih] = l.whole || [w, h];
        if (c.behind) {
          const k = Math.max(small.width / iw, small.height / ih), bw = iw * k, bh = ih * k; sg.drawImage(image, (small.width - bw) / 2, (small.height - bh) / 2, bw, bh);
          g.save(); g.globalAlpha = Math.max(0, Math.min(1, value('opacity'))); g.imageSmoothingQuality = 'high'; g.drawImage(treated(small, { g: l.look.g, sharp: 0, sigma: BACK.blur, bell: true }, 'back'), 0, 0, W, H); g.restore();
        }
        const x = Math.round(c.x * W) + value('x') * W + w / 2, y = Math.round(c.y * H) + value('y') * H + h / 2;
        g.save(); g.globalAlpha = Math.max(0, Math.min(1, value('opacity'))); g.translate(x, y); g.rotate(value('rot') * Math.PI / 180); g.scale(s, s);
        if (l.whole) { g.beginPath(); g.rect(-w / 2, -h / 2, w, h); g.clip(); }
        g.drawImage(l.look.on ? treated(image, l.look) : image, -iw / 2, -ih / 2, iw, ih);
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
      return { ...l, stills, now: 0, image: null };
    }));
    const size = H / (o.tall ? o.height * 16 / 9 : o.height); // the pictures were drawn for the chosen height, a weak device may save a smaller one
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
        // The list starts with the video, not with the logo. Sticks have a picture for every step, so only one is kept.
        const was = l.now; while (l.now < l.stills.length - 1 && frame / o.fps >= l.stills[l.now].to - 1e-6) l.now++;
        if (!l.image || l.now !== was) { l.image?.close(); l.image = await createImageBitmap(new Blob([Web.fs.readFileSync(l.stills[l.now].name)], { type: 'image/png' })); }
        const { image } = l;
        out.drawImage(image, l.x * size, l.y * size, image.width * size, image.height * size);
      }
      await each(stage, k);
      if (k % 10 === 0) Web.handlers.progress?.(null, k / count * .98);
    }
    for (const plan of plans) for (const l of plan) l.frames?.return();
    for (const l of logos) l.image?.close();
  }

  async function gif(scenes, clips, o, W, H, dur) {
    await WebMedia.script('vendor/gifenc.js');
    const h = even(Math.min(640, H)), w = even(W * h / H), small = canvas(w, h), g = small.getContext('2d', { willReadFrequently: true }), enc = gifenc.GIFEncoder(), fps = 15;
    await render(scenes, clips, o, W, H, fps, Math.round(dur * fps), (stage, k) => {
      g.drawImage(stage, 0, 0, w, h);
      const { data } = g.getImageData(0, 0, w, h), palette = gifenc.quantize(data, 256);
      enc.writeFrame(gifenc.applyPalette(data, palette), w, h, { palette, delay: 10 * (Math.round((k + 1) * 100 / fps) - Math.round(k * 100 / fps)) }); // GIF counts in hundredths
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
    let parts;
    if (type === 'gif') parts = await gif(scenes, clips, o, W, H, dur);
    else {
      const sound = await soundtrack(scenes, clips, o, dur);
      if (type === 'mp3' && !sound) throw new Error('No video has sound, so there is nothing to save as MP3.');
      if (type === 'mp3') { await WebMedia.script('vendor/mediabunny-mp3-encoder.js'); if (!await M.canEncodeAudio('mp3')) MediabunnyMp3Encoder.registerMp3Encoder(); }
      const Format = { mp4: M.Mp4OutputFormat, mov: M.MovOutputFormat, mkv: M.MkvOutputFormat, webm: M.WebMOutputFormat, mp3: M.Mp3OutputFormat }[type];
      const file = WebMedia.collect(), out = new M.Output({ format: new Format(type === 'mp4' || type === 'mov' ? { fastStart: false } : {}), target: new M.StreamTarget(file.stream, { chunked: true }) });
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
        if (video) await render(scenes, clips, o, W, H, fps, Math.round(dur * fps), async (picture, k) => {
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
    const ok = Android.done(); button.textContent = ok ? 'Saved' : 'Saving failed';
    button.disabled = false; return ok;
  }
  // Phones only allow saving after a tap, so the result waits behind a button.
  function offer(reel) {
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
    if (reel) {
      const share = window.Android || navigator.canShare?.({ files: [file] }), note = Object.assign(document.createElement('p'), { className: 'hint', textContent: window.Android ? 'Instagram opens with your video. Choose "Reel" there.' : share ? 'Choose Instagram in the list, then "Reel".' : 'This browser cannot hand the video over. Save it and add it in Instagram.' });
      d.querySelector('p').after(note);
      if (share) {
        const go = Object.assign(document.createElement('button'), { className: 'primary', textContent: 'Upload as Instagram Reel' }); save.classList.remove('primary'); save.after(go); let saved = false;
        go.onclick = async () => {
          if (!window.Android) return navigator.share({ files: [file] }).catch(() => {});
          go.disabled = true; saved ||= await androidSave(file, save); go.disabled = false;
          if (saved && !Android.instagram()) note.textContent = 'Instagram is not installed. The video is saved on your phone.';
        };
      }
    }
    close.onclick = () => d.close(); d.onclose = () => d.remove();
    document.body.append(d); d.showModal();
  }

  return { run, offer, cancel: () => cancelled = true, denoise, stretch, clock };
})();
