// Lilith's voice: "Athena", a mature woman. It's made by her own server (Cloudflare's free
// allowance), so the phone only plays it and she answers fast. Her greeting and opening words are
// recorded there once and cost nothing to say.
// When the day's free amount is used up, or a sentence doesn't arrive in time, she uses the voice built
// into the visitor's phone, lowered to sound older. It's free, instant and never runs out.
// A device without one makes "Nocturne" itself with kokoro-worker.js (slower). If nothing works, her
// words are shown as captions instead.
//
// speak(sentence, { onstart, onend, onlevel, onprogress }, style) queues one sentence.
// onlevel(0..1, { wide, round }) reports mouth shapes about 60×/s so her lips follow the sound.

import { sayable } from "./say.js";
import { makeTrack } from "./lips.js";

const CLOUD_KEY_STORE = "lilith.groqKey";

/** How she speaks about different things: pace, loudness, and the breath after each sentence (seconds). */
export const STYLES = {
  everyday: { speed: 1.14, gain: 1, pause: 0.14 }, // warm, conversational
  wrath: { speed: 1.18, gain: 1.18, pause: 0.1 }, // wrongs done to women: forceful
  stars: { speed: 1.06, gain: 1, pause: 0.2 }, // astrology: measured, mystical
  comfort: { speed: 1.0, gain: 0.9, pause: 0.26 }, // support: gentle
  deep: { speed: 1.05, gain: 0.97, pause: 0.24 }, // philosophy: slow, reflective
};
const LOUDNESS = 0.11; // every line is brought to the same level before its style is applied
const STUCK_VOICE = 15000; // ms to wait for one line's sound before moving on with captions, so she never just stops
const LATE_VOICE = 4000; // ms to wait for her server before the phone's own voice says the line
const WAIT_FOR_VOICE = 6000; // ms to hold a sentence while her voice downloads, before captions take over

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
/** A 0..1 setting kept in this browser. */
export const getVolume = () => (store.get("lilith.volume") === "" ? 1 : Number(store.get("lilith.volume")));
export const getSpeaks = () => store.get("lilith.speaks") !== "0";
export const setSpeaks = (on) => store.set("lilith.speaks", on ? "1" : "0");
/** Her voice has been downloaded to this device before. */
export const voiceSaved = () => store.get("lilith.voiceSaved") === "1";
// Which version of her voice this device uses: "" the ordinary one, "gpu" the graphics chip (it has
// proved itself here), "q8" the standard small one. See kokoro-worker.js.
// If the page died while the graphics chip was in use or being tried, don't try it again.
const ENGINE = "lilith.engine";
const NO_GPU = "lilith.noGpu";
if (store.get("lilith.gpuTrying")) {
  store.set("lilith.gpuTrying", "");
  store.set(NO_GPU, "1");
  if (store.get(ENGINE) === "gpu") store.set(ENGINE, "");
}

// ---------------- the engine (runs in kokoro-worker.js) ----------------
const TRIAL_MS = 60000; // the graphics chip gets this long to prove itself
/** How long a line may take before that version of her voice counts as stuck. */
const patience = (engine, text) => (engine === "gpu" ? 6000 : 12000) + text.length * (engine === "gpu" ? 30 : 160);

