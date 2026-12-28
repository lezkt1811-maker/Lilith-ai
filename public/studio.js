// The finish on her voice, done piece by piece while she talks: quiet words come up, loud ones
// come down, then more edge and air, so the fast copy sits where "Lilith 4" sits.
const EDGE = [[0.2694968428, 0, -0.2694968428], [1, -1.1435298772, 0.4610063144]]; // 1500-4200 Hz
const BODY = [[0.0353713277, 0, -0.0353713277], [1, -1.9253693701, 0.9292573446]]; // 140-420 Hz, her chest
const AIR = [[0.5, -0.5], [1, 0]]; // the top
export const MIX = { body: 0.35, edge: 0.25, air: 0.5, squeeze: 0.4, room: 0.6 };
const LEVEL = 0.11;
export function studio(mix = MIX) {
  let e = LEVEL * LEVEL, x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
  const [[b0, , b2], [, a1, a2]] = EDGE, [[c0, , c2], [, d1, d2]] = BODY;
  return (raw) => {
    const out = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      let x = raw[i];
      e = e * 0.996 + x * x * 0.004;
      x *= (Math.max(Math.sqrt(e), 0.025) / LEVEL) ** -mix.squeeze;
      const edge = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
      const body = c0 * x + c2 * x2 - d1 * z1 - d2 * z2;
      const air = AIR[0][0] * x + AIR[0][1] * x1;
      x2 = x1; x1 = x; y2 = y1; y1 = edge; z2 = z1; z1 = body;
      out[i] = Math.tanh((x + mix.body * body + mix.edge * edge + mix.air * air) * 2.2) / 2.2;
    }
    return out;
  };
}
/** The small dark room around her: one second of soft echo, always the same. */
export function roomSound(rate = 24000, level = 0.1) {
  let s = 1811;
  const random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const b = [0.203212857, 0, -0.4064257141, 0, 0.203212857], a = [1, -2.2681666793, 1.8166594438, -0.7425963378, 0.1979055466]; // 250-5000 Hz
  const x = Float64Array.from({ length: rate }, (_, i) => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()) * Math.exp((-i / rate) * 7));
  const y = new Float32Array(rate);
  for (let i = 0; i < rate; i++) {
    let v = 0;
    for (let k = 0; k < 5 && k <= i; k++) v += b[k] * x[i - k];
    for (let k = 1; k < 5 && k <= i; k++) v -= a[k] * y[i - k];
    y[i] = v;
  }
  y.fill(0, 0, 480);
  const power = Math.sqrt(y.reduce((t, v) => t + v * v, 0));
  return y.map((v) => (v / power) * level);
}
