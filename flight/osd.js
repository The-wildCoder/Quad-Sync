// OSD-Lesung: findet Strom (A), Spannung (V) und Gas (Drosselsymbol) in der analogen
// Betaflight-Schrift und liest sie je Bild. Bewertet wird per normierter Kreuzkorrelation (NCC).
import { readFileSync } from '../web-flight.js';

const FONT = JSON.parse(readFileSync(new URL('./glyphs.json', import.meta.url)));
const TW = FONT.w, TH = FONT.h, CLASSES = '0123456789.';
/** Fenster in der Zeichenzelle samt normierter Vorlagen. */
function makeWindow(glyphs, x0, x1, y0, y1) {
  const n = (x1 - x0) * (y1 - y0), t = {};
  for (const [ch, src] of Object.entries(glyphs)) {
    const o = t[ch] = new Float32Array(n);
    let m = 0, s = 0, k = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m += o[k++] = src[y * TW + x];
    m /= n;
    for (let i = 0; i < n; i++) { o[i] -= m; s += o[i] * o[i]; }
    s = Math.sqrt(s) || 1;
    for (let i = 0; i < n; i++) o[i] /= s;
  }
  return { x0, x1, y0, y1, n, t, buf: new Float32Array(n) };
}
// full: Symbole; core: Ziffern ohne Hintergrundrand. Betaflight liefert mehrere Schriften, die Zellmaße sind gleich.
const FONTS = {
  normal: { full: makeWindow(FONT.glyphs, 3, 21, 3, 33), core: makeWindow(FONT.glyphs, 6, 19, 7, 30) },
  bold: { full: makeWindow(FONT.bold, 1, 23, 1, 34), core: makeWindow(FONT.bold, 1, 23, 1, 33) },
};

/** Normierter Ausschnitt einer Zeichenzelle in win.buf; false außerhalb des Bilds oder ohne Kontrast. */
function patch(win, img, w, h, cx, cy, pitch, row) {
  const { x0, x1, y0, y1, n, buf } = win;
  let m = 0, k = 0;
  if (cx - pitch / 2 < 0 || cy - row / 2 < 0 || cx + pitch / 2 >= w - 1 || cy + row / 2 >= h - 1) return false;
  for (let y = y0; y < y1; y++) {
    const fy = cy + ((y + .5) / TH - .5) * row, b = fy | 0, v = fy - b;
    for (let x = x0; x < x1; x++) {
      const fx = cx + ((x + .5) / TW - .5) * pitch, a = fx | 0, u = fx - a, i = b * w + a;
      m += buf[k++] = (img[i] * (1 - u) + img[i + 1] * u) * (1 - v) + (img[i + w] * (1 - u) + img[i + w + 1] * u) * v;
    }
  }
  m /= n;
  let s = 0;
  for (let i = 0; i < n; i++) { buf[i] -= m; s += buf[i] * buf[i]; }
  if (s < n * 16) return false;
  s = 1 / Math.sqrt(s);
  for (let i = 0; i < n; i++) buf[i] *= s;
  return true;
}
function match(win, ch) { const { n, buf } = win, t = win.t[ch]; let s = 0; for (let i = 0; i < n; i++) s += buf[i] * t[i]; return s; }

