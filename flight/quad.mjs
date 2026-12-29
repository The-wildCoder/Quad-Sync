// Physik eines 5-Zoll-Quads: Gleichstrommotor-Ersatzmodell mit Gegen-EMK, Propellerlast, Trägheit.
// Werte sind plausible Annahmen (siehe MODELL.md), keine Messung des konkreten Copters.
export const RATE = 1000; // Simulationsschritte pro Sekunde

// Bauart je Propellergröße. kv: Leerlaufdrehzahl pro Volt mal Zellenzahl; r, i0 gelten für ref Zellen.
// 5 Zoll: r, i0, kq an 164 Wertepaaren Strom/Spannung (OSD) gegen Drehzahl (Ton) eines 6S-Fluges geeicht,
// Abweichung der Kennlinie 5–67 A höchstens 9 %. 3 Zoll (1404–1507) und Whoop: Annahmen aus typischen Motordaten und
// D⁵-Skalierung des Propellermoments, ohne Vergleichsaufnahme. Whoop an 2S: kräftiger Zweizöller (1103), so
// gewählt, dass Vollgas die 28 A der STATS-Seite eines echten 2S-Clips erreicht; an 1S: 31 mm mit 0802.
const SIZE = {
  5: { kv: 11400, ref: 6, r: .05, i0: .4, kq: 1.65e-8, kt: 1.55e-6, j: 6e-6 },
  3: { kv: 16000, ref: 6, r: .25, i0: .5, kq: 1.6e-9, kt: 2e-7, j: 1.1e-6 },
  whoop: { kv: 18000, ref: 2, r: .15, i0: .25, kq: 2.2e-10, kt: 3.5e-8, j: 1.6e-7 },
  tiny: { kv: 22000, ref: 1, r: .5, i0: .15, kq: 4e-11, kt: 1.1e-8, j: 2e-8 },
};

export function quad({ cells = 6, blades = 3, size = '5' } = {}) {
  const c = (size === 'whoop' && cells < 2 ? SIZE.tiny : SIZE[size]) ?? SIZE[5], kv = c.kv / cells; // gleiche Leerlaufdrehzahl bei jeder Zellenzahl: 5 Zoll an 6S 1900 KV
  const ke = 60 / (2 * Math.PI * kv);
  return {
    size: SIZE[size] ? String(size) : '5', cells, blades, ke, r: c.r * (cells / c.ref) ** 2, i0: c.i0 * c.ref / cells, // Phasenwiderstand samt Regler und Leitungen, Leerlaufstrom
    kq: c.kq * (blades === 2 ? .74 : 1), kt: c.kt * (blades === 2 ? .8 : 1), // Dreh-, Schubbeiwert
    j: c.j * (blades === 2 ? .85 : 1), idle: .1, // im Flug gemessen: 55–85 U/s bei Nullgas (elf Session-5-Flüge); .055 ergäbe nur ~38
  };
}
export const duty = (q, throttle) => q.idle + (1 - q.idle) * Math.min(1, Math.max(0, throttle));

/** Eingeschwungener Zustand: Drehzahl (rad/s), Motorstrom, Akkustrom je Motor. */
export function steady(q, u, volts, load = 1) {
  const a = load * q.kq * q.r / q.ke, v = Math.max(0, u * volts - q.i0 * q.r);
  const w = (-q.ke + Math.sqrt(q.ke * q.ke + 4 * a * v)) / (2 * a), i = load * q.kq * w * w / q.ke + q.i0;
  return { w, i, battery: u * i };
}
/** Gasstellung, die im Gleichgewicht den Akkustrom aller vier Motoren ergibt. */
export function throttleForCurrent(q, amps, volts, load = 1) {
  let a = 0, b = 1;
  for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (4 * steady(q, duty(q, m), volts, load).battery < amps) a = m; else b = m; }
  return (a + b) / 2;
}

