// Projects in the window: start screen, automatic saving, open, rename. Not available in the web version.
let project = { file: null, name: '' }, saved = '', keep = true; // keep: false while videos are missing, so nothing gets lost by saving

const projectName = () => project.name || (clips[0] ? `${clips[0].name.replace(/\.\w+$/, '')} · ${new Date().toLocaleDateString(Settings.language)}` : '');
const projectText = () => JSON.stringify({ app: 'Quad Sync', name: project.name, even, sections, markers, magnet, songs, layout: MINE[$('#mode').value], clips: clips.map(plain), sponsors: [...SponsorUI.items],
  settings: Object.fromEntries(SETTINGS.map(k => [k, $('#' + k).value])) });
function thumbnail() {
  const v = clips.find(c => c.main)?.v;
  if (!v?.videoWidth) return '';
  try {
    const c = Object.assign(document.createElement('canvas'), { width: 320, height: 180 }), k = Math.max(320 / v.videoWidth, 180 / v.videoHeight);
    c.getContext('2d').drawImage(v, (320 - v.videoWidth * k) / 2, (180 - v.videoHeight * k) / 2, v.videoWidth * k, v.videoHeight * k);
    return c.toDataURL('image/jpeg', .7);
  } catch { return ''; }
}
function pack() {
  project.name = projectName();
  return { file: project.file, name: project.name, text: projectText(), thumb: thumbnail() };
}
let saving = null, pictured = false; // pictured: the list already has a picture of this project
async function saveNow() {
  while (saving) await saving;
  if (window.webVersion || !keep || !clips.length || (saved && projectText() === saved && (pictured || !clips.find(c => c.main)?.v.videoWidth))) return;
  const p = pack(), target = project;
  saving = ipc.invoke('project-write', p).then(file => { target.file = file; if (project === target) { saved = p.text; pictured = !!p.thumb; } },
    e => say(`The project could not be saved: ${e.message}`, true)).finally(() => saving = null);
  await saving;
}
let later;
window.changed = () => { clearTimeout(later); later = setTimeout(() => busy ? changed() : saveNow(), 1000); };
addEventListener('beforeunload', () => { if (!window.webVersion && keep && clips.length && projectText() !== saved) ipc.sendSync('project-write-now', pack()); });

async function clearProject() {
  await saveNow(); clearTimeout(later);
  playing = false; T = 0; picked = sel = null; sections = joint = scenePick = null; markers = []; magnet = true; Music.load(); zoom = 1; $('#zoom').value = 0; even = false; preset = null; $('#presets').textContent = 'Presets';
  for (const c of clips.splice(0)) { document.getElementById(c.gid)?.parentNode.remove(); c.v.pause(); c.a.pause(); c.el.remove(); }
  SponsorUI.deselect(); SponsorUI.items.splice(0);
  forgetHistory(); project = { file: null, name: '' }; saved = ''; keep = true; pictured = false;
}
async function newProject() { await clearProject(); defaultPreset(); arrange(); showName(); say('Add your videos to begin.'); $('#start').close(); }
async function loadProject(file) {
  const data = JSON.parse(await ipc.invoke('project-read', file));
  await clearProject();
  MyLayouts.ensure(data.settings.mode, data.layout);
  for (const k of SETTINGS) if (data.settings[k]) $('#' + k).value = data.settings[k];
  $('#stage').classList.toggle('tall', tall());
  const loaded = [];
  for (const c of data.clips) if (c.original) c.path = await ipc.invoke('repair', c.original).catch(() => c.path);
  for (const c of data.clips) await add([c.path], true).then(() => loaded.push(clips.find(o => o.path === c.path && !loaded.includes(o))));
  const ordered = data.clips.flatMap((c, i) => loaded[i] ? [Object.assign(loaded[i], c)] : []);
  clips.splice(0, clips.length, ...ordered);
  even = data.even; sections = data.sections || null; markers = data.markers || []; magnet = data.magnet !== false; Music.load(data.songs);
  SponsorUI.items.splice(0, SponsorUI.items.length, ...data.sponsors);
  clips.forEach(applyGrade); cards(); place(); timeline(); window.syncLayoutLabel?.();
  const missing = data.clips.length - ordered.length;
  project = { file, name: data.name || file.split(/[\\/]/).pop().replace(/\.quadsync$/, '') }; keep = !missing; saved = missing ? '' : projectText(); pictured = true;
  forgetHistory(); showName(); $('#start').close();
  const gone = await Music.missing(); if (gone.length) return say(`Missing music: ${gone.join(', ')}. Add it again or remove it.`, true);
  say(missing ? `${missing} video file(s) of this project were not found. Changes are not saved automatically; use Save as.` : 'Project opened.', !!missing);
}
async function openProject() { const file = await ipc.invoke('project-pick'); if (file) await loadProject(file); }
async function saveProject() {
  if (!clips.length) return say('Add videos first.');
  const file = await ipc.invoke('project-target', projectName());
  if (!file) return;
  const name = file.split(/[\\/]/).pop().replace(/\.quadsync$/i, '');
  while (saving) await saving;
  project = { file, name }; keep = true; saved = ''; await saveNow(); showName();
  if (saved) say(`Project saved: ${file}`);
}
function showName() { const n = project.name; $('#projectName').textContent = n; document.title = n ? `${n} – Quad Sync` : 'Quad Sync'; }

