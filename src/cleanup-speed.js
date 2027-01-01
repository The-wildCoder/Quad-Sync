// How fast is the cleanup on this computer, and which way of computing is the fastest here?
/**
 * Tries every way once, then more parts side by side, and keeps the fastest in memory = { tried: { 'way parts': seconds per picture or null }, way, parts }.
 * ways: the most promising first. measure(way, parts) answers seconds per picture, alike(way) if it draws what it should. safe: the way if none of them works.
 */
async function fastest(memory, { ways, most, measure, alike, save, safe = ways[0] }) {
  const tried = memory.tried ||= {}, speed = (way, parts) => tried[`${way} ${parts}`] ?? Infinity;
  const attempt = async (way, parts) => {
    const key = `${way} ${parts}`; if (key in tried) return;
    tried[key] = null; save(); // a way that takes everything down is not tried again
    try { const s = await measure(way, parts); if (parts > 1 || await alike(way)) tried[key] = s; }
    catch (e) { if (/Cancelled/.test(e.message)) { delete tried[key]; throw e; } } finally { save(); }
  };
  let way = ways[0], parts = 1;
  for (const w of ways) { await attempt(w, 1); if (speed(w, 1) < speed(way, 1) * .9) way = w; }
  if (speed(way, 1) === Infinity) way = safe;
  while (parts < most && speed(way, parts) < Infinity) { await attempt(way, parts + 1); if (!(speed(way, parts + 1) < speed(way, parts) * .9)) break; parts++; }
  Object.assign(memory, { way, parts, ready: true }); save();
}
/** Watches a job: see(share of every part) while it runs, end(pictures) answers { start: seconds until it gets going, each: seconds per picture }. */
function stopwatch(now = () => performance.now() / 1e3) {
  let begun = null, going = null, had = 0;
  return {
    see(share) { begun ??= now(); if (going === null && share.every(Boolean)) { going = now(); had = share.reduce((a, b) => a + b) / share.length; } },
    end(pictures) {
      const t = now(), each = going !== null && had < .9 ? (t - going) / (pictures * (1 - had)) : (t - begun) / pictures;
      return { start: going === null ? 0 : Math.max(0, going - begun - each * pictures * had), each };
    }
  };
}
/**
 * Several parts at once can overstrain a graphics card so much that it never answers one of them. seen(k, done) tells that part k got on; stuck()
 * is true once a part has been silent for limit seconds while another one got on.
 */
function watchdog(parts, limit = 20, now = () => performance.now() / 1e3) {
  const last = Array(parts).fill(now()), over = Array(parts).fill(false);
  return { seen(k, done = false) { last[k] = now(); over[k] = done; }, stuck: () => last.some((t, k) => !over[k] && now() - t > limit && last.some((o, j) => j !== k && o > t)) };
}
module.exports = { fastest, stopwatch, watchdog };
