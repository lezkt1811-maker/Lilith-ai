// Lilith's voice. Only natural-sounding neural voices; never the browser's robotic voice.
//  1. Instant voice (optional, free key): Groq's Orpheus voices, generated in the cloud in well
//     under a second. Through the local server (GROQ_API_KEY) or the visitor's own free key.
//  2. Kokoro (free, no key): an open-source neural voice that runs inside the browser (slower).
//     Default voice "Heart": smooth and warm.
// If her voice is still downloading, she waits for it. If it can't load at all, she shows
// captions instead of speaking.
//
// speak(sentence, { onstart, onend, onlevel, onprogress }) queues one sentence; sentences play in order.
// onlevel(0..1, { wide, round }) reports mouth shapes about 60×/s so her lips follow the sound.

import { sayable } from "./say.js";
import { makeTrack } from "./lips.js";

const CLOUD_KEY_STORE = "lilith.groqKey";
const CLOUD_VOICE_STORE = "lilith.groqVoice";
const CLOUD_MODEL = "canopylabs/orpheus-v1-english";
const CLOUD_MAX_CHARS = 195; // Groq accepts up to 200 characters per request
export const DEFAULT_VOICE_ID = "autumn";

let memory = {};
const store = {
  get: (k) => {
    try {
      return localStorage.getItem(k) ?? memory[k] ?? "";
    } catch {
      return memory[k] ?? "";
    }
  },
  set: (k, v) => {
    memory[k] = v;
    try {
      v ? localStorage.setItem(k, v) : localStorage.removeItem(k);
    } catch {}
  },
};
export const getCloudKey = () => store.get(CLOUD_KEY_STORE);
export const setCloudKey = (v) => store.set(CLOUD_KEY_STORE, (v || "").trim());
export const getVoiceId = () => store.get(CLOUD_VOICE_STORE) || DEFAULT_VOICE_ID;
export const setVoiceId = (v) => store.set(CLOUD_VOICE_STORE, (v || "").trim());
// Instant voices (Groq Orpheus): the smooth female voices.
export const CLOUD_VOICES = [
  { id: "autumn", label: "Autumn (soft, sultry)" },
  { id: "hannah", label: "Hannah (smooth, warm)" },
  { id: "diana", label: "Diana (confident, sassy)" },
];

// ---------------- Kokoro (free, in-browser) ----------------
export const KOKORO_VOICES = [
  { id: "af_bella", label: "Bella 🔥 (sultry)" },
  { id: "af_heart", label: "Heart ❤️ (smooth, warm)" },
  { id: "af_nicole", label: "Nicole 🎧 (soft whisper)" },
  { id: "bf_emma", label: "Emma (British, elegant)" },
];
const KOKORO_VOICE_STORE = "lilith.kokoroVoice";
export const getKokoroVoice = () => store.get(KOKORO_VOICE_STORE) || "af_bella";
export const setKokoroVoice = (v) => store.set(KOKORO_VOICE_STORE, v);
const KOKORO_SPEED = 1.0;

