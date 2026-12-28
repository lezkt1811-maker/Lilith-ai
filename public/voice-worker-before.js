// The voice Lilith had before "Lilith 4". Still used on iPhones, iPads and devices with little memory.
// Makes Lilith's voice on the visitor's own phone, off the main thread so her face keeps moving.
// The engine is Supertonic 3 (free, runs on the device). It's several times faster than real time on
// most phones, so she can finish what she's saying. Its files are kept on this site, download once
// (about 145 MB) and are then saved by the browser.

// Served from this site (not a CDN) so its helper threads are allowed to start. It brings the ONNX
// engine, and the dictionary that turns text into speech sounds for her lips.
const ENGINE_URL = new URL("./vendor/kokoro.web.js", import.meta.url).href;
const FILES = new URL("./vendor/voice/", import.meta.url).href;
const PARTS = { duration: "duration_predictor.onnx", text: "text_encoder.onnx", sound: "vector_estimator.onnx", wave: "vocoder.onnx", style: "style-american.bin", letters: "letters.bin" };
const SAVED = "lilith-voice-2"; // change the number when a file changes
const RATE = 44100;
const DEPTH = 0.93; // under 1 makes her deeper, at the same pace
const CHUNK = 3072; // samples in one step of the engine's sound
const STEPS = 5; // fewer is faster, but under 4 she starts dropping words
const FINE_STEPS = 8; // on a phone with time to spare
let took = 0; // the steps the last line took
let slow = 0; // how long a second of speech has been taking on this phone

let engine = null;
let loading = null;
let queue = [];
let busy = false;
let turn = 0; // goes up when she's interrupted, so the line being made is dropped

self.onmessage = ({ data: msg }) => {
  if (msg.type === "load") loading ||= load();
  else if (msg.type === "speak") queue.push(msg), pump();
  else if (msg.type === "cancel") (queue = []), turn++; // drop what's waiting, and what's being made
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
      const progress = Math.min(99, Math.round(got / 1454122));
      if (progress !== shown) self.postMessage({ type: "progress", progress: (shown = progress) });
    };
    const names = Object.keys(PARTS);
    const [, ...files] = await Promise.all([import(ENGINE_URL), ...names.map((n) => getFile(PARTS[n], onBytes))]);
    const f = Object.fromEntries(names.map((n, i) => [n, files[i]]));
    const { InferenceSession, Tensor } = self.onnxEngine;
    const made = { Tensor };
    for (const n of ["duration", "text", "sound", "wave"]) made[n] = await InferenceSession.create(f[n], { executionProviders: ["wasm"] });
    const style = new Float32Array(f.style.buffer);
    made.style = new Tensor("float32", style.slice(0, 12800), [1, 50, 256]);
    made.pace = new Tensor("float32", style.slice(12800), [1, 8, 16]);
    made.letters = new Int32Array(f.letters.buffer);
    engine = made;
    // Warm-up: the first line is slow, so make it now. Also checks that real sound comes out.
    const hello = await make("Hello. There you are.", 1);
    if (hello && !hasSound(hello)) throw new Error("silent audio");
    // the voice she had before isn't needed any more
    for (const old of ["transformers-cache", "kokoro-voices", "lilith-voice-1"]) self.caches?.delete(old).catch(() => {});
    self.postMessage({ type: "ready", device: "phone", threads: self.crossOriginIsolated ? navigator.hardwareConcurrency : 1, warmupMs: Math.round(performance.now() - t0) });
    pump();
  } catch (err) {
    engine = null;
    self.postMessage({ type: "error", message: String(err?.message || err), isolated: self.crossOriginIsolated });
  }
}

