// Web and Android: pulls only the AAC sound out of an MP4 or MOV, reading small slices of the file.
// A phone cannot hold a whole 4K video in memory just to decode its sound.
(() => {
const read = async (file, from, to) => new DataView(await file.slice(from, to).arrayBuffer());
const name = (d, at) => String.fromCharCode(...new Uint8Array(d.buffer, d.byteOffset + at, 4));
// The boxes directly inside d, as [type, content].
function boxes(d) {
  const out = [];
  for (let at = 0; at + 8 <= d.byteLength;) {
    let size = d.getUint32(at), head = 8;
    if (size === 1) { size = Number(d.getBigUint64(at + 8)); head = 16; }
    if (size < head) size = d.byteLength - at;
    out.push([name(d, at + 4), new DataView(d.buffer, d.byteOffset + at + head, Math.min(size, d.byteLength - at) - head)]);
    at += size;
  }
  return out;
}
const child = (d, ...path) => path.reduce((box, type) => box && boxes(box).find(b => b[0] === type)?.[1], d);
async function moov(file) {
  for (let at = 0; at + 8 <= file.size;) {
    const h = await read(file, at, at + 16);
    let size = h.getUint32(0), head = 8;
    if (size === 1) { size = Number(h.getBigUint64(8)); head = 16; }
    if (size === 0) size = file.size - at;
    if (size < head) break;
    if (name(h, 4) === 'moov') return read(file, at + head, at + size);
    at += size;
  }
}
// AudioSpecificConfig from the esds box inside the sample description: [object type, rate index, channels].
function config(stsd) {
  const b = new Uint8Array(stsd.buffer, stsd.byteOffset, stsd.byteLength);
  let at = b.findIndex((v, i) => v === 101 && b[i + 1] === 115 && b[i + 2] === 100 && b[i + 3] === 115); // "esds"
  if (at < 0) return null;
  at += 8;
  while (at < b.length) {
    const tag = b[at++]; while (b[at++] & 128);
    if (tag === 3) { const flags = b[at + 2]; at += 3 + (flags & 128 ? 2 : 0) + (flags & 32 ? 2 : 0); if (flags & 64) at += 1 + b[at]; }
    else if (tag === 4) at += 13;
    else if (tag === 5) return [b[at] >> 3, (b[at] & 7) << 1 | b[at + 1] >> 7, b[at + 1] >> 3 & 15];
    else break;
  }
  return null;
}
/**
 * { data: ADTS stream as Uint8Array, skip: seconds to drop at the start; negative: silence to put in front },
 * { data: null } when the file has no sound track, or null when this is not an AAC MP4/MOV.
 */
async function sound(file) {
  const m = await moov(file);
  if (!m) return null;
  const trak = boxes(m).filter(b => b[0] === 'trak').map(b => b[1]).find(t => { const h = child(t, 'mdia', 'hdlr'); return h && name(h, 8) === 'soun'; });
  if (!trak) return { data: null };
  const stbl = child(trak, 'mdia', 'minf', 'stbl'), stsd = child(stbl, 'stsd'), stsz = child(stbl, 'stsz'), stsc = child(stbl, 'stsc');
  const stco = child(stbl, 'stco'), co64 = child(stbl, 'co64'), asc = stsd && config(stsd);
  if (!asc || !stsz || !stsc || !(stco || co64)) return null;
  const [type, rate, channels] = asc, profile = type >= 1 && type <= 4 ? type : 2; // HE-AAC: the decoder finds the extension itself
  if (rate > 12 || !channels || channels > 7) return null;

  const fixed = stsz.getUint32(4), count = stsz.getUint32(8), size = i => fixed || stsz.getUint32(12 + i * 4);
  let total = 0; for (let i = 0; i < count; i++) total += size(i) + 7;
  const data = new Uint8Array(total);
  const chunks = (stco || co64).getUint32(4), offset = i => stco ? stco.getUint32(8 + i * 4) : Number(co64.getBigUint64(8 + i * 8));
  const runs = stsc.getUint32(4);
  // One read takes long on a phone (60 ms for a picked file on Android): neighbours are read together, and many at once.
  const reads = [];
  let sample = 0, out = 0, run = 0;
  for (let c = 0; c < chunks && sample < count; c++) {
    while (run + 1 < runs && stsc.getUint32(8 + (run + 1) * 12) <= c + 1) run++;
    const n = Math.min(stsc.getUint32(12 + run * 12), count - sample), from = offset(c);
    let to = from, read = reads[reads.length - 1];
    if (!read || from < read.to || from - read.to > 1 << 18 || to - read.from > 1 << 22) reads.push(read = { from, to, parts: [] });
    for (let i = 0; i < n; i++) {
      const s = size(sample++);
      read.parts.push([to, s, out]); to += s; out += s + 7;
    }
    read.to = to;
  }
  let next = 0;
  await Promise.all(Array.from({ length: 24 }, async () => {
    while (next < reads.length) {
      const { from, to, parts } = reads[next++], bytes = new Uint8Array(await file.slice(from, to).arrayBuffer());
      for (const [at, s, o] of parts) {
        const len = s + 7;
        data.set([255, 241, (profile - 1) << 6 | rate << 2 | channels >> 2, (channels & 3) << 6 | len >> 11, len >> 3 & 255, (len & 7) << 5 | 31, 252], o);
        data.set(bytes.subarray(at - from, at - from + s), o + 7);
      }
    }
  }));

  // The edit list says how much of the start the player leaves out.
  const elst = child(trak, 'edts', 'elst'), mdhd = child(trak, 'mdia', 'mdhd');
  let skip = 0, late = 0;
  if (elst && mdhd) {
    const long = elst.getUint8(0) === 1, scale = mdhd.getUint32(mdhd.getUint8(0) === 1 ? 20 : 12), mvhd = child(m, 'mvhd'), clock = mvhd.getUint32(mvhd.getUint8(0) === 1 ? 20 : 12);
    for (let i = 0; i < elst.getUint32(4); i++) {
      const start = long ? Number(elst.getBigInt64(16 + i * 20)) : elst.getInt32(12 + i * 12);
      if (start >= 0) { skip = start / scale; break; }
      late += (long ? Number(elst.getBigUint64(8 + i * 20)) : elst.getUint32(8 + i * 12)) / clock; // -1 marks a gap: the sound starts later than the picture
    }
  }
  return { data, skip: skip - late };
}
/** When the camera recorded, in ms, or null. */
async function created(file) {
  const m = await moov(file), h = m && child(m, 'mvhd');
  if (!h) return null;
  const s = h.getUint8(0) === 1 ? Number(h.getBigUint64(4)) : h.getUint32(4);
  return s ? (s - 2082844800) * 1000 : null; // counted from 1904
}
if (typeof module !== 'undefined') module.exports = { sound, created }; else { window.mp4Sound = sound; window.mp4Created = created; }
})();
