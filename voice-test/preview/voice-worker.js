// "Lilith 4", made fast. A small voice engine copied her sound from the clip Katy chose, and makes it about
// two to three times as fast as she talks, handing over each piece as it's made, so she starts within a second.
// Runs on the visitor's own phone, off the main thread so her face keeps moving. Free, no daily limit.
// The voice model is Pocket TTS by Kyutai (CC BY 4.0), the engine is Phonon by Gradium (Apache 2.0).
import { studio } from "./studio.js";

// The engine's files come through coi-sw.js, which keeps them and lets it use several processor cores.
// Browsers inside some apps can't do that: there it comes straight from its public home, on one core.
const ENGINE = new URL("./engine/", import.meta.url).href;
const PUBLIC_ENGINE = "https://cdn.jsdelivr.net/npm/phonon-tts@0.10.2/";
const HERS = new URL("./voice/engine/", import.meta.url).href;
const HF = "https://huggingface.co/";
const MODEL = {
  weights: { q8: HF + "lmz/pocket-tts-without-voice-cloning-q8/resolve/c2d23606a738c5afb5e24e44f9d2f5d6af1b4528/tts_b6369a24.gguf" },
  tokenizer: HF + "kyutai/pocket-tts-without-voice-cloning/resolve/0fc18535ef60b43603130f82832a2b6dbbe6b04b/languages/english_2026-01/tokenizer.json",
  config: HERS + "config.json",
  defaultVoice: "lilith",
  voices: { lilith: HERS + "lilith.safetensors" },
};
const CALM = 0.3; // how steady her tone is
const QUIET = 0.012; // below this it's the silence around her words

let tts = null;
let loading = null;
let queue = [];
let current = null; // the line being made
let busy = false;

self.onmessage = ({ data: msg }) => {
  if (msg.type === "load") loading ||= load();
  else if (msg.type === "speak") queue.push(msg), pump();
  else if (msg.type === "cancel") (queue = []), current?.cancel(); // drop what's waiting, and what's being made
};

async function load() {
  try {
    const t0 = performance.now();
    let shown = -1;
    const here = await engineHere();
    const { PhononTTS } = await import((here ? ENGINE : PUBLIC_ENGINE) + "index.js");
    tts = await PhononTTS.load({
      lang: "en",
      ...(here ? {} : { threads: 1, workerUrl: URL.createObjectURL(new Blob([`import "${PUBLIC_ENGINE}worker.js";`], { type: "text/javascript" })) }),
      model: MODEL,
      onProgress: ({ file, loaded, total, cached }) => {
        if (file !== "weights" || cached) return;
        const progress = Math.min(99, Math.round((loaded / (total || 146499264)) * 100));
        if (progress !== shown) self.postMessage({ type: "progress", progress: (shown = progress) });
      },
    });
    // Warm-up, and a check that real sound comes out.
    const hello = await tts.synth("Hello.", { temperature: CALM });
    if (!hello.some((v) => Math.abs(v) > 0.05)) throw new Error("silent audio");
    // the voices she had before aren't needed any more
    for (const old of ["transformers-cache", "kokoro-voices", "lilith-voice-1", "lilith-voice-2", "lilith-voice-4"]) self.caches?.delete(old).catch(() => {});
    self.postMessage({ type: "ready", device: "phone", threads: tts.threads, warmupMs: Math.round(performance.now() - t0) });
    pump();
  } catch (err) {
    self.postMessage({ type: "error", message: String(err?.message || err) });
  }
}

/** True when coi-sw.js is handing out the engine. Right after an update, that needs a moment. */
async function engineHere() {
  for (let i = 0; i < 12; i++) {
    if (await fetch(ENGINE + "index.js").then((r) => r.ok, () => false)) return true;
    if (!self.crossOriginIsolated) return false;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

const plain = (text) => {
  text = text.replace(/\bh+m+\b/gi, "mm"); // it reads "hmm" as letters, and "mm" as the sound
  text = text.replace(/[*_#~|<>\[\]{}\\]/g, " ").replace(/\s+/g, " ").trim();
  return /[.!?…]["'”’)]*$/.test(text) ? text : text.replace(/[,;:–—-]*$/, "") + ".";
};

async function pump() {
  if (busy || !tts) return;
  busy = true;
  while (queue.length) {
    const { id, text } = queue.shift();
    try {
      const t0 = performance.now();
      const polish = studio();
      let seconds = 0;
      let held = []; // quiet sound at the end, passed on only if she has more to say
      let begun = false;
      let stopped = false;
      const stream = tts.stream(plain(text), { temperature: CALM });
      current = { cancel: () => ((stopped = true), stream.cancel()) };
      const send = (data) => {
        seconds += data.length / tts.sampleRate;
        self.postMessage({ type: "piece", id, data, sr: tts.sampleRate }, [data.buffer]);
      };
      let took = 0;
      for await (const raw of stream) {
        if (stopped) break;
        took = performance.now() - t0;
        let pcm = polish(raw);
        if (!begun) {
          const at = pcm.findIndex((v) => Math.abs(v) > QUIET * 2);
          if (at < 0) {
            held = [pcm]; // the last quiet piece may hold the breath before her first word
            continue;
          }
          const before = held[0] || new Float32Array(0);
          const both = new Float32Array(before.length + pcm.length);
          both.set(before);
          both.set(pcm, before.length);
          pcm = both.slice(Math.max(0, before.length + at - Math.round(tts.sampleRate * 0.04)));
          held = [];
          begun = true;
        }
        const loud = pcm.some((v) => Math.abs(v) > QUIET);
        held.push(pcm);
        if (loud) held.splice(0).forEach(send);
      }
      await stream.done.catch((e) => {
        if (!stopped) throw e;
      });
      current = null;
      if (stopped) continue;
      if (held.length) send(held[0]); // a soft end
      self.postMessage({ type: "audio", id, slowness: took / 1000 / Math.max(0.2, seconds) });
    } catch (err) {
      current = null;
      self.postMessage({ type: "audio-error", id, message: String(err?.message || err) });
    }
  }
  busy = false;
}