/** Bestes Zeichen einer Zelle mit kleiner Lagesuche (Zeilenzittern der Analogübertragung). */
function classify(img, w, h, cx, cy, g, classes = CLASSES) {
  const best = new Float32Array(classes.length).fill(-1), st = g.pitch / 25, win = FONTS[g.font][CLASSES.includes(classes) ? 'core' : 'full'];
  let top = -1, tx = 0, ty = 0;
  const look = (dx, dy) => {
    if (!patch(win, img, w, h, cx + dx * st, cy + dy * st, g.pitch, g.row)) return;
    for (let c = 0; c < classes.length; c++) { const r = match(win, classes[c]); if (r > best[c]) best[c] = r; if (r > top) { top = r; tx = dx; ty = dy; } }
  };
  for (const dy of [-.8, .8]) for (const dx of [-3, -1.5, 0, 1.5, 3]) look(dx, dy);
  const x0 = tx, y0 = ty; // Feinsuche: bei kleinen Bildern trennt ein halber Punkt 5 von 9
  for (const [dx, dy] of [[0, -.8], [0, .8], [-.75, 0], [.75, 0], [-.75, y0 < 0 ? .8 : -.8], [.75, y0 < 0 ? .8 : -.8]]) look(x0 + dx, y0 + dy);
  let i = 0;
  for (let c = 1; c < classes.length; c++) if (best[c] > best[i]) i = c;
  return { ch: classes[i], score: best[i], all: best };
}

/** Suche einer Symbolvorlage im zeitlichen Mittelbild über Größe und Seitenverhältnis. */
function searchSymbol(mean, w, h, glyph, geos, box) {
  if (!geos.length) return []; // Bild zu schmal für lesbare Schrift
  const { full } = FONTS[geos[0].font], { x0: X0, x1: X1, y0: Y0, y1: Y1 } = full, t = full.t[glyph], idx = [];
  for (let y = 1; y < Y1 - Y0; y += 3) for (let x = 0; x < X1 - X0; x += 2) idx.push(y * (X1 - X0) + x);
  // Integralbilder für einen schnellen Kontrastfilter
  const I = new Float64Array((w + 1) * (h + 1)), Q = new Float64Array(I.length);
  for (let y = 0; y < h; y++) {
    let a = 0, b = 0;
    for (let x = 0; x < w; x++) {
      const v = mean[y * w + x]; a += v; b += v * v;
      I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + a; Q[(y + 1) * (w + 1) + x + 1] = Q[y * (w + 1) + x + 1] + b;
    }
  }
  const area = (S, x0, y0, x1, y1) => S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0];
  const [bx0, by0, bx1, by1] = box ?? [0, 0, w, h];
  let hits = [];
  for (const g of geos) {
    const off = idx.map(i => {
      const x = i % (X1 - X0) + X0, y = (i / (X1 - X0) | 0) + Y0;
      return Math.round(((y + .5) / TH - .5) * g.row) * w + Math.round(((x + .5) / TW - .5) * g.pitch);
    });
    const tv = idx.map(i => t[i]), tm = tv.reduce((a, b) => a + b) / tv.length;
    let tn = 0;
    for (let i = 0; i < tv.length; i++) { tv[i] -= tm; tn += tv[i] ** 2; }
    tn = Math.sqrt(tn);
    // Vorprüfung mit jedem fünften Punkt; verwirft fast alles in Bildern ohne OSD
    const few = off.filter((_, i) => i % 5 === 0), fv = tv.filter((_, i) => i % 5 === 0), fm = avg(fv);
    let fn = 0;
    for (let i = 0; i < fv.length; i++) { fv[i] -= fm; fn += fv[i] ** 2; }
    fn = Math.sqrt(fn);
    const mx = Math.ceil(g.pitch / 2) + 1, my = Math.ceil(g.row / 2) + 1, wx = Math.round(g.pitch * .3), wy = Math.round(g.row * .3), st = g.pitch < 17 ? 1 : 2; // kleine Schrift braucht feinere Schritte
    for (let y = Math.max(my, by0 | 0); y < Math.min(h - my, by1); y += st) for (let x = Math.max(mx, bx0 | 0); x < Math.min(w - mx, bx1); x += st) {
      const n = 4 * wx * wy, a = area(I, x - wx, y - wy, x + wx, y + wy) / n;
      if (area(Q, x - wx, y - wy, x + wx, y + wy) / n - a * a < 100) continue;
      const o = y * w + x;
      let s = 0, q = 0, c = 0;
      for (let i = 0; i < few.length; i++) { const v = mean[o + few[i]]; s += v; q += v * v; c += v * fv[i]; }
      if (!(c > .25 * fn * Math.sqrt(Math.max(0, q - s * s / few.length)))) continue;
      s = q = c = 0;
      for (let i = 0; i < off.length; i++) { const v = mean[o + off[i]]; s += v; q += v * v; c += v * tv[i]; }
      const sd = Math.sqrt(Math.max(0, q - s * s / off.length));
      if (sd > 0 && c / sd / tn > .5) hits.push({ x, y, ...g, score: c / sd / tn });
    }
  }
  hits.sort((a, b) => b.score - a.score);
  const kept = [];
  for (const c of hits) {
    if (kept.length >= 12) break;
    if (!kept.some(k => Math.abs(k.x - c.x) < 6 && Math.abs(k.y - c.y) < 6)) kept.push(c);
  }
  return kept.map(c => {
    let best = { ...c, score: -1 };
    for (const range of [[2, 1, .04], [.6, .5, .015]]) {
      const b0 = best.score < 0 ? c : best;
      for (let sy = -2; sy <= 2; sy++) for (let sx = -2; sx <= 2; sx++) {
        const pitch = b0.pitch * (1 + sx * range[2]), row = b0.row * (1 + sy * range[2]);
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const x = b0.x + dx * range[1], y = b0.y + dy * range[1];
          if (patch(full, mean, w, h, x, y, pitch, row)) { const s = match(full, glyph); if (s > best.score) best = { ...c, x, y, pitch, row, score: s }; }
        }
      }
    }
    return best;
  });
}

