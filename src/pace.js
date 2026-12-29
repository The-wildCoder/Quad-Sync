// How long does a search still take? Two things can hold it up: the drive the videos lie on and the computing. Both are measured
// while the search runs, starting with what the last search on this drive measured. The slower of the two decides.
const TRUST = 10; // seconds of measuring until the new numbers count as much as the remembered ones
/** saved: { [drive]: { read: bytes/s, work: pixels/s } } of earlier searches, usual: the same for an unknown drive. */
function pace(saved, usual, now = () => Date.now() / 1e3) {
  const jobs = new Map(), drives = new Map();
  const drive = name => { if (!drives.has(name)) drives.set(name, { ...usual, ...saved[name], bytes: 0, reading: 0, pixels: 0, busy: 0, active: 0, since: 0 }); return drives.get(name); };
  const busy = d => d.busy + (d.active ? now() - d.since : 0), mixed = (old, done, t) => done ? (TRUST + t) / (TRUST / old + t * t / done) : old; // averages the time per byte, not the speed
  const rates = d => ({ read: mixed(d.read, d.bytes, d.reading), work: mixed(d.work, d.pixels, busy(d)) });
  return {
    add(id, name, bytes, pixels) { drive(name); jobs.set(id, { name, bytes, pixels, unread: bytes, p: 0 }); },
    /** bytes read from the drive in s seconds */
    read(id, bytes, s) { const j = jobs.get(id); if (!j) return; j.unread = Math.max(0, j.unread - bytes); const d = drive(j.name); d.bytes += bytes; d.reading += s; },
    start(id) { const j = jobs.get(id); if (!j || j.begun) return; j.begun = now(); j.unread = 0; if (!j.pixels) return; const d = drive(j.name); if (!d.active++) d.since = now(); },
    seen(id, p) { const j = jobs.get(id); if (!j || p <= j.p) return; drive(j.name).pixels += (p - j.p) * j.pixels; j.p = p; },
    end(id) { const j = jobs.get(id); if (!j) return; jobs.delete(id); if (!j.begun || !j.pixels) return; const d = drive(j.name); d.pixels += (1 - j.p) * j.pixels; if (!--d.active) d.busy += now() - d.since; },
    left() {
      const all = [...jobs.values()], t = now();
      const each = [...drives].map(([name, d]) => { const mine = all.filter(j => j.name === name), r = rates(d); return { read: mine.reduce((a, j) => a + j.unread, 0) / r.read, work: mine.reduce((a, j) => a + (1 - j.p) * j.pixels, 0) / r.work }; });
      const last = Math.max(0, ...all.filter(j => j.begun && j.p > .15 && j.p < 1).map(j => (t - j.begun) * (1 - j.p) / j.p)); // one long video can outlast the rest
      return Math.max(last, each.reduce((a, e) => a + e.work, 0), ...each.map(e => e.read)); // drives are read side by side, the computing is shared
    },
    /** What to remember for the next search. */
    rates() { const out = { ...saved }; for (const [name, d] of drives) { const r = rates(d); out[name] = { read: d.reading > 5 ? r.read : d.read, work: busy(d) > 20 ? r.work : d.work }; } return out; },
  };
}
module.exports = { pace };
