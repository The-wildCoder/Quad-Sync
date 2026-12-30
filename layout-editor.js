// Layouts the user builds: every camera gets a box that is dragged and resized. Kept on this computer and inside every project that uses one.
const MyLayouts = (() => {
  const ROLES = { 'Action cam': ['Action cam', '#14708f'], Handcam: ['Stick cam', '#8a2d63'], DVR: ['DVR', '#4d5c2b'] }, select = $('#mode'), STORE = 'layouts';
  const keep = () => localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(Object.entries(MINE))));
  function option(id) { let o = [...select.options].find(o => o.value === id); if (!o) select.add(o = new Option('', id)); o.text = MINE[id].name; }
  try { Object.assign(MINE, JSON.parse(localStorage.getItem(STORE)) || {}); Object.keys(MINE).forEach(option); } catch {}
  /** A project from another computer brings its layout along. */
  function ensure(id, data) { if (id && data && !MINE[id]) { MINE[id] = data; option(id); keep(); } }
  // The standard layouts remember logos, images and texts as well, for each video format on its own. Own layouts carry theirs in `extras`.
  let KEPT = {}; try { KEPT = JSON.parse(localStorage.getItem('layoutLogos')) || {}; } catch {}
  const slot = (mode, upright) => `${mode}:${upright || mode === 'stack' ? 'tall' : 'wide'}`;
  /** The logos, images and texts saved with a layout, or undefined. */
  const logos = (mode = select.value, upright = tall()) => MINE[mode] ? MINE[mode].extras : KEPT[slot(mode, upright)];
  /** Saves what lies on the video now with the layout that is chosen. */
  function saveLogos() {
    const mode = select.value, list = SponsorUI.parts(), extras = list.map(p => p.part);
    if (MINE[mode]) { if (extras.length) MINE[mode].extras = extras; else delete MINE[mode].extras; keep(); }
    else { if (extras.length) KEPT[slot(mode, tall())] = extras; else delete KEPT[slot(mode, tall())]; localStorage.setItem('layoutLogos', JSON.stringify(KEPT)); }
    for (const { it } of list) it.layout = true; // they change with the layout from now on
    Panes.refresh(); say(extras.length ? 'Saved with the layout. It brings them along whenever you choose it.' : 'The layout has no logos and texts anymore.');
  }
  /** The first videos of a project: the chosen layout brings its logos along. */
  const first = () => { if (!SponsorUI.items.length) SponsorUI.dress(logos()); };
  function use(id) { select.value = id; select.onchange(); Panes.mine(); }
  function remove(id) { const now = select.value === id; delete MINE[id]; [...select.options].find(o => o.value === id)?.remove(); keep(); if (now) { select.value = 'side'; select.onchange(); } Panes.refresh(); }

  function edit(id) {
    const d = document.createElement('dialog'), old = MINE[id], start = {}; d.id = 'layEdit';
    let upright = old ? old.tall : tall(), on = 'Action cam';
    // Starts from the saved layout, or from what the preview shows now.
    if (old) for (const [r, b] of Object.entries(old.boxes)) start[r] = { ...b };
    else { const now = clips.length ? clips : [{ role: 'Action cam', main: true }, { role: 'Handcam' }]; if (!clips.length) layout(now, 'side', upright); for (const c of now) if (ROLES[c.role] && !c.hide) start[c.role] ??= { x: c.x, y: c.y, w: c.w, h: c.h, z: c.z, fit: c.fit || 'cover', ...(CROP.some(k => c[k]) && { crop: CROP.map(k => c[k]) }) }; }
    if (!Object.keys(start).length) start['Action cam'] = { x: 0, y: 0, w: 1, h: 1, z: 0, fit: 'cover' };
    // Logos, images and texts of the layout. They always lie on top of the videos, as in the finished video.
    const EXTRA = { logo: 'Logo', image: 'Image', text: 'Text' }, pageShape = () => upright ? 9 / 16 : 16 / 9, ratioOf = b => { const p = SponsorUI.face(b); return p ? (p.naturalWidth || p.width) / (p.naturalHeight || p.height) : 1; };
    let count = 0; const shown = {};
    if (!old) for (const { it, part } of clips.length ? SponsorUI.parts() : []) { shown[`+${++count}`] = it; start[`+${count}`] = { ...part, z: 1000 + count }; }
    for (const e of old?.extras || []) start[`+${++count}`] = { ...e, ...(e.text && { text: { ...e.text } }), z: 1000 + count };
    d.innerHTML = `<h2></h2><div class="work"><div class="hold"><div class="page"></div></div><div class="side"><input type="text" maxlength="40" placeholder="Name of the layout" aria-label="Name of the layout"><select data-f aria-label="Video format"><option value="tall">Portrait 9:16</option><option value="wide">Landscape 16:9</option></select><hr>
      ${Object.entries(ROLES).map(([r, [n]]) => `<label><input type="checkbox" data-r="${r}">${n}</label>`).join('')}<hr><div class="also">${Object.entries(EXTRA).map(([k, n]) => `<button data-x="${k}">+ ${n}</button>`).join('')}</div><div class="about"></div><hr><div class="nums"></div><hr><button data-a="front">Bring to front</button><button data-a="full">Fill the screen</button><label><input type="checkbox" data-a="fit">Fill frame</label><p class="hint">Drag to move, pull the corners to resize. Hold Alt to turn off snapping.</p></div></div>
      <div class="buttons"><button data-a="no">Cancel</button><button data-a="ok" class="primary">Save layout</button></div>`;
    d.querySelector('h2').textContent = old ? 'Edit layout' : 'New layout';
    const page = d.querySelector('.page'), name = d.querySelector('input[type=text]'), form = d.querySelector('[data-f]'); name.value = old?.name || ''; form.value = upright ? 'tall' : 'wide';
    const picture = r => { const v = clips.find(c => c.role === r)?.v; if (!v?.videoWidth) return null; const c = document.createElement('canvas'); c.width = Math.min(960, v.videoWidth); c.height = Math.round(c.width * v.videoHeight / v.videoWidth); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); return c; }, pics = Object.fromEntries(Object.keys(ROLES).map(r => [r, picture(r)]));
    // The picture in the frame, in the words of Edit.view. Without a video the usual shape of the camera counts.
    const shape = r => [pics[r] ? pics[r].width / pics[r].height : r === 'DVR' ? 4 / 3 : 16 / 9, start[r].w / start[r].h * pageShape()], flat = b => ({ fit: b.fit, ...Object.fromEntries(CROP.map((k, i) => [k, b.crop?.[i] || 0])) });
    const keepCrop = (b, c) => { b.fit = c.fit; if (CROP.some(k => c[k])) b.crop = CROP.map(k => c[k]); else delete b.crop; };
    function draw() {
      page.classList.toggle('wide', !upright);
      if (!start[on]) on = Object.keys(start)[0];
      about(); page.replaceChildren(...Object.entries(start).sort((a, b) => a[1].z - b[1].z).map(([r, b]) => {
        const e = document.createElement('div'), extra = !ROLES[r]; e.className = `lb${r === on ? ' on' : ''}${extra ? ' extra' : ''}`;
        if (extra) {
          const pic = SponsorUI.face(b), c = document.createElement('canvas'); if (pic) { const w = pic.naturalWidth || pic.width, h = pic.naturalHeight || pic.height, k = Math.min(1, 480 / Math.max(w, h)); c.width = Math.max(1, w * k); c.height = Math.max(1, h * k); c.getContext('2d').drawImage(pic, 0, 0, c.width, c.height); } else e.textContent = EXTRA[b.kind];
          e.append(...['nw', 'ne', 'sw', 'se'].map(k => Object.assign(document.createElement('i'), { className: k })));
          Object.assign(e.style, { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%`, backgroundImage: pic ? `url(${c.toDataURL()})` : '' }); e.onpointerdown = ev => grab(ev, r); return e;
        }
        e.textContent = ROLES[r][0]; e.append(...['nw', 'ne', 'sw', 'se'].map(k => Object.assign(document.createElement('i'), { className: k })));
        Object.assign(e.style, { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%`, backgroundColor: pics[r] ? '#000' : ROLES[r][1] }); if (pics[r]) e.prepend(shot(r, b)); e.onpointerdown = ev => grab(ev, r); return e;
      }));
      for (const i of d.querySelectorAll('[data-r]')) i.checked = !!start[i.dataset.r];
      numbers(); const fit = d.querySelector('[data-a=fit]'); fit.checked = start[on]?.fit === 'cover'; fit.disabled = !ROLES[on];
    }
    function shot(r, b) {
      const c = document.createElement('canvas'), pic = pics[r], W = c.width = Math.max(2, Math.round(page.clientWidth * b.w)), H = c.height = Math.max(2, Math.round(page.clientHeight * b.h)), { see, at } = Edit.view(flat(b), ...shape(r));
      const sw = pic.width * see[0], sh = pic.height * see[1], k = Math.min(W / sw, H / sh); c.getContext('2d').drawImage(pic, pic.width * at[0], pic.height * at[1], sw, sh, (W - sw * k) / 2, (H - sh * k) / 2, sw * k, sh * k); return c;
    }
    /** Sliders with number fields for the chosen part, in percent: its place on the page and, for a video, the picture in its frame. */
    const part = i => ({ get: () => start[on].crop?.[i] || 0, set: v => { const c = flat(start[on]); c[CROP[i]] = Math.min(v, 90 - c[CROP[i ^ 1]]); keepCrop(start[on], c); } });
    const seen = (k, f = 100) => ({ get: () => Edit.view(flat(start[on]), ...shape(on))[k] * f, set: v => { const c = flat(start[on]); keepCrop(start[on], { ...c, ...Edit.frame(c, ...shape(on), { [k]: v / f }) }); } });
    const side = (k, size, least) => ({ get: () => start[on][k] * 100, set: v => { const b = start[on]; v /= 100; b[k] = size ? Math.max(0, Math.min(1 - b[size], v)) : Math.max(least, Math.min(1 - b[k === 'w' ? 'x' : 'y'], v)); } });
    const FIELDS = {
      video: [['From the left', 0, 100, side('x', 'w')], ['From the top', 0, 100, side('y', 'h')], ['Width', 8, 100, side('w', null, .08)], ['Height', 5, 100, side('h', null, .05)], null,
        ['Zoom in the frame', 100, 600, seen('zoom')], ['Picture left / right', -100, 100, seen('x')], ['Picture up / down', -100, 100, seen('y')], null,
        ['Left edge', 0, 90, part(0)], ['Right edge', 0, 90, part(1)], ['Top edge', 0, 90, part(2)], ['Bottom edge', 0, 90, part(3)]],
      extra: [['From the left', 0, 100, side('x', 'w')], ['From the top', 0, 100, side('y', 'h')], ['Size', 4, 100, { get: () => start[on].w * 100, set: v => { const b = start[on], q = b.h / b.w; b.w = Math.max(.04, Math.min(v / 100, 1 - b.x, (1 - b.y) / q)); b.h = b.w * q; } }]]
    };
    function numbers() {
      const box = d.querySelector('.nums'), kind = ROLES[on] ? 'video' : 'extra', el = (t, o = {}, ...k) => { const e = Object.assign(document.createElement(t), o); e.append(...k); return e; };
      if (box.dataset.kind !== kind) {
        box.dataset.kind = kind; box.replaceChildren(...FIELDS[kind].map(f => {
          if (!f) return el('hr'); const [name, min, max, { set }] = f, go = e => { if (e.target.value !== '' && !Number.isNaN(e.target.valueAsNumber)) { set(e.target.valueAsNumber); draw(); } };
          return Object.assign(el('div', { className: 'num' }, el('span', { textContent: name }), el('input', { type: 'range', min, max, step: .1, ariaLabel: name, oninput: go }), el('input', { type: 'number', min, max, step: .1, ariaLabel: name, oninput: go, onchange: () => { document.activeElement.blur(); numbers(); } })), { field: f });
        }));
      }
      for (const row of box.querySelectorAll('.num')) {
        const [name, , , { get }] = row.field, v = +get().toFixed(1) || 0, still = /^Picture/.test(name) && Edit.view(flat(start[on]), ...shape(on)).see[name.includes('up') ? 1 : 0] > .9995;
        for (const i of row.querySelectorAll('input')) { i.disabled = still; if (document.activeElement !== i || i.type === 'range') i.value = v; }
      }
    }
    /** What can be set for the chosen logo, image or text. */
    function about() {
      const box = d.querySelector('.about'), b = start[on]; if (box.dataset.on === on && box.contains(document.activeElement)) return;
      box.dataset.on = on; box.replaceChildren(); if (!b || ROLES[on]) return;
      const el = (t, o = {}, ...k) => { const e = Object.assign(document.createElement(t), o); e.append(...k); return e; };
      if (b.kind === 'text') {
        // The letters keep their size when the words change; the box grows with them.
        const change = fn => { const was = SponsorUI.face(b); fn(); const now = SponsorUI.face(b), mid = [b.x + b.w / 2, b.y + b.h / 2]; b.w *= now.width / was.width; b.h *= now.height / was.height; const k = Math.min(1, 1 / b.w, 1 / b.h); b.w *= k; b.h *= k; b.x = Math.max(0, Math.min(1 - b.w, mid[0] - b.w / 2)); b.y = Math.max(0, Math.min(1 - b.h, mid[1] - b.h / 2)); draw(); };
        const tick = (name, key, on_, off) => el('label', {}, el('input', { type: 'checkbox', checked: !!b.text[key], onchange: e => change(() => b.text[key] = e.target.checked ? on_ : off) }), name);
        box.append(el('textarea', { rows: 2, value: b.text.value, ariaLabel: 'Text', oninput: e => change(() => b.text.value = e.target.value) }),
          el('div', { className: 'row2' }, el('select', { ariaLabel: 'Font', onchange: e => change(() => b.text.font = e.target.value) }, ...SponsorUI.FONTS.map(f => new Option(f, f, false, f === b.text.font))), el('input', { type: 'color', value: b.text.color, ariaLabel: 'Color', oninput: e => change(() => b.text.color = e.target.value) })),
          tick('Bold', 'bold', true, false), tick('Outline', 'stroke', 12, 0), tick('Background', 'box', true, false));
      }
      box.append(el('button', { textContent: 'Remove', onclick: () => { delete start[on]; draw(); } }));
    }
    function put(kind, part) {
      const b = { kind, ...part }, k = `+${++count}`, r = ratioOf(b); b.w = kind === 'image' ? .6 : kind === 'text' ? .5 : .28; b.h = b.w * pageShape() / r;
      const most = kind === 'image' ? .5 : .2; if (b.h > most) { b.w *= most / b.h; b.h = most; }
      Object.assign(b, { x: (1 - b.w) / 2, y: kind === 'logo' ? .04 : (1 - b.h) / 2, z: 1000 + count }); start[k] = b; on = k; draw();
    }
    function offer(kind, button) {
      if (kind === 'text') return put('text', { name: 'Text', text: { ...SponsorUI.PLAIN, value: window.tr?.(SponsorUI.PLAIN.value) || SponsorUI.PLAIN.value } });
      const take = id => { const e = SponsorUI.shelfOf(kind).find(x => x.id === id); if (e) put(kind, { logo: e.id, name: e.name }); };
      popMenu(Object.assign(button, { home: d }), [...SponsorUI.shelfOf(kind).slice(0, 14).map(e => [e.name, () => take(e.id)]), ...(SponsorUI.shelfOf(kind).length ? [null] : []), [kind === 'image' ? 'Add images…' : 'Add logos…', async () => { for (const id of await SponsorUI.chooseFor(kind)) take(id); }]]);
    }
    function grab(e, r) {
      const b = start[r], s = { ...b }, k = e.target.tagName === 'I' ? e.target.className : '', box = page.getBoundingClientRect(), alt = m => m?.altKey; on = r; draw(); let last = e;
      const watch = m => last = m; addEventListener('pointermove', watch, true);
      const xs = [0, .5, 1], ys = [0, .5, 1]; for (const [o, q] of Object.entries(start)) if (o !== r) { xs.push(q.x, q.x + q.w); ys.push(q.y, q.y + q.h); }
      const stick = (v, list, size) => { if (alt(last)) return v; const m = list.find(x => Math.abs(x - v) * size < 8); return m ?? v; };
      drag(e, (px, py) => {
        const dx = px / box.width, dy = py / box.height;
        if (!k) { // the edge or the middle that is closest to a line snaps
          const fit = (at, len, list, size) => { for (const o of [0, len, len / 2]) { const t = stick(at + o, list, size); if (t !== at + o) return t - o; } return at; };
          b.x = Math.max(0, Math.min(1 - s.w, fit(s.x + dx, s.w, xs, box.width))); b.y = Math.max(0, Math.min(1 - s.h, fit(s.y + dy, s.h, ys, box.height)));
        } else {
          let l = s.x, t = s.y, R = s.x + s.w, B = s.y + s.h; const c = v => Math.max(0, Math.min(1, v));
          if (k[1] === 'w') l = Math.min(R - .08, c(stick(l + dx, xs, box.width))); else R = Math.max(l + .08, c(stick(R + dx, xs, box.width)));
          if (k[0] === 'n') t = Math.min(B - .05, c(stick(t + dy, ys, box.height))); else B = Math.max(t + .05, c(stick(B + dy, ys, box.height)));
          if (!ROLES[r]) { // keeps its shape; the corner across stays where it is
            const q = pageShape() / ratioOf(b), w = Math.min(Math.max(R - l, .04), (k[0] === 'n' ? B : 1 - t) / q, k[1] === 'w' ? R : 1 - l), h = w * q;
            if (k[1] === 'w') l = R - w; else R = l + w; if (k[0] === 'n') t = B - h; else B = t + h;
          }
          Object.assign(b, { x: l, y: t, w: R - l, h: B - t });
        }
        draw();
      }, () => removeEventListener('pointermove', watch, true));
    }
    const videos = () => Object.keys(start).filter(k => ROLES[k]), top = () => ROLES[on] ? Math.max(-1, ...videos().map(k => start[k].z)) + 1 : 1000 + ++count;
    d.onchange = e => {
      const r = e.target.dataset.r; if (e.target === form) { upright = form.value === 'tall'; for (const b of Object.values(start)) if (b.kind) { b.h = b.w * pageShape() / ratioOf(b); const k = Math.min(1, 1 / b.h); b.w *= k; b.h *= k; b.x = Math.min(b.x, 1 - b.w); b.y = Math.min(b.y, 1 - b.h); } }
      if (r) { if (e.target.checked) { on = r; start[r] = { x: .55, y: .62, w: .4, h: upright ? .2 : .32, z: Math.max(-1, ...videos().map(k => start[k].z)) + 1, fit: 'cover' }; } else if (videos().length > 1) delete start[r]; }
      if (e.target.closest('.about,.nums')) return;
      if (e.target.dataset.a === 'fit') { start[on].fit = e.target.checked ? 'cover' : 'contain'; if (!e.target.checked) delete start[on].crop; } draw();
    };
    d.onclick = e => {
      const a = e.target.dataset.a; if (e.target.dataset.x) return offer(e.target.dataset.x, e.target);
      if (a === 'front') start[on].z = top();
      if (a === 'full') { const b = start[on]; if (ROLES[on]) Object.assign(b, { x: 0, y: 0, w: 1, h: 1 }); else { const q = pageShape() / ratioOf(b), w = Math.min(1, 1 / q); Object.assign(b, { w, h: w * q, x: (1 - w) / 2, y: (1 - w * q) / 2 }); } } if (a === 'front' || a === 'full') draw();
      if (a === 'no') d.close();
      if (a === 'ok') {
        const key = id || `my:${Math.random().toString(36).slice(2, 9)}`, n = v => +v.toFixed(4); videos().sort((p, q) => start[p].z - start[q].z).forEach((r, i) => start[r].z = i);
        const extras = Object.values(start).filter(b => b.kind).sort((p, q) => p.z - q.z).map(({ kind, logo, name, text, look, x, y, w, h }) => ({ kind, logo, name, ...(text && { text }), ...(look && { look }), x: n(x), y: n(y), w: n(w), h: n(h) }));
        MINE[key] = { name: name.value.trim() || `${window.tr?.('My layout') || 'My layout'} ${Object.keys(MINE).length + (id ? 0 : 1)}`, tall: upright, ...(extras.length && { extras }), boxes: Object.fromEntries(videos().map(r => [r, start[r]]).map(([r, b]) => [r, { x: n(b.x), y: n(b.y), w: n(b.w), h: n(b.h), z: b.z, fit: b.fit, ...(b.crop && { crop: b.crop }) }])) };
        for (const [k, it] of Object.entries(shown)) if (start[k]) it.layout = true; // the layout brings them now, so they must not lie there twice
        option(key); keep(); d.close(); use(key); say('Layout saved.');
      }
    };
    d.onclose = () => Motion.leave(d); document.body.append(d); d.showModal(); draw();
  }
  return { edit, remove, ensure, use, logos, saveLogos, first };
})();
