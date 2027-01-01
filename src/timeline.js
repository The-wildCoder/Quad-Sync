// The editor around the preview: scenes in the preview, the tracks, the tools on the left and the movement panel on the right.
let sections = null, link = true, zoom = 1, joint = null; // sections: null = nothing cut yet; joint: scene whose transition is being chosen
let scenePick = null;
let markers = [], magnet = true, tool = 'select', snapOn = localStorage.getItem('snap') !== '0'; // markers: [{ t, note }] on the finished video; magnet: everything moves up when a gap would appear
const bounds = () => clips.length ? range(clips) : [0, 0];
const scenes = () => clips.length ? Edit.play(sections, ...bounds()) : [];
const localNow = c => Math.max(c.in, Math.min(c.out, toLocal(c, Edit.toShared(scenes(), T))));
const lanes = () => { const m = new Map(); for (const c of clips) { const k = c.lane || c; m.set(k, [...(m.get(k) || []), c]); } return [...m.values()]; };

/* ---------- preview: movement, cuts and transitions ---------- */
/** The layout "Blurred background": draws the picture the main video shows right now behind it, so there is no second player. */
const Backdrop = (() => {
  const M = 24, box = document.createElement('div'), view = box.appendChild(document.createElement('canvas')); box.id = 'backdrop'; box.hidden = true; $('#scene').prepend(box); // M: border that repeats the edge, or the blur would get dark there
  let key = '', since = 0;
  /** The part of v that fills the frame, small and still sharp. */
  function fill(to, v, c, tall) {
    const [w, h] = BACK.size(tall), W = w + 2 * M, H = h + 2 * M; if (to.width !== W || to.height !== H) { to.width = W; to.height = H; }
    const g = to.getContext('2d'), sw = v.videoWidth * (1 - ((c.cropL || 0) + (c.cropR || 0)) / 100), sh = v.videoHeight * (1 - ((c.cropT || 0) + (c.cropB || 0)) / 100), k = Math.max(w / sw, h / sh), a = w / k, b = h / k;
    g.drawImage(v, v.videoWidth * (c.cropL || 0) / 100 + (sw - a) / 2, v.videoHeight * (c.cropT || 0) / 100 + (sh - b) / 2, a, b, M, M, w, h);
    g.drawImage(to, M, M, 1, h, 0, M, M, h); g.drawImage(to, M + w - 1, M, 1, h, M + w, M, M, h); g.drawImage(to, 0, M, W, 1, 0, 0, W, M); g.drawImage(to, 0, M + h - 1, W, 1, 0, M + h, W, M);
  }
  const colors = c => /url\([^)]*\)/.exec(c.v?.style.filter || '')?.[0] || '';
  /** Draws it blurred onto another canvas: for transitions and the pictures of the layouts. */
  function onto(g, W, H, v, c, tall) {
    let from = document.createElement('canvas'); fill(from, v, c, tall);
    const k = Math.min(W, H) / BACK.side, w = from.width * k, h = from.height * k; g.save();
    if ('filter' in g) g.filter = `${colors(c)} blur(${BACK.blur * k}px)`;
    else { const tiny = document.createElement('canvas'); tiny.width = from.width / 12; tiny.height = from.height / 12; const t = tiny.getContext('2d'); t.imageSmoothingQuality = 'high'; t.drawImage(from, 0, 0, tiny.width, tiny.height); from = tiny; } // Safari has no canvas filters
    g.drawImage(from, -M * k, -M * k, w, h); g.restore();
  }
  function tick(now) {
    const c = clips.findLast(c => c.behind && c.el.style.visibility === 'visible'), v = c && Lens.seen(CleanUI.picture(c), c), film = c && CleanUI.picture(c); box.hidden = !v?.videoWidth; if (box.hidden) { key = ''; return; }
    const upright = tall(), is = [c.uid, c.lens, film.currentSrc, film.currentTime, film.readyState, c.cropL, c.cropR, c.cropT, c.cropB, upright].join(); if (is !== key) { key = is; since = now; }
    const [w, h] = BACK.size(upright), look = `${colors(c)} blur(${BACK.blur / BACK.side * 100}cqmin)`, style = view.style;
    if (box.style.opacity !== c.el.style.opacity) box.style.opacity = c.el.style.opacity;
    if (view.dataset.look !== look + upright) { view.dataset.look = look + upright; style.filter = look; Object.assign(style, { left: `${-M / w * 100}%`, top: `${-M / h * 100}%`, width: `${(1 + 2 * M / w) * 100}%`, height: `${(1 + 2 * M / h) * 100}%` }); }
    if (now - since < 500 && film.readyState > 1) fill(view, v, c, upright); // a picture that was searched may arrive a little later; one that stands still is not drawn again and again
  }
  return { tick, onto };
})();
const Scene = (() => {
  const canvas = $('#past'), g = canvas.getContext('2d'), world = $('#scene');
  let last = null, held = 0, shot = -1;
  /** Draws what the stage shows right now; also used by the web version to record. */
  function paint(g, W, H) {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    for (const c of [...clips].sort((a, b) => a.z - b.z)) {
      const v = Lens.seen(CleanUI.picture(c), c); if (c.el.style.visibility === 'hidden' || !v.videoWidth) continue;
      const t = toLocal(c, Edit.toShared(scenes(), T)), s = Edit.value(c, 'scale', t), w = c.w * W, h = c.h * H, sx = v.videoWidth * c.cropL / 100, sy = v.videoHeight * c.cropT / 100, sw = v.videoWidth * (1 - (c.cropL + c.cropR) / 100), sh = v.videoHeight * (1 - (c.cropT + c.cropB) / 100), k = (c.fit === 'cover' ? Math.max : Math.min)(w / sw, h / sh), dw = sw * k, dh = sh * k;
      if (c.behind) { g.save(); g.globalAlpha = Edit.value(c, 'opacity', t); Backdrop.onto(g, W, H, v, c, tall()); g.restore(); }
      g.save(); g.globalAlpha = Edit.value(c, 'opacity', t); g.translate((c.x + c.w / 2 + Edit.value(c, 'x', t)) * W, (c.y + c.h / 2 + Edit.value(c, 'y', t)) * H); g.rotate(Edit.value(c, 'rot', t) * Math.PI / 180); g.scale(s, s);
      g.beginPath(); g.rect(-w / 2, -h / 2, w, h); g.clip(); g.filter = c.v.style.filter.replace(/([\d.]+)cqh/, (_, n) => `${n / 100 * H}px`) || 'none'; g.drawImage(v, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh); g.restore();
    }
  }
  function look(type, p) { // p 0..1: how far the new scene is in. The old one is a still picture on top.
    const o = canvas.style, n = world.style; o.cssText = n.cssText = '';
    if (!type) { o.display = 'none'; return; }
    o.display = 'block';
    if (type === 'hold') return;
    if (type === 'fade') o.opacity = 1 - p;
    if (type === 'fadeblack' || type === 'fadewhite') { const half = p < .5; o.opacity = half ? 1 : 0; o.filter = half ? `brightness(${type === 'fadeblack' ? 1 - 2 * p : 1 + 12 * p})` : ''; n.filter = half ? '' : `brightness(${type === 'fadeblack' ? 2 * p - 1 : 1 + 12 * (1 - p)})`; }
    if (type === 'wipeleft') o.clipPath = `inset(0 ${p * 100}% 0 0)`;
    if (type === 'slideleft') { o.transform = `translateX(${-p * 100}%)`; n.transform = `translateX(${(1 - p) * 100}%)`; }
    if (type === 'slideup') { o.transform = `translateY(${-p * 100}%)`; n.transform = `translateY(${(1 - p) * 100}%)`; }
    if (type === 'circleopen') o.maskImage = `radial-gradient(circle at center,transparent ${p * 75}%,#000 ${p * 75 + 4}%)`;
    if (type === 'zoomin') { o.transform = `scale(${1 + Math.min(1, p * 2) * 1.5})`; o.opacity = 1 - Math.max(0, p * 2 - 1); }
  }
  /** Called before the videos move. Returns false while the next scene is still loading, so the clock waits for it. */
  function enter(list, k) {
    const s = list[k], was = last; last = s ? { k, at: s.at, end: s.gap ? null : Edit.source(s, s.len), T } : null;
    if (was && s && was.k !== k && was.k === k - 1 && Math.abs(was.T - s.at) < .5 && (s.tr || Math.abs(was.end - (s.gap ? NaN : Edit.source(s, 0))) > .02 || s.gap !== list[k - 1].gap)) {
      canvas.width = $('#stage').clientWidth; canvas.height = $('#stage').clientHeight;
      const now = T; T = was.T; paint(g, canvas.width, canvas.height); T = now; shot = k; held = performance.now();
    } else if (was && was.k !== k) shot = -1;
  }
  function show(list, k) {
    const s = list[k], wait = playing && shot === k && performance.now() - held < 700 && (performance.now() - held < 40 || clips.some(c => c.el.style.visibility !== 'hidden' && c.v.seeking));
    const p = s?.d ? (T - s.at) / s.d : 1;
    if (shot === k && s?.tr && p < 1) look(s.tr, Math.max(0, p)); else look(shot === k && wait ? 'hold' : null);
    return !wait;
  }
  function pose(c, at) {
    const st = c.el.style;
    if (!Edit.changed(c)) { if (c.posed) { st.transform = st.opacity = ''; c.posed = false; } return; }
    const t = toLocal(c, at); c.posed = true;
    st.transform = `translate(${Edit.value(c, 'x', t) * 100 / c.w}%,${Edit.value(c, 'y', t) * 100 / c.h}%) rotate(${Edit.value(c, 'rot', t)}deg) scale(${Edit.value(c, 'scale', t)})`; st.opacity = Edit.value(c, 'opacity', t);
  }
  return { paint, enter, show, pose };
})();

