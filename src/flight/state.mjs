// Führt OSD, Akku und Bildbewegung zu einem Motorzustand je Millisekunde zusammen.
import { RATE, quad, duty, steady, throttleForCurrent, simulate } from './quad.mjs';

const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const quant = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

function runsOf(read) { // Strecken mit gleichem Wert
  const runs = [];
  for (const r of read) {
    if (r.value === null) continue;
    const l = runs.at(-1);
    if (l && l.v === r.value && r.t - l.t1 < .4) l.t1 = r.t; else runs.push({ v: r.value, t0: r.t, t1: r.t });
  }
  return runs;
}
const gapsOf = runs => runs.slice(1).map((r, i) => r.t0 - runs[i].t0);
/**
 * Manche OSD zeichnen nur etwa einmal pro Sekunde neu. Ein lange gleicher Wert allein beweist das nicht;
 * erst viele Wechsel in groben Stufen, von denen nie zwei schnell folgen. (Langsame Entladung ändert sich
 * dagegen in kleinsten Stufen.) Ergebnis: Obergrenze für die Aktualisierung.
 */
function slowestRefresh(reads) {
  const coarse = runs => {
    const digit = [1, .1, .01].find(d => runs.every(r => Math.abs(r.v / d - Math.round(r.v / d)) < 1e-6)) ?? .01; // letzte angezeigte Stelle
    return median(runs.slice(1).map((r, i) => Math.abs(r.v - runs[i].v))) > 2.5 * digit;
  };
  const fast = reads.map(runsOf).filter(r => r.length > 20 && coarse(r)).map(r => quant(gapsOf(r), .1));
  return fast.length ? Math.min(1, Math.max(.12, Math.min(...fast))) : .12; // üblich sind rund 12 Hz
}

/**
 * OSD-Lesungen → Stützstellen. Das OSD hält Werte zwischen zwei Aktualisierungen; interpoliert wird
 * nur über die letzte Aktualisierungsperiode vor einem neuen Wert, damit lange Haltephasen eben bleiben.
 */
export function knots(read, slowest = .12) {
  const runs = runsOf(read), gaps = gapsOf(runs), period = gaps.length ? Math.min(slowest, Math.max(.02, quant(gaps, .3))) : .1, pts = [];
  runs.forEach((r, i) => {
    const next = runs[i + 1], end = next && next.t0 - r.t1 < .5 ? Math.max(r.t0, next.t0 - period) : r.t1;
    pts.push([r.t0, r.v, end > r.t0]); // drittes Feld: Wert wird bis zur nächsten Stützstelle gehalten
    if (end > r.t0) pts.push([end, r.v]);
  });
  return { pts, period };
}

/** Raster in RATE; valid = 0, wo eine Lücke länger als maxGap ist. */
export function resample(pts, n, shift = 0, maxGap = .5) {
  const out = new Float32Array(n), valid = new Uint8Array(n);
  let i = 0;
  for (let k = 0; k < n; k++) {
    const t = k / RATE + shift;
    while (i + 1 < pts.length && pts[i + 1][0] <= t) i++;
    const a = pts[i], b = pts[i + 1];
    if (!a) continue;
    if (t <= a[0]) { out[k] = a[1]; valid[k] = a[0] - t < maxGap; continue; }
    if (!b) { out[k] = a[1]; valid[k] = t - a[0] < maxGap; continue; }
    out[k] = a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]);
    valid[k] = a[2] || b[0] - a[0] < maxGap || t - a[0] < .1;
  }
  return { v: out, valid };
}

/**
 * Leerlaufspannung aus der Klemmenspannung allein. Ein Akku lädt sich im Flug nicht auf: jeder spätere
 * höhere Wert ist eine Untergrenze. Frühere Werte verfallen langsam mit der maximalen Entladerate,
 * daher zieht weder eine lange Volllast die Linie sofort herunter, noch wirkt Entladung als Last.
 */
export function baseline(u, fall = .006) {
  const n = u.length, b = new Float32Array(n);
  let m = -Infinity;
  for (let k = n - 1; k >= 0; k--) { m = Math.max(m, u[k]); b[k] = m; }
  m = -Infinity;
  for (let k = 0; k < n; k++) { m = Math.max(m - fall / RATE, u[k]); b[k] = Math.max(b[k], m); }
  return b;
}

