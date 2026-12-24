// Real lip-sync. Takes the speech sounds (phonemes) of a sentence and the finished audio, works
// out when each sound happens, and gives each its mouth shape. Everything is prepared before the
// sentence plays, so the movement can start slightly ahead of each sound, as real mouths do.
//
//   const track = makeTrack(phonemes, audioBuffer);   // null if it can't be worked out
//   track.at(seconds)  -> { jaw, wide, round, press, bite, teeth, tongue, nod, pause }
//   track.progress(seconds) -> 0..1, how much of the sentence has been said

// jaw: how open · wide: lips spread · round: lips drawn in and forward · press: lips closed tight
// bite: lower lip under the teeth · teeth: teeth together and showing · tongue: tongue tip up
const S = (jaw, wide = 0, round = 0, o = {}) => ({ jaw, wide, round, press: 0, bite: 0, teeth: 0, tongue: 0, ...o });
const SHAPES = {
  rest: S(0.03),
  MBP: S(0, 0, 0, { press: 1 }), //          m b p: lips closed
  FV: S(0.12, 0.15, 0, { bite: 1 }), //      f v: teeth on lower lip
  AA: S(0.95), //                            father, I (start)
  AE: S(0.8, 0.5), //                        cat
  AH: S(0.46, 0.08), //                      sun, about
  AO: S(0.72, 0, 0.5), //                    thought
  EH: S(0.52, 0.5), //                       red, say (start)
  IH: S(0.33, 0.6), //                       sit
  EE: S(0.24, 1, 0, { teeth: 0.35 }), //     see
  OH: S(0.52, 0, 0.75), //                   go
  OO: S(0.24, 0, 1), //                      you
  W: S(0.09, 0, 1), //                       w
  R: S(0.26, 0, 0.5), //                     r, her
  L: S(0.36, 0.15, 0, { tongue: 1 }), //     l
  TD: S(0.17, 0.2, 0, { teeth: 0.55, tongue: 0.7 }), // t d n
  SZ: S(0.08, 0.5, 0, { teeth: 1 }), //      s z
  SH: S(0.13, 0, 0.6, { teeth: 0.9 }), //    sh ch j
  TH: S(0.2, 0.15, 0, { teeth: 0.3, tongue: 1 }), // th
  KG: S(0.28, 0.1), //                       k g ng
};

// sound -> [mouth shape, usual length in ms, loudness 0..1, hissiness 0..1, how firmly the shape is held]
const VOWEL = (shape, ms, loud = 0.85) => [shape, ms, loud, 0.12, 1];
const SOUNDS = {
  m: ["MBP", 70, 0.5, 0.05, 6], b: ["MBP", 65, 0.3, 0.08, 6], p: ["MBP", 80, 0.12, 0.35, 6],
  f: ["FV", 95, 0.2, 0.7, 4], v: ["FV", 60, 0.45, 0.2, 4],
  t: ["TD", 65, 0.15, 0.7, 0.9], d: ["TD", 55, 0.4, 0.25, 0.9], n: ["TD", 60, 0.5, 0.08, 0.9], "ɾ": ["TD", 30, 0.55, 0.1, 0.6], "ʔ": ["AH", 40, 0.1, 0.1, 0.2],
  s: ["SZ", 105, 0.3, 1, 1.6], z: ["SZ", 75, 0.4, 0.7, 1.6],
  "ʃ": ["SH", 105, 0.35, 0.9, 1.8], "ʒ": ["SH", 80, 0.4, 0.6, 1.8], "ʧ": ["SH", 115, 0.25, 0.9, 1.8], "ʤ": ["SH", 90, 0.35, 0.5, 1.8],
  "θ": ["TH", 90, 0.15, 0.7, 1.6], "ð": ["TH", 45, 0.45, 0.15, 1.3],
  k: ["KG", 80, 0.12, 0.5, 0.4], "ɡ": ["KG", 60, 0.35, 0.15, 0.4], "ŋ": ["KG", 70, 0.5, 0.05, 0.5], h: ["KG", 60, 0.2, 0.4, 0.05],
  l: ["L", 60, 0.65, 0.08, 1], "ɹ": ["R", 60, 0.65, 0.1, 1.1], w: ["W", 60, 0.6, 0.05, 2.4], j: ["EE", 50, 0.6, 0.12, 1.2],
  "ɑ": VOWEL("AA", 110, 1), a: VOWEL("AA", 100, 1), "ɒ": VOWEL("AA", 105, 1), "æ": VOWEL("AE", 115, 1), "ʌ": VOWEL("AH", 80), "ɐ": VOWEL("AH", 55, 0.75), "ə": VOWEL("AH", 50, 0.7), "ᵊ": VOWEL("AH", 25, 0.6),
  "ɔ": VOWEL("AO", 110, 0.95), o: VOWEL("OH", 90, 0.9), "ɛ": VOWEL("EH", 85, 0.9), e: VOWEL("EH", 80, 0.9), "ɪ": VOWEL("IH", 60, 0.75), "ᵻ": VOWEL("IH", 45, 0.7), i: VOWEL("EE", 80, 0.75),
  u: VOWEL("OO", 85, 0.75), "ʊ": VOWEL("OO", 60, 0.75), "ɜ": VOWEL("R", 100, 0.85), "ɚ": VOWEL("R", 70, 0.75), "ɝ": VOWEL("R", 100, 0.85),
};
// Kokoro's shorthand for two-part vowels
const PAIRS = { A: "eɪ", I: "aɪ", O: "oʊ", W: "aʊ", Y: "ɔɪ", Q: "əʊ", "ʣ": "dz", "ʦ": "ts" };