class KokoroClient {
  constructor() {
    this.worker = null;
    this.engine = "";
    this.ready = false;
    this.failed = false;
    this.pending = new Map(); // lines being made, oldest first: id -> { text, speed, resolve, reject }
    this.nextId = 1;
    this.onstatus = null; // ({ type: "progress"|"ready"|"faster"|"rescue"|"error", progress?, message? })
    this.readyPromise = new Promise((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    this.readyPromise.catch(() => {});
  }
  makeWorker() {
    return new Worker(new URL("./kokoro-worker.js" + new URL(import.meta.url).search, import.meta.url), { type: "module" });
  }
  /** Downloads her voice and gets it ready. */
  load() {
    if (!this.worker && !this.failed) this.start(store.get(ENGINE) || "cpu");
  }
  start(engine) {
    this.engine = engine;
    this.ready = false;
    if (engine === "gpu") store.set("lilith.gpuTrying", "1");
    try {
      this.use(this.makeWorker());
    } catch (err) {
      return this.fail(String(err));
    }
    this.worker.postMessage({ type: "load", engine });
    if (engine === "gpu") this.starting = setTimeout(() => this.rescue("took too long to start"), TRIAL_MS);
  }
  use(worker) {
    this.worker = worker;
    worker.onmessage = (e) => worker === this.worker && this.hear(e.data);
    worker.onerror = (e) => worker === this.worker && this.rescue(e.message || "voice worker failed");
  }
  hear(m) {
    if (m.type === "ready") {
      clearTimeout(this.starting);
      this.ready = true;
      store.set("lilith.gpuTrying", "");
      store.set("lilith.voiceSaved", "1");
      this.resolveReady();
      this.resend();
      this.onstatus?.(m);
      if (m.engine === "cpu") this.tryFaster(m);
    } else if (m.type === "progress") this.onstatus?.(m);
    else if (m.type === "error") this.rescue(m.message, m);
    else if (m.type === "audio-error") this.pending.has(m.id) && this.rescue(m.message);
    else if (m.type === "audio") {
      const p = this.pending.get(m.id);
      this.pending.delete(m.id);
      this.watch();
      if (!p) return; // cancelled
      if (!this.pending.size) this.onbusy?.(false);
      p.resolve(m);
      this.settle();
    }
  }
  /** Gives up on a version of her voice that is stuck or broken, and says the same lines with the next one. */
  rescue(why, extra = {}) {
    clearTimeout(this.starting);
    clearTimeout(this.stuck);
    console.warn(`voice: ${this.engine} version stopped (${why})`);
    store.set("lilith.gpuTrying", "");
    this.worker?.terminate();
    const next = { gpu: "cpu", cpu: "q8" }[this.engine];
    if (this.engine === "gpu") store.set(NO_GPU, "1");
    if (!next) return this.fail(why, extra);
    store.set(ENGINE, next === "cpu" ? "" : next);
    this.trial?.terminate();
    this.trial = null;
    this.onstatus?.({ type: "rescue", message: why });
    this.start(next);
  }
  /** Tries the graphics chip on the side, where it can't get in her way. */
  tryFaster({ shape, warmupMs }) {
    const small = navigator.deviceMemory && navigator.deviceMemory < 4; // not enough room for both versions
    if (this.trial || !navigator.gpu || small || !shape || store.get(NO_GPU)) return;
    if (this.inCall?.()) return void (this.laterTrial = { shape, warmupMs }); // not while she's talking to someone
    store.set("lilith.gpuTrying", "1");
    const trial = (this.trial = this.makeWorker());
    const done = (why) => {
      clearTimeout(timer);
      store.set("lilith.gpuTrying", "");
      if (!why) return;
      store.set(NO_GPU, "1");
      trial.terminate();
      if (this.trial === trial) this.trial = null;
      console.info("graphics chip not used:", why);
    };
    const timer = setTimeout(() => done("took too long"), TRIAL_MS);
    trial.onerror = (e) => done(e.message || "failed");
    trial.onmessage = ({ data: m }) => {
      if (m.type === "error") done(m.message);
      else if (m.type === "ready") {
        done();
        this.better = { worker: trial, ms: m.warmupMs };
        this.settle();
      }
    };
    trial.postMessage({ type: "load", engine: "gpu", like: { shape, ms: warmupMs } });
  }
  /** Between lines: move over to the faster version, if it passed. */
  settle() {
    if (!this.better || this.pending.size) return;
    this.worker.terminate();
    this.engine = "gpu";
    this.use(this.better.worker);
    store.set(ENGINE, "gpu");
    this.onstatus?.({ type: "faster", warmupMs: this.better.ms });
    this.better = this.trial = null;
  }
  callEnded() {
    const t = this.laterTrial;
    this.laterTrial = null;
    if (t && this.engine === "cpu" && this.ready) this.tryFaster(t);
  }
  fail(message, extra = {}) {
    this.failed = true;
    this.ready = false;
    this.rejectReady(new Error(message));
    for (const p of this.pending.values()) p.reject(new Error(message));
    this.pending.clear();
    this.onbusy?.(false);
    this.onstatus?.({ ...extra, type: "error", message });
  }
  /** Resolves when the voice is ready (waits while it downloads). */
  whenReady() {
    this.load();
    return this.readyPromise;
  }
  generate(text, speed) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { text, speed, resolve, reject });
      this.onbusy?.(true);
      if (!this.ready) return; // sent when this version is ready
      this.worker.postMessage({ type: "speak", id, text, speed });
      if (this.pending.size === 1) this.watch();
    });
  }
  resend() {
    for (const [id, { text, speed }] of this.pending) this.worker.postMessage({ type: "speak", id, text, speed });
    this.watch();
  }
  /** Watches the line being made now. */
  watch() {
    clearTimeout(this.stuck);
    const [line] = this.pending.values();
    if (line && this.ready) this.stuck = setTimeout(() => this.rescue("a line never came"), patience(this.engine, line.text));
  }
  /** The speech sounds in a sentence, for her lips when her server makes the sound. Needs no voice download. */
  phonemes(text) {
    try {
      this.speller ||= Object.assign(this.makeWorker(), { waiting: new Map() });
      const { speller } = this;
      speller.onmessage = ({ data: m }) => speller.waiting.get(m.id)?.(m.phonemes || "");
      return new Promise((resolve) => {
        const id = this.nextId++;
        speller.waiting.set(id, (p) => (speller.waiting.delete(id), resolve(p)));
        speller.postMessage({ type: "phonemes", id, text });
      });
    } catch {
      return Promise.resolve("");
    }
  }
  cancel() {
    clearTimeout(this.stuck);
    this.worker?.postMessage({ type: "cancel" });
    for (const p of this.pending.values()) p.reject(new DOMException("aborted", "AbortError"));
    this.pending.clear();
    this.onbusy?.(false);
  }
}

