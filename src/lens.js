// Lens correction: straightens the bent edges of wide-angle cameras in the preview and in the web export. The desktop export uses FFmpeg's
// lenscorrection with the same formula and the same two numbers (lensOf in core.js).
const Lens = (() => {
  const VERT = 'attribute vec2 p;varying vec2 at;void main(){at=p;gl_Position=vec4(p,0.,1.);}';
  // at: -1 … 1 from edge to edge. The distance from the middle counts as a share of half the diagonal.
  const FRAG = 'precision highp float;varying vec2 at;uniform sampler2D img;uniform vec2 k,part;void main(){vec2 q=at*part;float r=dot(q,q);vec2 s=at*(1.+k.x*r+k.y*r*r);gl_FragColor=vec4(texture2D(img,vec2(s.x+1.,1.-s.y)/2.).rgb,1.);}';
  let gl = null, view = null, put = null; const sheets = new Map(); // element that shows a picture -> the canvas on top of it
  function start() {
    view = document.createElement('canvas'); gl = view.getContext('webgl', { preserveDrawingBuffer: true, antialias: false }); if (!gl) return false;
    view.addEventListener('webglcontextlost', () => { gl = null; });
    const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }, prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog); gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'p'); gl.linkProgram(prog); gl.useProgram(prog); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    put = { k: gl.getUniformLocation(prog, 'k'), part: gl.getUniformLocation(prog, 'part') }; return true;
  }
  /** The straightened picture, w x h, on a canvas that the next call uses again. Without WebGL the picture as it is. */
  function straight(image, c, w, h) {
    const o = lensOf(c); if (!o || !gl && !start()) return image;
    if (view.width !== w || view.height !== h) { view.width = w; view.height = h; }
    gl.viewport(0, 0, w, h); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    const d = Math.hypot(w, h); gl.uniform2f(put.k, o.k1, o.k2); gl.uniform2f(put.part, w / d, h / d); gl.drawArrays(gl.TRIANGLES, 0, 3); return view;
  }
  const size = e => e.videoWidth ? [e.videoWidth, e.videoHeight] : [e.width, e.height];
  /** Lays the straightened picture over everything in the box of c that shows it: the video, its clean version and both sides of the comparison. */
  function tick(c) {
    const on = !!lensOf(c);
    for (const e of c.el.querySelectorAll('video,canvas')) {
      if (e.lensed) { if (!e.lensed.isConnected) e.remove(); continue; }
      let s = sheets.get(e);
      if (!on) { if (s) { s.remove(); sheets.delete(e); e.style.opacity = ''; } continue; }
      if (!s) { s = document.createElement('canvas'); s.lensed = e; s.className = 'lensed'; sheets.set(e, s); }
      if (s.previousSibling !== e) e.after(s);
      for (const k of ['objectFit', 'filter', 'objectViewBox', 'position', 'left', 'top', 'width', 'height', 'clipPath']) if (s.style[k] !== e.style[k]) s.style[k] = e.style[k];
      const [W, H] = size(e), ready = W > 0 && (e.readyState ?? 4) > 1; s.hidden = e.hidden || !s.key && !ready;
      if (e.hidden || !ready || e.seeking || c.el.style.visibility === 'hidden') continue;
      const key = [e.currentSrc, e.currentTime, W, H, c.lens].join(), video = e.readyState !== undefined;
      if (video && key === s.key && performance.now() - s.since > 400) continue; // a picture that stands still is not drawn again and again
      if (key !== s.key) { s.key = key; s.since = performance.now(); }
      const q = Math.min(1, 1600 / Math.max(W, H)), w = Math.round(W * q), h = Math.round(H * q);
      if (s.width !== w || s.height !== h) { s.width = w; s.height = h; }
      s.videoWidth = w; s.videoHeight = h; // used in place of the video where pictures are drawn
      const got = straight(e, c, w, h); if (got === e) { s.hidden = true; e.style.opacity = ''; continue; }
      s.getContext('2d').drawImage(got, 0, 0); e.style.opacity = 0;
    }
  }
  /** What to draw instead of the video v of the clip c. */
  const seen = (v, c) => { const s = lensOf(c) && sheets.get(v); return s?.videoWidth ? s : v; };
  const KINDS = { None: 0, 'A little': 35, 'FPV camera': 65, Strong: 90 };
  function pane() {
    const el = (t, o = {}, ...k) => { const e = Object.assign(document.createElement(t), o); e.append(...k); return e; }, c = sel && !sel.sound ? sel : null;
    const hint = textContent => el('p', { className: 'hint', textContent });
    if (!c) return [hint('Select a video first.')];
    const out = el('output', { textContent: `${c.lens || 0}%` }), mark = () => { out.textContent = `${c.lens}%`; range.value = c.lens; tiles.forEach(b => b.setAttribute('aria-pressed', KINDS[b.dataset.k] === c.lens)); };
    const range = el('input', { type: 'range', min: 0, max: 100, step: 1, value: c.lens || 0, ariaLabel: 'Lens correction', oninput: e => { c.lens = +e.target.value; mark(); }, ondblclick: () => { c.lens = 0; mark(); } });
    const tiles = Object.keys(KINDS).map(k => { const b = el('button', { textContent: k, onclick: () => { c.lens = KINDS[k]; mark(); } }); b.dataset.k = k; return b; }); mark();
    return [el('b', { textContent: c.name }), hint('Straightens the bent edges of wide-angle FPV cameras. The picture loses a little at its edges.'), el('div', { className: 'tilesx lenses' }, ...tiles), el('label', { className: 'ctl' }, 'Strength ', out, range),
      hint('Move the slider until straight things, such as house walls, look straight.')];
  }
  return { straight, tick, seen, pane };
})();
