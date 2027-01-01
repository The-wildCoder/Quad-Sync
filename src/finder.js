// Many recordings of one day: which of them belong to this drone video? The clock decides the order, picture and sound decide the answer.
const Finder = (() => {
  const HOUR = 36e5;
  /** Milliseconds between two recordings by their clocks. Camera clocks are often a time zone apart, so whole hours cost only a little. */
  function apart(a, b) {
    if (!a.start || !b.start) return Infinity;
    const gap = h => Math.max(0, b.start + h * HOUR - a.start - a.dur * 1e3, a.start - b.start - h * HOUR - b.dur * 1e3);
    return Math.min(...[0, 1, -1, 2, -2].map(h => gap(h) + Math.abs(h) * 6e5));
  }
  const order = (ref, list) => [...list].sort((a, b) => { const x = apart(ref, a), y = apart(ref, b); return x === y ? 0 : x - y; });
  /** Shared seconds of a found recording and the drone video, on the clock of the drone video. */
  const shared = (ref, c) => Math.min(ref.dur, c.edge.offset + c.edge.rate * c.dur) - Math.max(0, c.edge.offset);
  const covers = (ref, c) => !!c.edge?.ok && c.edge.strength >= 2 && shared(ref, c) >= ref.dur * .9;
  /** hit: a clip that clearly matched. Its clock shows where the other clips c of that camera lie; two minutes are left for clocks set by hand meanwhile. */
  const canShare = (ref, hit, c) => { if (!hit.start || !c.start) return true; const at = hit.edge.offset + (c.start - hit.start) / 1e3; return at < ref.dur + 120 && at + c.dur > -120; };
  /** Splits checked recordings into take, unsure and no. One camera cannot film twice at the same time: the stronger match wins. */
  function choose(ref, list) {
    const take = [], unsure = [], no = [];
    for (const c of [...list].sort((a, b) => (b.edge?.strength || 0) - (a.edge?.strength || 0))) {
      if (!c.edge?.ok || c.edge.faint) (c.edge && (c.edge.conflict || c.edge.guess !== undefined || c.edge.faint) ? unsure : no).push(c);
      else if (shared(ref, c) <= 0) no.push(c);
      else if (ref.start && c.start && apart(ref, c) > 12 * HOUR && c.edge.strength < 1.5) unsure.push(c); // filmed on another day: among a hundred clips one fits a little by chance
      else if (take.some(o => o.role === c.role && Math.min(o.edge.offset + o.dur, c.edge.offset + c.dur) - Math.max(o.edge.offset, c.edge.offset) > 1)) unsure.push(c);
      else take.push(c);
    }
    return { take, unsure, no };
  }

  /* ---------- a goggle recording split into several files ---------- */
  /** A match found against hub, on the clock of the clip hub itself was matched with. */
  function through(hub, edge) {
    const at = v => hub.offset + hub.rate * v;
    return edge && { ...edge, offset: at(edge.offset), rate: hub.rate * edge.rate, ...(edge.guess !== undefined && { guess: at(edge.guess) }), ...(edge.places && { places: edge.places.map(at) }) };
  }
  const span = c => [c.edge.offset, c.edge.offset + c.edge.rate * c.dur];
  const overlap = (a, b) => Math.min(span(a)[1], span(b)[1]) - Math.max(span(a)[0], span(b)[0]);
  /** One camera cannot film twice at the same time. */
  const clash = (list, c) => list.some(o => o.role === c.role && overlap(o, c) > 1);
  /**
   * Goggle recorders cut a long recording into numbered files. A part without a place of its own goes where the file before it ends
   * (or the one after it begins): at a place it named itself around there, or exactly there if the earlier file is a full one.
   * placed: clips with their place. Gives a place to parts of open and returns those.
   */
  function follow(placed, open) {
    const series = c => c.name.replace(/\d+(?=\D*$)/, '#'), no = c => +c.name.match(/\d+(?=\D*$)/);
    const dvr = [...placed, ...open].filter(c => c.role === 'DVR'), full = c => dvr.every(o => series(o) !== series(c) || c.dur >= o.dur - 2);
    const found = [];
    for (let again = true; again;) {
      again = false;
      for (const c of open) {
        if (c.role !== 'DVR' || found.includes(c)) continue;
        const known = [...placed, ...found];
        for (const p of known) {
          const step = no(c) - no(p);
          if (p.role !== 'DVR' || Math.abs(step) !== 1 || series(p) !== series(c)) continue;
          const rate = p.edge.rate, at = step > 0 ? span(p)[1] : p.edge.offset - rate * c.dur;
          // a pause between the files only moves them further apart
          const named = [c.edge?.guess, ...c.edge?.places || []].find(v => v !== undefined && (v - at) * step > -3 && (v - at) * step < 10);
          const offset = named ?? (full(step > 0 ? p : c) ? at : undefined);
          if (offset === undefined) continue;
          const next = { ...c, edge: { ...c.edge, ok: true, faint: true, offset, rate } };
          // it has to lie on what another camera filmed
          if (clash(known, next) || !known.some(o => o.role !== 'DVR' && overlap(o, next) > 1)) continue;
          c.edge = next.edge; found.push(c); again = true; break;
        }
      }
    }
    return found;
  }

  /** Places everything on the clock of the main video, whichever side was searched from. list = [{ offset, rate }] on the clock of the reference. */
  const onClockOf = (main, list) => list.map(p => ({ offset: (p.offset - main.offset) / main.rate, rate: p.rate / main.rate }));
  /**
   * Which camera filmed each clip? Recordings of one camera (same cam) decide together, so a clip that shows something odd is not
   * taken for another camera. Clips without a chance of their own follow the rest of their camera. Returns names from NAMES or ''.
   */
  const NAMES = ['DVR', 'Action cam', 'Handcam'], best = p => p.indexOf(Math.max(...p));
  function decide(list) {
    const seen = new Map(); for (const c of list) if (c.chance) seen.set(c.cam, [...seen.get(c.cam) || [], c.chance]);
    return list.map(c => {
      const all = seen.get(c.cam); if (!all) return '';
      const usual = NAMES.map((_, k) => all.reduce((a, p) => a + p[k], 0) / all.length);
      return NAMES[best(c.chance ? c.chance.map((v, k) => v * (all.length > 2 ? (usual[k] + .02) ** 2 : 1)) : usual)];
    });
  }
  /** Clips to look at first, up to six of each camera, spread over the day. If they agree, the others need no look. */
  function samples(list) {
    const by = new Map(); for (const c of list) by.set(c.cam, [...by.get(c.cam) || [], c]);
    return [...by.values()].flatMap(g => g.length <= 6 ? g : Array.from({ length: 6 }, (_, i) => g[Math.floor((i + .5) * g.length / 6)]));
  }
  /** Clips still worth a look: those of cameras whose samples disagree or are unsure. */
  const doubtful = list => { const bad = new Set(); for (const c of list) if (c.chance && (Math.max(...c.chance) < .6 || list.some(o => o.cam === c.cam && o.chance && best(o.chance) !== best(c.chance)))) bad.add(c.cam); return list.filter(c => !c.chance && bad.has(c.cam)); };
  if (typeof document === 'undefined') return { apart, order, choose, covers, canShare, through, follow, onClockOf, decide, samples, doubtful };

  const KINDS = { DVR: 'DVR', 'Action cam': 'Action cam', Handcam: 'Stick cam', Sound: 'Sound only' }, items = [];
  let all = ''; // the kind chosen for all clips to search, '' = recognize them
  const clock = c => c.start ? new Date(c.start).toLocaleString([], { timeZone: 'UTC', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  const long = s => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')} min`;
  const pool = (list, n, fn) => { const todo = [...list]; return Promise.all(Array.from({ length: n }, async () => { for (let x; (x = todo.shift());) await fn(x); })); };
  const wait = ms => new Promise(r => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms));
  let chosen = null, searching = false, stopped = false, d = null, live = [];
  const $d = q => d.querySelector(q);
  ipc.on('find-progress', (_, i, value) => {
    if (!searching) return;
    if (i >= 0) mark(live[i], 'busy', value === null ? 'Comparing…' : `${Math.round(value * 100)}%`);
    if (window.webVersion) { share[i] = Math.max(share[i] || 0, value === null ? .95 : value === 1 ? 1 : value * .9); bar(Math.min(.99, Object.values(share).reduce((a, v) => a + v, 0) / (live.length + 1))); } // it tells no time left
  });
  // The time left jumps about while it is measured, so the shown one follows calmly.
  let left = null, begun = 0, share = {};
  ipc.on('find-left', (_, s) => {
    if (!searching || stopped) return;
    const gone = (Date.now() - begun) / 1e3; left = left === null || gone < 6 ? s : (left - 1) * .75 + s * .25;
    bar(Math.min(.99, gone / (gone + left)));
    if (gone > 3) $d('.time').textContent = left < 8 ? 'Almost done' : left < 90 ? `${Math.ceil(left / 10) * 10} s left at most` : `${Math.round(left / 60)} min left at most`;
  });
  function bar(p) { if (p < +$d('.go').dataset.p) return; $d('.go').dataset.p = p; $d('.go').style.setProperty('--p', p); $d('.percent').textContent = `${Math.round(p * 100)}%`; }

  function build() {
    d = document.createElement('dialog'); d.id = 'match';
    d.innerHTML = `<div class="top"><h1 tabindex="-1" autofocus style="outline:0">Match clips</h1><i class="gap"></i><button data-a="back">Back</button></div>
      <div class="flow"><section class="one" data-zone="one"><header><b>1</b><h2>Your clip</h2></header><div class="list"></div><button class="hint" data-add="one"><span>Drop one clip here</span><small>or click to choose</small></button></section>
      <div class="link" aria-hidden="true"><i></i><i></i><i></i></div>
      <section class="many" data-zone="many"><header><b>2</b><h2>Clips to search</h2><small></small><i class="gap"></i><select class="all" aria-label="What are these clips?"><option value="">Detect automatically</option><option value="DVR">All are DVR</option><option value="Action cam">All are action cam</option><option value="Handcam">All are stick cam</option></select></header><div class="list"></div><button class="hint" data-add="many"><span>Drop all the clips that could match</span><small>or click to choose</small></button></section></div>
      <div class="bottom"><div class="state" role="status"></div><div class="time"></div><button class="go" data-a="go" data-p="0"><span class="label">Match</span><span class="percent"></span></button><button data-a="stop" hidden>Cancel</button><button data-a="clear" title="Empties the list only. Your video files stay where they are.">Remove all clips</button></div>`;
    $d('.bottom').insertAdjacentHTML('beforebegin', workNote());
    $d('.all').onchange = e => { all = e.target.value; for (const c of items) if (c !== chosen && !c.sound) { c.own = false; c.role = ''; } reset(); guard(recognize); };
    d.oncancel = e => { if (searching) e.preventDefault(); };
    d.onclick = e => {
      const hit = e.target.closest('[data-a],[data-add]'), { a, add: zone } = hit?.dataset || {};
      if (a === 'back' && !searching) d.close();
      if (a === 'stop') { stopped = true; hit.disabled = true; ipc.invoke('find-stop'); }
      if (a === 'go' && !searching) guard(search);
      if (a === 'clear' && !searching) clear();
      if (zone && !searching) ipc.invoke('open').then(p => take(p, zone));
    };
    for (const col of d.querySelectorAll('section')) {
      col.ondragenter = col.ondragover = () => { d.querySelectorAll('.over').forEach(o => o !== col && o.classList.remove('over')); col.classList.add('over'); };
      col.ondragleave = e => { if (!col.contains(e.relatedTarget)) col.classList.remove('over'); };
    }
    d.ondrop = () => d.querySelectorAll('.over').forEach(o => o.classList.remove('over'));
    document.body.append(d);
  }
  function mark(c, state, text) { if (!c?.el) return; c.el.dataset.state = state; c.el.querySelector('.mark').textContent = text; }
  const tell = text => { $d('.state').textContent = text; };
  /** Only clips of another camera can belong to the chosen one. */
  const rivals = () => items.filter(c => c !== chosen && c.role && (c.sound || c.role !== chosen?.role));
  function draw() {
    const one = $d('.one'), many = $d('.many'), rest = items.filter(c => c !== chosen);
    if (chosen && chosen.el.parentNode !== one.querySelector('.list')) one.querySelector('.list').replaceChildren(chosen.el);
    if (!chosen) one.querySelector('.list').replaceChildren();
    for (const c of rest) if (c.el.parentNode !== many.querySelector('.list')) many.querySelector('.list').append(c.el);
    one.classList.toggle('has', !!chosen); many.classList.toggle('has', !!rest.length); many.querySelector('small').textContent = rest.length || '';
    $d('.all').disabled = searching; $d('[data-a=clear]').hidden = searching || !items.length;
    for (const c of items) { c.el.inert = searching; c.el.classList.toggle('same', !!chosen && c !== chosen && c.role === chosen.role); }
    const n = chosen ? rivals().length : 0, busy_ = items.some(c => !c.role);
    $d('[data-a=go]').disabled = !searching && (!n || busy_); $d('[data-a=back]').disabled = searching; d.classList.toggle('searching', searching);
    if (!searching) tell(!chosen ? 'Start with the one clip you want matches for.' : !rest.length ? 'Now add the clips to search through.' : busy_ ? 'Recognizing the cameras…' : !n ? 'All clips come from the same kind of camera.' : '');
  }
  function card(c) {
    const el = c.el = document.createElement('div'); el.className = 'clip new'; el.dataset.state = '';
    el.innerHTML = `<img alt=""><span class="txt"><b></b><small></small></span><span class="mark"></span><select aria-label="Camera type"><option value="">…</option>${Object.entries(KINDS).filter(([k]) => (k === 'Sound') === !!c.sound).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select><button class="x" title="Remove from list">×</button>`;
    el.title = c.name; el.querySelector('b').textContent = c.name; el.querySelector('small').textContent = [clock(c), long(c.dur)].filter(Boolean).join(' · ');
    el.querySelector('select').onchange = e => { if (!e.target.value) return; c.role = e.target.value; c.own = true; reset(); draw(); };
    el.querySelector('.x').onclick = () => { items.splice(items.indexOf(c), 1); if (chosen === c) chosen = null; el.remove(); draw(); };
  }
  /** Empties the whole selection for a new search. The files stay untouched. */
  function clear() { looks++; items.forEach(c => c.el.remove()); items.length = 0; chosen = null; all = $d('.all').value = ''; draw(); }
  function reset() { for (const o of items) { o.edge = o.to = undefined; mark(o, '', ''); o.el.querySelector('.use')?.remove(); } }
  function assign(c, name) {
    c.role = name; const s = c.el.querySelector('select'); if (s.value !== name) { s.classList.remove('known'); void s.offsetWidth; } s.value = name; if (name) s.classList.add('known');
  }
  /** Says for every clip which camera filmed it. The user can always correct it, for one clip or for all. */
  let looks = 0;
  async function recognize() {
    const run = ++looks, open = items.filter(c => !c.own && !(c !== chosen && all));
    for (const c of items) if (c.sound) assign(c, 'Sound');
    for (const c of items) if (c !== chosen && all && !c.own && !c.sound) assign(c, all);
    const show = last => { const names = decide(open); open.forEach((c, i) => { if (!c.own && items.includes(c) && (names[i] && (last || c.chance) || last)) assign(c, names[i] || (KINDS[role(c.name, c)] ? role(c.name, c) : 'Action cam')); }); draw(); };
    const look = list => pool(list.filter(c => !c.chance), 6, async c => {
      if (run !== looks) return;
      // Only goggle recorders write MJPEG.
      try { c.chance = c.codec === 'mjpeg' ? [1, 0, 0] : await ipc.invoke('kind', c.path, c.dur, c.w, c.h); } catch {}
      if (run === looks) show(false);
    });
    show(false);
    await look(samples(open)); await look(doubtful(open));
    if (run === looks) show(true);
  }
  async function take(paths, zone = chosen ? 'many' : 'one') {
    const fresh = [...new Set(paths)].filter(p => !items.some(c => c.path === p));
    if (!fresh.length || searching) return;
    let bad = 0, n = 0; const found = [];
    const box = bigProgress(fresh.length > 1 ? 'Loading your videos' : 'Loading your video', fresh.map(p => ({ name: p.split(/[\\/]/).pop() }))); box.d.classList.add('loads');
    await pool(fresh, 8, async p => { try { const m = await ipc.invoke('probe', p); found.push({ ...m, path: p, name: p.split(/[\\/]/).pop(), role: m.sound ? 'Sound' : '', own: !!m.sound }); } catch { bad++; } tell(`Reading ${++n} of ${fresh.length} files…`); box.step(n / fresh.length); });
    box.close();
    found.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const c of found) { card(c); items.push(c); if (c.sound) { assign(c, 'Sound'); c.el.querySelector('img').style.visibility = 'hidden'; } }
    const first = found.find(c => !c.sound); // a recording alone cannot be searched for
    if (zone === 'one' && first) { if (chosen) { const old = chosen; items.splice(items.indexOf(old), 1); old.el.remove(); } chosen = first; reset(); }
    draw();
    await recognize(); // first, the pictures would only slow it down
    await pool(found, 4, c => ipc.invoke('still', c.path).then(p => { c.el.querySelector('img').src = p; }, () => {}));
    if (bad) tell(bad === 1 ? '1 file cannot be read.' : `${bad} files cannot be read.`);
  }
  async function open(paths = [], zone) {
    if (!d) build();
    if (!d.open) {
      if ($('#start').open) $('#start').close();
      d.showModal(); draw();
      // From an open project: its drone video is the one to match.
      const main = clips.find(c => c.main && KINDS[c.role]);
      if (main && paths.length && !chosen) await take([main.path], 'one');
    }
    await take(paths, zone);
  }

  async function search() {
    const ref = chosen, list = order(ref, rivals()), stop = $d('[data-a=stop]'), go = $d('.go');
    // Other files of a split goggle recording cannot overlap the chosen one: they are searched in what fits it.
    const parts = ref.role === 'DVR' ? items.filter(c => c !== ref && c.role === 'DVR') : [];
    reset(); searching = true; stopped = false; draw(); stop.hidden = false; stop.disabled = false;
    const plain = ({ path, name, dur, audio, role, w, h, fps, start, sound }) => ({ path, name, dur, audio, role, w, h, fps, start, sound });
    let error = '';
    const look = async (hub, targets, text) => {
      left = null; share = {}; begun = Date.now(); live = targets; go.dataset.p = 0; bar(0);
      targets.forEach(c => { c.edge = c.skipped = c.cut = undefined; mark(c, 'wait', ''); }); tell(text);
      let answers = [];
      try { answers = await ipc.invoke('find', plain(hub), targets.map(plain)); } catch (e) { error = e.message.replace(/^.*?Error: /, ''); }
      targets.forEach((c, i) => Object.assign(c, answers[i]));
    };
    await look(ref, list, `Looking for matches to ${ref.name}`);
    ref.edge = { ok: true, offset: 0, rate: 1 };
    const fits = choose(ref, list).take, placed = [ref, ...fits];
    // Action cams first, they film the longest. What is found this way can show where even more parts are.
    fits.sort((a, b) => (b.role === 'Action cam') - (a.role === 'Action cam') || b.dur - a.dur);
    for (const hub of parts.length ? placed : []) {
      if (stopped || error) break;
      if (hub.role === 'DVR') continue;
      const open = [...parts, ...list].filter(c => !placed.includes(c) && c.role !== hub.role);
      if (!open.some(c => c.role === 'DVR')) continue;
      const targets = order(hub, open); await look(hub, targets, 'Looking for the other parts of the DVR recording');
      const { take } = choose(hub, targets);
      for (const c of targets) { c.edge = through(hub.edge, c.edge); if (c.cut) c.cut = [false, c.cut[1]]; }
      for (const c of take) if (!clash(placed, c)) { c.to = hub.name; placed.push(c); fits.push(c); }
    }
    if (!stopped) fits.push(...follow(placed, [...parts, ...list].filter(c => !placed.includes(c))));
    stop.hidden = true; $d('.time').textContent = '';
    const rest = choose(ref, [...list, ...parts].filter(c => !fits.includes(c))), unsure = [...rest.take, ...rest.unsure], no = rest.no;
    if (!stopped && !error) { bar(1); new Audio('done.ogg').play().catch(() => {}); } // a search can take minutes, so it rings when it is done
    fits.forEach(c => c.edge.faint ? mark(c, 'warn', 'Follows on') : mark(c, 'ok', 'Fits')); unsure.forEach(c => mark(c, 'warn', 'Not sure'));
    no.forEach(c => mark(c, 'no', c.skipped ? 'Not needed' : c.edge ? 'Does not fit' : 'Not checked'));
    if (fits.length && !stopped) {
      tell(fits.length === 1 ? 'Match found!' : `${fits.length} matches found!`); d.classList.add('done');
      fits[0].el.scrollIntoView({ block: 'nearest' }); await fly(ref, fits); await toEditor(ref, fits); d.classList.remove('done'); searching = false; go.dataset.p = 0; bar(0); return;
    }
    searching = false; go.dataset.p = 0; bar(0); draw();
    for (const c of [...fits, ...unsure, ...no]) {
      const b = Object.assign(document.createElement('button'), { className: 'use', textContent: c.edge?.ok ? 'Use this' : 'Use anyway' });
      b.onclick = () => guard(() => toEditor(ref, [c])); c.el.querySelector('.mark').after(b);
    }
    tell(error || (stopped ? 'Stopped.' : 'No clip fits for sure. You can still pick one by hand.'));
  }
  /** The matching clips fly to the chosen one and line up in the order they were filmed. */
  async function fly(ref, fits) {
    await wait(350);
    const to = ref.el.getBoundingClientRect(), row = [...fits].sort((a, b) => a.edge.offset - b.edge.offset);
    await Promise.all(row.map((c, i) => { const r = c.el.getBoundingClientRect(); c.el.style.zIndex = 5; return wait(1) && c.el.animate([{ transform: 'none' }, { transform: `translate(${to.left - r.left}px,${to.bottom + 14 + i * (r.height + 8) - r.top}px)` }], { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 620, delay: i * 110, easing: 'cubic-bezier(.2,.9,.25,1)', fill: 'forwards' }).finished; }));
    await wait(550); for (const c of fits) { c.el.getAnimations().forEach(a => a.cancel()); c.el.style.zIndex = ''; }
  }
  /** Opens the editor with the matched videos, already lined up. */
  async function toEditor(ref, list) {
    if (!clips.some(c => c.path === ref.path)) await newProject();
    await add([ref, ...list].map(c => c.path).filter(p => !clips.some(c => c.path === p)), true);
    const all = [ref, ...list].map(c => ({ c, n: clips.find(o => o.path === c.path) })).filter(x => x.n);
    const at = ({ c }) => c === ref ? { offset: 0, rate: 1 } : c.edge?.ok ? c.edge : { offset: c.edge?.guess ?? c.edge?.places?.[0] ?? 0, rate: 1 };
    const main = all.find(x => x.c.role === 'Action cam') || all.find(x => x.c === ref) || all[0];
    if (!main) { searching = false; draw(); return tell('This video cannot be opened.'); }
    for (const { c, n } of all) if (c === ref ? list.some(o => o.edge?.ok && o.cut?.[0]) : c.edge?.ok && c.cut?.[1]) await repair(n);
    const spots = onClockOf(at(main), all.map(at));
    all.forEach(({ c, n }, i) => {
      n.role = c.still ? 'Handcam' : c.role; n.ownRole = true; defaults(n);
      // Several clips of one camera follow each other on one track.
      n.lane = all.filter(x => x.c.role === c.role).length > 1 ? c.role : undefined;
      Object.assign(n, spots[i], { nudge: 0 });
      const other = c === ref ? list[0] : ref, how = (c === ref ? list[0] : c).edge;
      n.sync = n === main.n ? { state: 'ref' } : how?.ok && !how.faint ? { state: 'ok', text: `Synced to ${c.to || other.name} by ${how.how}.${n.rate === 1 ? '' : ` Its clock is ${(Math.abs(n.rate - 1) * 100).toFixed(2)}% off; corrected.`}` } : { state: 'warn', text: 'Best guess used. Please check it in the preview.' };
    });
    reorder(); clips.forEach(c => c.main = c === main.n); sections = joint = scenePick = null; even = list.every(c => c.edge?.ok); arrange(); MyLayouts.first(); T = 0; Panes.open('media');
    const sure = even && !list.some(c => c.edge.faint);
    d.close(); say(sure ? 'Matching clips found and synced. Check the preview.' : 'Best guess used. Please check it in the preview.', !sure);
    added(false);
  }
  /** Many files dropped on the editor belong into the match window. */
  const wants = paths => (clips.some(c => c.role !== 'Handcam') ? paths.length > 1 : paths.length > 3);
  return { apart, order, choose, covers, onClockOf, wants, open, isOpen: () => !!d?.open };
})();
if (typeof module !== 'undefined') module.exports = Finder;
