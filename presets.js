// Named presets: layout, look, sound, export and sponsor settings. Trim and sync belong to a recording and are not saved.
(() => {
  const LOOK = ['fit', 'vol', 'mute', 'fi', 'fo', 'br', 'ct', 'sat', 'temp', ...Object.keys({ ...PICTURE, ...SOUND }), 'comp', 'den'], FIELDS = ['format', 'mode', 'height', 'fps', 'codec', 'mbps'];
  let store = { list: {}, def: '' };
  try { store = JSON.parse(localStorage.getItem('presets')) || store; } catch {}
  const persist = () => localStorage.setItem('presets', JSON.stringify(store));
  const pick = (o, keys) => Object.fromEntries(keys.map(k => [k, o[k]]));

  const capture = autoSync => ({
    autoSync, ...Object.fromEntries(FIELDS.map(k => [k, $('#' + k).value])),
    // Keeps what an older save knew about roles that are not loaded right now.
    roles: { ...preset?.roles, ...Object.fromEntries(clips.map(c => [c.role, pick(c, [...LOOK, 'x', 'y', 'w', 'h'])])) },
    sponsors: structuredClone([...SponsorUI.items])
  });
  function apply(name) {
    preset = store.list[name] || null;
    button.textContent = preset ? `Preset: ${name}` : 'Presets';
    if (!preset) return;
    for (const k of FIELDS) $('#' + k).value = preset[k];
    $('#stage').classList.toggle('tall', tall());
    SponsorUI.deselect();
    SponsorUI.items.splice(0, SponsorUI.items.length, ...structuredClone(preset.sponsors));
    clips.forEach(defaults);
    arrange();
  }

  function dialog(html) {
    const d = document.createElement('dialog');
    d.innerHTML = html; d.onclose = () => Motion.leave(d);
    document.body.append(d); d.showModal();
    return d;
  }
  function manage() {
    if (busy) return;
    const d = dialog(`<h2>Presets</h2><p>Save layout, look, sound and export settings under a name.</p><p><select></select></p><p><input type="text" placeholder="Preset name" maxlength="40"></p>
      <p><label><input type="checkbox" data-c="def"> Use when the app starts</label></p>
      <p><label><input type="checkbox" data-c="auto"> Sync after adding videos</label></p>
      <button data-a="save">Save current settings</button> <button data-a="load">Load</button> <button data-a="del">Delete</button> <button data-a="close">Close</button>`);
    const list = d.querySelector('select'), name = d.querySelector('input[type=text]'), [def, auto] = d.querySelectorAll('[data-c]');
    const show = chosen => {
      list.replaceChildren(new Option('New preset', ''), ...Object.keys(store.list).map(n => new Option(n, n)));
      list.value = name.value = chosen;
      def.checked = !!chosen && store.def === chosen; auto.checked = !!store.list[chosen]?.autoSync;
    };
    list.onchange = () => show(list.value);
    d.onclick = e => {
      const a = e.target.dataset.a, n = name.value.trim();
      if (a === 'close') d.close();
      if (a === 'save') {
        if (!n) return name.focus();
        store.list[n] = capture(auto.checked);
        if (def.checked) store.def = n; else if (store.def === n) store.def = '';
        persist(); apply(n); d.close(); say(`Preset “${n}” saved.`);
      }
      if (a === 'load' && list.value) { apply(list.value); d.close(); }
      if (a === 'del' && list.value) {
        delete store.list[list.value];
        if (store.def === list.value) store.def = '';
        persist(); apply(''); show('');
      }
    };
    show(Object.keys(store.list).find(n => store.list[n] === preset) || '');
  }

  // Asked after an import when the preset has auto-sync: which video is what, then Auto create runs.
  window.askRoles = () => {
    const d = dialog('<strong>Which video is which?</strong><div></div><button data-a="ok">Sync now</button> <button data-a="no">Cancel</button>');
    const rows = clips.map((c, i) => {
      const p = document.createElement('p');
      p.innerHTML = `<span></span> <select>${['Action cam', 'Handcam', 'DVR', 'Other'].map(r => `<option value="${r}" ${r === c.role ? 'selected' : ''}>${r === 'DVR' ? 'DVR (goggles)' : r}</option>`).join('')}</select> <label><input type="radio" name="askMain" ${c.main ? 'checked' : ''}> Main video</label>`;
      p.querySelector('span').textContent = c.name;
      d.querySelector('div').append(p);
      return { c, p };
    });
    d.onclick = e => {
      if (!e.target.dataset.a) return;
      const ok = e.target.dataset.a === 'ok';
      let main;
      for (const { c, p } of rows) {
        c.role = p.querySelector('select').value; c.ownRole = true; defaults(c);
        if (p.querySelector('input').checked) main = c;
      }
      reorder();
      if (main) { clips.forEach(c => c.main = c === main); arrange(); }
      d.close();
      if (ok) $('#auto').click();
    };
  };

  const button = document.createElement('button');
  button.id = 'presets'; button.onclick = manage;
  button.hidden = true; document.body.append(button); // opened from the Project menu
  button.textContent = 'Presets';
  window.defaultPreset = () => apply(store.def);
  defaultPreset();
})();