/* ---------- tracks ---------- */
const NAMES = { 'Action cam': 'Action cam', Handcam: 'Stick cam', DVR: 'DVR', Other: 'Video' };
const pxPerSecond = () => $('#tlin').clientWidth / (SponsorUI.length() || 1);
function ruler(len) {
  const el = document.createElement('div'), px = pxPerSecond(), step = [.1, .2, .5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find(s => s * px >= 64) || 600; el.id = 'ruler';
  for (let t = 0; t < len; t += step) { const m = document.createElement('span'); m.style.left = t / len * 100 + '%'; m.textContent = step < 1 ? t.toFixed(1) : `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`; el.append(m); }
  el.onpointerdown = e => { if (e.button === 2) return; const seek = x => { playing = false; T = Math.max(0, Math.min(total(), timeAt(x))); }; seek(e.clientX); const x0 = e.clientX; drag(e, dx => seek(x0 + dx)); };
  for (const m of markers) {
    const flag = Object.assign(document.createElement('button'), { className: 'marker', title: m.note || 'Marker', textContent: m.note }), put = () => flag.style.left = guides.get(m).style.left = m.t / len * 100 + '%'; put(); flag.marker = m;
    flag.onpointerdown = e => { e.stopPropagation(); playing = false; T = Math.min(total(), m.t); if (e.button === 2) return; const t = m.t, marks = Snap.marks([t, T]); let far = false; drag(e, dx => { if (!far && Math.abs(dx) < 3) return; far = true; m.t = Math.max(0, Math.min(len, Snap.near(marks, t + dx / px))); put(); }, () => { markers.sort((a, b) => a.t - b.t); if (far) timeline(); }); };
    flag.ondblclick = () => Marker.edit(m); el.append(flag);
  }
  return el;
}
const timeAt = x => (x - $('#tlin').getBoundingClientRect().left) / pxPerSecond();
/** Things dragged along the timeline stick to cuts, markers, the playhead, music and texts. */
const Snap = (() => {
  const marks = (own = []) => [0, T, total(), ...scenes().flatMap(s => [s.at, s.at + s.len]), ...markers.map(m => m.t), ...songs.flatMap(s => [s.start, s.start + s.out - s.in]), ...SponsorUI.items.flatMap(i => [i.start, i.end])].filter(m => !own.some(o => Math.abs(o - m) < 1e-6));
  const near = (list, v) => { if (!snapOn) return v; const best = list.reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a, Infinity); return Math.abs(best - v) * pxPerSecond() < 7 ? best : v; };
  return { marks, near };
})();
const Marker = (() => {
  const here = () => markers.find(m => Math.abs(m.t - T) < .05);
  async function edit(m) { const note = await askText('Note for this marker', m.note); if (note) { m.note = note; timeline(); } }
  function add() { if (here()) return edit(here()); if (!clips.length) return say('Add videos first.'); markers = [...markers, { t: T, note: '' }].sort((a, b) => a.t - b.t); timeline(); }
  const remove = m => { markers = markers.filter(x => x !== m); timeline(); };
  const jump = dir => { const m = dir > 0 ? markers.find(m => m.t > T + .03) : markers.findLast(m => m.t < T - .03); if (m) { playing = false; T = Math.min(total(), m.t); } };
  return { here, add, edit, remove, jump };
})();
const guides = new WeakMap();
/** Small pictures along the video. at: 0..1 along the bar -> second of the file. */
function paintBar(c, el, at) {
  const cv = el.querySelector('canvas'), w = cv.width = Math.max(1, Math.min(6000, Math.round(el.clientWidth))), h = cv.height = 46, g = cv.getContext('2d'); if (!c.strip?.length) return;
  const im = c.strip[0], tw = h * im.width / im.height; for (let x = 0; x < w; x += tw) g.drawImage(c.strip[Math.max(0, Math.min(c.strip.length - 1, Math.floor(at(Math.min(1, (x + tw / 2) / w)) / c.dur * c.strip.length)))], x, 0, tw + 1, h);
}
/** Its loudness, with the line of the volume points on top. */
function paintSound(c, el, at, vol) {
  const cv = el.querySelector('canvas'), w = cv.width = Math.max(1, Math.min(6000, Math.round(el.clientWidth))), h = cv.height = 30, g = cv.getContext('2d'), css = getComputedStyle(document.documentElement), quiet = silent(c, clips, songs);
  g.fillStyle = css.getPropertyValue('--wave'); g.globalAlpha = quiet ? .3 : 1;
  for (let x = 0; c.wave && x < w; x++) { const t = at(x / w), v = c.wave[Math.floor((t - (c.shift || 0)) * 50)] || 0, y = Math.max(1, Math.min(h, v * h * vol / 100 * Edit.envelope(c, t))); g.fillRect(x, h - y, 1, y); }
  g.globalAlpha = 1; g.strokeStyle = c.env?.length ? '#ffd34d' : '#ffffff50'; g.lineWidth = 1.5; g.beginPath(); for (let x = 0; x <= w; x += 2) g.lineTo(x, h - 2 - Edit.envelope(c, at(x / w)) / 2 * (h - 4)); g.stroke();
}
function loadPictures(c) {
  if (c.wave === undefined && c.audio) { c.wave = null; ipc.invoke('wave', c.path).then(p => { c.wave = p; c.draw?.(); }).catch(() => {}); }
  if (c.strip === undefined) { c.strip = null; ipc.invoke('strip', c.path, c.dur).then(async list => { c.strip = await Promise.all(list.map(async src => { const i = new Image(); i.src = src; await i.decode(); return i; })); c.draw?.(); if (Panes.now() === 'media') Panes.refresh(); }).catch(() => {}); }
}
function timeline() {
  $('#empty').hidden = clips.length > 0; document.body.classList.toggle('blank', !clips.length);
  const box = $('#tlin'), len = SponsorUI.length(), list = scenes(), rows = [], heads = [], paints = new Map(clips.map(c => [c, []])), sc = $('#scroll'), bar_ = (cls, s, x0, x1) => { const b = document.createElement('div'); b.className = `bar ${cls}`; b.dataset.scene = s.k; b.style.left = x0 / len * 100 + '%'; b.style.width = (x1 - x0) / len * 100 + '%'; b.classList.toggle('with', link && scenePick === s.k); return b; };
  $('#seek').max = len; box.style.width = `${zoom * 100}%`;
  if (sections && scenePick >= sections.length) scenePick = null;
  for (const lane of lanes()) {
    const row = document.createElement('div'), sound = lane.some(c => c.audio) ? document.createElement('div') : null; row.className = 'row'; if (sound) sound.className = 'row sound';
    list.forEach((s, n) => {
      const next = list[n + 1], from = n ? s.at + s.d / 2 : 0, to = next ? next.at + next.d / 2 : Infinity; // where two scenes overlap in a transition, each shows half of it
      if (s.gap) { const b = bar_('gap', s, from, Math.min(to, s.at + s.len)); b.title = 'Gap'; b.onpointerdown = e => { e.stopPropagation(); SponsorUI.deselect(); picked = null; scenePick = s.k; timeline(); }; row.append(b); return; }
      for (const c of lane) pieces(c).forEach(([p, q], i) => {
        const a = Math.max(toTime(c, p), s.a), b = Math.min(toTime(c, q), s.b); if (b - a < .01) return;
        const ends = [Edit.output(s, a), Edit.output(s, b)].sort((x, y) => x - y), x0 = Math.max(s.at + ends[0], from), x1 = Math.min(s.at + ends[1], to); if (x1 <= x0) return;
        const at = f => toLocal(c, Edit.source(s, x0 - s.at + f * (x1 - x0))), bar = bar_('clip', s, x0, x1), tag = t => bar.append(Object.assign(document.createElement('span'), { className: 'loud', textContent: t }));
        bar.classList.toggle('picked', picked?.c === c && scenePick === s.k && (link || picked.i === i));
        bar.innerHTML = '<canvas></canvas><span class="name"></span>'; bar.querySelector('.name').textContent = c.name; if (s.v0 !== 1 || s.v1 !== 1 || s.rev) tag(`${s.rev ? '◀ ' : ''}${[...new Set([s.v0, s.v1])].map(v => +v.toFixed(2)).join('–')}×`);
        const inside = t => { const x = s.at + Edit.output(s, toTime(c, t)); return toTime(c, t) >= s.a - .001 && toTime(c, t) <= s.b + .001 && x >= x0 - .001 && x <= x1 + .001 ? x : null; };
        for (const t of Edit.times(c)) { const x = inside(t); if (x === null) continue; const k = document.createElement('i'); k.className = 'key'; k.style.left = (x - x0) / (x1 - x0) * 100 + '%'; k.title = 'Keyframe'; k.onpointerdown = e => { e.stopPropagation(); playing = false; select(c); T = x; }; bar.append(k); }
        bar.onpointerdown = e => grab(e, c, i, s, list, row); for (const side of [0, 1]) { const h = document.createElement('div'); h.className = 'trim ' + 'lr'[side]; h.title = 'Drag to make this piece longer or shorter.'; h.onpointerdown = e => e.button === 2 || tool === 'razor' || pull(e, c, i, s, side); bar.append(h); }
        paints.get(c).push([bar, at, paintBar]); row.append(bar);
        if (!sound || !c.audio) return;
        const wave = bar_('wave', s, x0, x1), vol = Edit.volume(s, c); wave.innerHTML = '<canvas></canvas>'; if (vol !== 100 && !c.mute) wave.append(Object.assign(document.createElement('span'), { className: 'loud', textContent: `${vol}%` }));
        wave.classList.toggle('picked', picked?.c === c && scenePick === s.k); wave.title = 'Double-click adds a volume point'; wave.onpointerdown = e => grab(e, c, i, s, list, row);
        for (const p of c.env || []) { const x = inside(p[0]); if (x === null) continue; const k = document.createElement('i'); k.className = 'vol-point'; k.title = `${Math.round(p[1] * 100)}%`; k.style.left = (x - x0) / (x1 - x0) * 100 + '%'; k.style.top = `${29 - p[1] / 2 * 26}px`; k.onpointerdown = e => Volume.bend(e, c, p, s, x); wave.append(k); }
        wave.ondblclick = e => { const r = wave.getBoundingClientRect(); if (e.target.className !== 'vol-point') { Edit.setPoint(c, at((e.clientX - r.left) / r.width), (r.bottom - 3 - e.clientY) / (r.height - 6) * 2); timeline(); } };
        paints.get(c).push([wave, at, paintSound, vol]); sound.append(wave);
      });
    });
    rows.push(row);
    const c = lane[0], head = document.createElement('div'); head.className = 'head'; head.textContent = NAMES[c.role] || c.role; heads.push(head); head.onpointerdown = () => select(c);
    if (sound) { rows.push(sound); heads.push(soundHead('Sound', lane)); heads.at(-1).onpointerdown = () => select(c); }
  }
  if (rows[0]) list.slice(1).forEach(s => { const b = document.createElement('button'); b.className = 'joint' + (s.tr ? ' has' : '') + (joint === s.k ? ' on' : ''); b.style.left = (s.at + s.d / 2) / len * 100 + '%'; b.title = 'Click: transition. Drag: move the cut.'; b.dataset.joint = s.k; b.onpointerdown = e => rollCut(e, s); rows[0].append(b); });
  const music = Music.track(len), tune = soundHead('Music', songs); tune.style.height = music.box.style.height;
  const logos = SponsorUI.track(len), spacer = document.createElement('div'); spacer.className = 'head slim'; spacer.textContent = 'Text'; const top = document.createElement('div'); top.className = 'head top';
  $('#heads').replaceChildren(top, ...heads, spacer, tune);
  const lines = markers.map(m => { const g = Object.assign(document.createElement('div'), { className: 'guide' }); guides.set(m, g); return g; });
  box.replaceChildren(ruler(len), ...rows, logos, music.box, ...lines, Object.assign(document.createElement('div'), { id: 'head' }));
  $('#heads').style.transform = `translateY(${-sc.scrollTop}px)`; spacer.style.height = logos.style.height;
  for (const c of clips) { c.draw = () => paints.get(c).forEach(([el, at, paint, vol]) => el.isConnected && paint(c, el, at, vol)); c.draw(); loadPictures(c); }
  music.draw(); Panes.refresh(); tools();
}
/** Name of a sound track with its two switches. */
function soundHead(name, list) {
  const head = Object.assign(document.createElement('div'), { className: 'head slim', textContent: name }), box = document.createElement('span'), heard = list === songs ? songs : list.filter(o => o.audio);
  for (const [k, text, title] of [['mute', heard.length && heard.every(o => o.mute) ? '🔇' : '🔊', 'Mute'], ['solo', 'S', 'Solo: only hear this track']]) {
    const on = heard.length > 0 && heard.every(o => o[k]), b = Object.assign(document.createElement('button'), { textContent: text, title, disabled: !heard.length, onclick: () => { heard.forEach(o => { o[k] = !on; if (k === 'mute') o.autoMute = false; }); cards(); timeline(); } }); b.setAttribute('aria-pressed', on); box.append(b);
  }
  head.append(box); return head;
}
/** After an edit scenes may have new numbers: selects the one at time t. */
const pickAt = t => { const l = scenes(); scenePick = l[Edit.sceneAt(l, t)]?.k ?? null; };
/** Click selects. With linked tracks dragging moves the scene, without it slides one video against the others. */
function grab(e, c, i, s, list, row) {
  SponsorUI.deselect(); select(c); picked = { c, i }; scenePick = s.k;
  document.querySelectorAll('#tlin .bar:is(.clip,.wave)').forEach(b => { b.classList.toggle('with', link && +b.dataset.scene === s.k); b.classList.toggle('picked', b === e.currentTarget); }); tools();
  if (e.button === 2) return;
  if (tool === 'razor') { playing = false; T = Math.max(0, Math.min(total(), Snap.near(Snap.marks(), timeAt(e.clientX)))); e.preventDefault(); return cutAtPlayhead(); }
  const px = pxPerSecond(), o = c.offset, x0 = timeAt(e.clientX), before = sections, act = e.altKey ? 'slip' : tool, marks = Snap.marks([s.at, s.at + s.len]); let far = 0;
  if (link && act !== 'select') return drag(e, dx => { if (Math.abs(dx) < 3 && !far) return; far = dx; playing = false; sections = Edit[act](before, ...bounds(), s.k, dx / px); timeline(); }, () => { if (far && before !== sections && JSON.stringify(Edit.play(before, ...bounds())) === JSON.stringify(scenes())) say(act === 'slip' ? 'There is nothing more to show here.' : 'This piece has no room between its neighbours.'); });
  const bars = link ? [...document.querySelectorAll(`#tlin .bar:is(.clip,.wave)[data-scene="${s.k}"]`)] : [...row.children];
  const free = d => { const a = Snap.near(marks, s.at + d), b = Snap.near(marks, s.at + s.len + d) - s.len; return a !== s.at + d ? a : b; };
  drag(e, dx => {
    if (Math.abs(dx) < 4 && !far) return; if (link && magnet && list.length < 2) return; far = dx;
    if (!link) { if (c.sync.state !== 'manual') manual(c); c.offset = o + dx / px; }
    bars.forEach(b => { b.style.transform = `translateX(${link && !magnet ? (free(dx / px) - s.at) * px : dx}px)`; b.classList.add('drag'); });
  }, () => {
    if (!far) return;
    if (link && !magnet) { [sections, scenePick] = Edit.place(sections, ...bounds(), s.k, free(far / px)); joint = null; }
    else if (link) {
      const at = x0 + far / px, order = list.filter(x => x !== s), n = order.filter(x => at > x.at + x.len / 2).length, to = n < order.length ? order[n].k : sections.length - 1, goal = to > s.k && n < order.length ? to - 1 : to;
      if (goal !== s.k) { sections = Edit.move(sections, s.k, goal); scenePick = goal; joint = null; }
    } else { fit(); cards(); }
    timeline();
  });
}
function pull(e, c, i, s, side) {
  e.stopPropagation(); SponsorUI.deselect(); select(c); picked = { c, i }; scenePick = s.k; playing = false;
  const px = pxPerSecond(), all = pieces(c), end = s.rev ? 1 - side : side, from = all[i][end], before = sections, edge = side ? s.at + s.len : s.at, marks = Snap.marks([edge]);
  drag(e, dx => {
    if (link) { sections = Edit.trim(before, ...bounds(), s.k, side, Snap.near(marks, edge + dx / px) - edge, !magnet); T = Math.min(T, total()); if (!magnet) pickAt(side ? s.at + .02 : edge + s.len - .02); }
    else {
      const lo = end ? all[i][0] + .1 : all[i - 1]?.[1] ?? 0, hi = end ? all[i + 1]?.[0] ?? c.dur : all[i][1] - .1, next = all.map(p => [...p]);
      next[i][end] = Math.max(lo, Math.min(hi, from + dx / px * (s.v0 + s.v1) / 2 * (s.rev ? -1 : 1) / (c.rate || 1))); even = false; setPieces(c, next);
    }
    timeline();
  }, () => { cards(); timeline(); });
}
/** The button between two scenes: a click opens the transitions, dragging moves the cut (roll). */
function rollCut(e, s) {
  e.stopPropagation(); joint = s.k; if (e.button === 2) return; const px = pxPerSecond(), before = sections, marks = Snap.marks([s.at, s.at + s.d]); let far = false; playing = false;
  drag(e, dx => { if (!far && Math.abs(dx) < 3) return; far = true; sections = Edit.roll(before, ...bounds(), s.k, Snap.near(marks, s.at + dx / px) - s.at); timeline(); }, () => { if (!far) Panes.open('transitions'); timeline(); });
}
function setPieces(c, list) { c.segs = list; c.in = list[0][0]; c.out = list.at(-1)[1]; }
function cutAtPlayhead() {
  if (busy || !clips.length) return;
  if (link) {
    const next = Edit.split(sections, ...bounds(), T); if (!next) return say('Move the playhead inside a scene to split it.');
    sections = next; pickAt(T + .001); picked = sel && { c: sel, i: 0 }; joint = null; return timeline();
  }
  if (!sel) return; const t = localNow(sel), list = pieces(sel), i = list.findIndex(([a, b]) => t > a + .1 && t < b - .1);
  if (i < 0) return say('Move the playhead inside the selected video, then press M.');
  list.splice(i, 1, [list[i][0], t], [t, list[i][1]]); setPieces(sel, list); picked = { c: sel, i: i + 1 }; timeline();
}
/** other: the opposite of what the timeline does by itself (magnetic: close the gap, free: leave it). */
function deletePiece(other = false) {
  if (Music.cur()) return Music.remove();
  if (busy || !clips.length) return;
  if (link) {
    const k = scenePick ?? scenes()[Edit.sceneAt(scenes(), T)]?.k, next = Edit.remove(sections, k, magnet === other, ...bounds()); if (!next) return say('Split the video first, then delete a scene.');
    sections = next; scenePick = joint = null; T = Math.min(T, total()); return timeline();
  }
  const list = picked && clips.includes(picked.c) ? pieces(picked.c) : []; if (!list[picked?.i]) return;
  if (list.length < 2) return say('This is the only piece. Use Remove to take the video out.');
  list.splice(picked.i, 1); even = false; setPieces(picked.c, list); picked = null; cards(); timeline();
}
/** Cuts away everything of this scene before or after the playhead. */
function setEdge(side) {
  if (busy || !clips.length) return; const list = scenes(), s = list[Edit.sceneAt(list, T)], u = T - s.at, at = Edit.source(s, u);
  if (link) { const next = side ? Edit.keep(sections, ...bounds(), s.k, 0, u, !magnet) : Edit.keep(sections, ...bounds(), s.k, u, s.len, !magnet); if (!next || u < .02 || u > s.len - .02) return say('Move the playhead inside a scene.'); sections = next; if (!side && magnet) T = scenes().find(x => x.k === s.k).at; pickAt(side ? T - .02 : T + .02); T = Math.min(T, total()); return timeline(); }
  if (!sel) return; const t = toLocal(sel, at); if (t < 0 || t > sel.dur || (side ? t <= sel.in + .1 : t >= sel.out - .1)) return say('Move the playhead inside the selected video.');
  even = false; sel[side ? 'out' : 'in'] = t; cards(); timeline();
}
function setZoom(z, at = T) { const sc = $('#scroll'), px = pxPerSecond(), x = at * px - sc.scrollLeft; zoom = Math.max(1, Math.min(60, z)); $('#zoom').value = Math.log(zoom) / Math.log(60) * 100; timeline(); sc.scrollLeft = at * pxPerSecond() - x; }
function toggleLink() { link = !link; if (!link && (tool === 'slip' || tool === 'slide')) tool = 'select'; say(link ? 'Tracks are linked: cuts apply to all videos.' : 'Tracks are free: edits apply to the selected video only.'); timeline(); }
function toggleMagnet() { magnet = !magnet; say(magnet ? 'Magnetic timeline: scenes move up and close gaps.' : 'Free timeline: scenes stay where you put them, gaps are black.'); tools(); }
function toggleSnap() { snapOn = !snapOn; localStorage.setItem('snap', snapOn ? '1' : '0'); say(snapOn ? 'Snapping is on.' : 'Snapping is off.'); tools(); }
function useTool(name) { if (!link && (name === 'slip' || name === 'slide')) return say('This tool needs linked tracks.'); tool = name; tools(); }
function tools() {
  const k = sel && Edit.times(sel).some(t => Math.abs(t - localNow(sel)) < .02);
  $('#tKey').disabled = !sel; $('#tMix').disabled = clips.length < 2; $('#auto').disabled = clips.length < 2; $('#tKey').classList.toggle('on', !!k); $('#tLink').setAttribute('aria-pressed', link); $('#tMagnet').setAttribute('aria-pressed', magnet); $('#tSnap').setAttribute('aria-pressed', snapOn); $('#tMark').disabled = !clips.length; document.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === tool)); $('#tlin').dataset.tool = tool; Pace.show(); Volume.show(); $('#tDel').disabled = !Music.cur() && (!clips.length || link && !(sections?.length > 1)); $('#tSplit').disabled = $('#tLeft').disabled = $('#tRight').disabled = !clips.length;
}
{
  $('#tSplit').onclick = cutAtPlayhead; $('#tDel').onclick = () => deletePiece(); $('#tMark').onclick = Marker.add; document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => useTool(b.dataset.tool)); $('#tMagnet').onclick = toggleMagnet; $('#tSnap').onclick = toggleSnap; $('#tLeft').onclick = () => setEdge(0); $('#tRight').onclick = () => setEdge(1); $('#tKey').onclick = () => Move.toggle();
  $('#tLink').onclick = toggleLink;
  $('#zoom').oninput = e => setZoom(60 ** (e.target.value / 100)); $('#zIn').onclick = () => setZoom(zoom * 1.6); $('#zOut').onclick = () => setZoom(zoom / 1.6);
  const sc = $('#scroll'); sc.onscroll = () => $('#heads').style.transform = `translateY(${-sc.scrollTop}px)`;
  sc.addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), (e.clientX - $('#tlin').getBoundingClientRect().left) / pxPerSecond()); } else if (!e.shiftKey && sc.scrollHeight <= sc.clientHeight) { e.preventDefault(); sc.scrollLeft += e.deltaY; } }, { passive: false });
  // The line between preview and tracks can be dragged.
  $('#split').onpointerdown = e => { const h = $('#tl').offsetHeight, y = e.clientY; e.preventDefault(); onpointermove = m => { document.body.style.setProperty('--tl', `${Math.max(150, Math.min(innerHeight * .65, h + y - m.clientY))}px`); }; onpointerup = () => { onpointermove = onpointerup = null; timeline(); }; };
  addEventListener('resize', () => { clearTimeout(Scene.later); Scene.later = setTimeout(timeline, 120); });
}

