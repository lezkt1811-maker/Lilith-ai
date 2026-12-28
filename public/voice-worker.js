// Makes Lilith's voice on the visitor's own phone, off the main thread so her face keeps moving.
// This is "Lilith 4", the voice Katy chose: Kokoro (free, Apache 2.0) with a mix of three of its American
// women, then the same studio finish on every line: more body, more edge, and a small dark room around her.
// Its files are kept on this site, download once (about 97 MB) and are then saved by the browser.
// The voice before this one is in voice-worker-before.js, for devices without the memory for this one.

// Served from this site (not a CDN) so its helper threads are allowed to start. It brings the ONNX
// engine, and the dictionary that turns text into speech sounds, for the voice and for her lips.
const ENGINE_URL = new URL("./vendor/kokoro.web.js", import.meta.url).href;
const FILES = new URL("./vendor/lilith/", import.meta.url).href;
const PARTS = { model: "lilith.onnx", voice: "voice.bin", sounds: "sounds.json" };
const SAVED = "lilith-voice-4"; // change the number when a file changes
const BYTES = 97062000;
const RATE = 24000;
const PACE = 1.01; // her usual pace (0.97 in voice.js) comes out at the pace Katy chose
const LONGEST = 509; // speech sounds the engine takes at once

let engine = null;
let loading = null;
let queue = [];
let busy = false;

self.onmessage = ({ data: msg }) => {
  if (msg.type === "load") loading ||= load();
  else if (msg.type === "speak") queue.push(msg), pump();
  else if (msg.type === "cancel") queue = []; // drop what's waiting
};