/**
 * Einzelne Fehllesungen der Spannung (6,1 statt 3,6 V) verwerfen: Acht falsche Bilder heben sonst die Ruhespannung an und
 * verderben die Gasschätzung des ganzen Flugs. Maßstab ist der Median der 6 s ringsum; echte Einbrüche bleiben unter 20 %.
 */
export function believable(list) {
  const good = list.filter(r => r.value !== null); if (good.length < 10) return list;
  const mids = new Map(); let lo = 0, hi = 0;
  for (let s = Math.floor(good[0].t); s <= good.at(-1).t; s++) { while (lo < good.length && good[lo].t < s - 3) lo++; while (hi < good.length && good[hi].t <= s + 3) hi++; if (hi > lo) mids.set(s, median(good.slice(lo, hi).map(r => r.value))); }
  return list.map(r => { const m = r.value !== null && mids.get(Math.floor(r.t)); return m && Math.abs(r.value - m) > .25 * m ? { ...r, value: null, conf: 0 } : r; });
}

/**
 * Drehgeschwindigkeit des Bildes (°/s) und Abstürze: Taumeln über 700 °/s, dem binnen zwei Sekunden Disarm oder ein stehendes
 * Bild folgt. Gewollte Rollen und Flips sind ebenso schnell, aber danach wird weitergeflogen.
 * An drei echten Flügen vergehen vom Taumeln bis zum Disarm 0,8 bis 2,4 s.
 */
export function tumbles(motion, armed, still, n) {
  const spin = new Float32Array(n), rate = motion.map(m => m.conf > .3 ? Math.hypot(m.roll, m.pitch, m.yaw) : 0);
  // ein einzelnes wildes Bild ist ein Messfehler: es zählt der kleinere Wert zweier Nachbarn
  for (let i = 0; i < motion.length; i++) { const v = Math.max(Math.min(rate[i], rate[i - 1] ?? 0), Math.min(rate[i], rate[i + 1] ?? 0)), a = Math.round(motion[i].t * RATE), b = Math.round((motion[i + 1]?.t ?? motion[i].t + .04) * RATE); for (let k = a; k < b && k < n; k++) spin[k] = v; }
  const crashes = [], quiet = .35 * RATE;
  for (let i = 0; i < n; i++) {
    if (spin[i] < 600 || !armed[i]) continue;
    let from = i, last = i, top = 0;
    for (let k = i; k < n && k - last < quiet; k++) if (spin[k] >= 600) { last = k; top = Math.max(top, spin[k]); }
    while (from > 0 && i - from < .4 * RATE && spin[from - 1] > 300) from--;
    let off = i; while (off < n && armed[off] && off < last + 2 * RATE) off++;
    let rest = last; while (rest < Math.min(n, last + 1.5 * RATE) && !(still[rest] && still[Math.min(n - 1, rest + RATE - 1)])) rest++;
    const gone = off < n && !armed[off], lies = rest < Math.min(n, last + 1.5 * RATE);
    if (top >= 700 && last - i > .1 * RATE && (gone || lies)) crashes.push({ from, to: gone ? off : Math.min(n, last + Math.round(.5 * RATE)) });
    i = Math.max(last, i);
  }
  // Kurzes Taumeln (wenige Bilder bei 30 fps): Disarm nach über 380 °/s ist auch ein Absturz; vor Landungen blieb es stets unter 250.
  for (let z = 1; z < n; z++) if (armed[z - 1] && !armed[z] && !crashes.some(c => c.to >= z - 50 && c.from < z)) {
    let from = -1; for (let k = Math.max(0, z - 2 * RATE); k < z; k++) if (spin[k] >= 380 && armed[k]) { from = k; break; }
    if (from >= 0) crashes.push({ from: Math.max(0, Math.min(from, z - 500)), to: z });
  }
  // Die Motoren heulen schon auf, bevor das Bild wild wird: mindestens 0,9 s bis zum Disarm
  for (const c of crashes) while (c.from > 0 && c.to - c.from < 900 && armed[c.from - 1]) c.from--;
  crashes.sort((a, b) => a.from - b.from);
  return { spin, crashes };
}

/**
 * Zeiten ohne jedes OSD: Beim Disarmen ersetzt die Statistik die Werte. Zählt nur bei sonst gut lesbarem OSD
 * (80 % der 5 s davor), sonst wäre jede Störung ein Disarm. Einzelne Treffer im Rauschen gelten nicht als OSD.
 * shortcut: Ein Bildausfall ab 0,6 s im Flug gilt auch als aus; trennen erst, wenn das jemand hört (STATS lesen).
 */
