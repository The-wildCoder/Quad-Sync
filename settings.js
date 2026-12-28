// Personal settings: look, language and what happens automatically. Loaded first, so the window never flashes in the wrong colours.
const Settings = Object.assign({ theme: 'system', language: '', size: '1', hints: true, start: true, autoSync: false, format: 'tall', mode: 'side' },
  (() => { try { return JSON.parse(localStorage.getItem('settings')); } catch { return null; } })());
const LANGUAGES = { en: 'English', de: 'Deutsch', es: 'Español', fr: 'Français' };
if (!LANGUAGES[Settings.language]) Settings.language = 'en';
(() => {
  const root = document.documentElement, light = matchMedia('(prefers-color-scheme: light)');
  function applySettings() {
    root.dataset.theme = Settings.theme === 'system' ? light.matches ? 'light' : 'dark' : Settings.theme;
    root.dataset.hints = Settings.hints ? 'on' : 'off';
    root.lang = Settings.language;
    window.require?.('electron').webFrame?.setZoomFactor(+Settings.size);
    window.translatePage?.();
    if (typeof clips !== 'undefined') for (const c of clips) c.draw?.(); // waveforms are painted in theme colours
  }
  light.onchange = applySettings;
  applySettings();
  addEventListener('DOMContentLoaded', () => {
    // A default preset knows better than these two.
    if (!preset) { $('#format').value = Settings.format; $('#mode').value = Settings.mode; $('#stage').classList.toggle('tall', tall()); arrange(); }
    $('#settings').onclick = open;
  });

  function open() {
    if (document.querySelector('dialog[open]:not(#start)')) return;
    const d = document.createElement('dialog');
    const pick = (k, label, list, note = '') => `<label class="line"><span>${label}${note && `<small>${note}</small>`}</span><select data-set="${k}">${Object.entries(list).map(([v, n]) => `<option value="${v}" ${v === String(Settings[k]) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
    const check = (k, label, note) => `<label class="line"><span>${label}<small>${note}</small></span><input type="checkbox" data-set="${k}" ${Settings[k] ? 'checked' : ''}></label>`;
    d.innerHTML = `<h2>Settings</h2>
      <h3>Appearance</h3>
      ${pick('theme', 'Theme', { system: 'Same as Windows', dark: 'Dark', light: 'Light' })}
      ${pick('language', 'Language', LANGUAGES)}
      ${window.webVersion ? '' : pick('size', 'Text and button size', { .9: 'Small', 1: 'Normal', 1.15: 'Large', 1.3: 'Very large' })}
      ${check('hints', 'Help icons', 'Small “i” with an explanation next to settings')}
      ${window.webVersion ? '' : check('start', 'Start menu', 'Show your projects when Quad Sync opens')}
      <h3>New videos</h3>
      ${pick('format', 'Start with format', { tall: 'Portrait 9:16', wide: 'Landscape 16:9' })}
      ${pick('mode', 'Start with layout', LAYOUTS)}
      ${check('autoSync', 'Sync automatically', 'Starts as soon as you add two or more videos')}
      <details><summary>Keyboard shortcuts</summary><div id="shortcuts">${SHORTCUTS.map(([k, t]) => `<kbd>${k}</kbd><span>${t}</span>`).join('')}</div></details>
      <div class="buttons"><button data-a="reset">Reset settings</button><button data-a="close" class="primary">Done</button></div>`;
    d.onchange = e => {
      const k = e.target.dataset.set;
      if (!k) return;
      Settings[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
      localStorage.setItem('settings', JSON.stringify(Settings)); applySettings();
    };
    d.onclick = e => {
      const a = e.target.dataset.a;
      if (a === 'reset') { localStorage.removeItem('settings'); Object.assign(Settings, { theme: 'system', language: 'en', size: '1', hints: true, start: true, autoSync: false, format: 'tall', mode: 'side' }); applySettings(); d.close(); open(); }
      if (a === 'close' || e.target === d) d.close();
    };
    d.onclose = () => { Motion.leave(d); if ($('#start').open) fillStart(); };
    document.body.append(d); d.showModal();
  }
})();