class KokoroClient {
  constructor() {
    this.worker = null;
    this.ready = false;
    this.failed = false;
    this.pending = new Map();
    this.made = new Map(); // sentences prepared ahead of time
    this.done = new Set(); // the ones that are finished
    this.busy = false;
    this.nextId = 1;
    this.onstatus = null; // ({ type: "progress"|"ready"|"error", progress?, message? })
    this.readyPromise = new Promise((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    this.readyPromise.catch(() => {});
  }
  /** Starts the helper thread (small); load() then downloads the voice itself (big). */
  startWorker() {
    if (this.worker || this.failed) return;
    try {
      this.worker = new Worker(new URL("./kokoro-worker.js", import.meta.url), { type: "module" });
    } catch (err) {
      this.fail(String(err));
      return;
    }
    this.worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === "ready") {
        this.ready = true;
        this.resolveReady();
        this.onstatus?.(m);
      } else if (m.type === "progress" || m.type === "upgraded" || m.type === "upgrade-skipped") {
        this.onstatus?.(m);
      } else if (m.type === "error") {
        this.fail(m.message, m);
      } else if (m.type === "audio" || m.type === "audio-error" || m.type === "phonemes") {
        const p = this.pending.get(m.id);
        if (!p) return; // cancelled
        this.pending.delete(m.id);
        m.type === "audio-error" ? p.reject(new Error(m.message)) : p.resolve(m);
      }
    };
    this.worker.onerror = (e) => this.fail(e.message || "voice worker failed");
  }
  load() {
    this.startWorker();
    if (this.loading || !this.worker) return;
    this.loading = true;
    // The big GPU model downloads in the background unless the visitor asked to save data.
    this.worker.postMessage({ type: "load", allowGpu: !navigator.connection?.saveData });
  }
  fail(message, extra = {}) {
    this.failed = true;
    this.ready = false;
    this.rejectReady(new Error(message));
    this.onstatus?.({ ...extra, type: "error", message });
  }
  /** Resolves when the voice is ready (waits while it downloads). */
  whenReady() {
    this.load();
    return this.readyPromise;
  }
  /** The speech sounds in a sentence, for lip-sync when another voice is speaking. */
  phonemes(text) {
    this.startWorker();
    if (!this.worker) return Promise.resolve("");
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve: (m) => resolve(m.phonemes), reject });
      this.worker.postMessage({ type: "phonemes", id, text });
    });
  }
  /** Makes these sentences ahead of time, so they can be said the moment they're needed. */
  async prepare(sentences) {
    await this.whenReady();
    for (const text of sentences) {
      if (this.busy) return; // a call is on: her real words come first
      const key = getKokoroVoice() + "|" + text;
      if (this.made.has(key)) continue;
      const job = this.generate(text); // shared if she needs it before it's finished
      this.made.set(key, job);
      await job.then(() => this.done.add(key)).catch(() => this.made.delete(key));
    }
  }
  generate(text) {
    const made = this.made.get(getKokoroVoice() + "|" + text);
    if (made) return made;
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ type: "speak", id, text, voice: getKokoroVoice(), speed: KOKORO_SPEED });
    });
  }
  cancel() {
    this.worker?.postMessage({ type: "cancel" });
    for (const p of this.pending.values()) p.reject(new DOMException("aborted", "AbortError"));
    this.pending.clear();
  }
}

export class Voice {
  constructor() {
    this.queue = [];
    this.playing = null;
    this.mode = "kokoro"; // "cloud-server" | "cloud-direct" | "kokoro"
    this.ctx = null;
    this.analyser = null;
    this.levelBuf = null;
    this.onError = null;
    this.timers = new Set();
    this.kokoro = new KokoroClient();
  }

  /** Start downloading the free voice in the background. onstatus gets progress/ready/error. */
  preload(onstatus) {
    this.kokoro.onstatus = onstatus;
    this.kokoro.load();
  }

  /** Get the free voice's opening lines ready before the call starts. */
  prepare(sentences) {
    this.kokoro.prepare(sentences.map((s) => sayable(s.trim()))).catch(() => {});
  }

  /** True if this line is already made and can be said instantly. */
  isPrepared(sentence) {
    return this.mode === "kokoro" && this.kokoro.done.has(getKokoroVoice() + "|" + sayable(sentence.trim()));
  }
  set inCall(on) {
    this.kokoro.busy = on;
  }

  /** True while a sentence can actually be heard. */
  get sounding() {
    return !!this.playing?.startedAt;
  }

  get ready() {
    return this.mode !== "kokoro" || this.kokoro.ready;
  }

  /** Decide which engine to use: the visitor's own Groq key, the server's voice, or Kokoro. */
  configure({ serverTts = false, ttsUrl = "api/tts" } = {}) {
    this.ttsUrl = ttsUrl;
    this.mode = getCloudKey() ? "cloud-direct" : serverTts ? "cloud-server" : "kokoro";
  }

