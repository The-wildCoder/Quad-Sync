// Layout tiles that show a picture of each layout.
(() => {
  const select = $('#mode');

  function draw(mode, view, upright = tall()) {
    const wide = !upright, W = view.width = wide ? 320 : 180, H = view.height = wide ? 180 : 320, g = view.getContext('2d');
    // Loaded videos are shown with their current frame, otherwise example boxes.
    const own = MINE[mode], boxes = clips.length ? clips.map(c => ({ role: c.role, main: c.main, fit: c.fit, v: c.v, lane: c.lane, cropL: c.cropL, cropR: c.cropR, cropT: c.cropT, cropB: c.cropB, ...(own?.boxes[c.role] && { fit: own.boxes[c.role].fit, ...(own.boxes[c.role].crop && Object.fromEntries(CROP.map((k, i) => [k, own.boxes[c.role].crop[i]]))) }) }))
      : [{ role: 'Action cam', main: true, fit: 'cover' }, { role: 'Handcam', fit: 'contain' }, ...(MINE[mode] ? [{ role: 'DVR', fit: 'cover' }] : [])];
    layout(boxes, mode, !wide);
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    for (const b of [...boxes].sort((a, b) => a.z - b.z)) {
      if (b.cut || b.hide) continue; // only shown from time to time
      const x = b.x * W, y = b.y * H, w = b.w * W, h = b.h * H;
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
      if (b.behind && b.v?.videoWidth) Backdrop.onto(g, W, H, b.v, b, !wide);
      if (b.v?.videoWidth) {
        const V = b.v.videoWidth, U = b.v.videoHeight, { see, at } = Edit.view({ ...b, fit: mode === 'stack' || b.fit === 'cover' && !b.behind ? 'cover' : 'contain' }, V / U, w / h), k = Math.min(w / (V * see[0]), h / (U * see[1])), dw = V * see[0] * k, dh = U * see[1] * k;
        g.drawImage(b.v, V * at[0], U * at[1], V * see[0], U * see[1], x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
      } else {
        g.fillStyle = b.role === 'Handcam' ? '#8a2d63' : b.role === 'Action cam' ? '#14708f' : '#555';
        if (b.behind) { g.globalAlpha = .4; g.fillRect(x, y, w, h); g.globalAlpha = 1; const s = wide ? [h * 4 / 3, h] : [w, w * 9 / 16]; g.fillRect(x + (w - s[0]) / 2, y + (h - s[1]) / 2, ...s); } else g.fillRect(x, y, w, h);
        g.fillStyle = '#fff'; g.font = '12px sans-serif'; g.textAlign = 'center'; g.fillText((window.tr || String)(b.role), x + w / 2, y + h / 2 + 4);
      }
      g.restore(); g.strokeStyle = '#1cc4f7'; g.strokeRect(x + .5, y + .5, w - 1, h - 1);
    }
    for (const e of MyLayouts.logos(mode, upright) || []) { const pic = window.SponsorUI?.face(e); if (pic) g.drawImage(pic, e.x * W, e.y * H, e.w * W, e.h * H); }
    if (boxes.some(b => b.cut)) { g.fillStyle = '#fff'; g.font = '11px sans-serif'; g.textAlign = 'center'; g.fillText((window.tr || String)('+ short cuts to the other videos'), W / 2, H - 10); }
  }
  // One tile per layout with the videos in it.
  window.drawLayout = draw;
  window.layoutTiles = mine => {
    const box = document.createElement('div'); box.className = 'tilesx';
    for (const o of [...select.options].filter(o => !!MINE[o.value] === !!mine)) {
      const b = document.createElement('button'), view = document.createElement('canvas');
      b.className = 'lay'; b.setAttribute('aria-pressed', o.selected); b.append(view, o.text); draw(o.value, view, MINE[o.value]?.tall);
      b.onclick = () => { select.value = o.value; select.onchange(); }; if (!mine) { box.append(b); continue; }
      const wrap = document.createElement('div'), edit = document.createElement('button'), kill = document.createElement('button'); wrap.className = 'mine';
      Object.assign(edit, { className: 'tool edit', textContent: '✎', title: 'Edit layout', onclick: () => MyLayouts.edit(o.value) }); Object.assign(kill, { className: 'tool kill', textContent: '×', title: 'Delete layout', onblur: () => { delete kill.dataset.sure; kill.textContent = '×'; }, onclick: () => { if (!kill.dataset.sure) { kill.dataset.sure = 1; kill.textContent = 'Really delete?'; return; } MyLayouts.remove(o.value); } });
      wrap.append(b, edit, kill); box.append(wrap);
    }
    return box;
  };
  window.syncLayoutLabel = () => {};
})();
