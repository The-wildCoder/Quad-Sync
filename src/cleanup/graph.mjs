// Web, Android and Mac (WebGPU): fits a cleanup network to the graphics chip while it is loaded. The files stay as they are and so does what
// the network draws. 1. WebGPU has no Round, and a single step outside the graphics chip means that all 1400 steps have to be sent anew for
// every picture. Half up instead of half to even is the same for a picture. 2. A wide average (17 x 17 values per pixel) becomes a row and then
// a column (17 + 17 values). 3. Soren cuts its bytes into pieces first, which the graphics chip only does with real numbers.
const number = v => { const o = []; do { o.push(v % 128 + (v >= 128 ? 128 : 0)); v = Math.floor(v / 128); } while (v); return Uint8Array.from(o); };
const glue = list => { const o = new Uint8Array(list.reduce((n, b) => n + b.length, 0)); let at = 0; for (const b of list) { o.set(b, at); at += b.length; } return o; };
/** Fields of a protobuf message: { id, type, body, raw } */
function fields(b) {
  const list = []; let at = 0;
  const read = () => { let v = 0, m = 1, c; do { c = b[at++]; v += (c & 127) * m; m *= 128; } while (c > 127); return v; };
  while (at < b.length) {
    const start = at, key = read(), type = key & 7; let body;
    if (type === 2) { const n = read(); body = b.subarray(at, at += n); } else if (type === 0) body = read(); else body = b.subarray(at, at += type === 5 ? 4 : 8);
    list.push({ id: Math.floor(key / 8), type, body, raw: b.subarray(start, at) });
  }
  return list;
}
const field = (id, body) => glue([number(id * 8 + 2), number(body.length), body]), whole = (id, v) => glue([number(id * 8), number(v)]), text = (id, s) => field(id, new TextEncoder().encode(s)), read = b => new TextDecoder().decode(b);
const ints = (name, v) => field(5, glue([text(1, name), ...v.map(n => whole(8, n)), whole(20, 7)]));
const make = (type, from, to, ...more) => field(1, glue([...from.map(n => text(1, n)), text(2, to), text(3, `${to} ${type}`), text(4, type), ...more]));
const HALF = 'one half'; // a number for the whole graph
function node({ raw, body }) {
  const f = fields(body), all = id => f.filter(x => x.id === id).map(x => read(x.body)), [type] = all(4), [from] = all(1), [to] = all(2);
  if (type === 'Transpose' && from === 'frames') return [make('Cast', [from], 'frames as numbers', field(5, glue([text(1, 'to'), whole(3, 1), whole(20, 2)]))), glue([field(1, glue(f.map(x => x.id === 1 ? text(1, 'frames as numbers') : x.raw)))])];
  if (type === 'Round') return [make('Add', [from, HALF], `${to} up`), make('Floor', [`${to} up`], to)];
  if (type !== 'AveragePool') return [raw];
  const a = {}; for (const x of f) if (x.id === 5) { const l = fields(x.body); a[read(l.find(y => y.id === 1).body)] = l.filter(y => y.id === 8).flatMap(y => y.type ? [...y.body] : [y.body]); } // sizes below 128: packed or not, one byte each
  const k = a.kernel_shape;
  if (k[0] < 5 || k[0] !== k[1] || a.strides?.some(s => s !== 1) || a.pads?.some(p => p)) return [raw];
  return [make('AveragePool', [from], `${to} rows`, ints('kernel_shape', [1, k[1]])), make('AveragePool', [`${to} rows`], to, ints('kernel_shape', [k[0], 1]))];
}
const inside = (b, id, change) => glue(fields(b).map(f => f.id === id ? change(f) : f.raw));
/**
 * Windows and Linux: writes the picture size, size = { h, w }, into the inputs of a network. ONNX Runtime for Node ignores freeDimensionOverrides,
 * and without a fixed size DirectML sends every step on its own instead of all of them as one, which takes about twice as long.
 */
export function sized(file, size) {
  const deeper = ([id, ...rest], change) => f => field(f.id, inside(f.body, id, rest.length ? deeper(rest, change) : change));
  // graph > input > type > tensor > shape > dimension > its name
  return inside(file, 7, deeper([11, 2, 1, 2, 1, 2], f => { const n = size[read(f.body)]; return n ? whole(1, n) : f.raw; }));
}
export function fit(file) {
  const half = field(5, glue([whole(2, 1), text(8, HALF), field(9, new Uint8Array(new Float32Array([.5]).buffer))]));
  const graph = b => { const list = fields(b), out = list.flatMap(f => f.id === 1 ? node(f) : [f.raw]); return glue([...out, half]); };
  return glue(fields(file).map(f => f.id === 7 ? field(7, graph(f.body)) : f.raw));
}