// ---------------- recorded lines ----------------
let lines = {}; // what she says -> { file, phonemes, and the sound in each voice }
const LINES_URL = new URL("./voice/", import.meta.url);
fetch(new URL("lines.json", LINES_URL), { cache: "no-cache" })
  .then((r) => (r.ok ? r.json() : {}))
  .then((l) => {
    lines = l;
  })
  .catch(() => {});

// ---------------- the voice built into the phone ----------------
const synth = window.speechSynthesis;
const PHONE_PITCH = 0.72; // lower than usual: an older woman
const MAN = /\bmale\b|\b(?:david|mark|daniel|george|james|ryan|guy|alex|fred|arthur|gordon|rishi|aaron|thomas|oliver|eric|christopher|roger|steffan|andrew|brian)\b/i;
/** The best English woman on this device, British first (like Athena). */
function phoneVoice() {
  const rank = (v) => (/^en[-_]GB/i.test(v.lang) ? 0 : /^en[-_]US/i.test(v.lang) ? 1 : 2) + (v.localService ? 0 : 0.5); // on the device: no waiting
  return (synth?.getVoices() || []).filter((v) => /^en/i.test(v.lang) && !MAN.test(v.name)).sort((a, b) => rank(a) - rank(b))[0];
}
phoneVoice(); // some browsers only start loading their list when asked

const soundOf = (url) => {
  const p = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`recorded line ${r.status}`))));
  p.catch(() => {});
  return p;
};
/** The recorded sound of a line, in the voice being used. */
const recording = (text, url) => (url ? (lines[text].fast ||= soundOf(`${url("api/line")}?t=${encodeURIComponent(text)}`)) : (lines[text].bytes ||= soundOf(new URL(lines[text].file, LINES_URL))));

export class Voice {
  constructor() {
    this.queue = [];
    this.playing = null;
    this.ctx = null;
    this.analyser = null;
    this.levelBuf = null;
    this.paused = false;
    this.speaks = getSpeaks(); // off: her replies are captions only
    // seconds of work for each second of speech here, remembered from last time; phones start with a guess
    this.pace = Number(store.get("lilith.slowness")) || (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 1.1 : 0);
    this.onSilent = null; // called when she speaks but can't be heard, with the reason
    this.timers = new Set();
    this.kokoro = new KokoroClient();
    this.fast = true; // her server's voice; false: the one made on this device
    this.url = (path) => path; // full address of her server's functions
    this.onUsedUp = null; // called when the server's free amount for today runs out
  }