const allGeos = (w, font) => {
  const out = [];
  for (let p = Math.max(9, w / 64); p <= w / 24; p *= 1.07) for (const a of [1.05, 1.2, 1.35, 1.5, 1.65, 1.8]) out.push({ pitch: p, row: p * a, font });
  return out;
};
const LIMITS = { current: 3, voltage: 2 };

const DIGITS = '0123456789';
/** Bilder, in denen das Symbol wirklich zu sehen ist (OSD fehlt vor dem Start, auf Statistikseiten, bei Bildausfall). */
const visible = (samples, w, h, c, glyph) => samples.filter(s => classify(s, w, h, c.x, c.y, c, glyph).score > .55);
const thin = (a, n) => a.filter((_, i) => i % Math.max(1, Math.ceil(a.length / n)) === 0);
const span = (lo, hi, n) => Array.from({ length: n }, (_, i) => lo + (hi - lo) * i / (n - 1));
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;

function bestOf(list, f) { let b = { score: -1 }; for (const item of list) { const score = f(item); if (score > b.score) b = { item, score }; } return b; }

/** Prüft an echten Bildern, ob links der Einheit eine Zahl mit Dezimalpunkt steht. */
function numericLayout(samples, w, h, c, kind, glyph) {
  const seen = visible(samples, w, h, c, glyph);
  if (seen.length < Math.max(3, samples.length * .08)) return null;
  // Eine 4 oder 0 ähnelt dem A: passt eine Ziffer besser, steht hier keine Einheit.
  if (seen.filter(s => classify(s, w, h, c.x, c.y, c, glyph + DIGITS).ch !== glyph).length > seen.length / 2) return null;
  // Das Symbol allein bestimmt die Zellmaße zu grob. Der Dezimalpunkt steht fest: sein Abstand liefert die Zellbreite.
  const mean = new Float32Array(w * h);
  for (const s of seen) for (let i = 0; i < mean.length; i++) mean[i] += s[i] / seen.length;
  const { core } = FONTS[c.font];
  let g = c, point = 0, top = .6;
  for (const n of [2, 3]) for (const a of span(.84, 1.2, 38)) for (let dy = -5; dy <= 5; dy++) {
    const pitch = c.pitch * a;
    if (!patch(core, mean, w, h, c.x - n * pitch, c.y + dy, pitch, c.row)) continue;
    const r = match(core, '.');
    if (r > top) { top = r; point = n; g = { ...c, pitch }; }
  }
  if (!point) return null;
  // Zeilenhöhe und Lage an den Ziffern selbst, danach alles fein
  const rate = (q, set) => avg([1, 2, 3, 4].slice(0, point + 1).flatMap(i => set.map(s => classify(s, w, h, q.x - i * q.pitch, q.y, q, i === point ? '.' : DIGITS).score)));
  const search = (set, list) => { const b = bestOf(list, q => rate(q, set)); g = b.item; return b.score; }, e = c.pitch / 25;
  if (search(thin(seen, 6), span(.82, 1.1, 8).flatMap(k => span(-4, 6, 6).map(d => ({ ...g, row: c.row * k, y: c.y + d * e })))) < .55) return null;
  search(thin(seen, 12), span(.985, 1.015, 5).flatMap(k => span(.97, 1.03, 3).flatMap(m => [-1, 0, 1].map(d => ({ ...g, pitch: g.pitch * k, row: g.row * m, y: g.y + d * e })))));
  const some = thin(seen, 24), cells = Array.from({ length: 6 }, (_, i) => some.map(s => classify(s, w, h, g.x - (i + 1) * g.pitch, g.y, g)));
  const share = (i, f) => cells[i - 1].filter(f).length / some.length, digit = i => share(i, r => r.ch !== '.' && r.score > .65);
  if (share(point, r => r.ch === '.' && r.score > .6) < .5) return null;
  let ok = digit(point + 1);
  for (let i = 1; i < point; i++) ok = Math.min(ok, digit(i));
  if (ok < .4) return null;
  let ints = 1;
  // Zehnerstelle der Spannung ist 1 bis 3; das Batteriesymbol davor sieht sonst wie 0 oder 8 aus
  const tens = i => share(i, r => '123'.includes(r.ch) && r.score > .65) > .3;
  while (ints < LIMITS[kind] && (kind === 'current' ? g.x - (point + ints + 1.5) * g.pitch > 0 : tens(point + ints + 1))) ints++;
  return { kind, font: g.font, x: g.x, y: g.y, pitch: g.pitch, row: g.row, point, ints, score: avg(cells.slice(0, point + 1).flat().map(r => r.score)), readable: ok, seen };
}
/** Rechtsbündige Zahl hinter einem Symbol: Gas „S 74“, Flugzeit „fly 02:45“. offsets = immer belegte Zellen. */
function prefixLayout(samples, w, h, c, kind, glyph, offsets) {
  const seen = visible(samples, w, h, c, glyph);
  if (seen.length < Math.max(3, samples.length * .08)) return null;
  // Lage und Zeilenhöhe an den Ziffern ausrichten; ein halber Bildpunkt entscheidet zwischen 5/9 oder 6/8
  const set = thin(seen, 10), e = c.pitch / 25;
  c = { ...c, ...bestOf(span(.94, 1.06, 7).flatMap(k => span(-3, 5, 9).map(d => ({ ...c, row: c.row * k, y: c.y + d * e }))),
    q => avg(offsets.flatMap(i => set.map(s => classify(s, w, h, q.x + i * q.pitch, q.y, q, DIGITS).score)))).item };
  const ok = Math.min(...offsets.map(i => seen.filter(s => classify(s, w, h, c.x + i * c.pitch, c.y, c, DIGITS).score > .65).length / seen.length));
  return ok > .5 ? { kind, font: c.font, x: c.x, y: c.y, pitch: c.pitch, row: c.row, score: c.score, readable: ok } : null;
}