/**
 * Motorreihenfolge wie Betaflight: 1 hinten rechts, 2 vorn rechts, 3 hinten links, 4 vorn links.
 * input: Funktionen/Arrays auf dem RATE-Raster {throttle, volts, load, roll, pitch, yaw, armed} (Drehraten in Grad/s).
 */
export function simulate(q, input, seed = 1) {
  const n = input.throttle.length, dt = 1 / RATE;
  const omega = [0, 1, 2, 3].map(() => new Float32Array(n)), torque = [0, 1, 2, 3].map(() => new Float32Array(n)), amps = new Float32Array(n);
  let rnd = seed >>> 0 || 1;
  const rand = () => { rnd ^= rnd << 13; rnd ^= rnd >>> 17; rnd ^= rnd << 5; return (rnd >>> 0) / 2147483648 - 1; };
  const spread = [.03, -.035, .04, -.02] /* gemessen: Motoren streuen im Flug um 2–6 % (Schwerpunkt, Anströmung) */, jit = [0, 0, 0, 0], jit2 = [0, 0, 0, 0], u = [0, 0, 0, 0], sum = Math.exp(-dt * 2 * Math.PI * 12);
  const start = steady(q, input.armed[0] ? duty(q, input.throttle[0]) : 0, input.volts[0], input.load[0]).w;
  const w = [start, start, start, start];
  const acc = { roll: 0, pitch: 0, yaw: 0 }, last = { roll: input.roll[0], pitch: input.pitch[0], yaw: input.yaw[0] };
  const kAcc = 1 - Math.exp(-dt / .02);
  for (let k = 0; k < n; k++) {
    const mix = {};
    for (const ax of ['roll', 'pitch', 'yaw']) {
      const v = input[ax][k];
      acc[ax] += ((v - last[ax]) / dt - acc[ax]) * kAcc; last[ax] = v;
      const g = ax === 'yaw' ? .5 : 1, rad = Math.PI / 180;
      mix[ax] = Math.max(-.22, Math.min(.22, g * (.0006 * acc[ax] * rad + .003 * v * rad)));
    }
    const base = duty(q, input.throttle[k]), airborne = Math.min(1, input.active[k]);
    let lo = 1, hi = 0;
    for (let m = 0; m < 4; m++) {
      // Reglerunruhe: gefiltertes Rauschen, im Stand praktisch null
      jit[m] = jit[m] * sum + rand() * (1 - sum); jit2[m] = jit2[m] * sum + jit[m] * (1 - sum);
      const right = m < 2 ? -1 : 1, front = m % 2 ? 1 : -1, yaw = m === 0 || m === 3 ? 1 : -1;
      u[m] = base + right * mix.roll + front * mix.pitch + yaw * mix.yaw + jit2[m] * .1 * airborne * (.3 + base);
      lo = Math.min(lo, u[m]); hi = Math.max(hi, u[m]);
    }
    // Airmode: Mischung verschieben statt abschneiden, damit Rollen auch bei Nullgas wirken
    const shift = lo < q.idle ? q.idle - lo : hi > 1 ? 1 - hi : 0;
    let sumA = 0;
    for (let m = 0; m < 4; m++) {
      const cmd = input.armed[k] ? Math.min(1, Math.max(q.idle, u[m] + shift)) : 0;
      const load = input.load[k];
      let i = (cmd * input.volts[k] * (1 + spread[m]) - q.ke * w[m]) / q.r;
      i = Math.max(-45, Math.min(110, i)); // Regler begrenzt Brems- und Beschleunigungsstrom
      if (!input.armed[k] && i < 0) i = 0; // ausgeschaltet: austrudeln
      const drag = q.ke * q.i0 * Math.min(1, w[m] / 20) + load * q.kq * w[m] * w[m];
      w[m] = Math.max(0, w[m] + (q.ke * i - drag) / q.j * dt);
      if (w[m] < .01) w[m] = 0; // sonst klingt der Rest endlos gegen null
      omega[m][k] = w[m]; torque[m][k] = q.ke * i;
      sumA += Math.max(0, cmd * i);
    }
    amps[k] = sumA;
  }
  return { omega, torque, amps };
}
