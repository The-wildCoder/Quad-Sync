// Right click: the same menu everywhere, for what lies under the pointer. What is not possible right now is grey.
(() => {
  const mod = (v, n) => ((v % n) + n) % n;
  function openGroup(id) {
    if (!sel) return; const c = sel; SponsorUI.deselect(); groups[id] = true; cards(); select(c);
    document.querySelectorAll('.card')[clips.indexOf(c)]?.querySelector(`[data-g="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  const done = () => { cards(); timeline(); };
  const duplicate = s => { sections = Edit.duplicate(sections, ...bounds(), s.k); scenePick = s.k + 1; joint = null; timeline(); };
  const shift = (s, d) => { sections = Edit.move(sections, s.k, s.k + d); scenePick = s.k + d; joint = null; timeline(); };

  function items() {
    const any = clips.length > 0 && !busy, list = any ? scenes() : [], s = list.find(x => x.k === scenePick) || list[Edit.sceneAt(list, T)], here = list[Edit.sceneAt(list, T)], c = any && clips.includes(sel) ? sel : null;
    const it = SponsorUI.item(), song = Music.song(), logo = !!it, tune = !!song, clip = !!s && !logo && !tune, u = here ? T - here.at : 0, inside = !!here && !here.gap && u > .1 && u < here.len - .1, scene = clip && link && !s.gap, more = list.filter(x => !x.gap).length > 1, heard = !!c?.audio;
    const on = (yes, state) => yes && (state ? 'on' : true), near = Marker.here(), cut = list.length > 1 ? (list.find((x, i) => i && x.k === joint) || list.slice(1).reduce((a, b) => Math.abs(b.at - T) < Math.abs(a.at - T) ? b : a)) : null, t = c && !here?.gap ? localNow(c) : 0, place = !!c && !!here && !here.gap;
    const speed = (v0, v1 = v0) => () => Pace.set(v0, v1, s.rev), is = v => clip && scene && s.v0 === v && s.v1 === v, volume = v => () => { Volume.set(c, v); done(); }, turn = d => () => { Move.set(c, 'rot', mod(Edit.value(c, 'rot', t) + d + 180, 360) - 180); done(); };
    const set = (k, v) => () => { c[k] = v; done(); }, sound = k => Edit.volume(s, c) === k;
    const kill = other => logo ? SponsorUI.remove(it.id) : deletePiece(other);
    return [
      [playing ? 'Pause' : 'Play', () => $('#play').click(), 'Space', any], ['Undo', undo, 'Ctrl+Z', !busy && history.length > 1], ['Redo', redo, 'Ctrl+Y', !busy && future.length > 0], null,
      ['Split here', cutAtPlayhead, 'M', link ? inside : place], ['Cut away everything before', () => setEdge(0), 'I', link ? inside : place], ['Cut away everything after', () => setEdge(1), 'O', link ? inside : place],
      ['Delete and close the gap', () => kill(!magnet), magnet ? 'Del' : 'Shift+Del', scene && more], ['Delete and leave a gap', () => kill(magnet), magnet ? 'Shift+Del' : 'Del', scene && more && s !== list.at(-1)],
      ['Delete', () => kill(), 'Del', logo || tune || clip && !link && picked?.c === c && pieces(c).length > 1], ['Close this gap', () => deletePiece(), 'Del', clip && link && s.gap],
      ['Duplicate', () => logo ? SponsorUI.duplicate() : duplicate(s), logo ? 'Ctrl+D' : '', logo || scene], ['Move earlier', () => shift(s, -1), '', scene && list.length > 1 && s.k > 0], ['Move later', () => shift(s, 1), '', scene && list.length > 1 && s.k < sections.length - 1], null,
      ['Speed', [...[.1, .25, .5, 1, 2, 4, 8].map(v => [`${v * 100}%`, speed(v), '', on(scene, is(v))]), null, ['Get faster', speed(.5, 2), '', on(scene, clip && s.v0 < s.v1)], ['Get slower', speed(2, .5), '', on(scene, clip && s.v0 > s.v1)], ['Play backwards', () => Pace.set(s.v0, s.v1, !s.rev), '', on(scene, s?.rev)], null, ['More…', () => openGroup('pace'), '', scene]]],
      ['Transition', Object.entries({ none: 'None', ...Edit.TRANSITIONS }).map(([k, n]) => [n, () => { joint = cut.k; Panes.setTr(k === 'none' ? null : k); }, '', on(!!cut, (cut?.tr || 'none') === k)])],
      ['Picture', [['Turn right', turn(90), '', place], ['Turn left', turn(-90), '', place], ['Upside down', turn(180), '', place], ['Fill frame', () => { c.fit = c.fit === 'cover' ? 'contain' : 'cover'; place_(); done(); }, '', on(!!c, c?.fit === 'cover')], ['Reset position and size', () => { delete c.keys; delete c.tf; done(); }, '', !!c && (Edit.changed(c))], null,
        ['Set or remove a keyframe', () => Move.toggle(), 'N', place], ['Previous keyframe', () => Move.jump(c, -1), '', !!c && Edit.times(c).length > 0], ['Next keyframe', () => Move.jump(c, 1), '', !!c && Edit.times(c).length > 0], ['Animations…', () => Panes.open('animate'), '', !!c], null,
        ['Position, size, opacity…', () => openGroup('move'), '', !!c], ['Crop, blur, sharpen…', () => openGroup('crop'), '', !!c], ['Colors…', () => openGroup('color'), '', !!c], ['Clean up video', () => Panes.open('cleanup'), '', !!c && c.role !== 'Handcam']]],
      ...([['Automatic colors', CleanUI.LOOKS.map((text, i) => [text, () => CleanUI.colorize(c, i), '', on(!!c?.clean || !!c?.graded && !i, !!c && CleanUI.lookOf(c) === i)])], ['Compare automatic colors…', () => CleanUI.choose(c), '', !!c?.clean]]),
      ['Sound', [['Mute', () => { const o = song || c; o.mute = !o.mute; o.autoMute = false; done(); }, '', on(tune || heard, (song || c)?.mute)], ['Solo', () => { const o = song || c; o.solo = !o.solo; done(); }, '', on(tune || heard, (song || c)?.solo)], null,
        ...[0, 50, 100, 200, 400].map(v => [`${v}%`, tune ? () => { song.vol = v; Music.select(song.id); } : volume(v), '', on(tune || heard && clip, tune ? song.vol === v : heard && clip && sound(v))]), null,
        ['Volume point here', () => { Edit.setPoint(c, t, Edit.envelope(c, t)); timeline(); }, '', heard && place && !tune], ['Remove volume point', () => { c.env = c.env.filter(p => Math.abs(p[0] - t) > .06); timeline(); }, '', heard && !tune && !!c.env?.some(p => Math.abs(p[0] - t) <= .06)], ['Remove all volume points', () => { delete c.env; timeline(); }, '', heard && !tune && !!c.env?.length], null,
        ['Fade in', () => { const o = song || c; o.fi = o.fi ? 0 : 1; done(); tune && Music.select(song.id); }, '', on(tune || heard, (song || c)?.fi)], ['Fade out', () => { const o = song || c; o.fo = o.fo ? 0 : 1; done(); tune && Music.select(song.id); }, '', on(tune || heard, (song || c)?.fo)], null,
        ['Left', set('pan', -100), '', on(heard && !tune, c?.pan === -100)], ['Center', set('pan', 0), '', on(heard && !tune, c?.pan === 0)], ['Right', set('pan', 100), '', on(heard && !tune, c?.pan === 100)], ['Even out loudness (compressor)', () => { c.comp = !c.comp; done(); }, '', on(heard && !tune, c?.comp)], ['Reduce noise (in the export)', () => { c.den = !c.den; done(); }, '', on(heard && !tune, c?.den)], ['Bass, mids, treble…', () => openGroup('tone'), '', heard], ['Combine sounds', () => $('#tMix').click(), '', any && clips.length > 1]]],
      ['Text, logo and image', [['Add text', () => SponsorUI.addText(), '', !busy && clips.length > 0], ['Add logo…', () => Panes.open('logos'), '', !busy && clips.length > 0], ['Add image…', () => Panes.open('images'), '', !busy && clips.length > 0], ['Edit text', () => SponsorUI.write(), '', !!it?.text], ['Visible', () => { it.visible = !it.visible; SponsorUI.select(it.id); timeline(); }, '', on(logo, it?.visible)], ['For the whole video', () => { it.continuous = !it.continuous; SponsorUI.select(it.id); timeline(); }, '', on(logo, it?.continuous)]]],
      ['Music', [['Add music…', () => Panes.open('music'), '', !busy], ['From start to end of the video', () => Music.whole(), '', tune], ['Remove from video', () => Music.remove(), 'Del', tune]]],
      ['Marker', [['Set a marker', Marker.add, 'Shift+M', any && !near], ['Edit note…', () => Marker.edit(near), 'Shift+M', !!near], ['Delete marker', () => Marker.remove(near), '', !!near], ['Previous marker', () => Marker.jump(-1), 'Ctrl+←', markers.some(m => m.t < T - .03)], ['Next marker', () => Marker.jump(1), 'Ctrl+→', markers.some(m => m.t > T + .03)], ['Delete all markers', () => { markers = []; timeline(); }, '', markers.length > 0]]], null,
      ['Main video', () => { clips.forEach(o => o.main = o === c); arrange(); }, '', on(!!c && clips.length > 1, c?.main)], ['Sync videos', () => $('#auto').click(), '', any && clips.length > 1], ['Remove video', () => document.querySelectorAll('.card')[clips.indexOf(c)].querySelector('[data-f="0"]').click(), '', !!c && !logo && !tune], ['Add videos…', () => $('#add').click(), 'Ctrl+I', !busy], null,
      ['View', [['Full screen', large, 'F', any], ['Landscape 16:9', () => $('[data-shape=wide]').click(), '', on(!busy, !tall())], ['Portrait 9:16', () => $('[data-shape=tall]').click(), '', on(!busy, tall())], null, ['Zoom in', () => setZoom(zoom * 1.6), '', any && zoom < 60], ['Zoom out', () => setZoom(zoom / 1.6), '', any && zoom > 1], ['Show the whole timeline', () => setZoom(1), '', any && zoom > 1], null,
        ['Select and move', () => useTool('select'), 'V', on(true, tool === 'select')], ['Razor', () => useTool('razor'), 'B', on(true, tool === 'razor')], ['Slip', () => useTool('slip'), 'Y', on(link, tool === 'slip')], ['Slide a piece', () => useTool('slide'), 'U', on(link, tool === 'slide')], null,
        ['Magnetic timeline', toggleMagnet, '', on(true, magnet)], ['Snapping', toggleSnap, '', on(true, snapOn)], ['Linked tracks', toggleLink, '', on(true, link)]]],
      ['Export…', openExport, 'Ctrl+E', any]
    ];
  }
  const place_ = () => place();
  function words(e) { // text fields: the usual four
    const f = e.target, some = f.selectionStart !== f.selectionEnd || f.type === 'number', run = k => () => { f.focus(); document.execCommand(k); };
    return [['Cut out', run('cut'), 'Ctrl+X', some], ['Copy', run('copy'), 'Ctrl+C', some], ['Paste', run('paste'), 'Ctrl+V'], ['Select all', () => f.select(), 'Ctrl+A', !!f.value]];
  }
  const start = () => [['New project', () => $('#startNew').click()], ['Match clips', () => $('#startMatch').click()], ...(window.webVersion ? [] : [['Clean a DVR folder', () => $('#startFolder').click()]]), ['Open file', () => $('#startOpen').click()], null, ['Back to video', () => $('#back').click(), '', !$('#back').hidden], ['Settings', () => $('#startSettings').click()]];

  addEventListener('contextmenu', e => {
    e.preventDefault(); if (e.target.closest('.menu')) return;
    const dialog = e.target.closest('dialog[open]') || [...document.querySelectorAll('dialog[open]')].at(-1), at = { x: e.clientX, y: e.clientY, home: dialog || document.body }, text = e.target.matches('textarea,input:is([type=text],[type=number],:not([type]))') && !e.target.disabled;
    if (text) return popMenu(at, words(e));
    if (dialog) { if (dialog.id === 'start') popMenu(at, start()); return; }
    const on = s => e.target.closest(s), item = on('.mediaitem');
    if (item) { const c = clips[[...item.parentNode.children].indexOf(item)]; if (c) { SponsorUI.deselect(); select(c); picked = { c, i: 0 }; timeline(); } }
    // Everything the menu does happens at the playhead, so it comes along to the place that was clicked.
    if (on('#tlin') && !on('.key,.vol-point,.marker') && clips.length) { playing = false; const t = Math.max(0, Math.min(total(), timeAt(e.clientX))), l = scenes(); T = t; if (!on('.bar') && !on('.joint')) { SponsorUI.deselect(); picked = null; scenePick = l[Edit.sceneAt(l, t)]?.k ?? null; } if (on('.joint')) { const s = l.find(x => x.k === joint); if (s) T = s.at; } timeline(); }
    popMenu(at, items());
  });
})();