const SLOTS = { throttle: [1, 2, 3], timer: [1, 2, 4, 5] }; // Zellen rechts vom Symbol
export function regionOf(f) {
  const last = SLOTS[f.kind]?.at(-1), l = last ? f.x + .5 * f.pitch : f.x - (f.point + f.ints + .5) * f.pitch, r = f.x + ((last ?? 0) + .5) * f.pitch;
  return { x: Math.max(0, l), y: f.y - f.row / 2, w: r - Math.max(0, l), h: f.row };
}

function locateFont(samples, mean, w, h, font, boxes, pad) {
  const fields = {}, rank = f => f.score * f.seen.length;
  const hits = [];
  for (const [kind, glyph] of [['current', 'A'], ['voltage', 'V']]) {
    const found = [];
    for (const c of searchSymbol(mean, w, h, glyph, allGeos(w, font), pad(boxes[kind]))) {
      if (c.score < .72 || found.some(f => Math.hypot(f.x - c.x, f.y - c.y) < f.pitch / 2)) continue;
      const f = numericLayout(samples, w, h, c, kind, glyph);
      if (f) { f.unit = c.score; found.push(f); }
    }
    hits.push([kind, found]);
  }
  // Dieselbe Zahl darf nicht zwei Einheiten haben: die echte steht rechts, die falsche auf einer Ziffer davor
  const all = hits.flatMap(x => x[1]), free = f => !all.some(o => o !== f && o.kind !== f.kind && Math.abs(o.y - f.y) < f.row / 2 && Math.abs(o.x - f.x) < 3 * f.pitch && o.x > f.x);
  for (const [kind, list] of hits) {
    const found = list.filter(free);
    if (!found.length) continue;
    // Bei mehreren Spannungen die feiner aufgelöste nehmen; selten sichtbare (Statistikseite) nicht
    const most = Math.max(...found.map(f => f.seen.length)), main = found.filter(f => f.seen.length > most * .6).sort((a, b) => b.point - a.point || rank(b) - rank(a))[0];
    fields[kind] = main;
    if (kind === 'voltage') {
      const second = found.filter(f => f !== main && f.seen.filter(s => main.seen.includes(s)).length > main.seen.length * .5).sort((a, b) => rank(b) - rank(a))[0];
      if (second) fields.voltage2 = { ...second, kind: 'voltage2' };
    }
  }
  const known = [fields.current, fields.voltage].filter(Boolean).sort((a, b) => b.unit - a.unit)[0];
  for (const [kind, glyph, offsets] of [['throttle', 'T', [3]], ['timer', 'F', [1, 2, 4, 5]]]) {
    const geos = known && !boxes[kind] ? [.955, .985, 1.015, 1.045].flatMap(k => [.98, 1.03].map(m => ({ pitch: known.pitch * k, row: known.row * m, font }))) : allGeos(w, font), box = pad(boxes[kind]);
    if (box) box[0] -= boxes[kind].w; // Symbol steht links neben der markierten Zahl
    for (const c of searchSymbol(mean, w, h, glyph, geos, box)) {
      if (c.score < .65) continue;
      if (known) { c.pitch = known.pitch; c.row = known.row; }
      const f = prefixLayout(samples, w, h, c, kind, glyph, offsets);
      if (f && (!fields[kind] || f.score > fields[kind].score)) fields[kind] = f;
    }
  }
  // Zwei gleich fein aufgelöste Spannungen: die kleinere ist die Zellspannung
  if (fields.voltage2 && fields.voltage2.point === fields.voltage.point) {
    const read = f => { const v = thin(fields.voltage.seen, 9).map(i => candidates(readCells(i, w, h, f)).list[0]?.value ?? 0).sort((a, b) => a - b); return v[v.length >> 1]; };
    if (read(fields.voltage) > read(fields.voltage2)) [fields.voltage, fields.voltage2] = [{ ...fields.voltage2, kind: 'voltage' }, { ...fields.voltage, kind: 'voltage2' }];
  }
  return fields;
}

