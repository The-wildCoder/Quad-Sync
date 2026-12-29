// Web and Android: watching and comparing videos, the steps of sync-worker.js. Every video gets a worker of its own, so several run at once
// and the page stays free. Where a browser cannot do that, the page loads this file and does the same itself.
/** Looks at the pictures of one video, 30 per second. canvas(w, h) makes one; vw x vh: size of the video. */
function watcher(S, canvas, vw, vh) {
  const W = 96, H = 72, w = 48, h = 27, mover = S.motionTracker(W, H), small = [], height = Math.round(vh * 192 / vw / 2) * 2;
  // Asking the graphics chip for pixels means waiting for it, so many pictures are drawn on one sheet and fetched together.
  const TILE = H + h, SHEET = 24, sheet = canvas(W, TILE * SHEET).getContext('2d', { willReadFrequently: false }), drawn = []; let a = null, b = null;
  const grey = (d, y, w, h) => { const out = new Uint8Array(w * h); for (let r = 0, o = 0; r < h; r++) for (let i = (y + r) * W * 4, end = i + w * 4; i < end; i += 4) out[o++] = d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114; return out; };
  function fetch() {
    if (!drawn.length) return;
    const { data } = sheet.getImageData(0, 0, W, TILE * drawn.length);
    // A missing picture repeats the last one, so the count stays in step with the time.
    drawn.splice(0).forEach((there, k) => { if (there || !a) { a = grey(data, k * TILE, W, H); b = grey(data, k * TILE + H, w, h); } mover.push(a); small.push(b); });
  }
  return {
    size: { width: 192, height, fit: 'fill' }, n: 0,
    see(c) {
      const y = drawn.length * TILE;
      if (c) { sheet.drawImage(c, 19, height * .1, 154, height * .8, 0, y, W, H); sheet.drawImage(c, 0, 0, 192, height, 0, y + H, w, h); }
      this.n++; if (drawn.push(!!c) === SHEET) fetch();
    },
    done() {
      fetch();
      const n = this.n, move = mover.done(), speed = move[0].map((v, i) => Math.hypot(v, move[1][i], move[2][i])).sort();
      // Handcams over the radio stay below .003, drones on the bench and in the air above .03. A worn camera also gets carried around
      // before and after the flight; it differs from a drone waiting on the ground by never being perfectly still.
      const part = q => speed[Math.floor(n * q)], quiet = n > 60 && (part(.9) < .012 || part(.9) < .03 && part(.75) < .008 && part(.5) > .001), all = new Uint8Array(quiet ? n * w * h : 0);
      if (quiet) small.forEach((s, i) => all.set(s, i * w * h));
      // A camera on the chest or head sways a little with the arms, which helps the hands.
      return { still: quiet, turns: quiet ? null : S.turns(move), hands: quiet ? [...S.hands(all, w * h), ...S.turns(move)] : null, start: quiet ? S.grab(all, w * h) : S.takeoff(move) };
    }
  };
}
/** Compares all recordings with each other. pause: called between heavy steps. */
async function relate(S, found, pause, quick) {
  const pairs = async f => { const out = []; for (let a = 0; a < f.length; a++) for (let b = a + 1; b < f.length; b++) { await pause?.(); out.push({ a, b, ...(quick ? S.judge : S.match)(f[a], f[b]) }); } return out; };
  let edges = await pairs(found);
  // A recording whose clock jumped is used without the jump everywhere, not only where that was noticed.
  const cut = found.map((_, i) => edges.some(e => e.cut?.[i === e.a ? 0 : i === e.b ? 1 : 2]));
  if (cut.includes(true) && found.length > 2) edges = await pairs(found.map((c, i) => cut[i] ? S.whole(c) : { ...c, gaps: null }));
  return { still: found.map(c => c.still), edges, cut };
}
const hear = (S, pcm) => ({ sound: S.spectrum(pcm), start: S.motorStart(pcm) });

if (typeof importScripts === 'function') {
  importScripts('vendor/mediabunny.js'); self.module = { exports: {} }; importScripts('sync.js');
  const engine = self.module.exports, M = self.Mediabunny; let again = null, lost = null;
  const fresh = () => lost = new Promise((_, no) => again = () => no(new Error('Decoder lost.')));
  async function watch({ blob, times }) {
    let eye = null; fresh();
    for (;;) {
      let list = null;
      try {
        const track = await new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS }).getPrimaryVideoTrack();
        if (!track || !await track.canDecode()) throw new Error('This device cannot decode the video.');
        eye ||= watcher(engine, (w, h) => new OffscreenCanvas(w, h), await track.getDisplayWidth(), await track.getDisplayHeight());
        const first = Math.max(0, await track.getFirstTimestamp()); // see frames() in web-media.js
        list = new M.CanvasSink(track, { poolSize: 2, ...eye.size }).canvasesAtTimestamps(times.slice(eye.n).map(t => Math.max(t, first)));
        for (let r; !(r = await Promise.race([list.next(), lost])).done;) { eye.see(r.value?.canvas); if (eye.n % 60 === 0) postMessage({ progress: eye.n / times.length }); }
        return eye.done();
      } catch (e) {
        // iOS takes the decoder away in the background: the page knows if that happened, and says when to go on from here.
        fresh(); postMessage({ lost: e?.message || String(e) }); await lost.catch(() => {}); fresh();
      } finally { list?.return?.().catch?.(() => {}); }
    }
  }
  onmessage = async ({ data }) => {
    if (data === 'again') return again?.();
    try { postMessage({ answer: data.times ? await watch(data) : data.pcm ? hear(engine, data.pcm) : await relate(engine, data.found, null, data.quick) }); } catch (e) { postMessage({ error: e?.message || String(e) }); }
  };
}
if (typeof module !== 'undefined') module.exports = { watcher, relate, hear };
