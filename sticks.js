// Stick overlay, pure part: from the turning of the quad and its throttle back to the sticks of the radio. Shared by preview, export and test.
const Sticks = (() => {
  // Compared with a filmed radio (one flight, 43 s): the correlation is .55 for yaw, .67 for roll and .75 for pitch.
  const LEAD = .08; // the quad follows the stick this much later
  const CENTER = 70, MAX = 670; // °/s at the centre and at full stick, the usual Betaflight rates
  const LOOKS = { gimbal: 'Radio', round: 'Round', square: 'Square', plain: 'No background' };
  const PLAIN = { look: 'gimbal', color: '#1cc4f7', mode: 2, angle: 15, travel: 100, show: 'line', trail: 90, tail: 15 }; // show: what lies behind the tip, 'line' or 'trail'; trail: its strength in percent, tail: its length in tenths of a second
  const trails = o => o.show === 'trail' && o.trail > 0;
  const clamp = v => Math.max(-1, Math.min(1, v));
  /** Betaflight turns a stick position s into CENTER·s + (MAX − CENTER)·s·|s|; this is the way back. */
  const stick = rate => { const k = MAX - CENTER; return Math.sign(rate) * (Math.sqrt(CENTER ** 2 + 4 * k * Math.abs(rate)) - CENTER) / (2 * k); };
  /** Sticks at second t of the file: { yaw, throttle, roll, pitch }, each -1..1, right and forward positive. null = outside the video. */
  function at(data, t, o = PLAIN) {
    const n = data.roll.length, x = (t + LEAD) * data.hz;
    if (t < 0 || t * data.hz > n) return null;
    const i = Math.min(n - 1, Math.floor(x)), j = Math.min(n - 1, i + 1), u = Math.min(1, x - i), v = k => data[k][i] + (data[k][j] - data[k][i]) * u;
    // The camera looks up by this angle, so a turn around the quad's own axis shows partly as roll and partly as yaw.
    const a = o.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), roll = v('roll'), yaw = v('yaw'), g = o.travel / 100;
    return { yaw: clamp(stick(yaw * c - roll * s) * g), roll: clamp(stick(roll * c + yaw * s) * g), pitch: clamp(-stick(v('pitch')) * g), throttle: clamp(v('throttle') * 2 - 1) };
  }
  const MODES = { 1: ['yaw', 'pitch', 'roll', 'throttle'], 2: ['yaw', 'throttle', 'roll', 'pitch'], 3: ['roll', 'pitch', 'yaw', 'throttle'], 4: ['roll', 'throttle', 'yaw', 'pitch'] };
  /** Left x, left y, right x, right y for the stick mode of the pilot; rounded, so that equal pictures are drawn once. */
  const place = (p, mode) => MODES[mode].map(k => +p[k].toFixed(2) + 0);
  /** place() at second t; with a trail also where the sticks were before, newest first, as fifth entry. */
  function live(data, t, o) {
    o = { ...PLAIN, ...o }; const now = at(data, t, o); if (!now) return null;
    const p = place(now, o.mode); if (!trails(o)) return p;
    const was = []; for (let k = 1; k <= o.tail * 3; k++) { const q = at(data, t - k / 30, o); if (!q) break; was.push(place(q, o.mode)); }
    return [...p, was];
  }
  const W = 640, H = 320;
  /** Draws both sticks into a W x H canvas. p: from live(). */
  function draw(g, p, o = PLAIN) {
    o = { ...PLAIN, ...o };
    const R = 128, throwR = 88;
    g.clearRect(0, 0, W, H); g.lineCap = 'round';
    [[160, p[0], p[1]], [480, p[2], p[3]]].forEach(([cx, sx, sy], side) => {
      const line = o.show !== 'trail', cy = 160, x = cx + sx * throwR, y = cy - sy * throwR, box = () => { g.beginPath(); if (o.look === 'square') g.roundRect(cx - R, cy - R, 2 * R, 2 * R, 26); else g.arc(cx, cy, R, 0, 7); };
      if (o.look !== 'plain') {
        g.fillStyle = o.look === 'gimbal' ? '#15181df2' : '#00000080';
        box(); g.fill(); g.lineWidth = 5; g.strokeStyle = o.look === 'gimbal' ? '#aab4c0' : o.color; g.stroke();
      }
      g.lineWidth = 3; g.strokeStyle = '#ffffff50'; g.beginPath(); g.moveTo(cx - throwR, cy); g.lineTo(cx + throwR, cy); g.moveTo(cx, cy - throwR); g.lineTo(cx, cy + throwR); g.stroke();
      const was = (p[4] || []).map(q => [cx + q[side * 2] * throwR, cy - q[side * 2 + 1] * throwR]);
      if (was.length && trails(o)) {
        // Each layer reaches a little further back than the one before, so the trail fades out without visible joints.
        const LAYERS = 12, share = 1 - (1 - Math.min(98, o.trail) / 100) ** (1 / LAYERS), way = [[x, y], ...was]; g.save(); g.strokeStyle = o.color; g.lineJoin = 'round'; g.globalAlpha = share;
        for (let k = 1; k <= LAYERS; k++) {
          const n = Math.max(2, Math.ceil(way.length * k / LAYERS)); g.lineWidth = 15 - 9 * k / LAYERS; g.beginPath(); g.moveTo(...way[0]);
          for (let i = 1; i < n; i++) { const [a, b] = way[i], [c, d] = way[i + 1] && i + 1 < n ? way[i + 1] : way[i]; g.quadraticCurveTo(a, b, (a + c) / 2, (b + d) / 2); }
          g.stroke();
        }
        g.restore();
      }
      g.shadowColor = '#000a'; g.shadowBlur = 10; if (line) { g.lineWidth = o.look === 'gimbal' ? 20 : 10; g.strokeStyle = o.look === 'gimbal' ? '#8b95a1' : o.color; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); }
      g.fillStyle = o.color; g.beginPath(); g.arc(x, y, line ? 27 : 17, 0, 7); g.fill(); g.shadowColor = 'transparent';
      g.lineWidth = line ? 4 : 2.5; g.strokeStyle = '#ffffffd0'; g.stroke();
    });
  }
  return { LOOKS, PLAIN, live, W, H, stick, at, place, draw };
})();
if (typeof module !== 'undefined') module.exports = Sticks;