/** "hˈaɪ, juː" -> list of sounds with stress, plus optional pauses between words. */
export function readPhonemes(ipa) {
  const text = ipa.normalize("NFC").replace(/t[͡]?ʃ/g, "ʧ").replace(/d[͡]?ʒ/g, "ʤ").replace(/g/g, "ɡ").replace(/r/g, "ɹ").replace(/[AIOWYQʣʦ]/g, (c) => PAIRS[c]);
  const out = [{ pause: true, ms: 40 }];
  let stress = 0;
  for (const ch of text) {
    const s = SOUNDS[ch];
    if (s) {
      const vowel = s[3] === 0.12 && s[4] === 1;
      out.push({ ch, shape: s[0], ms: s[1] * (vowel && stress ? 1.2 : 1), loud: s[2], hiss: s[3], firm: s[4], stress: vowel ? stress : 0, vowel });
      if (vowel) stress = 0;
    } else if (ch === "ˈ") stress = 2;
    else if (ch === "ˌ") stress = 1;
    else if (ch === "ː") {
      const last = out.at(-1);
      if (last && !last.pause) last.ms *= 1.35;
    } else if (ch === " ") {
      if (!out.at(-1).pause) out.push({ pause: true, ms: 0 });
    } else if (/[.,!?;:—…-]/.test(ch)) {
      if (out.at(-1).pause) out.at(-1).ms = 160;
      else out.push({ pause: true, ms: 160 });
    }
  }
  if (out.at(-1).pause) out.at(-1).ms = 160;
  else out.push({ pause: true, ms: 160 });
  // "h" takes the shape of the vowel after it
  out.forEach((p, i) => p.ch === "h" && out[i + 1]?.shape && (p.shape = out[i + 1].shape));
  return out;
}

const HOP = 0.01; // seconds per step

/** Loudness and hissiness of the audio, every 10 ms, both 0..1. */
function listen(data, rate) {
  const hop = Math.round(rate * HOP);
  const n = Math.floor(data.length / hop);
  const loud = new Float32Array(n);
  const hiss = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let e = 0;
    let d = 0;
    const a = Math.max(1, f * hop - (hop >> 1));
    const b = Math.min(data.length, a + hop * 2);
    for (let i = a; i < b; i++) {
      e += data[i] * data[i];
      const x = data[i] - data[i - 1];
      d += x * x;
    }
    loud[f] = Math.sqrt(e / (b - a));
    hiss[f] = e > 1e-9 ? Math.sqrt(d / e) * (rate / 24000) : 0; // fast wiggles = "s", slow = vowels
  }
  const top = [...loud].sort((x, y) => x - y)[Math.floor(n * 0.95)] || 1e-6;
  for (let f = 0; f < n; f++) {
    // 0 = 36 dB below her loud moments, 1 = loud
    loud[f] = Math.min(1, Math.max(0, 1 + Math.log10(loud[f] / top + 1e-6) / 1.8));
    hiss[f] = Math.min(1, Math.max(0, (hiss[f] - 0.15) / 0.75));
  }
  return { n, loud, hiss };
}