// Asks for a short text; empty or cancelled gives null.
function askText(title, value) {
  return new Promise(done => {
    const d = document.createElement('dialog');
    d.innerHTML = '<form method="dialog"><h2></h2><input type="text" maxlength="60"><div class="buttons"><button type="button">Cancel</button><button class="primary" value="ok">OK</button></div></form>';
    d.querySelector('h2').textContent = title; const input = d.querySelector('input'); input.value = value;
    d.querySelector('button').onclick = () => d.close();
    d.onclose = () => { Motion.leave(d); done(d.returnValue === 'ok' && input.value.trim() || null); };
    document.body.append(d); d.showModal(); input.select();
  });
}
async function renameProject() {
  if (!clips.length) return say('Add videos first.');
  const name = await askText('Project name', projectName());
  if (!name) return;
  project.name = name; await saveNow(); showName();
}

/* ---------- start screen ---------- */
async function fillStart() {
  const list = await ipc.invoke('projects'), box = $('#recent');
  $('#recentTitle').hidden = !list.length; $('#noProjects').hidden = !!list.length; $('#back').hidden = !clips.length;
  const when = new Intl.DateTimeFormat(Settings.language, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  box.replaceChildren(...list.map(p => {
    const card = document.createElement('div'), open = document.createElement('button'), del = document.createElement('button');
    card.className = 'project'; open.className = 'open'; open.title = p.path;
    open.innerHTML = '<span class="picture"></span><b></b><small></small>';
    if (p.thumb) open.querySelector('.picture').append(Object.assign(new Image(), { src: p.thumb, alt: '' }));
    open.querySelector('b').textContent = p.name;
    open.querySelector('small').append(when.format(p.changed), ' · ', Object.assign(document.createElement('span'), { textContent: p.videos === 1 ? '1 video' : `${p.videos} videos` }));
    open.onclick = () => guard(async () => { try { await loadProject(p.path); } catch (e) { $('#startNote').textContent = e.message.replace(/^.*?Error: /, ''); } });
    del.className = 'remove'; del.textContent = '×'; del.title = 'Remove project';
    del.onclick = async () => {
      if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'Really remove?'; del.onblur = fillStart; return; }
      del.onblur = null;
      if (project.file === p.path) { while (saving) await saving; project.file = null; saved = projectText(); } // the open project is not written again until it changes
      await ipc.invoke('project-remove', p.path); fillStart();
    };
    card.append(open, del); return card;
  }));
}
async function showStart() {
  if (window.webVersion || busy || document.querySelector('dialog[open]')) return;
  playing = false; await saveNow(); $('#startNote').textContent = ''; await fillStart(); $('#start').showModal(); ($('#recent .open') || $('#startNew')).focus({ focusVisible: false });
}
$('#startNew').onclick = () => guard(newProject);
$('#startMatch').onclick = () => Finder.open();
$('#startOpen').onclick = () => guard(openProject);
$('#startSettings').onclick = () => $('#settings').click();
$('#back').onclick = () => $('#start').close();
$('#home').onclick = showStart;
if (!window.webVersion && Settings.start) showStart();