/* ---------- movement: position, size, opacity with keyframes ---------- */
const Move = (() => {
  const ROWS = [['scale', 'Size', 10, 400, 100], ['x', 'Left / right', -100, 100, 100], ['y', 'Up / down', -100, 100, 100], ['opacity', 'Opacity', 0, 100, 100], ['rot', 'Rotation', -180, 180, 1]], per = p => p === 'rot' ? 1 : 100;
  const html = () => ROWS.map(([p, n, lo, hi]) => `<div class="mv"><label class="ctl">${n} <output data-mo="${p}"></output><input type="range" data-m="${p}" min="${lo}" max="${hi}" step="1"></label><button data-mk="${p}" title="Keyframe" aria-label="Keyframe"></button></div>`).join('') +
    `<div class="three"><button data-mn="-1">‹ Key</button><button data-mr>Reset</button><button data-mn="1">Key ›</button></div>${inside()}`;
  // The picture in its frame: what the layout zooms in to fill the frame is shown here, and can be changed from there.
  const INSIDE = [['zoom', 'Zoom in the frame', 100, 600], ['x', 'Picture left / right', -100, 100], ['y', 'Picture up / down', -100, 100]];
  const inside = () => `<div class="inside">${INSIDE.map(([p, n, lo, hi]) => `<label class="ctl" ${p === 'zoom' ? 'title="100% shows the whole video. A layout that fills its frame zooms in further."' : ''}>${n} <output data-io="${p}"></output><input type="range" data-i="${p}" data-usual="${p === 'zoom' ? 100 : 0}" min="${lo}" max="${hi}" step="1"></label>`).join('')}</div>`;
  const shape = c => [c.v.videoWidth / c.v.videoHeight, c.w / c.h * (tall() ? 9 / 16 : 16 / 9)];
  function showInside(c, box) {
    const ok = c.v?.videoWidth > 0 && c.w > 0, now = ok ? Edit.view(c, ...shape(c)) : { zoom: 1, x: 0, y: 0, see: [1, 1] };
    const wide = MINE[$('#mode').value]?.boxes[c.role]?.fit || ($('#mode').value === 'stack' ? 'cover' : c.behind ? 'contain' : usualFit(c));
    for (const [p] of INSIDE) {
      const i = box.querySelector(`[data-i="${p}"]`), v = Math.round(now[p] * 100) || 0; if (!i) return;
      if (p === 'zoom') { i.max = Math.max(600, v); if (ok) i.dataset.usual = Math.round(Edit.view({ fit: wide }, ...shape(c)).zoom * 100); }
      i.disabled = !ok || p === 'x' && now.see[0] > .9995 || p === 'y' && now.see[1] > .9995;
      if (document.activeElement !== i || !held) i.value = v; box.querySelector(`[data-io="${p}"]`).textContent = `${v}%`;
    }
  }
  const at = (c, p) => c.keys?.[p]?.some(k => Math.abs(k[0] - localNow(c)) < .02);
  function show(c, box) {
    const t = localNow(c);
    for (const [p] of ROWS) { const v = Math.round(Edit.value(c, p, t) * per(p)), i = box.querySelector(`[data-m="${p}"]`); if (!i) return; if (document.activeElement !== i || !held) i.value = v; box.querySelector(`[data-mo="${p}"]`).textContent = `${v}${p === 'rot' ? '°' : '%'}`; const b = box.querySelector(`[data-mk="${p}"]`); b.classList.toggle('on', !!at(c, p)); b.classList.toggle('has', !!c.keys?.[p]?.length); }
  }
  /** Writes a value: into the keyframe at the playhead if this property is animated, otherwise for the whole clip. */
  function set(c, p, v) { if (c.keys?.[p]?.length) Edit.setKey(c, p, localNow(c), v); else c.tf = { ...c.tf, [p]: v }; }
  function attach(c, box) {
    box.oninput = e => { e.stopPropagation(); const p = e.target.dataset.m, q = e.target.dataset.i; if (q) { Object.assign(c, Edit.frame(c, ...shape(c), { [q]: e.target.value / 100 })); applyGrade(c); place(); showInside(c, box); return; } if (!p) return; const had = c.keys?.[p]?.length; set(c, p, +e.target.value / per(p)); show(c, box); if (had) timeline(); };
    box.onchange = e => { e.stopPropagation(); if (e.target.dataset.i) cards(); }; // the crop and Fill frame follow
    box.onclick = e => {
      const d = e.target.dataset; e.stopPropagation();
      if (d.mk) { const t = localNow(c); if (at(c, d.mk)) { const left = c.keys[d.mk].filter(k => Math.abs(k[0] - t) >= .02), v = Edit.value(c, d.mk, t); c.keys = { ...c.keys, [d.mk]: left }; if (!left.length) { delete c.keys[d.mk]; c.tf = { ...c.tf, [d.mk]: v }; } } else Edit.setKey(c, d.mk, t, Edit.value(c, d.mk, t)); show(c, box); timeline(); }
      if (d.mr !== undefined) { delete c.keys; delete c.tf; show(c, box); timeline(); }
      if (d.mn) jump(c, +d.mn);
    };
    show(c, box); showInside(c, box); if (c.v && !c.v.videoWidth) c.v.addEventListener('loadedmetadata', () => showInside(c, box), { once: true });
  }
  function jump(c, dir) {
    const list = scenes(), now = toTime(c, localNow(c)), all = Edit.times(c).flatMap(t => list.filter(s => !s.gap && toTime(c, t) >= s.a - .001 && toTime(c, t) <= s.b + .001).map(s => s.at + Edit.output(s, toTime(c, t)))).sort((a, b) => a - b), n = dir > 0 ? all.find(t => t > T + .03) : all.findLast(t => t < T - .03);
    if (n !== undefined) { playing = false; T = n; }
  }
  function toggle() {
    if (!sel) return; const t = localNow(sel);
    if (Edit.times(sel).some(x => Math.abs(x - t) < .02)) Edit.dropKeys(sel, t); else for (const p of Object.keys(Edit.PROPS)) Edit.setKey(sel, p, t, Edit.value(sel, p, t));
    cards(); timeline();
  }
  let was = '';
  function tick() { // the sliders follow the playhead
    const box = sel && document.querySelectorAll('.card')[clips.indexOf(sel)]?.querySelector('.moves'); if (!box) return;
    const now = `${clips.indexOf(sel)} ${T.toFixed(2)}`; if (now === was) return; was = now; show(sel, box); tools();
  }
  return { html, attach, toggle, tick, set, jump };
})();

