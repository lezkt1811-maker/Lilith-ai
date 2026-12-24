// Runs the free Kokoro text-to-speech model off the main thread, so Lilith's
// face keeps animating smoothly while her voice is being generated.
// Models download once and are then cached by the browser.

// Served from this site (not a CDN) so its helper threads are allowed to start.
const KOKORO_URL = new URL("./vendor/kokoro.web.js", import.meta.url).href;
const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";

let tts = null;
let loading = null;
let queue = [];
let busy = false;

self.onmessage = (e) => {
  const msg = e.data;
  if (msg.type === "load") load(msg.allowGpu);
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

// Two-step loading:
//  1. The 90 MB CPU version, so her voice is ready quickly (multi-threaded when the page is
//     cross-origin isolated).
//  2. Then, if the device has a GPU (WebGPU), the GPU version (~310 MB, once) loads quietly in
//     the background and takes over when it's ready: many times faster on phones.
async function create(KokoroTTS, { device, dtype }, phase, timedRuns = 1) {
  const seen = {};
  const engine = await KokoroTTS.from_pretrained(MODEL_ID, {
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
  });
  // Warm-up: the first generation is slow (compiling, allocating), so do it now rather than on
  // her first real sentence. Also checks the output is real audio and times it.
  let ms = 0;
  for (let i = 0; i < timedRuns; i++) {
    const t0 = performance.now();
    const test = await engine.generate("Hello. There you are.", { voice: "af_bella" });
    ms = performance.now() - t0;
    let peak = 0;
    for (const v of test.audio) peak = Math.max(peak, Math.abs(v));
    if (!Number.isFinite(peak) || peak < 0.01) throw new Error(`${device} produced silent audio`);
  }
  return { engine, ms: Math.round(ms) };
}

function load(allowGpu) {
  loading ||= (async () => {
    let KokoroTTS;
    let cpu;
    try {
      ({ KokoroTTS } = await import(KOKORO_URL));
      cpu = await create(KokoroTTS, { device: "wasm", dtype: "q8" }, "cpu");
      tts = cpu.engine;
      self.postMessage({
        type: "ready",
        device: "wasm",
        threads: self.crossOriginIsolated ? navigator.hardwareConcurrency : 1,
        warmupMs: cpu.ms,
      });
      pump();
    } catch (err) {
      self.postMessage({ type: "error", message: String(err?.message || err), isolated: self.crossOriginIsolated });
      return;
    }

    // Step 2: background GPU upgrade
    try {
      if (!allowGpu || !self.navigator?.gpu) return;
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) return;
      const gpu = await create(KokoroTTS, { device: "webgpu", dtype: "fp32" }, "gpu", 2);
      if (gpu.ms < cpu.ms * 0.8) {
        tts = gpu.engine; // later sentences use the GPU
        self.postMessage({ type: "upgraded", device: "webgpu", warmupMs: gpu.ms, cpuMs: cpu.ms });
      } else {
        self.postMessage({ type: "upgrade-skipped", gpuMs: gpu.ms, cpuMs: cpu.ms });
      }
    } catch (err) {
      self.postMessage({ type: "upgrade-skipped", message: String(err?.message || err) });
    }
  })();
}

async function pump() {
  if (!tts || busy) return;
  const msg = queue.shift();
  if (!msg) return;
  busy = true;
  try {
    const phonemes = await toPhonemes(msg.text);
    const audio = await tts.generate(msg.text, { voice: msg.voice, speed: msg.speed });
    const data = audio.audio;
    self.postMessage({ type: "audio", id: msg.id, data, sr: audio.sampling_rate, phonemes }, [data.buffer]);
  } catch (err) {
    self.postMessage({ type: "audio-error", id: msg.id, message: String(err?.message || err) });
  }
  busy = false;
  pump();
}