/** Text as the engine reads it: plain punctuation, and a full stop at the end so she doesn't trail off. */
function plain(text) {
  text = text.normalize("NFKD").replace(/[‘’´`]/g, "'").replace(/[“”«»]/g, '"').replace(/\s*[—–]\s*/g, ", ").replace(/…/g, "...").replace(/[*_#~|<>\[\]{}\\]/g, " ").replace(/\s+/g, " ").trim();
  return /[.!?,;:'")]$/.test(text) ? text : text + ".";
}

// Lets a message in (such as "cancel") between two steps of the engine, without slowing it down.
const gate = new MessageChannel();
let letIn = null;
gate.port1.onmessage = () => letIn?.();
const breathe = () => new Promise((r) => ((letIn = r), gate.port2.postMessage(0)));

/** The sound of a line, or null if she was interrupted while it was being made. */
async function make(text, speed) {
  const mine = turn;
  const dropped = async () => (await breathe(), turn !== mine);
  const { Tensor, style, letters } = engine;
  const ids = [...`<en>${plain(text)}</en>`].map((c) => letters[c.codePointAt(0)] ?? -1).filter((n) => n >= 0);
  const textIds = new Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]);
  const textMask = new Tensor("float32", new Float32Array(ids.length).fill(1), [1, 1, ids.length]);
  const { duration } = await engine.duration.run({ text_ids: textIds, style_dp: engine.pace, text_mask: textMask });
  const seconds = duration.data[0] / (speed / DEPTH);
  if (await dropped()) return null;
  const { text_emb } = await engine.text.run({ text_ids: textIds, style_ttl: style, text_mask: textMask });
  const n = Math.ceil((seconds * RATE) / CHUNK);
  let latent = new Tensor("float32", noise(144 * n), [1, 144, n]);
  const mask = new Tensor("float32", new Float32Array(n).fill(1), [1, 1, n]);
  const steps = (took = slow > 0.9 ? STEPS - 1 : slow && slow < 0.35 ? FINE_STEPS : STEPS); // a slow phone gets a small head start
  const total = new Tensor("float32", new Float32Array([steps]), [1]);
  for (let i = 0; i < steps; i++) {
    const step = new Tensor("float32", new Float32Array([i]), [1]);
    const out = await engine.sound.run({ noisy_latent: latent, text_emb, style_ttl: style, latent_mask: mask, text_mask: textMask, current_step: step, total_step: total });
    latent = out.denoised_latent;
    if (await dropped()) return null;
  }
  const { wav_tts } = await engine.wave.run({ latent });
  return wav_tts.data.slice(0, Math.round(seconds * RATE));
}

/** The same grain every time, so she always sounds like herself. */
function noise(n) {
  let s = 1811;
  const random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Float32Array.from({ length: n }, () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()));
}

const HER_PITCH = 168; // Hz, the middle of her voice
const FREE = 0.7; // semitones a line may wander from it: people do
const MOST = 1.2; // the most a line is moved
/**
 * The engine starts each line at a pitch of its own, so some would come out too high or too low.
 * Returns how much faster (over 1) or slower to play a line, to bring a stray one nearer her own voice.
 */
function steadyPitch(data) {
  const rate = (RATE * DEPTH) / 4;
  const size = Math.round(rate * 0.04);
  const near = Math.floor(rate / 330);
  const far = Math.floor(rate / 80);
  const w = new Float32Array(size);
  const found = [];
  for (let at = 0; at + size * 4 < data.length; at += size * 4) {
    let mean = 0;
    for (let i = 0; i < size; i++) mean += w[i] = data[at + i * 4];
    mean /= size;
    let all = 0;
    for (let i = 0; i < size; i++) all += (w[i] -= mean) * w[i];
    if (all / size < 0.0004) continue; // quiet
    let best = 0;
    let lag = 0;
    for (let l = near; l < far; l++) {
      let sum = 0;
      for (let i = l; i < size; i++) sum += w[i] * w[i - l];
      if (sum > best) (best = sum), (lag = l);
    }
    if (best > all * 0.55) found.push(rate / lag);
  }
  if (found.length < 6) return 1;
  const off = 12 * Math.log2(found.sort((a, b) => a - b)[found.length >> 1] / HER_PITCH);
  const move = Math.sign(off) * Math.min(MOST, Math.max(0, Math.abs(off) - FREE));
  return 2 ** (-move / 12);
}

function hasSound(data) {
  let peak = 0;
  for (const v of data) {
    if (!Number.isFinite(v)) return false;
    peak = Math.max(peak, Math.abs(v));
  }
  return peak > 0.02 && peak < 4;
}

// The speech sounds in a text, for her lips. The text is turned into sounds, then stopped before the
// dictionary's own engine would make any audio.
let speller = null;
let lastSounds = "";
async function phonemesOf(text) {
  try {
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
  } catch {
    return "";
  }
}

async function pump() {
  if (!engine || busy) return;
  const msg = queue.shift();
  if (!msg) return;
  busy = true;
  try {
    const t0 = performance.now();
    const data = await make(msg.text, msg.speed || 1);
    if (!data) return (busy = false), pump(); // interrupted: go straight to what she says next
    if (!hasSound(data)) throw new Error("silent audio");
    const sr = Math.round(RATE * DEPTH * steadyPitch(data));
    const phonemes = await phonemesOf(msg.text);
    const slowness = (performance.now() - t0) / 1000 / (data.length / sr); // over 1: slower than she talks
    const usual = (slowness * STEPS) / took; // what it would have been with the usual steps
    slow = slow ? slow * 0.6 + usual * 0.4 : usual;
    self.postMessage({ type: "audio", id: msg.id, data, sr, phonemes, slowness }, [data.buffer]);
  } catch (err) {
    self.postMessage({ type: "audio-error", id: msg.id, message: String(err?.message || err) });
  }
  busy = false;
  pump();
}
