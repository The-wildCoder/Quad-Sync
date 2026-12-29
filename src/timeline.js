// The editor around the preview: scenes in the preview, the tracks, the tools on the left and the movement panel on the right.
let sections = null, link = true, zoom = 1, joint = null; // sections: null = nothing cut yet; joint: scene whose transition is being chosen
let scenePick = null;
const bounds = () => clips.length ? range(clips) : [0, 0];
const scenes = () => clips.length ? Edit.play(sections, ...bounds()) : [];
const localNow = c => Math.max(c.in, Math.min(c.out, toLocal(c, Edit.toShared(scenes(), T))));
const lanes = () => { const m = new Map(); for (const c of clips) { const k = c.lane || c; m.set(k, [...(m.get(k) || []), c]); } return [...m.values()]; };

/* ---------- preview: movement, cuts and transitions ---------- */
const Scene = (() => {
  const canvas = $('#past'), g = canvas.getContext('2d'), world = $('#scene');
  let last = null, held = 0, shot = -1;
  /** Draws what the stage shows right now; also used by the web version to record. */
  function paint(g, W, H) {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    for (const c of [...clips].sort((a, b) => a.z - b.z)) {
      const v = c.v; if (c.el.style.visibility === 'hidden' || !v.videoWidth) continue;
      const t = toLocal(c, Edit.toShared(scenes(), T)), s = Edit.value(c, 'scale', t), w = c.w * W, h = c.h * H, k = (c.fit === 'cover' ? Math.max : Math.min)(w / v.videoWidth, h / v.videoHeight), dw = v.videoWidth * k, dh = v.videoHeight * k;
      g.save(); g.globalAlpha = Edit.value(c, 'opacity', t); g.translate((c.x + c.w / 2 + Edit.value(c, 'x', t)) * W, (c.y + c.h / 2 + Edit.value(c, 'y', t)) * H); g.scale(s, s);
      g.beginPath(); g.rect(-w / 2, -h / 2, w, h); g.clip(); g.filter = v.style.filter || 'none'; g.drawImage(v, -dw / 2, -dh / 2, dw, dh); g.restore();
    }
  }
  function look(type, p) { // p 0..1: how far the new scene is in. The old one is a still picture on top.
    const o = canvas.style, n = world.style; o.cssText = n.cssText = '';
    if (!type) { o.display = 'none'; return; }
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
    const s = list[k], was = last; last = s ? { k, at: s.at, b: s.b, T } : null;
    if (was && s && was.k !== k && was.k === k - 1 && Math.abs(was.T - s.at) < .5 && (s.tr || Math.abs(list[k - 1].b - s.a) > .02)) {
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
    st.transform = `translate(${Edit.value(c, 'x', t) * 100 / c.w}%,${Edit.value(c, 'y', t) * 100 / c.h}%) scale(${Edit.value(c, 'scale', t)})`; st.opacity = Edit.value(c, 'opacity', t);
  }
  return { paint, enter, show, pose };
})();

/* ---------- tracks ---------- */
const NAMES = { 'Action cam': 'Action cam', Handcam: 'Stick cam', DVR: 'DVR', Other: 'Video' };
const pxPerSecond = () => $('#tlin').clientWidth / (SponsorUI.length() || 1);
function ruler(len) {
  const el = document.createElement('div'), px = pxPerSecond(), step = [.1, .2, .5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find(s => s * px >= 64) || 600; el.id = 'ruler';
  for (let t = 0; t < len; t += step) { const m = document.createElement('span'); m.style.left = t / len * 100 + '%'; m.textContent = step < 1 ? t.toFixed(1) : `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`; el.append(m); }
  el.onpointerdown = e => { const seek = x => { playing = false; T = Math.max(0, Math.min(total(), (x - $('#tlin').getBoundingClientRect().left) / pxPerSecond())); }; seek(e.clientX); const x0 = e.clientX; drag(e, dx => seek(x0 + dx)); };
  return el;
}
/** Small pictures along the video and its loudness underneath. */
function paintBar(c, el, a, b, vol) {
  const cv = el.querySelector('canvas'), w = cv.width = Math.max(1, Math.min(6000, Math.round(el.clientWidth))), h = cv.height = 52, g = cv.getContext('2d'), film = c.audio ? 36 : 52;
  if (c.strip?.length) { const im = c.strip[0], tw = film * im.width / im.height; for (let x = 0; x < w; x += tw) { const t = a + (x + tw / 2) / w * (b - a); g.drawImage(c.strip[Math.max(0, Math.min(c.strip.length - 1, Math.floor(t / c.dur * c.strip.length)))], x, 0, tw + 1, film); } }
  if (film < 52) {
    const css = getComputedStyle(document.documentElement); g.fillStyle = css.getPropertyValue('--sound'); g.fillRect(0, film, w, 16); g.fillStyle = css.getPropertyValue('--wave'); g.globalAlpha = c.mute ? .3 : 1;
    for (let x = 0; c.wave && x < w; x++) { const v = c.wave[Math.floor((a + x / w * (b - a) - (c.shift || 0)) * 50)] || 0, y = Math.max(1, Math.min(15, v * 14 * vol / 100)); g.fillRect(x, 51 - y, 1, y); }
  }
}
function loadPictures(c) {
  if (c.wave === undefined && c.audio) { c.wave = null; ipc.invoke('wave', c.path).then(p => { c.wave = p; c.draw?.(); }).catch(() => {}); }
  if (c.strip === undefined) { c.strip = null; ipc.invoke('strip', c.path, c.dur).then(async list => { c.strip = await Promise.all(list.map(async src => { const i = new Image(); i.src = src; await i.decode(); return i; })); c.draw?.(); if (Panes.now() === 'media') Panes.refresh(); }).catch(() => {}); }
}
function timeline() {
  $('#empty').hidden = clips.length > 0; document.body.classList.toggle('blank', !clips.length);
  const box = $('#tlin'), len = SponsorUI.length(), list = scenes(), rows = [], heads = [], paints = new Map(clips.map(c => [c, []])), sc = $('#scroll');
  $('#seek').max = len; box.style.width = `${zoom * 100}%`;
  if (sections && scenePick >= sections.length) scenePick = null;
  for (const lane of lanes()) {
    const row = document.createElement('div'); row.className = 'row';
    list.forEach((s, n) => {
      const next = list[n + 1];
      for (const c of lane) pieces(c).forEach(([p, q], i) => {
        const a = Math.max(toTime(c, p), s.a), b = Math.min(toTime(c, q), s.b); if (b - a < .01) return;
        // Where two scenes overlap in a transition, each shows half of it.
        const x0 = Math.max(s.at + a - s.a, n ? s.at + s.d / 2 : 0), x1 = Math.min(s.at + b - s.a, next ? next.at + next.d / 2 : Infinity); if (x1 <= x0) return;
        const la = toLocal(c, s.a + x0 - s.at), lb = toLocal(c, s.a + x1 - s.at), bar = document.createElement('div');
        bar.className = 'bar clip'; bar.dataset.scene = s.k; bar.style.left = x0 / len * 100 + '%'; bar.style.width = (x1 - x0) / len * 100 + '%';
        bar.classList.toggle('picked', picked?.c === c && scenePick === s.k && (link || picked.i === i)); bar.classList.toggle('with', link && scenePick === s.k);
        bar.innerHTML = '<canvas></canvas><span class="name"></span>'; bar.querySelector('.name').textContent = c.name; const vol = Edit.volume(s, c); if (vol !== 100 && !c.mute && c.audio) bar.append(Object.assign(document.createElement('span'), { className: 'loud', textContent: `${vol}%` }));
        for (const t of Edit.times(c)) if (t >= la && t <= lb) { const k = document.createElement('i'); k.className = 'key'; k.style.left = (t - la) / (lb - la) * 100 + '%'; k.title = 'Keyframe'; k.onpointerdown = e => { e.stopPropagation(); playing = false; select(c); T = s.at + toTime(c, t) - s.a; }; bar.append(k); }
        bar.onpointerdown = e => grab(e, c, i, s, list, row); for (const side of [0, 1]) { const h = document.createElement('div'); h.className = 'trim ' + 'lr'[side]; h.title = 'Drag to make this piece longer or shorter.'; h.onpointerdown = e => pull(e, c, i, s, side); bar.append(h); }
        paints.get(c).push([bar, la, lb, vol]); row.append(bar);
      });
    });
    rows.push(row);
    const c = lane[0], head = document.createElement('div'), mute = document.createElement('button'); head.className = 'head'; head.textContent = NAMES[c.role] || c.role;
    mute.textContent = lane.every(o => o.mute) ? '🔇' : '🔊'; mute.title = 'Mute'; mute.disabled = !lane.some(o => o.audio); mute.onclick = () => { const on = !lane.every(o => o.mute); lane.forEach(o => o.mute = on); cards(); timeline(); }; head.append(mute); heads.push(head);
  }
  if (rows[0]) list.slice(1).forEach(s => { const b = document.createElement('button'); b.className = 'joint' + (s.tr ? ' has' : '') + (joint === s.k ? ' on' : ''); b.style.left = (s.at + s.d / 2) / len * 100 + '%'; b.title = 'Transition'; b.onpointerdown = e => e.stopPropagation(); b.onclick = () => { joint = s.k; Panes.open('transitions'); timeline(); }; rows[0].append(b); });
  const music = Music.track(len), tune = document.createElement('div'); tune.className = 'head slim'; tune.textContent = 'Music'; tune.style.height = music.box.style.height;
  const logos = SponsorUI.track(len), spacer = document.createElement('div'); spacer.className = 'head slim'; spacer.textContent = 'Text'; const top = document.createElement('div'); top.className = 'head top';
  $('#heads').replaceChildren(top, ...heads, spacer, tune);
  box.replaceChildren(ruler(len), ...rows, logos, music.box, Object.assign(document.createElement('div'), { id: 'head' }));
  $('#heads').style.transform = `translateY(${-sc.scrollTop}px)`; spacer.style.height = logos.style.height;
  for (const c of clips) { c.draw = () => paints.get(c).forEach(([el, a, b, vol]) => el.isConnected && paintBar(c, el, a, b, vol)); c.draw(); loadPictures(c); }
  music.draw(); Panes.refresh(); tools();
}
/** Click selects. With linked tracks dragging changes the order of the scenes, without it slides one video against the others. */
function grab(e, c, i, s, list, row) {
  SponsorUI.deselect(); select(c); picked = { c, i }; scenePick = s.k;
  document.querySelectorAll('#tlin .bar.clip').forEach(b => { b.classList.toggle('with', link && +b.dataset.scene === s.k); b.classList.toggle('picked', b === e.currentTarget); }); tools();
  const bars = link ? [...document.querySelectorAll(`#tlin .bar.clip[data-scene="${s.k}"]`)] : [...row.children], px = pxPerSecond(), o = c.offset, x0 = (e.clientX - $('#tlin').getBoundingClientRect().left) / px; let far = 0;
  drag(e, dx => {
    if (Math.abs(dx) < 4 && !far) return; if (link && list.length < 2) return; far = dx;
    if (!link) { if (c.sync.state !== 'manual') manual(c); c.offset = o + dx / px; }
    bars.forEach(b => { b.style.transform = `translateX(${dx}px)`; b.classList.add('drag'); });
  }, () => {
    if (!far) return;
    if (link) {
      const at = x0 + far / px, order = list.filter(x => x !== s), n = order.filter(x => at > x.at + (x.b - x.a) / 2).length, to = n < order.length ? order[n].k : sections.length - 1, goal = to > s.k && n < order.length ? to - 1 : to;
      if (goal !== s.k) { sections = Edit.move(sections, s.k, goal); scenePick = goal; joint = null; }
    } else { fit(); cards(); }
    timeline();
  });
}
function pull(e, c, i, s, side) {
  e.stopPropagation(); SponsorUI.deselect(); select(c); picked = { c, i }; scenePick = s.k; playing = false;
  const px = pxPerSecond(), all = pieces(c), from = link ? s[side ? 'b' : 'a'] : all[i][side], before = sections;
  drag(e, dx => {
    if (link) { sections = Edit.trim(before, ...bounds(), s.k, side, from + dx / px); T = Math.min(T, total()); }
    else {
      const lo = side ? all[i][0] + .1 : all[i - 1]?.[1] ?? 0, hi = side ? all[i + 1]?.[0] ?? c.dur : all[i][1] - .1, next = all.map(p => [...p]);
      next[i][side] = Math.max(lo, Math.min(hi, from + dx / px / (c.rate || 1))); even = false; setPieces(c, next);
    }
    timeline();
  }, () => { cards(); timeline(); });
}
function setPieces(c, list) { c.segs = list; c.in = list[0][0]; c.out = list.at(-1)[1]; }
function cutAtPlayhead() {
  if (busy || !clips.length) return;
  if (link) {
    const next = Edit.split(sections, ...bounds(), T); if (!next) return say('Move the playhead inside a scene to split it.');
    sections = next; scenePick = scenes()[Edit.sceneAt(scenes(), T + .001)].k; picked = sel && { c: sel, i: 0 }; joint = null; return timeline();
  }
  if (!sel) return; const t = localNow(sel), list = pieces(sel), i = list.findIndex(([a, b]) => t > a + .1 && t < b - .1);
  if (i < 0) return say('Move the playhead inside the selected video, then press M.');
  list.splice(i, 1, [list[i][0], t], [t, list[i][1]]); setPieces(sel, list); picked = { c: sel, i: i + 1 }; timeline();
}
function deletePiece() {
  if (Music.cur()) return Music.remove();
  if (busy || !clips.length) return;
  if (link) {
    const k = scenePick ?? scenes()[Edit.sceneAt(scenes(), T)]?.k, next = Edit.remove(sections, k); if (!next) return say('Split the video first, then delete a scene.');
    sections = next; scenePick = joint = null; T = Math.min(T, total()); return timeline();
  }
  const list = picked && clips.includes(picked.c) ? pieces(picked.c) : []; if (!list[picked?.i]) return;
  if (list.length < 2) return say('This is the only piece. Use Remove to take the video out.');
  list.splice(picked.i, 1); even = false; setPieces(picked.c, list); picked = null; cards(); timeline();
}
/** Cuts away everything of this scene before or after the playhead. */
function setEdge(side) {
  if (busy || !clips.length) return; const list = scenes(), s = list[Edit.sceneAt(list, T)], at = s.a + T - s.at;
  if (link) { if (at < s.a + .1 && !side || at > s.b - .1 && side) return; sections = Edit.trim(sections, ...bounds(), s.k, side, at); if (!side) T = scenes().find(x => x.k === s.k).at; return timeline(); }
  if (!sel) return; const t = toLocal(sel, at); if (t < 0 || t > sel.dur || (side ? t <= sel.in + .1 : t >= sel.out - .1)) return say('Move the playhead inside the selected video.');
  even = false; sel[side ? 'out' : 'in'] = t; cards(); timeline();
}
function setZoom(z, at = T) { const sc = $('#scroll'), px = pxPerSecond(), x = at * px - sc.scrollLeft; zoom = Math.max(1, Math.min(60, z)); $('#zoom').value = Math.log(zoom) / Math.log(60) * 100; timeline(); sc.scrollLeft = at * pxPerSecond() - x; }
function tools() {
  const k = sel && Edit.times(sel).some(t => Math.abs(t - localNow(sel)) < .02);
  $('#tKey').disabled = !sel; $('#tMix').disabled = clips.length < 2; $('#auto').disabled = clips.length < 2; $('#tKey').classList.toggle('on', !!k); $('#tLink').setAttribute('aria-pressed', link); Volume.show(); $('#tDel').disabled = !Music.cur() && (!clips.length || link && !(sections?.length > 1)); $('#tSplit').disabled = $('#tLeft').disabled = $('#tRight').disabled = !clips.length;
}
{
  $('#tSplit').onclick = cutAtPlayhead; $('#tDel').onclick = deletePiece; $('#tLeft').onclick = () => setEdge(0); $('#tRight').onclick = () => setEdge(1); $('#tKey').onclick = () => Move.toggle();
  $('#tLink').onclick = () => { link = !link; say(link ? 'Tracks are linked: cuts apply to all videos.' : 'Tracks are free: edits apply to the selected video only.'); timeline(); };
  $('#zoom').oninput = e => setZoom(60 ** (e.target.value / 100)); $('#zIn').onclick = () => setZoom(zoom * 1.6); $('#zOut').onclick = () => setZoom(zoom / 1.6);
  const sc = $('#scroll'); sc.onscroll = () => $('#heads').style.transform = `translateY(${-sc.scrollTop}px)`;
  sc.addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), (e.clientX - $('#tlin').getBoundingClientRect().left) / pxPerSecond()); } else if (!e.shiftKey && sc.scrollHeight <= sc.clientHeight) { e.preventDefault(); sc.scrollLeft += e.deltaY; } }, { passive: false });
  // The line between preview and tracks can be dragged.
  $('#split').onpointerdown = e => { const h = $('#tl').offsetHeight, y = e.clientY; e.preventDefault(); onpointermove = m => { document.body.style.setProperty('--tl', `${Math.max(150, Math.min(innerHeight * .65, h + y - m.clientY))}px`); }; onpointerup = () => { onpointermove = onpointerup = null; timeline(); }; };
  addEventListener('resize', () => { clearTimeout(Scene.later); Scene.later = setTimeout(timeline, 120); });
}