export function osdGone(osd, duration) {
  const seen = new Map();
  for (const kind of ['throttle', 'current', 'voltage', 'voltage2', 'timer']) for (const r of osd[kind] ?? []) seen.set(r.t, seen.get(r.t) || r.value !== null);
  const all = [...seen].sort((a, b) => a[0] - b[0]), good = [], gone = [];
  if (all.length < 10) return gone;
  const frame = (all.at(-1)[0] - all[0][0]) / (all.length - 1);
  for (let i = 0; i < all.length; i++) if (all[i][1] && all.slice(Math.max(0, i - 4), i + 5).filter(x => x[1]).length >= 5) good.push(all[i][0]);
  const clear = (a, b) => { const w = all.filter(x => x[0] >= a && x[0] <= b); return w.length > 0 && w.filter(x => x[1]).length >= .8 * w.length; };
  for (let i = 0, back = 0; i <= good.length; i++) { // back: seit wann das OSD wieder da ist
    const a = good[i - 1], b = good[i];
    if (a === undefined || b === undefined) {
      if (a !== undefined && duration - a - frame >= .4 && clear(Math.max(back, a - 5), a)) gone.push([a + frame, duration]);
    } else if (b - a >= .6) {
      if (clear(Math.max(back, a - 5), a)) gone.push([a + frame, Math.max(a + frame, b - .5)]);
      back = b;
    } // nach dem Armen kommen die Werte erst ~0,5 s später
  }
  return gone;
}

/**
 * Zeiten mit laufenden Motoren aus der Flugzeit im OSD. Läuft sie, bleibt „Uhr minus Flugzeit“ gleich; steht
 * sie, wächst der Abstand. Gesucht werden Phasen mit gleichem Abstand, daher stören einzelne Lesefehler
 * nicht, und unlesbare Strecken überbrücken sich von selbst. null = Flugzeit fehlt oder läuft nie.
 */
export function armedPhases(timer, duration) {
  let left = (timer ?? []).filter(r => r.value !== null).map(r => ({ t: r.t, v: r.value, o: r.t - r.value }));
  const phases = [], width = 1.2; // eine Anzeigesekunde plus OSD-Raster
  for (;;) {
    let best = { score: 0 };
    const order = [...left].sort((a, b) => a.o - b.o), count = new Map();
    for (let i = 0, j = 0; j < order.length; j++) {
      count.set(order[j].v, (count.get(order[j].v) ?? 0) + 1);
      for (; order[j].o - order[i].o > width; i++) { const c = count.get(order[i].v) - 1; if (c) count.set(order[i].v, c); else count.delete(order[i].v); }
      const score = count.size + (j - i) / 1e6; // bei gleich vielen Sekunden zählt die Zahl der Lesungen
      if (score > best.score) best = { score, from: order[i].o };
    }
    if (best.score < 3) break;
    // Zufällig passende Lesefehler weit weg von der Phase gehören nicht dazu
    const fit = left.filter(r => r.o >= best.from && r.o <= best.from + width);
    let group = [], run = [], groupSecs = new Set(), secs = new Set();
    for (const r of fit) {
      if (run.length && r.t - run.at(-1).t > 6) { run = []; secs = new Set(); }
      run.push(r); secs.add(r.v);
      if (secs.size > groupSecs.size) { group = run; groupSecs = secs; }
    }
    if (groupSecs.size < 3) { const drop = new Set(fit); left = left.filter(r => !drop.has(r)); continue; }
    const a = group[0], b = group.at(-1);
    phases.push({ o: best.from, a, b });
    left = left.filter(r => r.t < a.t || r.t > b.t);
  }
  phases.sort((x, y) => x.a.t - y.a.t);
  const out = [];
  let last = null;
  for (const p of phases) {
    const to = Math.min(duration, Math.max(p.b.t, p.o + p.b.v + 1));
    // Gleicher Abstand wie zuvor: dieselbe Phase, die Uhr im Copter darf dabei langsam wegdriften
    if (last && Math.abs(p.o - last.o) < 1) out.at(-1)[1] = to;
    else {
      // Beginn: erster Tick minus die Sekunden seit dem davor angezeigten Stand
      const before = left.filter(r => r.t < p.a.t && r.v <= p.a.v).slice(-9).map(r => r.v), v0 = last?.b.v ?? (before.length > 2 ? median(before) : 0);
      out.push([Math.max(0, last ? last.o + last.b.v + 1 : 0, p.o + Math.min(v0, p.a.v)), to]);
    }
    last = p;
  }
  // Endet das Video kurz nach der letzten Lesung, ist kein Abschalten belegt
  if (out.length && duration - out.at(-1)[1] < 1.5) out.at(-1)[1] = duration;
  return out.length ? out : null;
}

