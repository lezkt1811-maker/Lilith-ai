// Runs the free Kokoro text-to-speech model off the main thread, so Lilith's
// face keeps animating smoothly while her voice is being generated.
// Models download once and are then cached by the browser.

// Served from this site (not a CDN) so its helper threads are allowed to start.
const KOKORO_URL = new URL("./vendor/kokoro.web.js", import.meta.url).href;
const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";

// Lilith's own voice, "Nocturne": 65% Bella and 35% Nicole. The engine asks for a voice file by
// name; hers is made here by averaging the two real files.
const VOICE = "lilith";
const RECIPE = { af_bella: 0.65, af_nicole: 0.35 };
const DEPTH = 0.93; // lowers her pitch: she speaks a little faster and is played back that much slower
const realFetch = self.fetch.bind(self);
// Her voice model is one file on this site: the same Kokoro voice, stored small (96 MB) but run at
// full precision, with the silence around every line left out so there's less to make. The processor
// and the graphics chip use the same file, so the fast version needs no second download.
const MODEL_FILE = new URL("./vendor/lilith-voice.onnx", import.meta.url).href;
self.fetch = async (input, init) => {
  const url = String(input?.url || input);
  if (url.endsWith("/onnx/model.onnx")) return realFetch(MODEL_FILE);
  if (!url.endsWith(`/voices/${VOICE}.bin`)) return realFetch(input, init);
  const files = await Promise.all(
    Object.entries(RECIPE).map(async ([id, share]) => {
      const res = await realFetch(url.replace(`${VOICE}.bin`, `${id}.bin`));
      if (!res.ok) throw new Error(`voice ${id}: ${res.status}`);
      return new Float32Array(await res.arrayBuffer()).map((v) => v * share);
    }),
  );
  return new Response(files[0].map((v, k) => v + files[1][k]).buffer);
};
/** Lets an engine take her voice, with an American accent ("a"). */
function addVoice(engine) {
  const check = engine._validate_voice.bind(engine);
  engine._validate_voice = (v) => (v === VOICE ? "a" : check(v));
  return engine;
}

let tts = null;
let cpuEngine = null; // the ordinary version, kept in case the faster one misbehaves
let loading = null;
let queue = [];
let busy = false;

self.onmessage = (e) => {
  const msg = e.data;
  if (msg.type === "load") load(msg.gpu);
  else if (msg.type === "speak") {
    queue.push(msg);
    pump();
  } else if (msg.type === "phonemes") {
    toPhonemes(msg.text).then((phonemes) => self.postMessage({ type: "phonemes", id: msg.id, phonemes }));
  } else if (msg.type === "cancel") {
    queue = []; // drop anything not started yet
  }
};