  /** Must be called from a click/tap so audio is allowed to play. */
  unlock() {
    try {
      this.ctx ||= new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === "suspended") this.ctx.resume();
      if (!this.analyser) {
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 1024;
        this.analyser.smoothingTimeConstant = 0.3; // react to each syllable
        this.analyser.connect(this.ctx.destination);
        this.levelBuf = new Uint8Array(this.analyser.fftSize);
      }
    } catch {
      /* no WebAudio */
    }
    return this.ctx;
  }

  speak(text, cb = {}) {
    text = sayable(text.trim()); // says Ophiuchus, 1989 and 13-sign properly
    if (!text) return;
    if (!this.ctx || (this.mode === "kokoro" && this.kokoro.failed)) return this.showOnly(text, cb);
    const engine = this.mode === "kokoro" ? "kokoro" : "cloud";
    if (engine === "cloud" && text.length > CLOUD_MAX_CHARS) return this.speakParts(text, cb);
    const ctrl = new AbortController();
    const audio = engine === "cloud" ? this.fetchCloud(text, ctrl.signal) : this.kokoroAudio(text);
    const item = { text, cb, ctrl, engine, audio };
    // Lip-sync is worked out before the sentence plays. If it's late or fails, her mouth follows
    // the tone of her voice instead, and she's never held up for it.
    const sounds = engine === "cloud" ? this.kokoro.phonemes(text).catch(() => "") : null;
    item.ready = audio.then(async (buffer) => {
      const ipa = buffer.phonemes ?? (await Promise.race([sounds, new Promise((r) => setTimeout(r, 350, ""))]));
      try {
        item.track = ipa ? makeTrack(ipa, buffer) : null;
      } catch (err) {
        console.warn("lip-sync:", err);
      }
      return buffer;
    });
    item.ready.catch(() => {});
    item.audio.catch(() => {}); // handled when it's this item's turn
    this.queue.push(item);
    if (!this.playing) this.playNext();
  }

  cancel() {
    for (const item of this.queue) item.ctrl.abort();
    this.queue = [];
    if (this.playing) {
      this.playing.ctrl.abort();
      try {
        this.playing.source?.stop();
      } catch {}
      this.playing = null;
    }
    cancelAnimationFrame(this.levelRaf);
    this.kokoro.cancel();
    for (const t of this.timers) clearTimeout(t); // (also stops intervals)
    this.timers.clear();
  }

  /** Split long text into pieces the cloud voice accepts, at natural breaks. */
  speakParts(text, cb) {
    const parts = [];
    let rest = text;
    while (rest.length > CLOUD_MAX_CHARS) {
      const window = rest.slice(0, CLOUD_MAX_CHARS);
      const cut = Math.max(window.lastIndexOf(", "), window.lastIndexOf("; "), window.lastIndexOf(" — "));
      const at = cut > 60 ? cut + 1 : window.lastIndexOf(" ");
      parts.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) parts.push(rest);
    const total = parts.reduce((n, p) => n + p.length, 0);
    let before = 0;
    parts.forEach((part, i) => {
      const from = before / total;
      const share = part.length / total;
      before += part.length;
      this.speak(part, {
        onprogress: (p) => cb.onprogress?.(from + p * share),
        onstart: i === 0 ? cb.onstart : undefined,
        onend: i === parts.length - 1 ? cb.onend : undefined,
        onlevel: cb.onlevel,
      });
    });
  }

  /** No voice available: show the words as a caption for about as long as speaking would take. */
  showOnly(text, cb) {
    cb.onstart?.();
    const ms = 600 + text.length * 55;
    const t0 = performance.now();
    const tick = setInterval(() => {
      const t = (performance.now() - t0) / 1000;
      cb.onprogress?.(Math.min(1, (t * 1000) / ms));
      // she mouths the words silently
      cb.onlevel?.(0.75 * Math.abs(Math.sin(t * 11)) * (0.45 + 0.55 * Math.abs(Math.sin(t * 3.7 + 1))), {
        wide: 0.5 + 0.5 * Math.sin(t * 5.3),
        round: Math.max(0, Math.sin(t * 3.1)),
      });
    }, 50);
    const t = setTimeout(() => {
      clearInterval(tick);
      this.timers.delete(tick);
      this.timers.delete(t);
      cb.onlevel?.(0);
      cb.onend?.();
    }, ms);
    this.timers.add(t).add(tick);
  }

  // ---------------- Kokoro ----------------
  async kokoroAudio(text) {
    await this.kokoro.whenReady(); // waits while the voice downloads
    const { data, sr, phonemes } = await this.kokoro.generate(text);
    const buffer = this.ctx.createBuffer(1, data.length, sr);
    buffer.copyToChannel(data, 0);
    buffer.phonemes = phonemes || "";
    return buffer;
  }

  // ---------------- Instant cloud voice (Groq Orpheus) ----------------
  async fetchCloud(text, signal) {
    const voice = getVoiceId();
    let res;
    try {
      res =
        this.mode === "cloud-server"
          ? await fetch(this.ttsUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ text, voice }),
              signal,
            })
          : await fetch("https://api.groq.com/openai/v1/audio/speech", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${getCloudKey()}` },
              body: JSON.stringify({ model: CLOUD_MODEL, voice, input: text, response_format: "wav" }),
              signal,
            });
    } catch (err) {
      if (signal.aborted) throw err;
      const e = new Error("Couldn't reach the instant voice from this page");
      e.status = 0;
      throw e;
    }
    if (!res.ok) {
      let detail = "";
      try {
        detail = (await res.json())?.error?.message || "";
      } catch {}
      let message = `Instant voice error ${res.status}`;
      if (res.status === 401) message = "The Groq key was rejected";
      else if (res.status === 429) message = "Instant voice hit its free limit for now";
      else if (/terms/i.test(detail)) message = "Accept the Orpheus voice terms in your Groq console first";
      const e = new Error(message);
      e.status = res.status;
      throw e;
    }
    return await this.ctx.decodeAudioData(await res.arrayBuffer());
  }

  async playNext() {
    const item = this.queue.shift();
    if (!item) {
      this.playing = null;
      return;
    }
    this.playing = item;
    let buffer;
    try {
      buffer = await item.ready;
    } catch (err) {
      if (item.ctrl.signal.aborted || err?.name === "AbortError") return;
      this.onError?.(err);
      this.playing = null;
      const rest = [item, ...this.queue.splice(0)];
      for (const r of rest) r.ctrl.abort();
      if (item.engine === "cloud") {
        // the instant voice failed: switch to the free Kokoro voice for the rest of the call
        this.mode = "kokoro";
        for (const r of rest) this.speak(r.text, r.cb);
      } else {
        // the free voice failed to load: captions only (never a robotic voice)
        for (const r of rest) this.showOnly(r.text, r.cb);
      }
      return;
    }
    if (item.ctrl.signal.aborted || this.playing !== item) return;

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.analyser);
    item.source = source;
    source.onended = () => {
      cancelAnimationFrame(this.levelRaf);
      item.cb.onlevel?.(0);
      if (this.playing !== item) return; // cancelled
      item.cb.onend?.();
      this.playNext();
    };
    item.cb.onstart?.();
    source.start();
    item.startedAt = this.ctx.currentTime;
    item.duration = buffer.duration;
    this.trackLevel(item);
  }

  /**
   * Moves her mouth while a sentence plays, about 60 times a second. Normally from the lip-sync
   * track (lips.js). Without one, it reads rough shapes from the sound itself:
   *  level  how open the jaw is (loudness, measured against her own recent peak)
   *  wide   lips stretched, as in "ee" or "s"  ·  round  lips drawn in, as in "oo" or "w"
   */
  trackLevel(item) {
    const freq = new Uint8Array(this.analyser.frequencyBinCount);
    const hz = this.ctx.sampleRate / this.analyser.fftSize;
    const band = (lo, hi) => {
      let sum = 0;
      const a = Math.floor(lo / hz);
      const b = Math.max(a + 1, Math.min(freq.length, Math.ceil(hi / hz)));
      for (let i = a; i < b; i++) sum += freq[i];
      return sum / (b - a);
    };
    this.tone ??= -60;
    this.toneDev ??= 40;
    const clamp = (x) => Math.min(1, Math.max(0, x));
    // sound reaches the ear a little after the clock says so (a lot later on Bluetooth)
    const delay = Math.min(0.5, this.ctx.outputLatency || this.ctx.baseLatency || 0);
    const tick = () => {
      if (this.playing !== item) return;
      if (item.track) {
        const now = this.ctx.currentTime - item.startedAt - delay;
        const { jaw, tongue, ...shape } = item.track.at(now);
        item.cb.onprogress?.(item.track.progress(now));
        item.cb.onlevel?.(jaw, { ...shape, tongueUp: tongue, synced: true });
        this.levelRaf = requestAnimationFrame(tick);
        return;
      }
      item.cb.onprogress?.(clamp((this.ctx.currentTime - item.startedAt) / item.duration));
      this.analyser.getByteTimeDomainData(this.levelBuf);
      this.analyser.getByteFrequencyData(freq);
      let sum = 0;
      for (let i = 0; i < this.levelBuf.length; i++) {
        const v = (this.levelBuf[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / this.levelBuf.length);
      this.peak = Math.max(rms, (this.peak || 0.1) * 0.997, 0.03);
      const loud = clamp((rms / this.peak - 0.06) / 0.8);

      const low = band(200, 550); // the hum under every vowel
      const mid = band(650, 1300); // strong when the jaw is wide open ("ah")
      const front = band(1900, 3400); // strong when the lips are spread ("ee")
      const hiss = band(4500, 8500); // "s", "sh", "f"
      // Every voice has its own brightness, so vowels are judged against her running average.
      const tone = front - mid;
      if (loud > 0.25) {
        this.tone += (tone - this.tone) * 0.012;
        this.toneDev += (Math.abs(tone - this.tone) - this.toneDev) * 0.012;
      }
      const lean = (tone - this.tone) / Math.max(15, this.toneDev);
      const wide = clamp((lean - 0.2) / 1.1);
      const round = clamp((-lean - 0.1) / 0.8) * clamp((low - mid) / 40);
      const ah = clamp((mid - low + 55) / 65);
      const consonant = clamp((hiss - low) / 30);
      const level = Math.pow(loud, 0.7) * (0.5 + 0.5 * ah) * (1 - 0.5 * consonant);
      item.cb.onlevel?.(clamp(level), { wide: Math.max(wide, consonant * 0.7), round });
      this.levelRaf = requestAnimationFrame(tick);
    };
    tick();
  }
}