/**
 * Sucht alle Felder. boxes (optional, Pixel im Analysebild) schränkt die Suche je Feld ein,
 * wenn der Nutzer die Zahl selbst markiert hat.
 */
export function locate(samples, w, h, boxes = {}) {
  const mean = new Float32Array(w * h);
  for (const s of samples) for (let i = 0; i < mean.length; i++) mean[i] += s[i];
  for (let i = 0; i < mean.length; i++) mean[i] /= samples.length;
  const pad = b => b && [b.x - b.w * .15, b.y - b.h * .4, b.x + b.w * 1.3, b.y + b.h * 1.4];
  // Je Schrift suchen; es gilt die, mit der die meisten Felder am besten passen
  let fields = {}, best = 0;
  for (const font of Object.keys(FONTS)) {
    const found = locateFont(samples, mean, w, h, font, boxes, pad), sum = Object.values(found).reduce((a, f) => a + f.score, 0);
    if (sum > best) { best = sum; fields = found; }
  }
  for (const f of Object.values(fields)) { delete f.seen; delete f.unit; }
  return fields;
}

/** Liest ein Feld in einem Bild: je Stelle die Trefferwerte aller Ziffern, noch ohne Entscheidung. */
export function readCells(img, w, h, f) {
  const at = (x, optional) => ({ optional, scores: classify(img, w, h, x, f.y, f, DIGITS).all });
  if (SLOTS[f.kind]) return SLOTS[f.kind].map(i => at(f.x + i * f.pitch, f.kind === 'throttle' && i < 3));
  const cells = [];
  for (let i = f.point + f.ints; i >= 1; i--) cells.push(i === f.point ? null : at(f.x - i * f.pitch, i > f.point + 1));
  return cells;
}

