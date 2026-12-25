// Layout menu that shows a picture of each layout while hovering it.
(() => {
  const select = $('#mode'), button = document.createElement('button'), menu = document.createElement('div');
  const list = document.createElement('div'), view = document.createElement('canvas');
  menu.id = 'layoutMenu'; menu.hidden = true; menu.append(list, view);
  select.hidden = true; select.before(button); document.body.append(menu);
  const label = () => button.textContent = `${select.selectedOptions[0]?.text} ▼`;

  function draw(mode) {
    const wide = !tall(), W = view.width = wide ? 320 : 180, H = view.height = wide ? 180 : 320, g = view.getContext('2d');
    // Loaded videos are shown with their current frame, otherwise example boxes.
    const boxes = clips.length ? clips.map(c => ({ role: c.role, main: c.main, fit: c.fit, v: c.v }))
      : [{ role: 'Action cam', main: true, fit: 'cover' }, { role: 'Handcam', fit: 'contain' }];
    layout(boxes, mode, !wide);
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    for (const b of [...boxes].sort((a, b) => a.z - b.z)) {
      if (b.cut) continue; // only shown from time to time
      const x = b.x * W, y = b.y * H, w = b.w * W, h = b.h * H;
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
      if (b.v?.videoWidth) {
        const k = (mode === 'stack' || b.fit === 'cover' ? Math.max : Math.min)(w / b.v.videoWidth, h / b.v.videoHeight);
        const dw = b.v.videoWidth * k, dh = b.v.videoHeight * k;
        g.drawImage(b.v, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
      } else {
        g.fillStyle = b.role === 'Handcam' ? '#8a2d63' : b.role === 'Action cam' ? '#14708f' : '#555';
        g.fillRect(x, y, w, h);
        g.fillStyle = '#fff'; g.font = '12px sans-serif'; g.textAlign = 'center'; g.fillText(b.role, x + w / 2, y + h / 2 + 4);
      }
      g.restore(); g.strokeStyle = '#1cc4f7'; g.strokeRect(x + .5, y + .5, w - 1, h - 1);
    }
    if (boxes.some(b => b.cut)) { g.fillStyle = '#fff'; g.font = '11px sans-serif'; g.textAlign = 'center'; g.fillText('+ short cutaways to other videos', W / 2, H - 10); }
  }
  button.onclick = () => {
    if (!menu.hidden) return menu.hidden = true;
    list.replaceChildren(...[...select.options].map(o => {
      const item = document.createElement('button');
      item.textContent = o.text; item.setAttribute('aria-pressed', o.selected);
      item.onmouseenter = item.onfocus = () => draw(o.value);
      item.onclick = () => { menu.hidden = true; select.value = o.value; select.onchange(); label(); };
      return item;
    }));
    const r = button.getBoundingClientRect();
    menu.style.left = r.left + 'px'; menu.style.top = r.bottom + 4 + 'px';
    menu.hidden = false; draw(select.value);
  };
  addEventListener('pointerdown', e => { if (!menu.contains(e.target) && e.target !== button) menu.hidden = true; });
  addEventListener('keydown', e => { if (e.key === 'Escape') menu.hidden = true; });
  window.syncLayoutLabel = label;
  label();
})();