/** Finds the timing that best fits the sounds to the audio (dynamic programming). */
function align(sounds, { n, loud, hiss }) {
  const N = sounds.length;
  // how fast she's talking, compared with the usual lengths
  let voiced = 0;
  for (let f = 0; f < n; f++) if (loud[f] > 0.25) voiced++;
  const usual = sounds.reduce((t, p) => t + (p.pause ? 0 : p.ms), 0) / (HOP * 1000);
  const pace = Math.min(2.2, Math.max(0.5, voiced / Math.max(1, usual)));

  let prev = new Float32Array(n + 1).fill(Infinity);
  prev[0] = 0;
  const back = [];
  const sum = new Float32Array(n + 1);
  for (let k = 0; k < N; k++) {
    const p = sounds[k];
    for (let f = 0; f < n; f++) {
      const miss = p.pause ? loud[f] * loud[f] * 6 + (loud[f] > 0.35 ? 0.8 : 0) : (loud[f] - p.loud) ** 2 * 2 + (hiss[f] - p.hiss) ** 2 * 1.6 * Math.min(1, loud[f] * 3) + (loud[f] < 0.06 && p.loud > 0.3 ? 0.8 : 0);
      sum[f + 1] = sum[f] + miss;
    }
    const mean = Math.max(2, (p.ms / (HOP * 1000)) * (p.pause ? 1 : pace));
    const min = p.pause ? 0 : p.ms < 45 ? 1 : 2;
    const max = p.pause ? 90 : Math.ceil(mean * 3.2) + 3;
    const len = new Float32Array(max + 1);
    for (let d = 0; d <= max; d++) len[d] = p.pause ? (d === 0 ? (p.ms ? 0.5 : 0) : p.ms ? 0.1 : 0.9 + d * 0.02) : 0.9 * Math.log(Math.max(d, 0.5) / mean) ** 2;
    const cur = new Float32Array(n + 1).fill(Infinity);
    const from = new Int16Array(n + 1);
    for (let e = 0; e <= n; e++) {
      let best = Infinity;
      let arg = 0;
      for (let d = min; d <= max && d <= e; d++) {
        const c = prev[e - d] + sum[e] - sum[e - d] + len[d];
        if (c < best) {
          best = c;
          arg = d;
        }
      }
      cur[e] = best;
      from[e] = arg;
    }
    back.push(from);
    prev = cur;
  }
  if (!Number.isFinite(prev[n])) return null;
  let e = n;
  for (let k = N - 1; k >= 0; k--) {
    const d = back[k][e];
    sounds[k].end = e * HOP;
    sounds[k].start = (e - d) * HOP;
    e -= d;
  }
  return sounds;
}

const KEYS = ["jaw", "wide", "round", "press", "bite", "teeth", "tongue"];
const LEAD = 0.045; // the mouth arrives just before the sound

export function makeTrack(ipa, buffer) {
  const sound = listen(buffer.getChannelData(0), buffer.sampleRate);
  const list = readPhonemes(ipa || "");
  const count = list.filter((p) => !p.pause).length;
  if (!count || sound.n < count * 2) return null;
  const timed = align(list, sound);
  if (!timed) return null;

  // Blend neighbouring shapes into each other, the way real mouths do: every sound pulls on the
  // mouth around its moment, and firm ones (m, b, p, f, v, w) pull hardest so they always land.
  const frames = sound.n + 12;
  const track = Object.fromEntries([...KEYS, "nod", "pause", "done"].map((k) => [k, new Float32Array(frames)]));
  const weight = new Float32Array(frames);
  const pull = (shape, start, end, firm, scale = 1) => {
    const mid = (start + end) / 2 - LEAD;
    const half = Math.max(0.008, (end - start) / 2 - 0.012);
    const fade = 0.03;
    const a = Math.max(0, Math.floor((mid - half - fade * 5) / HOP));
    const b = Math.min(frames - 1, Math.ceil((mid + half + fade * 5) / HOP));
    for (let f = a; f <= b; f++) {
      const away = Math.max(0, Math.abs(f * HOP - mid) - half);
      const w = firm * Math.exp(-((away / fade) ** 1.5));
      weight[f] += w;
      for (const k of KEYS) track[k][f] += w * shape[k] * (k === "jaw" ? scale : 1);
    }
  };
  let said = 0;
  for (const p of timed) {
    if (p.pause) {
      if (p.end - p.start > 0.05) pull(SHAPES.rest, p.start + 0.02, p.end, 1.2);
      if (p.end - p.start > 0.12) for (let f = Math.floor(p.start / HOP); f < p.end / HOP; f++) track.pause[f] = 1;
      continue;
    }
    // louder and stressed syllables open wider
    let peak = 0;
    for (let f = Math.floor(p.start / HOP); f < p.end / HOP; f++) peak = Math.max(peak, sound.loud[f] || 0);
    const size = p.vowel ? (p.stress === 2 ? 1.1 : p.stress ? 1 : 0.85) * (0.6 + 0.45 * peak) : 1;
    pull(SHAPES[p.shape], p.start, p.end, p.firm, size);
    if (p.stress === 2) {
      // a small nod on each stressed syllable
      const mid = (p.start + p.end) / 2;
      for (let f = Math.max(0, Math.floor((mid - 0.25) / HOP)); f < Math.min(frames, (mid + 0.3) / HOP); f++) {
        track.nod[f] = Math.max(track.nod[f], peak * Math.exp(-(((f * HOP - mid) / 0.11) ** 2)));
      }
    }
    said++;
    for (let f = Math.floor(p.start / HOP); f < frames; f++) track.done[f] = said / count;
  }
  for (let f = 0; f < frames; f++) for (const k of KEYS) track[k][f] = Math.min(1.1, track[k][f] / Math.max(0.05, weight[f]));

  const read = (arr, t) => {
    const x = Math.min(frames - 1.001, Math.max(0, t / HOP));
    const i = Math.floor(x);
    return arr[i] + (arr[i + 1] - arr[i]) * (x - i);
  };
  const names = [...KEYS, "nod", "pause"];
  return {
    sounds: timed,
    at: (t) => Object.fromEntries(names.map((k) => [k, read(track[k], t)])),
    progress: (t) => read(track.done, t),
  };
}