/* ---------- volume: 0 to 1000 %, for every piece on its own ---------- */
const Volume = (() => {
  // The first half of the slider is 0 to 100 %, the second half 100 to 1000 %.
  const toVol = p => p <= 48 ? Math.round(p / 48 * 100) : p < 52 ? 100 : Math.round(100 * 10 ** ((p - 52) / 48)), toPos = v => v < 100 ? v * .48 : v === 100 ? 50 : 52 + 48 * Math.log10(v / 100);
  const scene = () => { const l = scenes(); return l.length < 2 ? null : l.find(s => s.k === scenePick) || l[Edit.sceneAt(l, T)]; };
  const html = c => `<div class="volume"><label class="ctl">Volume</label><div class="line"><input type="range" data-v min="0" max="100" step=".5" aria-label="Volume" ${c.audio ? '' : 'disabled'}><input type="number" data-n min="0" max="1000" step="10" aria-label="Volume in percent" ${c.audio ? '' : 'disabled'}></div><div class="ticks"><span>0%</span><span>100%</span><span>1000%</span></div><button data-all hidden>Use for all pieces</button></div>`;
  function set(c, v) {
    v = Math.max(0, Math.min(1000, Math.round(v))); const s = scene();
    if (s) { sections = sections.map((x, k) => k === s.k ? { ...x, vol: { ...x.vol, [c.uid]: v } } : x); } else c.vol = v;
  }
  function show(c = sel, box = c && document.querySelectorAll('.card')[clips.indexOf(c)]?.querySelector('.volume')) {
    if (!box) return; const s = scene(), v = Edit.volume(s, c), r = box.querySelector('[data-v]'), n = box.querySelector('[data-n]');
    if (document.activeElement !== r || !held) r.value = toPos(v); if (document.activeElement !== n) n.value = v; r.title = `${v}%`;
    box.querySelector('[data-all]').hidden = !s || !sections.some(x => (x.vol?.[c.uid] ?? c.vol) !== v);
  }
  function attach(c, box) {
    box.oninput = e => { e.stopPropagation(); if (e.target.dataset.n !== undefined && e.target.value === '') return; set(c, e.target.dataset.v !== undefined ? toVol(+e.target.value) : +e.target.value); show(c, box); };
    box.onchange = e => { e.stopPropagation(); show(c, box); timeline(); };
    box.onclick = e => { if (e.target.dataset.all === undefined) return; e.stopPropagation(); const v = Edit.volume(scene(), c); c.vol = v; sections = sections.map(({ vol, ...x }) => { const { [c.uid]: _, ...rest } = vol || {}; return Object.keys(rest).length ? { ...x, vol: rest } : x; }); show(c, box); timeline(); };
    show(c, box);
  }
  /** One press: measures the drone and the far microphone in every piece and sets both so that they are easy to hear together. */
  async function combine() {
    const sound = clips.filter(c => c.audio), far = sound.filter(c => c.role === 'Handcam'), near = sound.filter(c => c.role !== 'Handcam' && c.role !== 'DVR');
    // Without a stick cam the goggle recording is the second sound.
    const use = [...near, ...(far.length && near.length ? far : [...far, ...sound.filter(c => c.role === 'DVR')])];
    if (use.length < 2) return say('Combining needs two videos with sound.', true);
    say('Listening to your videos…'); const list = scenes(), split_ = list.length > 1, next = sections?.map(x => ({ ...x, vol: { ...x.vol } })), told = []; let good = 0;
    for (const c of use) {
      const parts = list.map(s => s.gap ? [0, 0] : [Math.max(c.in, toLocal(c, s.a)), Math.min(c.out, toLocal(c, s.b))]), there = parts.map(([a, b]) => b - a > .2), ask = parts.filter((p, i) => there[i]); if (!ask.length) continue;
      const got = await ipc.invoke('loudness', c.path, c.ear ||= await ipc.invoke('ear', c.path), ask); let n = 0, first = null;
      list.forEach((s, i) => { if (!there[i]) return; const v = Edit.mix(use.length > 1 && (c.role === 'Handcam' || !near.includes(c)), got[n++]); if (v === null) return; first ??= v; if (split_) next[s.k].vol[c.uid] = v; else { c.vol = v; if (next) delete next[s.k].vol[c.uid]; } });
      if (first !== null) { c.mute = c.autoMute = false; good++; told.push(`${NAMES[c.role] || c.role} ${first}%`); }
    }
    if (good < 2) say('One of the videos has no sound to combine.', true); else say(`Sounds combined: ${told.join(', ')}`);
    if (next) sections = next; cards(); timeline();
  }
  $('#tMix').onclick = () => guard(combine);
  /** Drags a volume point: sideways in time, up and down between 0 and 200 %. x: its place in the finished video. */
  function bend(e, c, p, s, x) {
    e.stopPropagation(); select(c); playing = false; T = x; if (e.button === 2) return; const px = pxPerSecond(), others = c.env.filter(q => q !== p), [, v0] = p, top = Math.max(-1e9, ...others.filter(q => q[0] < p[0]).map(q => q[0])) + .03, end = Math.min(1e9, ...others.filter(q => q[0] > p[0]).map(q => q[0])) - .03; let now = p;
    drag(e, (dx, dy) => { const t = Math.max(top, Math.min(end, toLocal(c, Edit.source(s, Math.max(0, Math.min(s.len, x - s.at + dx / px)))))); now = Edit.setPoint(c, t, v0 - dy / 26 * 2, now); timeline(); });
  }
  return { html, attach, show, set, toVol, toPos, combine, bend };
})();