  /** Which voice to use, decided when a call starts. */
  choose(fast, url) {
    this.fast = fast;
    this.url = url;
    this.usedUp = false;
  }
  /** Gets her recorded lines ready in the background, most needed first, a few at a time. */
  async fetchLines() {
    if (this.phone) return;
    const url = this.fast ? this.url : null;
    const all = Object.keys(lines);
    for (let i = 0; i < all.length; i += 6) await Promise.allSettled(all.slice(i, i + 6).map((t) => recording(t, url)));
  }
  /** True while she can't make new sentences yet because the device's voice is still downloading. */
  get waiting() {
    return !this.fast && !this.phone && !this.kokoro.failed && !this.kokoro.ready;
  }
  get broken() {
    return this.fast ? this.usedUp : !this.phone && this.kokoro.failed;
  }
  /** Her server's voice is used up, and this device has a voice of its own to carry on with. */
  get phone() {
    return !this.fast && !!phoneVoice();
  }
  /** How many seconds of work each second of speech takes: only matters for the device's voice. */
  get slowness() {
    return this.fast || this.phone ? 0 : this.pace;
  }

  /** Start downloading her voice in the background. onstatus gets progress/ready/error. */
  preload(onstatus) {
    this.kokoro.onstatus = onstatus;
    this.kokoro.load();
  }

  /** True if this line is recorded and can be said instantly. */
  isPrepared(sentence) {
    return this.speaks && sayable(sentence.trim()) in lines;
  }

  /** True while a sentence can actually be heard. */
  get sounding() {
    return !!this.playing?.startedAt;
  }

  /** Must be called from a click/tap so audio is allowed to play. */
  unlock() {
    try {
      if (!this.ctx) {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        // the phone can switch the sound off in the middle of a sentence (a call, another app): switch it back on
        this.ctx.addEventListener("statechange", () => this.playing && !this.paused && this.ctx.state !== "running" && this.ctx.resume().catch(() => {}));
      }
      this.paused = false;
      if (this.ctx.state === "suspended") this.ctx.resume();
      if (!this.analyser) {
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 1024;
        this.analyser.smoothingTimeConstant = 0.3; // react to each syllable
        this.volume = this.ctx.createGain(); // after the analyser, so her lips move the same when she's quiet
        this.volume.gain.value = getVolume();
        this.analyser.connect(this.volume).connect(this.ctx.destination);
        this.levelBuf = new Uint8Array(this.analyser.fftSize);
      }
    } catch {
      /* no WebAudio */
    }
    return this.ctx;
  }
  setVolume(v) {
    store.set("lilith.volume", String(v));
    if (this.volume) this.volume.gain.value = v;
  }

  pause() {
    if (!this.playing || this.paused) return;
    this.paused = true;
    if (this.playing.spoken) synth.cancel(); // phones can't hold a sentence halfway: she says it again
    this.ctx?.suspend();
  }
  resume() {
    this.paused = false;
    this.ctx?.resume();
    this.playing?.spoken?.();
  }

  /** aloud: say it even if she's set to captions only. */
  speak(text, cb = {}, style = "everyday", aloud = false) {
    text = sayable(text.trim()); // says Ophiuchus, 1989 and 13-sign properly
    if (!text) return;
    const item = { text, cb, style: STYLES[style] || STYLES.everyday, ctrl: new AbortController() };
    item.muted = !this.ctx || !(this.speaks || aloud);
    item.silent = item.muted || this.phone || (this.broken && !(text in lines));
    // The sound is made ahead of its turn, and her lip movements are worked out with it.
    item.ready = item.silent ? Promise.resolve(null) : this.sound(item);
    item.ready.catch(() => {}); // handled when it's this item's turn
    this.queue.push(item);
    if (!this.playing) this.playNext();
  }

  /** Makes a line ahead of time, so it plays the moment it's wanted. */
  async prepare(text, style = "everyday") {
    if (!this.speaks || !this.ctx || this.broken || this.phone) return;
    text = sayable(text.trim());
    this.made = { text, sound: await this.sound({ text, style: STYLES[style] }) };
  }

  /** Every line comes with about a second of silence around it. Cut it, so she starts and answers sooner. */
  trimmed(data, rate) {
    let peak = 0;
    for (const v of data) peak = Math.max(peak, Math.abs(v));
    let from = 0;
    let to = data.length - 1;
    while (from < to && Math.abs(data[from]) < peak * 0.03) from++;
    while (to > from && Math.abs(data[to]) < peak * 0.02) to--;
    from = Math.max(0, from - Math.round(rate * 0.04));
    to = Math.min(data.length, to + Math.round(rate * 0.09));
    const buffer = this.ctx.createBuffer(1, Math.max(1, to - from), rate);
    buffer.copyToChannel(data.subarray(from, to), 0);
    return buffer;
  }