const BLANK = .6; // Trefferwert, unter dem eine führende Stelle als leer gilt
/** Alle mit dem Bild verträglichen Lesungen eines Feldes samt Kosten (0 = beste). */
function candidates(cells) {
  const must = cells.filter(c => c && !c.optional).map(c => Math.max(...c.scores));
  const seen = must.reduce((a, b) => a + b, 0) / must.length;
  const sigma = .025 + .12 * Math.max(0, .85 - seen); // schlechtes Bild: Ziffern weniger trennscharf
  let list = [{ text: '', cost: 0 }];
  for (const c of cells) {
    if (!c) { list = list.map(l => ({ ...l, text: l.text + '.' })); continue; }
    const top = Math.max(...c.scores, c.optional ? BLANK : -1), next = [];
    for (const l of list) {
      if (c.optional && !l.text) next.push({ text: '', cost: l.cost + (top - BLANK) / sigma });
      for (let d = 0; d < 10; d++) {
        const cost = l.cost + (top - c.scores[d]) / sigma;
        // führende Null gibt es im OSD nur direkt vor dem Punkt
        if (cost < 9 && !(d === 0 && !l.text && c.optional)) next.push({ text: l.text + d, cost });
      }
    }
    list = next.sort((a, b) => a.cost - b.cost).slice(0, 40);
  }
  return { seen, list: list.filter(l => l.text).map(l => ({ ...l, value: Number(l.text) })) };
}

/**
 * Zeigt das OSD Zell- und Packspannung, müssen beide zusammenpassen: Lesungen der Zellspannung, die zu
 * keiner Lesung der Packspannung im selben Bild passen, werden teurer. Zellenzahl aus sicheren Paaren.
 */
function packCheck(frames, pack) {
  const best = (f, i) => { const c = candidates(f[i].cells); return c.seen > .7 && c.list[0]?.value > 2 ? c.list[0].value : 0; };
  const votes = new Map();
  for (let i = 0; i < frames.length; i += 5) { const a = best(frames, i), b = best(pack, i), n = Math.round(b / a); if (a && b && n > 1 && n < 9 && Math.abs(b / n - a) < .03) votes.set(n, (votes.get(n) ?? 0) + 1); }
  const [n, count] = [...votes].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
  if (count < 5) return null;
  return (list, i) => {
    const other = candidates(pack[i].cells);
    if (other.seen < .5 || !other.list.length) return list;
    return list.map(l => ({ ...l, cost: l.cost + Math.min(6, ...other.list.map(o => o.cost + Math.max(0, Math.abs(o.value / n - l.value) - .015) / .01)) }));
  };
}