/* ---------- speed of a piece: slow and fast motion, ramps, backwards ---------- */
const Pace = (() => {
  const scene = () => { const l = scenes(), s = l.find(x => x.k === scenePick) || l[Edit.sceneAt(l, T)]; return s && !s.gap ? s : null; };
  // The slider runs from a tenth over normal speed in the middle to ten times.
  const toV = p => Math.round(100 * 10 ** (p / 50 - 1)) / 100, toPos = v => (Math.log10(v) + 1) * 50;
  const html = () => `<div class="pace">${[['v0', 'Speed'], ['v1', 'Speed at the end']].map(([k, n]) => `<div data-p="${k}"><label class="ctl">${n}</label><div class="line"><input type="range" data-pr="${k}" min="0" max="100" step=".5" aria-label="${n}"><input type="number" data-pn="${k}" min="10" max="1000" step="10" aria-label="${n}"></div></div>`).join('')}
    <label class="ctl"><input type="checkbox" data-pc="ramp">Change the speed evenly (ramp)</label><label class="ctl"><input type="checkbox" data-pc="rev">Play backwards</label><div class="three">${[25, 50, 100, 200, 400].map(v => `<button data-ps="${v}">${v}%</button>`).join('')}</div></div>`;
  let ramp = false;
  function set(v0, v1 = v0, rev = scene()?.rev) { const s = scene(); if (!s) return say('Select a piece first.'); const u = (T - s.at) / s.len; sections = Edit.pace(sections, ...bounds(), s.k, v0, v1, rev); scenePick = s.k; const n = scenes().find(x => x.k === s.k); if (u >= 0 && u <= 1) T = n.at + u * n.len; T = Math.min(T, total()); show(); }
  function show(box = sel && document.querySelectorAll('.card')[clips.indexOf(sel)]?.querySelector('.pace')) {
    if (!box) return; const s = scene(); if (s && s.v0 !== s.v1) ramp = true;
    box.querySelectorAll('input,button').forEach(i => i.disabled = !s); if (!s) return;
    for (const k of ['v0', 'v1']) { const r = box.querySelector(`[data-pr="${k}"]`), n = box.querySelector(`[data-pn="${k}"]`); if (document.activeElement !== r || !held) r.value = toPos(s[k]); if (document.activeElement !== n) n.value = Math.round(s[k] * 100); }
    box.querySelector('[data-p=v1]').hidden = !ramp; box.querySelector('[data-pc=ramp]').checked = ramp; box.querySelector('[data-pc=rev]').checked = s.rev;
  }
  function attach(box) {
    box.oninput = e => { e.stopPropagation(); const d = e.target.dataset, s = scene(), k = d.pr || d.pn; if (!s || !k || e.target.value === '') return; const v = d.pr ? toV(+e.target.value) : +e.target.value / 100; if (!(v > 0)) return; k === 'v1' ? set(s.v0, v) : set(v, ramp ? s.v1 : v); };
    box.onchange = e => { e.stopPropagation(); const s = scene(), d = e.target.dataset; if (s && d.pc === 'rev') set(s.v0, s.v1, e.target.checked); if (s && d.pc === 'ramp') { ramp = e.target.checked; if (!ramp) set(s.v0); show(); } timeline(); };
    box.onclick = e => { const v = e.target.dataset.ps; if (!v) return; e.stopPropagation(); ramp = false; set(v / 100); timeline(); };
    show(box);
  }
  return { html, attach, show, scene, set: (...a) => { ramp = false; set(...a); timeline(); } };
})();