/**
 * Gas allein aus der Bildbewegung, je Bild. Grobe Schätzung: gegen echten Motorton und echtes Gas (9 Clips)
 * liegt die Korrelation im Mittel nur bei 0,2. Belegt ist vor allem: Hochziehen und Nicken kosten Leistung.
 * Die Bewegung gibt den Rhythmus vor, Mitte und Streuung stammen aus echten Flügen; ruhige Clips bleiben ruhig.
 */
export function motionThrottle(mo, active = () => true) {
  const clamp = v => Math.max(-1, Math.min(1, v || 0)), step = mo.length > 1 ? (mo.at(-1).t - mo[0].t) / (mo.length - 1) : 1;
  const smooth = (a, sec) => {
    const w = Math.max(1, Math.round(sec / step)), c = [0];
    for (const v of a) c.push(c.at(-1) + v);
    return a.map((_, i) => { const x = Math.max(0, i - w), y = Math.min(a.length, i + w + 1); return (c[y] - c[x]) / (y - x); });
  };
  const pitch = mo.map(m => clamp(m.pitch / 300)), up = smooth(pitch, .12), climb = smooth(pitch, 1), nod = smooth(pitch.map(Math.abs), .32);
  const flow = smooth(mo.map(m => clamp(m.shift / step / 3.6)), .48), roll = smooth(mo.map(m => Math.abs(clamp(m.roll / 400))), .32);
  const score = mo.map((_, i) => .09 * up[i] + .22 * climb[i] + .25 * nod[i] + .12 * flow[i] - .19 * roll[i]);
  const used = score.filter((_, i) => active(mo[i].t)), n = used.length || 1, mean = used.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(used.reduce((a, v) => a + (v - mean) ** 2, 0) / n);
  return score.map(v => Math.min(.75, Math.max(0, .25 + .19 * (v - mean) / Math.max(sd, .03))));
}

function correlateLag(model, meas, valid, sign, max = .5) {
  let best = { lag: 0, r: -1 }, zero = 0;
  for (let L = 0; L <= max * RATE; L += 5) {
    let sa = 0, sb = 0, aa = 0, bb = 0, ab = 0, c = 0;
    for (let k = 0; k + L < meas.length; k += 10) if (valid[k + L]) {
      const a = model[k], b = sign * meas[k + L]; sa += a; sb += b; aa += a * a; bb += b * b; ab += a * b; c++;
    }
    const r = (ab - sa * sb / c) / Math.sqrt((aa - sa * sa / c) * (bb - sb * sb / c));
    if (L === 0) zero = r;
    if (r > best.r) best = { lag: L / RATE, r };
  }
  return { ...best, r0: zero };
}

export const DEFAULTS = { size: 'auto', blades: 3, cells: 0, motorDb: 0, windDb: 0, idleDb: 24, lagMs: null, corrections: [] };
// Anzeigeverzug von Strom und Spannung, wenn kein Gaswert zum Messen vorliegt (gemessen am Testvideo).
const DEFAULT_LAG = { current: .16, voltage: .26 };
const LEAD = .2; // davon Tiefpass der Spannungsanzeige in s, per Vorhalt ausgeglichen (am Testvideo: Korrelation 0,77 → 0,84)
const POLAR = 2; // Zeitkonstante der Akku-Polarisation in s; Anteil etwa so groß wie der ohmsche
// Je Größe: typisches Gas im Reiseflug (5 Zoll und Whoop aus dem OSD je eines echten Flugs, 3 Zoll angenommen) und
// mittlerer Motorstrom als Anteil am Vollgasstrom des Modells (5 Zoll an 6S: 15 A; drei echte Flüge lagen bei 8, 20 und 27 A). Letzterer eicht
// den Innenwiderstand, wenn das OSD keinen Strom zeigt.
const FLIGHT = { 5: { cruise: .25, load: .085 }, 3: { cruise: .3, load: .09 }, whoop: { cruise: .43, load: .2 } };

