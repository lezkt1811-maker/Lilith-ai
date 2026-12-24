// Lilith's voice. Only natural-sounding neural voices; never the browser's robotic voice.
//  1. Instant voice (optional, free key): Groq's Orpheus voices, generated in the cloud in well
//     under a second. Through the local server (GROQ_API_KEY) or the visitor's own free key.
//  2. Kokoro (free, no key): an open-source neural voice that runs inside the browser (slower).
//     Default voice "Bella": low and warm.
// If her voice is still downloading, she waits for it. If it can't load at all, she shows
// captions instead of speaking.
//
// speak(sentence, { onstart, onend, onlevel }) queues one sentence; sentences play in order.
// onlevel(0..1) reports loudness about 60×/s so her lips follow the actual sound.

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
  { id: "autumn", label: "Autumn (soft, low)" },
  { id: "hannah", label: "Hannah (smooth, warm)" },
  { id: "diana", label: "Diana (confident)" },
];

// ---------------- Kokoro (free, in-browser) ----------------
export const KOKORO_VOICES = [
  { id: "af_bella", label: "Bella 🔥 (low, warm)" },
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
    this.nextId = 1;
    this.onstatus = null; // ({ type: "progress"|"ready"|"error", progress?, message? })
    this.readyPromise = new Promise((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    this.readyPromise.catch(() => {});
  }
  load() {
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
      } else if (m.type === "audio" || m.type === "audio-error") {
        const p = this.pending.get(m.id);
        if (!p) return; // cancelled
        this.pending.delete(m.id);
        m.type === "audio" ? p.resolve(m) : p.reject(new Error(m.message));
      }
    };
    this.worker.onerror = (e) => this.fail(e.message || "voice worker failed");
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
  generate(text) {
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

  get ready() {
    return this.mode !== "kokoro" || this.kokoro.ready;
  }

  /** Decide which engine to use. serverTts: does the local server have a voice key? */
  configure({ serverTts = false } = {}) {
    this.mode = serverTts ? "cloud-server" : getCloudKey() ? "cloud-direct" : "kokoro";
  }

  /** Must be called from a click/tap so audio is allowed to play. */
  unlock() {
    try {
      this.ctx ||= new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === "suspended") this.ctx.resume();
      if (!this.analyser) {
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 1024;
        this.analyser.connect(this.ctx.destination);
        this.levelBuf = new Uint8Array(this.analyser.fftSize);
      }
    } catch {
      /* no WebAudio */
    }
    return this.ctx;
  }

  speak(text, cb = {}) {
    text = text.trim();
    if (!text) return;
    if (!this.ctx || (this.mode === "kokoro" && this.kokoro.failed)) return this.showOnly(text, cb);
    const engine = this.mode === "kokoro" ? "kokoro" : "cloud";
    if (engine === "cloud" && text.length > CLOUD_MAX_CHARS) return this.speakParts(text, cb);
    const ctrl = new AbortController();
    const audio = engine === "cloud" ? this.fetchCloud(text, ctrl.signal) : this.kokoroAudio(text);
    const item = { text, cb, ctrl, engine, audio };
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
    for (const t of this.timers) clearTimeout(t);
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
    parts.forEach((part, i) =>
      this.speak(part, {
        onstart: i === 0 ? cb.onstart : undefined,
        onend: i === parts.length - 1 ? cb.onend : undefined,
        onlevel: cb.onlevel,
      }),
    );
  }

  /** No voice available: show the words as a caption for about as long as speaking would take. */
  showOnly(text, cb) {
    cb.onstart?.();
    const t = setTimeout(() => {
      this.timers.delete(t);
      cb.onend?.();
    }, Math.min(6000, 600 + text.length * 55));
    this.timers.add(t);
  }

  // ---------------- Kokoro ----------------
  async kokoroAudio(text) {
    await this.kokoro.whenReady(); // waits while the voice downloads
    const { data, sr } = await this.kokoro.generate(text);
    const buffer = this.ctx.createBuffer(1, data.length, sr);
    buffer.copyToChannel(data, 0);
    return buffer;
  }

  // ---------------- Instant cloud voice (Groq Orpheus) ----------------
  async fetchCloud(text, signal) {
    const voice = getVoiceId();
    let res;
    try {
      res =
        this.mode === "cloud-server"
          ? await fetch("api/tts", {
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
      buffer = await item.audio;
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
    this.trackLevel(item);
  }

  trackLevel(item) {
    const tick = () => {
      if (this.playing !== item) return;
      this.analyser.getByteTimeDomainData(this.levelBuf);
      let sum = 0;
      for (let i = 0; i < this.levelBuf.length; i++) {
        const v = (this.levelBuf[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / this.levelBuf.length);
      item.cb.onlevel?.(Math.min(1, rms * 4.5));
      this.levelRaf = requestAnimationFrame(tick);
    };
    tick();
  }
}