/* ---------- tools on the left ---------- */
const Panes = (() => {
  const ANIMS = {
    fadeIn: ['Fade in', (c, a) => key(c, 'opacity', [[a, 0], [a + .6, 1]])], zoomIn: ['Zoom in', (c, a) => { key(c, 'scale', [[a, .6], [a + .6, 1]]); key(c, 'opacity', [[a, 0], [a + .35, 1]]); }],
    slideIn: ['Slide in', (c, a) => key(c, 'y', [[a, 1], [a + .7, 0]])], pop: ['Pop', (c, a) => key(c, 'scale', [[a, 0], [a + .3, 1.12], [a + .5, 1]])],
    fadeOut: ['Fade out', (c, a, b) => key(c, 'opacity', [[b - .6, 1], [b, 0]])], zoomOut: ['Zoom out', (c, a, b) => { key(c, 'scale', [[b - .6, 1], [b, .6]]); key(c, 'opacity', [[b - .35, 1], [b, 0]]); }],
    slideOut: ['Slide out', (c, a, b) => key(c, 'y', [[b - .7, 0], [b, 1]])], drift: ['Slow zoom', (c, a, b) => key(c, 'scale', [[a, 1], [b, 1.2]])]
  };
  const key = (c, p, list) => { const base = p === 'x' || p === 'y' ? v => v + (c.tf?.[p] ?? 0) : v => v * (c.tf?.[p] ?? 1), [lo, hi] = [list[0][0], list.at(-1)[0]]; c.keys = { ...c.keys, [p]: (c.keys?.[p] || []).filter(k => k[0] < lo - .01 || k[0] > hi + .01) }; for (const [t, v] of list) Edit.setKey(c, p, t, base(v)); };
  let open_ = 'media', trD = .6, own = false;
  const pane = $('#pane'), el = (t, o = {}, ...k) => { const e = Object.assign(document.createElement(t), o); e.append(...k); return e; };
  const target = () => { const l = scenes(); if (l.length < 2) return null; const s = l.find((x, i) => i && x.k === joint); return s || l.slice(1).reduce((a, b) => Math.abs(b.at - T) < Math.abs(a.at - T) ? b : a); };
  function setTr(type, all) {
    const s = target(); if (!s) return say('Split the video first. Transitions go between two scenes.');
    for (const k of all ? scenes().slice(1).map(x => x.k) : [s.k]) { sections[k] = { ...sections[k] }; if (type) sections[k].tr = { type, d: trD }; else delete sections[k].tr; }
    joint = s.k; timeline(); if (type) { const n = scenes().find(x => x.k === s.k); T = Math.max(0, n.at - .7); playing = true; stopHere = n.at + n.d + .5; ctx.resume(); }
  }
  const tiles = (list, pick, on) => el('div', { className: 'tilesx' }, ...list.map(([k, n]) => { const b = el('button', { className: `fx ${k}`, onclick: () => pick(k) }, el('i'), el('span', { textContent: n })); b.setAttribute('aria-pressed', k === on); return b; }));
  const draw = {
    media() {
      return [el('div', { className: 'pair' }, $('#add'), $('#toMatch')), el('div', { className: 'medialist' }, ...clips.map(c => {
        const b = el('button', { className: 'mediaitem', onclick: () => { select(c); picked = { c, i: 0 }; timeline(); } }, c.strip?.[2] ? el('img', { src: c.strip[2].src, alt: '' }) : el('span', { className: 'noimg' }), el('span', {}, el('b', { textContent: c.name }), el('small', { textContent: `${NAMES[c.role] || c.role}` })), el('i', { className: 'dot' }));
        b.dataset.state = c.sync.state; b.title = c.name; b.setAttribute('aria-pressed', c === sel); return b; }))];
    },
    layout() {
      const tab = (name, mine) => { const b = el('button', { textContent: name, onclick: () => { own = mine; refresh(); } }); b.setAttribute('aria-pressed', own === mine); return b; };
      return [el('div', { className: 'seg2' }, tab('Layouts', false), tab('My layouts', true)), ...(own ? [el('button', { className: 'primary', textContent: '+ New layout', onclick: () => MyLayouts.edit() }), window.layoutTiles(true)] : [window.layoutTiles()]),
        ...(clips.length && (SponsorUI.items.some(i => !i.sticks) || MyLayouts.logos()) ? [el('button', { textContent: 'Save logos and texts in this layout', title: 'Position, size and animation are saved, too', onclick: () => MyLayouts.saveLogos() })] : [])];
    },
    text() { return [clips.length ? '' : el('p', { className: 'hint', textContent: 'Add videos first.' }), el('button', { className: 'primary', textContent: '+ Add text', onclick: () => SponsorUI.addText() }), el('div', { className: 'tilesx' }, ...SponsorUI.textStyles())]; },
    transitions() {
      const s = target(), cur = s && sections?.[s.k]?.tr;
      if (cur) trD = cur.d;
      const d = el('input', { type: 'range', className: 'trd', min: .2, max: 2, step: .1, value: trD, oninput: e => { trD = +e.target.value; out.textContent = `${trD.toFixed(1)} s`; const t = target(); if (t && sections[t.k].tr) { sections[t.k] = { ...sections[t.k], tr: { ...sections[t.k].tr, d: trD } }; } }, onchange: () => timeline() }), out = el('output', { textContent: `${trD.toFixed(1)} s` }); d.dataset.usual = .6;
      return [s ? '' : el('p', { className: 'hint', textContent: 'Split the video first. Transitions go between two scenes.' }), tiles([['none', 'None'], ...Object.entries(Edit.TRANSITIONS)], k => setTr(k === 'none' ? null : k), cur?.type || 'none'),
        el('label', { className: 'ctl' }, 'Length ', out, d), el('button', { textContent: 'Use for all cuts', disabled: !cur, onclick: () => setTr(cur.type, true) })];
    },
    animate() {
      return [el('p', { className: 'hint', textContent: sel ? sel.name : 'Select a video first.' }), tiles(Object.entries(ANIMS).map(([k, v]) => [k, v[0]]), k => {
        if (!sel) return; const l = scenes(), s = l[Edit.sceneAt(l, T)]; if (s.gap) return say('Move the playhead inside a scene.'); const a = Math.max(sel.in, toLocal(sel, s.a)), b = Math.min(sel.out, toLocal(sel, s.b)); if (b - a < 1.5) return say('This piece is too short.');
        ANIMS[k][1](sel, a, b); cards(); timeline(); const p = s.at + Edit.output(s, toTime(sel, /Out/.test(k) !== s.rev ? b - 1.2 : a)); T = Math.max(0, p); playing = true; stopHere = T + 1.6; ctx.resume();
      }), el('button', { textContent: 'Remove all keyframes', disabled: !sel?.keys, onclick: () => { delete sel.keys; delete sel.tf; cards(); timeline(); } })];
    },
    music() { return Music.pane(); },
    cleanup() { return CleanUI.pane(); },
    lens() { return Lens.pane(); },
    sticks() { return StickUI.pane(); },
    logos() { SponsorUI.shelf('logos'); return [$('#lib')]; },
    images() { SponsorUI.shelf('images'); return [$('#lib')]; }
  };
  const store = $('#parts');
  function refresh() { if (open_ === 'logos' || open_ === 'images' || pane.contains(document.activeElement) && document.activeElement.type === 'text') return; for (const id of ['add', 'toMatch', 'lib']) store.append($('#' + id)); const y = pane.scrollTop; pane.replaceChildren(...draw[open_]()); pane.scrollTop = y; }
  function open(name) {
    open_ = name; document.querySelectorAll('#rail button').forEach(b => b.setAttribute('aria-pressed', b.dataset.pane === name));
    for (const id of ['add', 'toMatch', 'lib']) store.append($('#' + id)); pane.replaceChildren(...draw[name]()); pane.dataset.pane = name;
    if (name === 'music') Music.reload();
    if ((name === 'logos' || name === 'images') && $('#lib').hidden) $('#spToggle').click(); pane.classList.remove('come'); void pane.offsetWidth; pane.classList.add('come');
  }
  document.querySelectorAll('#rail button').forEach(b => b.onclick = () => { if (SponsorUI.item()) SponsorUI.deselect(); open(b.dataset.pane); });
  return { open, refresh, setTr, now: () => open_, mine: () => { own = true; open('layout'); } };
})();
let stopHere = null; // a transition or animation is shown once, then playback stops
