// Layouts the user builds: every camera gets a box that is dragged and resized. Kept on this computer and inside every project that uses one.
const MyLayouts = (() => {
  const ROLES = { 'Action cam': ['Action cam', '#14708f'], Handcam: ['Stick cam', '#8a2d63'], DVR: ['DVR', '#4d5c2b'] }, select = $('#mode'), STORE = 'layouts';
  const keep = () => localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(Object.entries(MINE))));
  function option(id) { let o = [...select.options].find(o => o.value === id); if (!o) select.add(o = new Option('', id)); o.text = MINE[id].name; }
  try { Object.assign(MINE, JSON.parse(localStorage.getItem(STORE)) || {}); Object.keys(MINE).forEach(option); } catch {}
  /** A project from another computer brings its layout along. */
  function ensure(id, data) { if (id && data && !MINE[id]) { MINE[id] = data; option(id); keep(); } }
  function use(id) { select.value = id; select.onchange(); Panes.mine(); }
  function remove(id) { const now = select.value === id; delete MINE[id]; [...select.options].find(o => o.value === id)?.remove(); keep(); if (now) { select.value = 'side'; select.onchange(); } Panes.refresh(); }

  function edit(id) {
    const d = document.createElement('dialog'), old = MINE[id], start = {}; d.id = 'layEdit';
    let upright = old ? old.tall : tall(), on = 'Action cam';
    // Starts from the saved layout, or from what the preview shows now.
    if (old) for (const [r, b] of Object.entries(old.boxes)) start[r] = { ...b };
    else { const now = clips.length ? clips : [{ role: 'Action cam', main: true }, { role: 'Handcam' }]; if (!clips.length) layout(now, 'side', upright); for (const c of now) if (ROLES[c.role] && !c.hide) start[c.role] ??= { x: c.x, y: c.y, w: c.w, h: c.h, z: c.z, fit: c.fit || 'cover' }; }
    if (!Object.keys(start).length) start['Action cam'] = { x: 0, y: 0, w: 1, h: 1, z: 0, fit: 'cover' };
    d.innerHTML = `<h2></h2><div class="work"><div class="hold"><div class="page"></div></div><div class="side"><input type="text" maxlength="40" placeholder="Name of the layout" aria-label="Name of the layout"><select data-f aria-label="Video format"><option value="tall">Portrait 9:16</option><option value="wide">Landscape 16:9</option></select><hr>
      ${Object.entries(ROLES).map(([r, [n]]) => `<label><input type="checkbox" data-r="${r}">${n}</label>`).join('')}<hr><button data-a="front">Bring to front</button><button data-a="full">Fill the screen</button><label><input type="checkbox" data-a="fit">Fill frame</label><p class="hint">Drag to move, pull the corners to resize. Hold Alt to turn off snapping.</p></div></div>
      <div class="buttons"><button data-a="no">Cancel</button><button data-a="ok" class="primary">Save layout</button></div>`;
    d.querySelector('h2').textContent = old ? 'Edit layout' : 'New layout';
    const page = d.querySelector('.page'), name = d.querySelector('input[type=text]'), form = d.querySelector('[data-f]'); name.value = old?.name || ''; form.value = upright ? 'tall' : 'wide';
    const picture = r => { const v = clips.find(c => c.role === r)?.v; if (!v?.videoWidth) return ''; const c = document.createElement('canvas'); c.width = 320; c.height = Math.round(320 * v.videoHeight / v.videoWidth); try { c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); return `url(${c.toDataURL('image/jpeg', .7)})`; } catch { return ''; } }, pics = Object.fromEntries(Object.keys(ROLES).map(r => [r, picture(r)]));
    function draw() {
      page.classList.toggle('wide', !upright);
      if (!start[on]) on = Object.keys(start)[0];
      page.replaceChildren(...Object.entries(start).sort((a, b) => a[1].z - b[1].z).map(([r, b]) => {
        const e = document.createElement('div'); e.className = `lb${r === on ? ' on' : ''}`; e.textContent = ROLES[r][0]; e.append(...['nw', 'ne', 'sw', 'se'].map(k => Object.assign(document.createElement('i'), { className: k })));
        Object.assign(e.style, { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%`, backgroundColor: pics[r] ? '#000' : ROLES[r][1], backgroundImage: pics[r], backgroundSize: b.fit === 'cover' ? 'cover' : 'contain', backgroundRepeat: 'no-repeat' }); e.onpointerdown = ev => grab(ev, r); return e;
      }));
      for (const i of d.querySelectorAll('[data-r]')) i.checked = !!start[i.dataset.r];
      d.querySelector('[data-a=fit]').checked = start[on]?.fit === 'cover';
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
          Object.assign(b, { x: l, y: t, w: R - l, h: B - t });
        }
        draw();
      }, () => removeEventListener('pointermove', watch, true));
    }
    const top = () => Math.max(-1, ...Object.values(start).map(b => b.z)) + 1;
    d.onchange = e => {
      const r = e.target.dataset.r; if (e.target === form) upright = form.value === 'tall';
      if (r) { if (e.target.checked) { start[r] = { x: .55, y: .62, w: .4, h: upright ? .2 : .32, z: top(), fit: 'cover' }; on = r; } else if (Object.keys(start).length > 1) delete start[r]; }
      if (e.target.dataset.a === 'fit') start[on].fit = e.target.checked ? 'cover' : 'contain'; draw();
    };
    d.onclick = e => {
      const a = e.target.dataset.a;
      if (a === 'front') start[on].z = top(); if (a === 'full') Object.assign(start[on], { x: 0, y: 0, w: 1, h: 1 }); if (a === 'front' || a === 'full') draw();
      if (a === 'no') d.close();
      if (a === 'ok') {
        const key = id || `my:${Math.random().toString(36).slice(2, 9)}`, n = v => +v.toFixed(4); Object.keys(start).sort((p, q) => start[p].z - start[q].z).forEach((r, i) => start[r].z = i);
        MINE[key] = { name: name.value.trim() || `${window.tr?.('My layout') || 'My layout'} ${Object.keys(MINE).length + (id ? 0 : 1)}`, tall: upright, boxes: Object.fromEntries(Object.entries(start).map(([r, b]) => [r, { x: n(b.x), y: n(b.y), w: n(b.w), h: n(b.h), z: b.z, fit: b.fit }])) };
        option(key); keep(); d.close(); use(key); say('Layout saved.');
      }
    };
    d.onclose = () => Motion.leave(d); document.body.append(d); d.showModal(); draw();
  }
  return { edit, remove, ensure, use };
})();
