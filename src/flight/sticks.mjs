// Flight data for the stick overlay: turn rates (°/s) and throttle (0..1), HZ values per second on the clock of the file.
import { RATE } from './quad.mjs';

export const HZ = 30;
/** st: motor state (state.mjs). offset: the analysis counts from the first picture, the editor from the start of the file. */
export function flight(st, offset = 0) {
  const n = Math.ceil((st.n / RATE + offset) * HZ), out = { hz: HZ, mode: st.info.mode, roll: [], pitch: [], yaw: [], throttle: [] };
  const half = Math.round(.05 * RATE); // the display writes the voltage about 12 times per second, in steps
  for (let i = 0; i < n; i++) {
    const at = Math.round((i / HZ - offset) * RATE), k = Math.max(0, Math.min(st.n - 1, at)), on = at === k && st.armed[k];
    let sum = 0, c = 0;
    if (on) for (let j = Math.max(0, k - half); j <= Math.min(st.n - 1, k + half); j += 5) { sum += st.throttle[j]; c++; }
    for (const a of ['roll', 'pitch', 'yaw']) out[a].push(on ? Math.round(st[a][k]) : 0);
    out.throttle.push(c ? +(sum / c).toFixed(3) : 0);
  }
  return out;
}