export function buildState(analysis, settings = {}) {
  const s = { ...DEFAULTS, ...settings }, n = Math.ceil(analysis.duration * RATE), notes = [];
  const osd = analysis.osd ?? {};
  // Handkorrekturen ersetzen OSD-Werte im markierten Bereich
  const read = kind => {
    const fix = s.corrections.filter(c => c.kind === kind), base = osd[kind] ?? [];
    if (!fix.length) return base;
    const kept = base.filter(r => !fix.some(c => r.t >= c.from && r.t <= c.to)), step = .04;
    // Wo sich Korrekturen überlappen, gilt die spätere
    fix.forEach((c, i) => { for (let t = c.from; t <= c.to; t += step) if (!fix.some((l, k) => k > i && t >= l.from && t <= l.to)) kept.push({ t, value: c.value, conf: 1 }); });
    return kept.sort((a, b) => a.t - b.t);
  };
  // Handeingaben zählen nur für ihr eigenes Feld als ausreichend
  // Zell- und Packspannung zugleich im Bild: ergibt die Zellenzahl, und die Packspannung füllt Leselücken
  const pack = osd.voltage2;
  let paired = 0;
  if (pack) {
    const ratio = osd.voltage.flatMap((r, i) => r.value && pack[i]?.value ? [pack[i].value / r.value] : []), m = Math.round(median(ratio));
    if (ratio.length > 5 && m > 1 && m < 9) paired = m;
  }
  const cellVolts = () => {
    const at = new Map(paired ? pack.map(x => [x.t, x.value]) : []);
    const r = read('voltage').map(x => x.value === null && at.get(x.t) ? { ...x, value: at.get(x.t) / paired } : x);
    // Einzelne Fehllesungen (3,66 als 3,88) heben sonst die Leerlaufspannung für den ganzen Flug
    const ok = r.filter(x => x.value !== null), limit = .03 * median(ok.map(x => x.value));
    const wrong = new Set(ok.filter((x, i) => Math.abs(x.value - median(ok.slice(Math.max(0, i - 7), i + 8).map(y => y.value))) > limit));
    return r.map(x => wrong.has(x) ? { ...x, value: null } : x);
  };
  const enough = (kind, r) => {
    const ok = r.filter(x => x.value !== null).length;
    return ok >= 3 && (ok > r.length * .15 || s.corrections.some(c => c.kind === kind));
  };
  const data = Object.fromEntries(['throttle', 'current', 'voltage'].map(k => [k, k === 'voltage' ? believable(cellVolts()) : read(k)]).filter(([k, r]) => enough(k, r)));
  for (const [k, name] of [['throttle', 'Gas'], ['current', 'Strom'], ['voltage', 'Spannung']]) if (!data[k]) notes.push(`${name}: nicht zuverlässig lesbar`);

  // Zellenzahl
  const vmax = data.voltage ? quant(data.voltage.filter(r => r.value !== null).map(r => r.value), .98) : 0;
  const perCell = vmax < 4.6;
  const cells = s.cells || paired || (vmax && !perCell ? Math.max(2, Math.ceil(vmax / 4.4)) : 6);
  if (paired) notes.push(`${paired}S aus Zell- und Packspannung abgeleitet`);
  else if (!s.cells) notes.push(vmax && !perCell ? `${cells}S aus Packspannung abgeleitet` : 'Zellenzahl nicht ablesbar, 6S angenommen');
  const size = String(s.size) in FLIGHT ? String(s.size) : cells <= 2 ? 'whoop' : '5', sizeAssumed = !(String(s.size) in FLIGHT);
  const q = quad({ cells, blades: s.blades, size });
  q.size = size;

  // Bewegung auf Raster
  const mo = analysis.motion, axis = k => resample(mo.map(m => [m.t, m[k]]), n, 0, 1e9).v;
  const roll = axis('roll'), pitch = axis('pitch'), yaw = axis('yaw');
  // „Steht": Bild über mindestens 0,7 s praktisch unbewegt
  const still = new Uint8Array(n);
  for (let i = 0, j = 0; i < mo.length; i++) {
    if (!(mo[i].conf > .6 && mo[i].shift < .004)) { j = i + 1; continue; }
    if (mo[i].t - mo[j].t >= .7) still.fill(1, Math.floor(mo[j].t * RATE), Math.ceil(mo[i].t * RATE));
  }
  const blind = !data.throttle && !data.current && !data.voltage;

  const slowest = slowestRefresh(Object.values(data)), k = Object.fromEntries(Object.entries(data).map(([key, r]) => [key, knots(r, slowest)]));
  const gap = kind => Math.max(.5, 1.6 * k[kind].period); // manche OSD zeichnen nur etwa einmal pro Sekunde neu
  const thr = data.throttle && resample(k.throttle.pts.map(([t, v, held]) => [t, v / 100, held]), n, 0, gap('throttle'));
  const scale = perCell ? 1 : 1 / cells;
  const vPts = k.voltage?.pts.map(([t, v, held]) => [t, v * scale, held]);
  let lag = { current: s.lagMs !== null ? s.lagMs / 1000 : DEFAULT_LAG.current, voltage: s.lagMs !== null ? s.lagMs / 1000 : DEFAULT_LAG.voltage };
  let lagInfo = s.lagMs !== null ? 'manuell' : 'Vorgabewert';
  let volt = vPts && resample(vPts, n, 0, gap('voltage')), curr = data.current && resample(k.current.pts, n, 0, gap('current'));

  const ones = new Float32Array(n).fill(1), active = Float32Array.from(still, x => x ? .1 : 1), armed = new Uint8Array(n).fill(1);
  let phases = armedPhases(osd.timer, analysis.duration), armedInfo = phases && 'Flugzeit im OSD';
  if (!phases && blind) {
    // Ohne OSD: ein mindestens 3 s stehendes Bild heißt Motoren aus (am echten Ton geprüft); im Flug steht es nie so lange
    const on = [];
    let from = 0;
    for (let i = 0; i < n; i++) if (still[i]) {
      let e = i;
      while (e < n && still[e]) e++;
      // Hochlaufen vor dem Abheben und Leerlauf nach dem Aufsetzen gehören noch zum Flug
      if (e - i >= 3 * RATE) { const end = i ? i / RATE + .5 : 0; if (end > from) on.push([from, end]); from = e < n ? e / RATE - .8 : Infinity; }
      i = e;
    }
    if (from > 0) { if (from < n / RATE) on.push([from, n / RATE]); const flights = on.filter(([a, b]) => b - a > 2.5); if (flights.length) { phases = flights; armedInfo = 'Stillstand im Bild'; } } // kürzer: nur angestoßen; ganz ohne Flug bleibt es beim Leerlauf
  }
  if (phases) { armed.fill(0); for (const [a, b] of phases) armed.fill(1, Math.round(a * RATE), Math.round(b * RATE)); }
  const gone = blind ? [] : osdGone(osd, analysis.duration);
  for (const [a, b] of gone) armed.fill(0, Math.round(a * RATE), Math.round(b * RATE));
  if (gone.length) { // Anzeige und Auskunft sollen zeigen, was wirklich gilt
    phases = [];
    for (let i = 0; i < n; i++) if (armed[i] && !armed[i - 1]) { let e = i; while (e < n && armed[e]) e++; phases.push([i / RATE, e / RATE]); i = e; }
    armedInfo ??= 'OSD verschwindet beim Disarmen';
  }
  for (const c of s.corrections) if (c.kind === 'off' || c.kind === 'on') armed.fill(c.kind === 'on' ? 1 : 0, Math.max(0, Math.round(c.from * RATE)), Math.round(c.to * RATE));
  const packAt = () => Float32Array.from({ length: n }, (_, i) => (volt ? volt.v[i] : 3.8) * cells);

  let lagFit = null;
  if (thr && (curr || volt) && s.lagMs === null) {
    // Verzug messen: gerechneter Strom aus dem Gaswert gegen angezeigten Strom und Spannungseinbruch
    const probe = simulate(q, { throttle: thr.v, volts: packAt(), load: ones, roll, pitch, yaw, active, armed }).amps;
    lagFit = {};
    if (curr) lagFit.current = correlateLag(probe, curr.v, curr.valid, 1);
    if (volt) { const b = baseline(volt.v); lagFit.voltage = correlateLag(probe, Float32Array.from(volt.v, (v, i) => b[i] - v), volt.valid, 1); }
    for (const [key, f] of Object.entries(lagFit)) if (f.r > .6) { lag[key] = f.lag; lagInfo = 'gemessen'; }
  }
  if (curr) curr = resample(k.current.pts, n, lag.current, gap('current'));
  const lead = curr ? 0 : Math.min(LEAD, lag.voltage); // den Vorhalt übernimmt unten das Akkumodell
  if (volt) volt = resample(vPts, n, lag.voltage - lead, gap('voltage'));

  // Grundstrom: Anzeige bei Nullgas nach Abklingen; enthält Elektronik und Sensorversatz.
  let base = 1.5, baseInfo = 'angenommen';
  if (thr && curr) {
    const z = [];
    for (let i = 0, run = 0; i < n; i++) { run = thr.valid[i] && thr.v[i] < .02 ? run + 1 : 0; if (run > .4 * RATE && i % 20 === 0) z.push(curr.v[i]); }
    if (z.length > 10) { base = Math.max(.5, quant(z, .2) - 4 * steady(q, q.idle, 3.7 * cells).battery); baseInfo = 'aus Nullgas-Phasen'; }
  }

  // Akku: Innenwiderstand je Zelle, Grundspannung, Einbruch
  const scaleR = 205 / (4 * steady(q, 1, 3.7 * cells).battery); // kleine Akkus haben entsprechend mehr Widerstand
  let rCell = .004 * scaleR, rInfo = 'angenommen', ocv = null, sag = new Float32Array(n);
  if (volt) {
    ocv = baseline(volt.v);
    if (curr) {
      let a = 0, b = 0, m1 = 0, m2 = 0, c = 0;
      for (let i = 0; i < n; i += 10) if (volt.valid[i] && curr.valid[i]) { m1 += curr.v[i]; m2 += ocv[i] - volt.v[i]; c++; }
      m1 /= c; m2 /= c;
      for (let i = 0; i < n; i += 10) if (volt.valid[i] && curr.valid[i]) { a += (curr.v[i] - m1) * (ocv[i] - volt.v[i] - m2); b += (curr.v[i] - m1) ** 2; }
      const fit = a / b;
      if (fit > .0008 && fit < .02) { rCell = fit; rInfo = 'aus Strom und Spannung'; }
    }
    for (let i = 0; i < n; i++) sag[i] = Math.max(0, ocv[i] - volt.v[i]);
  }
  // Ohne Strommessung: Einbruch = ohmscher Anteil (sofort) + Polarisation (träge). Beide aus der Klemmenspannung trennen.
  let lively = 0;
  const amps = new Float32Array(n);
  if (volt && !curr) {
    const seen = [];
    let up = 0, smooth = sag[0], sum = 0, count = 0;
    for (let i = 0; i < n; i++) {
      // Vorhalt gegen den Tiefpass der Spannungsanzeige
      const rise = (sag[i] - smooth) / .1; smooth += rise / RATE;
      amps[i] = Math.max(0, sag[i] + lead * rise - up);
      up += (amps[i] - up) / POLAR / RATE;
      if (armed[i] && volt.valid[i]) { sum += amps[i]; count++; if (i % 10 === 0) seen.push(sag[i]); }
    }
    if (count) {
      // Schwankt die Spannung im Flug deutlich, heißt „kein Einbruch“ wenig Gas; ist sie konstant, eher Schweben
      lively = Math.min(1, (quant(seen, .9) - quant(seen, .1)) / .1);
      rCell = Math.min(.012 * scaleR, Math.max(.002 * scaleR, sum / count / (FLIGHT[size].load * 4 * steady(q, 1, 3.7 * cells).battery))); rInfo = 'aus typischem Durchschnittsstrom';
    }
  }
  const volts = Float32Array.from({ length: n }, (_, i) => (volt ? volt.v[i] : 3.75) * cells);

  // Lastfaktor aus gemessener gegen gerechnete Leistung (Anströmung, Propeller), sonst 1.
  const load = new Float32Array(n).fill(1);
  let gain = 1;
  if (thr && curr) {
    const model = simulate(q, { throttle: thr.v, volts, load: ones, roll, pitch, yaw, active, armed }).amps, ratios = [];
    for (let i = 0; i < n; i += 20) if (curr.valid[i] && thr.valid[i] && model[i] > 8) ratios.push(Math.max(0, curr.v[i] - base) / model[i]);
    if (ratios.length > 20) gain = Math.min(1.6, Math.max(.6, median(ratios)));
    q.kq *= gain;
    let a = 1, b = 1; const c = 1 - Math.exp(-1 / RATE / .3);
    for (let i = 0; i < n; i++) { const w = 6, seen = curr.valid[i] && thr.valid[i]; a += ((seen ? Math.max(0, curr.v[i] - base) : model[i] * gain) - a) * c; b += (model[i] * gain - b) * c; load[i] = Math.min(1.35, Math.max(.65, (a + w) / (b + w))); }
  }

  // Gas je Zeitpunkt: gemessen → aus Strom → aus Spannungseinbruch → nur Bildbewegung
  const throttle = new Float32Array(n), source = new Uint8Array(n), conf = new Float32Array(n);
  const guess = resample(motionThrottle(mo, t => armed[Math.min(n - 1, Math.floor(t * RATE))]).map((v, i) => [mo[i].t, v]), n, 0, 1e9).v;
  const hover = 4 * steady(q, duty(q, FLIGHT[size].cruise * .88), 3.75 * cells).battery, idleA = 4 * steady(q, q.idle, 3.75 * cells).battery;
  for (let i = 0; i < n; i++) {
    let v, src, c;
    if (!armed[i]) { v = 0; src = 0; c = .9; }
    else if (thr?.valid[i]) { v = thr.v[i]; src = 1; c = .95; }
    else if (curr?.valid[i]) { v = throttleForCurrent(q, Math.max(0, curr.v[i] - base), volts[i], load[i]); src = 2; c = .7; }
    else if (volt?.valid[i]) {
      const rest = still[i] ? idleA : hover + (idleA - hover) * lively;
      v = throttleForCurrent(q, rest + amps[i] / rCell, volts[i]); src = 3; c = .45;
    } else { v = still[i] ? 0 : Math.min(1, guess[i] * FLIGHT[size].cruise / .25); src = 4; c = .15; }
    throttle[i] = v; source[i] = src; conf[i] = c;
  }
  // Quellenwechsel überblenden, damit Lücken keinen Sprung im Gas erzeugen
  for (let i = 1, off = 0; i < n; i++) {
    const raw = throttle[i];
    if (source[i] !== source[i - 1]) off = throttle[i - 1] - raw;
    off *= Math.exp(-1 / RATE / .08);
    throttle[i] = armed[i] ? Math.min(1, Math.max(0, raw + off)) : 0;
  }
  const sim = simulate(q, { throttle, volts, load, roll, pitch, yaw, active, armed }), wild = tumbles(mo, armed, still, n);

  // Fluggeschwindigkeit als träge Schätzung aus Gesamtschub; nur für Windrauschen
  const air = new Float32Array(n), full = 4 * steady(q, 1, 3.8 * cells).w ** 2;
  for (let i = 1; i < n; i++) {
    let w2 = 0;
    for (let m = 0; m < 4; m++) w2 += sim.omega[m][i] ** 2;
    const target = still[i] || !armed[i] ? 0 : 32 * Math.sqrt(w2 / full);
    air[i] = air[i - 1] + (target - air[i - 1]) / RATE / .9;
  }
  const on = armed.reduce((a, v) => a + v, 0) || 1, share = [1, 2, 3, 4].map(x => source.reduce((a, v) => a + (v === x), 0) / on);
  // Güte für die Oberfläche: wie direkt das Gas bekannt ist
  const quality = share[0] * .95 + share[1] * .75 + share[2] * .5 + share[3] * .15, best = share.indexOf(Math.max(...share));
  const qualityText = ['Gas direkt aus dem OSD', 'Gas aus dem Strom berechnet', 'Gas aus dem Spannungseinbruch geschätzt', 'Kein lesbares OSD: Lastwechsel sind nur eine lebendige Schätzung aus der Bildbewegung, nicht das echte Gas'][best]
    + (best < 3 && share[best] < .85 ? ', mit Lücken' : '');
  return {
    n, q, cells, throttle, volts, load, source, conf, roll, pitch, yaw, armed, air, sag, ocv, volt, curr, ...wild, ...sim,
    info: { size, sizeAssumed, cells, cellsAssumed: !s.cells && !paired && (perCell || !vmax), armed: phases, armedInfo, mode: ['gas', 'strom', 'spannung', 'bild'][best], quality, qualityText, lag, lagInfo, lagFit, baseCurrent: base, baseInfo, rCell, rInfo, loadGain: gain, share, notes, period: k.throttle?.period ?? k.current?.period ?? k.voltage?.period ?? null },
  };
}
