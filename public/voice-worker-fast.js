// "Lilith 4", made fast. A small voice engine copied her sound from the clip Katy chose, and makes it about
// twice as fast as she talks, handing over each piece as it's made, so she starts within a second.
// Runs on the visitor's own phone, off the main thread so her face keeps moving. Free, no daily limit.
// The voice model is Pocket TTS by Kyutai (CC BY 4.0), the engine is Phonon by Gradium (Apache 2.0).
import { studio } from "./studio.js";

const ENGINE_URL = new URL("./engine/index.js", import.meta.url).href; // see coi-sw.js
const SPEECH_SOUNDS_URL = new URL("./vendor/kokoro.web.js", import.meta.url).href; // the dictionary, for her lips
const HERS = new URL("./vendor/lilith-fast/", import.meta.url).href;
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
    const { PhononTTS } = await import(ENGINE_URL);
    tts = await PhononTTS.load({
      lang: "en",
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
    phonemesOf("Hello.").catch(() => {});
    self.postMessage({ type: "ready", device: "phone", threads: tts.threads, warmupMs: Math.round(performance.now() - t0) });
    pump();
  } catch (err) {
    self.postMessage({ type: "error", message: String(err?.message || err), isolated: false });
  }
}

// The speech sounds in a text. The dictionary's own engine is stopped before it would make any audio.
let speller = null;
let lastSounds = "";
async function phonemesOf(text) {
  speller ||= import(SPEECH_SOUNDS_URL).then(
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

const plain = (text) => {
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
      const phonemes = await phonemesOf(text).catch(() => "");
      self.postMessage({ type: "audio", id, phonemes, slowness: took / 1000 / Math.max(0.2, seconds) });
    } catch (err) {
      current = null;
      self.postMessage({ type: "audio-error", id, message: String(err?.message || err) });
    }
  }
  busy = false;
}