// The speech sounds in a text (for lip-sync), from the same dictionary her voice uses. Doesn't
// need the voice model: the text is turned into sounds, then stopped before any audio is made.
let speller = null;
let lastSounds = "";
let turn = Promise.resolve();
const toPhonemes = (text) => (turn = turn.then(() => spell(text))); // one at a time
async function spell(text) {
  try {
    speller ||= import(KOKORO_URL).then(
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

// Loading:
//  - A device whose graphics chip has already proved itself starts straight on it.
//  - Otherwise the processor version loads first, so she can talk, and then the graphics chip is
//    tried with the same file. It takes over only if it sounds the same and is clearly faster.
async function create(KokoroTTS, { device, dtype }, phase, timedRuns = 1) {
  const seen = {};
  const engine = addVoice(await KokoroTTS.from_pretrained(MODEL_ID, {
    dtype,
    device,
    progress_callback: (p) => {
      if (p.status !== "progress" || !p.total) return;
      seen[p.file] = p;
      const files = Object.values(seen);
      const loaded = files.reduce((a, f) => a + (f.loaded || 0), 0);
      const total = files.reduce((a, f) => a + (f.total || 0), 0);
      if (total > 5e6) self.postMessage({ type: "progress", phase, progress: Math.round((loaded / total) * 100) });
    },
  }));
  // Warm-up: the first generation is slow (compiling, allocating), so do it now rather than on
  // her first real sentence. Also checks the output is real audio and times it.
  let ms = 0;
  let shape = null;
  for (let i = 0; i < timedRuns; i++) {
    const t0 = performance.now();
    const test = await engine.generate("Hello. There you are.", { voice: VOICE });
    ms = performance.now() - t0;
    let peak = 0;
    for (const v of test.audio) peak = Math.max(peak, Math.abs(v));
    if (!Number.isFinite(peak) || peak < 0.01) throw new Error(`${device} produced silent audio`);
    shape = outline(test.audio);
  }
  return { engine, ms: Math.round(ms), shape };
}

/** The rise and fall of a sound, 40 values a second. */
function outline(data) {
  const out = [];
  for (let i = 0; i + 600 <= data.length; i += 600) {
    let sum = 0;
    for (let k = i; k < i + 600; k++) sum += data[k] * data[k];
    out.push(Math.sqrt(sum / 600));
  }
  return out;
}
/** 1 when two sounds rise and fall together; near 0 when one of them is noise. */
function likeness(a, b) {
  const n = Math.min(a.length, b.length);
  if (Math.abs(a.length - b.length) > 3 || n < 8) return 0;
  const mean = (x) => x.slice(0, n).reduce((p, v) => p + v, 0) / n;
  const [ma, mb] = [mean(a), mean(b)];
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < n; i++) {
    ab += (a[i] - ma) * (b[i] - mb);
    aa += (a[i] - ma) ** 2;
    bb += (b[i] - mb) ** 2;
  }
  return ab / Math.sqrt(aa * bb || 1);
}

const CPU = { device: "wasm", dtype: "fp32" };
const GPU = { device: "webgpu", dtype: "fp32" };
let cpu = null;
async function loadCpu(KokoroTTS) {
  // if this site's own file can't be used, the standard small version does the job
  cpu = await create(KokoroTTS, CPU, "cpu").catch(() => create(KokoroTTS, { device: "wasm", dtype: "q8" }, "cpu"));
  cpuEngine = cpu.engine;
  return cpu;
}
function ready(device, ms) {
  self.postMessage({ type: "ready", device, threads: self.crossOriginIsolated ? navigator.hardwareConcurrency : 1, warmupMs: ms });
  pump();
}

/** gpu: "yes" it has proved itself here, "no" it can't, "" not tried yet. */
function load(gpu = "") {
  loading ||= (async () => {
    try {
      const { KokoroTTS } = await import(KOKORO_URL);
      if (gpu === "yes") {
        try {
          const g = await create(KokoroTTS, GPU, "cpu", 2);
          tts = g.engine;
          return ready("webgpu", g.ms);
        } catch (err) {
          self.postMessage({ type: "upgrade-skipped", message: String(err?.message || err) });
        }
      }
      tts = (await loadCpu(KokoroTTS)).engine;
      ready("wasm", cpu.ms);
      if (gpu === "") await upgrade(KokoroTTS);
    } catch (err) {
      self.postMessage({ type: "error", message: String(err?.message || err), isolated: self.crossOriginIsolated });
    }
  })();
  return loading;
}

async function upgrade(KokoroTTS) {
  let why = "";
  try {
    if (!(await self.navigator?.gpu?.requestAdapter())) throw new Error("no WebGPU here");
    while (busy || queue.length) await new Promise((r) => setTimeout(r, 200)); // never in the middle of a line
    busy = true;
    self.postMessage({ type: "upgrading" });
    const g = await create(KokoroTTS, GPU, "gpu", 2);
    if (likeness(g.shape, cpu.shape) < 0.85) throw new Error("sounds wrong");
    if (g.ms >= cpu.ms * 0.8) throw new Error("not faster");
    tts = g.engine; // from now on she uses the graphics chip
    self.postMessage({ type: "upgraded", warmupMs: g.ms, before: cpu.ms });
  } catch (err) {
    why = String(err?.message || err);
  }
  busy = false;
  if (why) self.postMessage({ type: "upgrade-skipped", message: why });
  pump();
}

function hasSound(data) {
  let peak = 0;
  for (const v of data) {
    if (!Number.isFinite(v)) return false;
    if (Math.abs(v) > peak) peak = Math.abs(v);
  }
  return peak > 0.02 && peak < 4;
}

async function pump() {
  if (!tts || busy) return;
  const msg = queue.shift();
  if (!msg) return;
  busy = true;
  try {
    const phonemes = await toPhonemes(msg.text);
    const t0 = performance.now();
    const options = { voice: VOICE, speed: (msg.speed || 1) / DEPTH };
    // the sounds are already worked out for her lips, so don't work them out twice
    const say = () => (phonemes ? tts.generate_from_ids(tts.tokenizer(phonemes, { truncation: true }).input_ids, options) : tts.generate(msg.text, options));
    let made = await say().catch((err) => {
      if (tts === cpuEngine) throw err;
      return null;
    });
    // Some phones' graphics chips make silence or noise: go back to the ordinary version for good.
    if (tts !== cpuEngine && !(made && hasSound(made.audio))) {
      self.postMessage({ type: "upgrade-skipped", message: "silent audio" });
      tts = cpuEngine || (await loadCpu((await import(KOKORO_URL)).KokoroTTS)).engine;
      made = await say();
    }
    const { audio: data, sampling_rate } = made;
    const sr = Math.round(sampling_rate * DEPTH);
    const slowness = (performance.now() - t0) / 1000 / (data.length / sr); // over 1: slower than she talks
    self.postMessage({ type: "audio", id: msg.id, data, sr, phonemes, slowness }, [data.buffer]);
  } catch (err) {
    self.postMessage({ type: "audio-error", id: msg.id, message: String(err?.message || err) });
  }
  busy = false;
  pump();
}
