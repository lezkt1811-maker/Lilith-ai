// Measures a voice: how deep (Hz), how bouncy (semitones), how fast, how American its R sounds are.
export function pitch(x, sr) {
  const n = Math.round(sr * 0.04), hop = Math.round(sr * 0.015), lo = Math.floor(sr / 400), hi = Math.ceil(sr / 75), out = [];
  let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i + n + hi < x.length; i += hop) {
    let e = 0; for (let j = 0; j < n; j++) e += x[i + j] ** 2;
    if (Math.sqrt(e / n) < peak * 0.05) continue;
    const r = new Float64Array(hi + 2); let best = 0;
    for (let l = lo; l <= hi; l++) { let c = 0, e2 = 0; for (let j = 0; j < n; j += 2) { c += x[i + j] * x[i + j + l]; e2 += x[i + j + l] ** 2; } r[l] = c / Math.sqrt((e / 2) * e2 + 1e-12); if (r[l] > best) best = r[l]; }
    if (best < 0.75) continue;
    for (let l = lo + 1; l < hi; l++) if (r[l] > best * 0.92 && r[l] >= r[l - 1] && r[l] >= r[l + 1]) { out.push([sr / l, i]); break; }
  }
  const f = out.map((o) => o[0]).sort((a, b) => a - b), q = (p) => f[Math.floor(p * (f.length - 1))];
  return { deep: q(0.5), low: q(0.1), high: q(0.9), bounce: 12 * Math.log2(q(0.9) / q(0.1)), at: out.map((o) => o[1]) };
}
// Loudness of 2300-3200 Hz against 1300-2100 Hz in voiced sound. American R's pull this down.
export function rness(x, sr, at) {
  const n = 1024, band = (a, b, i) => { let s = 0; for (let f = a; f <= b; f += 50) { let re = 0, im = 0; const w = (2 * Math.PI * f) / sr; for (let j = 0; j < n; j++) { const v = x[i + j] * (0.5 - 0.5 * Math.cos((2 * Math.PI * j) / n)); re += v * Math.cos(w * j); im += v * Math.sin(w * j); } s += re * re + im * im; } return s; };
  const v = at.filter((_, k) => k % 3 === 0).map((i) => 10 * Math.log10(band(2300, 3200, i) / band(1300, 2100, i))).sort((a, b) => a - b);
  return v[v.length >> 1];
}