/** One file, from this browser's saved copy when there is one. */
async function getFile(name, onBytes) {
  const url = FILES + name;
  const saved = await self.caches?.open(SAVED).catch(() => null);
  const had = await saved?.match(url).catch(() => null);
  if (had) return new Uint8Array(await had.arrayBuffer());
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${name} ${res.status}`);
  const pieces = [];
  let size = 0;
  for (const reader = res.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    pieces.push(value);
    size += value.length;
    onBytes(value.length);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of pieces) all.set(p, at), (at += p.length);
  await saved?.put(url, new Response(all)).catch(() => {});
  return all;
}

async function load() {
  try {
    const t0 = performance.now();
    let got = 0;
    let shown = -1;
    const onBytes = (n) => {
      got += n;
      const progress = Math.min(99, Math.round((got / BYTES) * 100));
      if (progress !== shown) self.postMessage({ type: "progress", progress: (shown = progress) });
    };
    const [, model, voice, sounds] = await Promise.all([import(ENGINE_URL), ...Object.values(PARTS).map((n) => getFile(n, onBytes))]);
    const { InferenceSession, Tensor } = self.onnxEngine;
    engine = {
      Tensor,
      session: await InferenceSession.create(model, { executionProviders: ["wasm"] }),
      voice: new Float32Array(voice.buffer),
      sounds: JSON.parse(new TextDecoder().decode(sounds)),
    };
    // Warm-up: the first line is slow, so make it now. Also checks that real sound comes out.
    if (!hasSound((await make("Hello. There you are.", 1)).data)) throw new Error("silent audio");
    // the voices she had before aren't needed any more
    for (const old of ["transformers-cache", "kokoro-voices", "lilith-voice-1", "lilith-voice-2"]) self.caches?.delete(old).catch(() => {});
    self.postMessage({ type: "ready", device: "phone", threads: self.crossOriginIsolated ? navigator.hardwareConcurrency : 1, warmupMs: Math.round(performance.now() - t0) });
    pump();
  } catch (err) {
    engine = null;
    self.postMessage({ type: "error", message: String(err?.message || err), isolated: self.crossOriginIsolated });
  }
}

// The speech sounds in a text. The dictionary's own engine is stopped before it would make any audio.
let speller = null;
let lastSounds = "";
async function phonemesOf(text) {
  speller ||= import(ENGINE_URL).then(
    ({ KokoroTTS }) =>
      new KokoroTTS(null, (sounds) => {
        lastSounds = sounds;
        throw new Error("stop here");
      }),
  );
  const s = await speller;
  lastSounds = "";
  await s.generate(text, { voice: "af_heart" }).catch(() => {});
  return lastSounds;
}

/** The sound of a line, finished, with the speech sounds in it. */
async function make(text, speed) {
  const { Tensor, session, voice, sounds } = engine;
  const phonemes = await phonemesOf(text.replace(/[*_#~|<>\[\]{}\\]/g, " "));
  const ids = [...phonemes].map((c) => sounds[c]).filter((n) => n !== undefined).slice(0, LONGEST);
  if (!ids.length) return { data: new Float32Array(RATE / 4), phonemes: "", spoken: false };
  const { audio } = await session.run({
    tokens: new Tensor("int64", BigInt64Array.from([0, ...ids, 0], BigInt), [1, ids.length + 2]),
    style: new Tensor("float32", voice.slice(ids.length * 256, ids.length * 256 + 256), [1, 256]),
    speed: new Tensor("float32", new Float32Array([speed * PACE]), [1]),
  });
  return { data: finish(audio.data), phonemes, spoken: true };
}

// ---------------- the studio finish ----------------
// Filters: [what goes in], [what is fed back]
const BODY = [[0.0353713277, 0, -0.0353713277], [1, -1.9253693701, 0.9292573446]]; // 140-420 Hz
const EDGE = [[0.2694968428, 0, -0.2694968428], [1, -1.1435298772, 0.4610063144]]; // 1500-4200 Hz
const AIR = [[0.5, -0.5], [1, 0]]; // above 6000 Hz
const ROOM = [[0.203212857, 0, -0.4064257141, 0, 0.203212857], [1, -2.2681666793, 1.8166594438, -0.7425963378, 0.1979055466]]; // 250-5000 Hz
const LEVEL = 0.11;

function filter(x, [b, a]) {
  const y = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) {
    let v = 0;
    for (let k = 0; k < b.length && k <= i; k++) v += b[k] * x[i - k];
    for (let k = 1; k < a.length && k <= i; k++) v -= a[k] * y[i - k];
    y[i] = v;
  }
  return y;
}

function finish(raw) {
  // only her voice, without the silence around it
  let peak = 0;
  for (const v of raw) peak = Math.max(peak, Math.abs(v));
  let from = 0;
  let to = raw.length - 1;
  while (from < to && Math.abs(raw[from]) <= peak * 0.02) from++;
  while (to > from && Math.abs(raw[to]) <= peak * 0.02) to--;
  const x = Float64Array.from(raw.subarray(Math.max(0, from - 500), to + 1500));
  let sum = 0;
  let n = 0;
  for (const v of x) if (Math.abs(v) > 0.01) (sum += v * v), n++;
  const up = n ? LEVEL / Math.sqrt(sum / n) : 1;
  // quiet words come up and loud ones down, so she never sounds meek
  let e = 0;
  for (let i = 0; i < x.length; i++) {
    x[i] *= up;
    e = e * 0.996 + x[i] * x[i] * 0.004;
    x[i] *= (Math.max(Math.sqrt(e + 1e-9), 0.025) / LEVEL) ** -0.4;
  }
  for (const [part, much] of [[BODY, 0.35], [EDGE, 0.45], [AIR, 0.3]]) {
    const more = filter(x, part);
    for (let i = 0; i < x.length; i++) x[i] += much * more[i];
  }
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * 2.2) / 2.2;
  return withRoom(x);
}

/** The same small room every time. */
let room = null;
function roomSound() {
  let s = 1811;
  const random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const noise = Float64Array.from({ length: RATE }, (_, i) => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()) * Math.exp((-i / RATE) * 7));
  const r = filter(noise, ROOM).fill(0, 0, 480);
  let sum = 0;
  for (const v of r) sum += v * v;
  return r.map((v) => (v / Math.sqrt(sum)) * 0.1);
}
const BLOCK = 65536;
function withRoom(x) {
  if (!room) {
    const re = new Float64Array(BLOCK);
    re.set(roomSound());
    const im = new Float64Array(BLOCK);
    fft(re, im);
    room = { re, im };
  }
  const out = new Float32Array(x.length + RATE);
  out.set(x);
  const step = BLOCK - RATE;
  for (let at = 0; at < x.length; at += step) {
    const re = new Float64Array(BLOCK);
    const im = new Float64Array(BLOCK);
    re.set(x.subarray(at, at + step));
    fft(re, im);
    for (let i = 0; i < BLOCK; i++) {
      const a = re[i] * room.re[i] - im[i] * room.im[i];
      im[i] = -(re[i] * room.im[i] + im[i] * room.re[i]); // turned round, so the same fft undoes it
      re[i] = a;
    }
    fft(re, im);
    for (let i = 0; i < BLOCK && at + i < out.length; i++) out[at + i] += re[i] / BLOCK;
  }
  return out;
}
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) ([re[i], re[j]] = [re[j], re[i]]), ([im[i], im[j]] = [im[j], im[i]]);
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    for (let k = 0; k < half; k++) {
      const c = Math.cos((-2 * Math.PI * k) / size);
      const d = Math.sin((-2 * Math.PI * k) / size);
      for (let i = k; i < n; i += size) {
        const r = re[i + half] * c - im[i + half] * d;
        const m = re[i + half] * d + im[i + half] * c;
        re[i + half] = re[i] - r;
        im[i + half] = im[i] - m;
        re[i] += r;
        im[i] += m;
      }
    }
  }
}

function hasSound(data) {
  let peak = 0;
  for (const v of data) {
    if (!Number.isFinite(v)) return false;
    peak = Math.max(peak, Math.abs(v));
  }
  return peak > 0.02 && peak < 4;
}

async function pump() {
  if (!engine || busy) return;
  const msg = queue.shift();
  if (!msg) return;
  busy = true;
  try {
    const t0 = performance.now();
    const { data, phonemes, spoken } = await make(msg.text, msg.speed || 1);
    if (spoken && !hasSound(data)) throw new Error("silent audio");
    const slowness = (performance.now() - t0) / 1000 / (data.length / RATE - (spoken ? 1 : 0)); // over 1: slower than she talks
    self.postMessage({ type: "audio", id: msg.id, data, sr: RATE, phonemes, slowness }, [data.buffer]);
  } catch (err) {
    self.postMessage({ type: "audio-error", id: msg.id, message: String(err?.message || err) });
  }
  busy = false;
  pump();
}