const STEP = { current: 2.5, voltage: .02, voltage2: .02, throttle: 6 };
const seconds = text => Number(text.slice(0, -2)) * 60 + Number(text.slice(-2));
/**
 * Zeitliche Dekodierung (Vorwärts-Rückwärts über die Kandidaten). Es entstehen nur Werte, die im
 * jeweiligen Bild als Ziffern vertretbar sind; conf ist die Posterior-Wahrscheinlichkeit.
 */
export function decode(frames, kind, { min = 0, max = Infinity, pack = null } = {}) {
  const partner = pack && packCheck(frames, pack);
  const st = frames.map((f, i) => {
    const c = candidates(f.cells);
    if (partner) c.list = partner(c.list, i);
    if (kind === 'timer') c.list = c.list.filter(l => Number(l.text.slice(-2)) < 60).map(l => ({ ...l, value: seconds(l.text) }));
    return { t: f.t, seen: c.seen, raw: c.list[0]?.text ?? '', list: c.seen > .6 ? c.list.filter(l => l.value >= min && l.value <= max) : [] };
  });
  const used = st.filter(s => s.list.length);
  // Packspannung mit einer Nachkommastelle springt gröber als Zellspannung mit zweien
  const unit = STEP[kind] * (kind.startsWith('voltage') && /\.\d$/.test(used[0]?.list[0].text) ? 5 : 1);
  const trans = (a, b, dt) => {
    // Flugzeit bleibt stehen oder zählt höchstens mit der Uhr
    if (kind === 'timer') return (a === b ? 1 : b > a && b - a <= dt + 1 ? .1 : 0) + 1e-9;
    const scale = unit * Math.max(1, dt / .08), d = Math.abs(a - b);
    return (d < 1e-9 ? 1 : .35 * Math.exp(-d / scale)) + 2e-4; // Sockel erlaubt echte Sprünge
  };
  const norm = v => { const s = v.reduce((a, b) => a + b, 0); return v.map(x => x / s); };
  used.forEach((s, i) => {
    s.e = s.list.map(l => Math.exp(-l.cost));
    const p = used[i - 1];
    s.fwd = norm(s.e.map((e, j) => e * (p ? p.fwd.reduce((a, q, k) => a + q * trans(p.list[k].value, s.list[j].value, s.t - p.t), 0) : 1)));
  });
  for (let i = used.length - 1; i >= 0; i--) {
    const s = used[i], n = used[i + 1];
    s.bwd = norm(s.list.map(l => n ? n.list.reduce((a, m, k) => a + n.e[k] * n.bwd[k] * trans(l.value, m.value, n.t - s.t), 0) : 1));
    const post = norm(s.fwd.map((f, k) => f * s.bwd[k]));
    let b = 0;
    for (let k = 1; k < post.length; k++) if (post[k] > post[b]) b = k;
    s.best = { text: s.list[b].text, value: s.list[b].value, conf: post[b] * Math.min(1, Math.max(0, (s.seen - .45) / .25)) };
  }
  const out = st.map(s => ({ t: s.t, raw: s.raw, value: s.best?.conf >= .6 ? s.best.value : null, conf: s.best?.conf ?? 0 }));
  if (kind === 'timer') return out;
  // Ein Wert, der nur in einem Bild steht und weit neben beiden Nachbarn liegt, ist eine Fehllesung: das OSD hält Werte länger
  const ok = out.filter(r => r.value !== null), lim = { current: 3, throttle: 15 }[kind] ?? .1 * (unit / STEP[kind]);
  const lone = ok.filter((r, i) => { const a = ok[i - 1], b = ok[i + 1]; return a && b && r.conf < .9 && r.t - a.t < .3 && b.t - r.t < .3 && Math.abs(r.value - a.value) > lim && Math.abs(r.value - b.value) > lim && Math.sign(r.value - a.value) === Math.sign(r.value - b.value); });
  for (const r of lone) r.value = null;
  return out;
}