/* ---------- movement: position, size, opacity with keyframes ---------- */
const Move = (() => {
  const ROWS = [['scale', 'Size', 10, 400, 100], ['x', 'Left / right', -100, 100, 100], ['y', 'Up / down', -100, 100, 100], ['opacity', 'Opacity', 0, 100, 100]];
  const html = () => ROWS.map(([p, n, lo, hi]) => `<div class="mv"><label class="ctl">${n} <output data-mo="${p}"></output><input type="range" data-m="${p}" min="${lo}" max="${hi}" step="1"></label><button data-mk="${p}" title="Keyframe" aria-label="Keyframe"></button></div>`).join('') +
    `<div class="three"><button data-mn="-1">‹ Key</button><button data-mr>Reset</button><button data-mn="1">Key ›</button></div>`;
  const at = (c, p) => c.keys?.[p]?.some(k => Math.abs(k[0] - localNow(c)) < .02);
  function show(c, box) {
    const t = localNow(c);
    for (const [p] of ROWS) { const v = Math.round(Edit.value(c, p, t) * 100), i = box.querySelector(`[data-m="${p}"]`); if (!i) return; if (document.activeElement !== i || !held) i.value = v; box.querySelector(`[data-mo="${p}"]`).textContent = `${v}%`; const b = box.querySelector(`[data-mk="${p}"]`); b.classList.toggle('on', !!at(c, p)); b.classList.toggle('has', !!c.keys?.[p]?.length); }
  }
  /** Writes a value: into the keyframe at the playhead if this property is animated, otherwise for the whole clip. */
  function set(c, p, v) { if (c.keys?.[p]?.length) Edit.setKey(c, p, localNow(c), v); else c.tf = { ...c.tf, [p]: v }; }
  function attach(c, box) {
    box.oninput = e => { e.stopPropagation(); const p = e.target.dataset.m; if (!p) return; const had = c.keys?.[p]?.length; set(c, p, +e.target.value / 100); show(c, box); if (had) timeline(); };
    box.onchange = e => e.stopPropagation();
    box.onclick = e => {
      const d = e.target.dataset; e.stopPropagation();
      if (d.mk) { const t = localNow(c); if (at(c, d.mk)) { const left = c.keys[d.mk].filter(k => Math.abs(k[0] - t) >= .02), v = Edit.value(c, d.mk, t); c.keys = { ...c.keys, [d.mk]: left }; if (!left.length) { delete c.keys[d.mk]; c.tf = { ...c.tf, [d.mk]: v }; } } else Edit.setKey(c, d.mk, t, Edit.value(c, d.mk, t)); show(c, box); timeline(); }
      if (d.mr !== undefined) { delete c.keys; delete c.tf; show(c, box); timeline(); }
      if (d.mn) jump(c, +d.mn);
    };
    show(c, box);
  }
  function jump(c, dir) {
    const list = scenes(), now = toTime(c, localNow(c)), all = Edit.times(c).flatMap(t => list.filter(s => toTime(c, t) >= s.a - .001 && toTime(c, t) <= s.b + .001).map(s => s.at + toTime(c, t) - s.a)).sort((a, b) => a - b), n = dir > 0 ? all.find(t => t > T + .03) : all.findLast(t => t < T - .03);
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
  return { html, attach, toggle, tick, set };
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
    box.ondblclick = e => { if (e.target.dataset.v === undefined) return; set(c, 100); show(c, box); timeline(); };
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
      const parts = list.map(s => [Math.max(c.in, toLocal(c, s.a)), Math.min(c.out, toLocal(c, s.b))]), there = parts.map(([a, b]) => b - a > .2), ask = parts.filter((p, i) => there[i]); if (!ask.length) continue;
      const got = await ipc.invoke('loudness', c.path, c.ear ||= await ipc.invoke('ear', c.path), ask); let n = 0, first = null;
      list.forEach((s, i) => { if (!there[i]) return; const v = Edit.mix(use.length > 1 && (c.role === 'Handcam' || !near.includes(c)), got[n++]); if (v === null) return; first ??= v; if (split_) next[s.k].vol[c.uid] = v; else { c.vol = v; if (next) delete next[s.k].vol[c.uid]; } });
      if (first !== null) { c.mute = false; good++; told.push(`${NAMES[c.role] || c.role} ${first}%`); }
    }
    if (good < 2) say('One of the videos has no sound to combine.', true); else say(`Sounds combined: ${told.join(', ')}`);
    if (next) sections = next; cards(); timeline();
  }
  $('#tMix').onclick = () => guard(combine);
  return { html, attach, show, set, toVol, toPos, combine };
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
      return [el('div', { className: 'seg2' }, tab('Layouts', false), tab('My layouts', true)), ...(own ? [el('button', { className: 'primary', textContent: '+ New layout', onclick: () => MyLayouts.edit() }), window.layoutTiles(true)] : [window.layoutTiles()])];
    },
    text() { return [el('button', { className: 'primary', textContent: '+ Add text', onclick: () => SponsorUI.addText() }), el('div', { className: 'tilesx' }, ...SponsorUI.textStyles())]; },
    transitions() {
      const s = target(), cur = s && sections?.[s.k]?.tr;
      if (cur) trD = cur.d;
      const d = el('input', { type: 'range', min: .2, max: 2, step: .1, value: trD, oninput: e => { trD = +e.target.value; out.textContent = `${trD.toFixed(1)} s`; const t = target(); if (t && sections[t.k].tr) { sections[t.k] = { ...sections[t.k], tr: { ...sections[t.k].tr, d: trD } }; } }, onchange: () => timeline() }), out = el('output', { textContent: `${trD.toFixed(1)} s` });
      return [s ? '' : el('p', { className: 'hint', textContent: 'Split the video first. Transitions go between two scenes.' }), tiles([['none', 'None'], ...Object.entries(Edit.TRANSITIONS)], k => setTr(k === 'none' ? null : k), cur?.type || 'none'),
        el('label', { className: 'ctl' }, 'Length ', out, d), el('button', { textContent: 'Use for all cuts', disabled: !cur, onclick: () => setTr(cur.type, true) })];
    },
    animate() {
      return [el('p', { className: 'hint', textContent: sel ? sel.name : 'Select a video first.' }), tiles(Object.entries(ANIMS).map(([k, v]) => [k, v[0]]), k => {
        if (!sel) return; const l = scenes(), s = l[Edit.sceneAt(l, T)], a = Math.max(sel.in, toLocal(sel, s.a)), b = Math.min(sel.out, toLocal(sel, s.b)); if (b - a < 1.5) return say('This piece is too short.');
        ANIMS[k][1](sel, a, b); cards(); timeline(); const p = s.at + toTime(sel, /Out/.test(k) ? b - 1.2 : a) - s.a; T = Math.max(0, p); playing = true; stopHere = T + 1.6; ctx.resume();
      }), el('button', { textContent: 'Remove all keyframes', disabled: !sel?.keys, onclick: () => { delete sel.keys; delete sel.tf; cards(); timeline(); } })];
    },
    music() { return Music.pane(); },
    logos() { return [$('#lib')]; }
  };
  const store = $('#parts');
  function refresh() { if (open_ === 'logos' || pane.contains(document.activeElement) && document.activeElement.type === 'text') return; for (const id of ['add', 'toMatch', 'lib']) store.append($('#' + id)); const y = pane.scrollTop; pane.replaceChildren(...draw[open_]()); pane.scrollTop = y; }
  function open(name) {
    open_ = name; document.querySelectorAll('#rail button').forEach(b => b.setAttribute('aria-pressed', b.dataset.pane === name));
    for (const id of ['add', 'toMatch', 'lib']) store.append($('#' + id)); pane.replaceChildren(...draw[name]()); pane.dataset.pane = name;
    if (name === 'music') Music.reload();
    if (name === 'logos' && $('#lib').hidden) $('#spToggle').click(); pane.classList.remove('come'); void pane.offsetWidth; pane.classList.add('come');
  }
  document.querySelectorAll('#rail button').forEach(b => b.onclick = () => open(b.dataset.pane));
  return { open, refresh, now: () => open_, mine: () => { own = true; open('layout'); } };
})();
let stopHere = null; // a transition or animation is shown once, then playback stops