  /** A new sentence from her server. One more try after a hiccup, so a bad moment on the network doesn't cost her a sentence. */
  async fetchSpeech(text, signal, keep, again = true) {
    let res = null;
    try {
      res = await fetch(this.url("api/tts"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, keep }), signal: signal && AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(9000)]) : signal });
      if (res.ok) return await res.arrayBuffer();
    } catch (err) {
      if (signal?.aborted) throw err;
    }
    const why = res ? await res.json().catch(() => ({})) : {};
    if (why.usedUp) {
      if (!this.usedUp) {
        this.usedUp = true;
        this.onUsedUp?.();
      }
      throw new Error("used up for today");
    }
    if (!again) throw new Error(`voice ${res?.status || "unreachable"}`);
    await new Promise((r) => setTimeout(r, 400));
    if (signal?.aborted) throw new DOMException("aborted", "AbortError");
    return this.fetchSpeech(text, signal, keep, false);
  }
  async decoded(bytes) {
    const whole = await this.ctx.decodeAudioData(bytes.slice(0)); // decoding empties the copy it's given
    return this.trimmed(whole.getChannelData(0), whole.sampleRate);
  }

  async sound({ text, style, ctrl }) {
    if (this.made?.text === text) return this.made.sound;
    let buffer;
    let phonemes;
    const fast = this.fast;
    if (lines[text]) {
      phonemes = lines[text].phonemes;
      buffer = await recording(text, fast ? this.url : null).then((b) => this.decoded(b)).catch(() => null);
    }
    if (buffer) {
      // recorded: nothing to make
    } else if (fast) {
      const sounds = this.kokoro.phonemes(text); // for her lips
      buffer = await this.decoded(await this.fetchSpeech(text, ctrl?.signal, text in lines));
      phonemes = await Promise.race([sounds, new Promise((r) => setTimeout(r, 350, ""))]); // never held up for it
    } else {
      await this.kokoro.whenReady(); // waits while her voice downloads
      const made = await this.kokoro.generate(text, style.speed);
      buffer = this.trimmed(made.data, made.sr);
      phonemes = made.phonemes;
      this.pace = this.pace ? this.pace * 0.5 + made.slowness * 0.5 : made.slowness;
      store.set("lilith.slowness", this.pace.toFixed(2));
      this.slowCount = (this.slowCount || 0) + 1;
    }
    let track = null;
    try {
      // without a track, her mouth follows the tone of her voice instead
      if (phonemes) track = makeTrack(phonemes, buffer);
    } catch (err) {
      console.warn("lip-sync:", err);
    }
    return { buffer, track, level: evenOut(buffer.getChannelData(0)) };
  }

  cancel() {
    for (const item of this.queue) item.ctrl.abort();
    this.queue = [];
    if (this.playing) {
      if (this.playing.spoken) synth.cancel();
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
    if (this.paused) this.resume();
  }

  async playNext() {
    const item = this.queue.shift();
    if (!item) {
      this.playing = null;
      return;
    }
    this.playing = item;
    let made = null;
    try {
      // If her voice is still downloading, don't keep her words waiting: show this one instead.
      const late = !this.waiting || item.text in lines ? new Promise((r) => setTimeout(r, this.fast && phoneVoice() ? LATE_VOICE : STUCK_VOICE)) : new Promise((r) => setTimeout(r, WAIT_FOR_VOICE)).then(() => (this.kokoro.ready ? item.ready : null));
      made = await Promise.race([item.ready, late]);
    } catch (err) {
      if (item.ctrl.signal.aborted || err?.name === "AbortError") return;
      console.warn("voice:", err); // captions carry on without sound (never a robotic voice)
    }
    if (item.ctrl.signal.aborted || this.playing !== item) return;
    const next = () => {
      if (this.playing !== item) return; // cancelled
      item.cb.onlevel?.(0);
      item.cb.onend?.();
      this.playNext();
    };
    if (!made) return !item.muted && phoneVoice() ? this.sayWithPhone(item, next) : this.showOnly(item, next);

    const { buffer, track, level } = made;
    item.track = track;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.value = level * item.style.gain;
    source.connect(gain).connect(this.analyser);
    item.source = source;
    source.onended = () => {
      cancelAnimationFrame(this.levelRaf);
      if (this.playing !== item) return;
      item.cb.onlevel?.(0);
      // a breath before the next sentence
      const t = setTimeout(() => (this.timers.delete(t), next()), this.queue.length ? item.style.pause * 1000 : 0);
      this.timers.add(t);
    };
    if (!this.paused && this.ctx.state !== "running") {
      // another app (a phone call, a recorder, TikTok) can switch a page's sound off
      await Promise.race([this.ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 600))]);
      if (item.ctrl.signal.aborted || this.playing !== item) return;
      if (this.ctx.state !== "running") {
        this.onSilent?.("blocked");
        return this.showOnly(item, next);
      }
    }
    if (getVolume() < 0.05) this.onSilent?.("volume");
    item.cb.onstart?.();
    source.start();
    item.startedAt = this.ctx.currentTime;
    item.duration = buffer.duration;
    this.trackLevel(item);
  }

  /** The phone's own voice says it. The page can't hear that sound, so her lips follow the letters. */
  sayWithPhone(item, done) {
    const { text, cb } = item;
    let raf = 0;
    let watch = 0;
    const say = () => {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = phoneVoice();
      u.lang = u.voice.lang.replace("_", "-");
      u.pitch = PHONE_PITCH;
      u.rate = 1.05;
      u.volume = getVolume();
      let at = 0; // letters said, kept honest by the phone's word marks
      let last = 0;
      const mine = () => this.playing === item && item.utterance === u && !this.paused;
      const lips = (now) => {
        if (!mine()) return;
        at = Math.min(text.length, at + ((now - last) / 1000) * 15);
        last = now;
        const c = text[Math.floor(at)]?.toLowerCase() || " ";
        const open = { a: 0.85, o: 0.7, e: 0.5, i: 0.45, u: 0.4, y: 0.4 }[c] ?? (/[a-z]/.test(c) ? (/[mbp]/.test(c) ? 0 : 0.18) : 0);
        cb.onprogress?.(at / text.length);
        cb.onlevel?.(open, { wide: /[eisz]/.test(c) ? 0.6 : 0, round: /[ouw]/.test(c) ? 0.7 : 0 });
        raf = requestAnimationFrame(lips);
      };
      const finish = (said) => {
        if (!mine()) return;
        item.utterance = null;
        clearTimeout(watch);
        cancelAnimationFrame(raf);
        cb.onlevel?.(0);
        said ? done() : ((item.spoken = null), this.showOnly(item, done));
      };
      u.onstart = () => {
        if (!mine()) return;
        clearTimeout(watch);
        watch = setTimeout(() => (synth.cancel(), finish(true)), 4000 + text.length * 130); // some phones forget to say they're done
        this.timers.add(watch);
        if (!item.startedAt) cb.onstart?.();
        item.startedAt = 1;
        last = performance.now();
        raf = requestAnimationFrame(lips);
      };
      u.onboundary = (e) => (at = e.charIndex || at);
      u.onend = () => finish(true);
      u.onerror = () => finish(!!item.startedAt);
      item.utterance = u; // (kept, or some browsers lose it halfway)
      watch = setTimeout(() => (synth.cancel(), finish(false)), 5000);
      this.timers.add(watch);
      synth.speak(u);
    };
    item.spoken = say;
    if (!this.paused) say();
  }

  /** No voice available, or she's set to captions only: show the words for about as long as reading takes. */
  showOnly({ text, cb }, done) {
    cb.onstart?.();
    const ms = 600 + text.length * 55;
    let gone = 0;
    const tick = setInterval(() => {
      if (this.paused) return;
      gone += 50;
      cb.onprogress?.(Math.min(1, gone / ms));
      if (gone < ms) return;
      clearInterval(tick);
      this.timers.delete(tick);
      done();
    }, 50);
    this.timers.add(tick);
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

/** How much to turn a line up or down so they all sound equally loud, without distorting. */
function evenOut(data) {
  let peak = 0;
  let sum = 0;
  let n = 0;
  for (const v of data) {
    const a = Math.abs(v);
    if (a > peak) peak = a;
    if (a > 0.01) {
      sum += v * v;
      n++;
    }
  }
  return n ? Math.min(3, LOUDNESS / Math.sqrt(sum / n), 0.8 / peak) : 1;
}
