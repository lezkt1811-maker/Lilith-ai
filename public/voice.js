// Lilith's voice: "Lilith 4", a strong American woman, made on the visitor's own phone by voice-worker.js.
// It's free, with no daily limit and no company in between. The first visit downloads it (97 MB);
// after that it's kept on the phone. Her greeting and opening words are recorded, so she answers at
// once while the rest is being made. If it can't work, her words are captions.
//
// speak(sentence, { onstart, onend, onlevel, onprogress }, style) queues one sentence.
// onlevel(0..1, { wide, round }) reports mouth shapes about 60×/s so her lips follow the sound.

import { sayable } from "./say.js";
import { makeTrack } from "./lips.js";
import { roomSound } from "./studio.js";

const CLOUD_KEY_STORE = "lilith.groqKey";

/** How she speaks about different things: pace, loudness, and the breath after each sentence (seconds). */
export const STYLES = {
  everyday: { speed: 0.97, gain: 1, pause: 0.26 }, // warm, conversational
  wrath: { speed: 1.03, gain: 1.12, pause: 0.18 }, // wrongs done to women: forceful
  stars: { speed: 0.94, gain: 1, pause: 0.32 }, // astrology: measured, mystical
  comfort: { speed: 0.92, gain: 0.95, pause: 0.38 }, // support: gentle
  deep: { speed: 0.93, gain: 0.98, pause: 0.36 }, // philosophy: slow, reflective
};
const COMMA_PAUSE = 0.05; // when a very long sentence had to be made in two parts
const LONGEST_HOLD = 1.6; // seconds she may wait before her first words, so she doesn't run dry right after them
const SLOW_HOLD = 4; // the same, on a phone that makes her words about as slowly as she says them
const LETTERS_A_SECOND = 15; // about how fast she talks
const HEAD_START = 0.45; // seconds of sound in hand before she starts on a line that's still being made
const KEEPS_UP = 0.8; // seconds of work for a second of speech, under which she can talk while it's being made
const LOUDNESS = 0.11; // every line is brought to the same level before its style is applied
const STUCK_VOICE = 40000; // ms to wait for one line's sound before moving on with captions, so she never just stops
const WAIT_FOR_VOICE = 6000; // ms to hold a sentence while her voice downloads, before captions take over

// Lilith 4 needs about a gigabyte of memory while she talks, and iPhones and small phones close a page that
// takes that much. They keep the voice she had before (voice-worker-before.js).
const SMALL = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) || navigator.deviceMemory < 4 || !/[?&]voice=4/.test(location.search); // being checked
// "Lilith 4" made by a faster engine that hands over her words while it makes them. Being checked: ?voice=5
const FAST = /[?&]voice=5/.test(location.search);
const WORKER = FAST ? "./voice-worker-fast.js" : SMALL ? "./voice-worker-before.js" : "./voice-worker.js";
const VERSION = FAST ? "5" : SMALL ? "3" : "4";
export const VOICE_SIZE = FAST ? 150 : SMALL ? 145 : 97; // MB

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
export const voiceSaved = () => store.get("lilith.voiceSaved") === VERSION;

// ---------------- the engine (runs in voice-worker.js) ----------------
/** How long a line may take before the engine counts as stuck. */
const patience = (text) => 10000 + text.length * 100;

/** The fast engine's files come through coi-sw.js. Right after an update, that needs a moment. */
async function engineHere() {
  navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
  for (let i = 0; i < 40; i++) {
    const there = await fetch(new URL("./engine/index.js", import.meta.url), { method: "GET" }).then((r) => r.ok, () => false);
    if (there) return;
    await new Promise((r) => setTimeout(r, 300));
  }
}

class VoiceMaker {
  constructor() {
    this.worker = null;
    this.ready = false;
    this.failed = false;
    this.restarts = 0;
    this.pending = new Map(); // lines being made, oldest first: id -> { text, speed, resolve, reject }
    this.nextId = 1;
    this.onstatus = null; // ({ type: "progress"|"ready"|"rescue"|"error", progress?, message? })
    this.readyPromise = new Promise((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    this.readyPromise.catch(() => {});
  }
  /** Downloads her voice and gets it ready. */
  load() {
    if (this.worker || this.failed || this.loading) return;
    if (!FAST) return this.start();
    this.loading = engineHere().then(() => this.start());
  }
  start() {
    this.ready = false;
    try {
      const worker = (this.worker = new Worker(new URL(WORKER + new URL(import.meta.url).search, import.meta.url), { type: "module" }));
      worker.onmessage = (e) => worker === this.worker && this.hear(e.data);
      worker.onerror = (e) => worker === this.worker && this.rescue(e.message || "voice worker failed");
      worker.postMessage({ type: "load" });
    } catch (err) {
      this.fail(String(err));
    }
  }
  hear(m) {
    if (m.type === "ready") {
      this.ready = true;
      store.set("lilith.voiceSaved", VERSION);
      this.resolveReady();
      for (const [id, { text, speed }] of this.pending) this.worker.postMessage({ type: "speak", id, text, speed });
      this.watch();
      this.onstatus?.(m);
    } else if (m.type === "progress") this.onstatus?.(m);
    else if (m.type === "error") this.rescue(m.message, m);
    else if (m.type === "audio-error") this.pending.has(m.id) && this.rescue(m.message);
    else if (m.type === "piece") {
      this.restarts = 0;
      this.watch();
      this.pending.get(m.id)?.onpiece?.(m.data, m.sr);
    } else if (m.type === "audio") {
      const p = this.pending.get(m.id);
      this.pending.delete(m.id);
      this.watch();
      if (!p) return; // cancelled
      if (!this.pending.size) this.onbusy?.(false);
      this.restarts = 0;
      p.resolve(m);
    }
  }
  /** Starts a stuck engine again, and says the same lines with the new one. */
  rescue(why, extra = {}) {
    clearTimeout(this.stuck);
    console.warn(`voice stopped (${why})`);
    this.worker?.terminate();
    if (++this.restarts > 2) return this.fail(why, extra);
    // a line she's already saying can't start over: she goes on with the next one
    for (const [id, p] of this.pending) if (p.begun) this.pending.delete(id), p.resolve({ phonemes: "", slowness: 1 });
    this.onstatus?.({ type: "rescue", message: why });
    this.start();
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
  /** onpiece: gets the sound bit by bit, from an engine that can. */
  generate(text, speed, onpiece) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const line = { text, speed, resolve, reject, begun: false };
      if (onpiece) line.onpiece = (data, sr) => ((line.begun = true), onpiece(data, sr));
      this.pending.set(id, line);
      this.onbusy?.(true);
      if (!this.ready) return; // sent when the engine is ready
      this.worker.postMessage({ type: "speak", id, text, speed });
      if (this.pending.size === 1) this.watch();
    });
  }
  /** Watches the line being made now. */
  watch() {
    clearTimeout(this.stuck);
    const [line] = this.pending.values();
    if (line && this.ready) this.stuck = setTimeout(() => this.rescue("a line never came"), patience(line.text));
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
fetch(new URL(SMALL && !FAST ? "lines-before.json" : "lines.json", LINES_URL), { cache: "no-cache" })
  .then((r) => (r.ok ? r.json() : {}))
  .then((l) => {
    lines = l;
  })
  .catch(() => {});

const soundOf = (url) => {
  const p = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`recorded line ${r.status}`))));
  p.catch(() => {});
  return p;
};
/** The recorded sound of a line. */
const recording = (text) => (lines[text].bytes ||= soundOf(new URL(lines[text].file, LINES_URL)));

export class Voice {
  constructor() {
    this.queue = [];
    this.playing = null;
    this.ctx = null;
    this.analyser = null;
    this.levelBuf = null;
    this.paused = false;
    this.fresh = true;
    this.making = 0; // how many lines are being made right now
    this.onfree = null; // called when none are
    this.speaks = getSpeaks(); // off: her replies are captions only
    // seconds of work for each second of speech here, remembered from last time; phones start with a guess
    this.pace = Number(store.get("lilith.slowness" + VERSION)) || (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 0.7 : 0);
    this.onSilent = null; // called when she speaks but can't be heard, with the reason
    this.timers = new Set();
    this.maker = new VoiceMaker();
  }

  /** Gets her recorded lines ready in the background, most needed first, a few at a time. */
  async fetchLines() {
    const all = Object.keys(lines);
    for (let i = 0; i < all.length; i += 6) await Promise.allSettled(all.slice(i, i + 6).map((t) => recording(t)));
  }
  /** True while she can't make new sentences yet because the device's voice is still downloading. */
  get waiting() {
    return !this.maker.failed && !this.maker.ready;
  }
  get broken() {
    return this.maker.failed;
  }
  /** How many seconds of work each second of speech takes: only matters for the device's voice. */
  get slowness() {
    return this.pace;
  }

  /** Seconds of her voice still to come, made or being made. */
  get ahead() {
    const secs = (item) => item.duration || item.text.length / LETTERS_A_SECOND;
    const now = this.playing ? Math.max(0, secs(this.playing) - (this.playing.startedAt ? this.ctx.currentTime - this.playing.startedAt : 0)) : 0;
    return now + this.queue.reduce((sum, item) => sum + secs(item), 0);
  }
  /** Seconds it would take to make this text. */
  workFor(text) {
    if (FAST && this.pace < KEEPS_UP) return 0.7; // she starts long before all of it is made
    return (text.length / LETTERS_A_SECOND) * (this.pace || 0.2);
  }

  /** Start downloading her voice in the background. onstatus gets progress/ready/error. */
  preload(onstatus) {
    this.maker.onstatus = onstatus;
    this.maker.load();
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
        if (FAST) {
          // the small dark room around her, for lines that are played while they're being made
          const echo = roomSound(this.ctx.sampleRate, 0.06);
          const b = this.ctx.createBuffer(1, echo.length, this.ctx.sampleRate);
          b.copyToChannel(echo, 0);
          this.room = this.ctx.createConvolver();
          this.room.normalize = false;
          this.room.buffer = b;
          this.room.connect(this.volume);
        }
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
    this.ctx?.suspend();
  }
  resume() {
    this.paused = false;
    this.ctx?.resume();
  }

  /** aloud: say it even if she's set to captions only. */
  speak(text, cb = {}, style = "everyday", aloud = false) {
    text = sayable(text.trim()); // says Ophiuchus, 1989 and 13-sign properly
    if (!text) return;
    const item = { text, cb, style: STYLES[style] || STYLES.everyday, ctrl: new AbortController() };
    item.silent = !this.ctx || !(this.speaks || aloud) || (this.broken && !(text in lines));
    // The sound is made ahead of its turn, and her lip movements are worked out with it.
    item.ready = item.silent ? Promise.resolve(null) : this.sound(item);
    item.ready.catch(() => {}); // handled when it's this item's turn
    this.queue.push(item);
    if (!this.playing) this.playNext();
  }

  /** Makes a line ahead of time, so it plays the moment it's wanted. */
  async prepare(text, style = "everyday") {
    if (!this.speaks || !this.ctx || this.broken) return;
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
    // soft edges, so one line never clicks into the next
    const sound = buffer.getChannelData(0);
    const edge = Math.min(Math.round(rate * 0.008), sound.length >> 1);
    for (let i = 0; i < edge; i++) {
      sound[i] *= i / edge;
      sound[sound.length - 1 - i] *= i / edge;
    }
    return buffer;
  }

  async decoded(bytes) {
    const whole = await this.ctx.decodeAudioData(bytes.slice(0)); // decoding empties the copy it's given
    return this.trimmed(whole.getChannelData(0), whole.sampleRate);
  }

  async sound({ text, style, ctrl }) {
    if (this.made?.text === text && !this.made.sound?.line?.cut) return this.made.sound;
    let buffer;
    let phonemes;
    if (lines[text]) {
      phonemes = lines[text].phonemes;
      buffer = await recording(text).then((b) => this.decoded(b)).catch(() => null);
    }
    if (buffer) {
      // recorded: nothing to make
    } else if (FAST) {
      return this.streamed(text, style);
    } else {
      let made;
      this.making++;
      try {
        await this.maker.whenReady(); // waits while her voice downloads
        made = await this.maker.generate(text, style.speed);
      } finally {
        if (!--this.making) this.onfree?.(); // ready for what she says next
      }
      buffer = this.trimmed(made.data, made.sr);
      phonemes = made.phonemes;
      this.pace = this.pace ? this.pace * 0.5 + made.slowness * 0.5 : made.slowness;
      store.set("lilith.slowness" + VERSION, this.pace.toFixed(2));
      this.slowCount = (this.slowCount || 0) + 1;
    }
    let track = null;
    try {
      // without a track, her mouth follows the tone of her voice instead
      if (phonemes) track = makeTrack(phonemes, buffer);
    } catch (err) {
      console.warn("lip-sync:", err);
    }
    let level = evenOut(buffer.getChannelData(0));
    if (!lines[text]) {
      // one steady loudness through everything she says, instead of starting over with every line
      this.steady = this.steady ? this.steady * 0.8 + level * 0.2 : level;
      level = Math.min(this.steady, level * 1.2);
    }
    return { buffer, track, level };
  }

  /** A line that can be played while it's still being made. Resolves once there's enough to start on. */
  streamed(text, style) {
    const line = { pieces: [], seconds: 0, rate: 0, done: false, track: null, onpiece: null, ondone: null };
    const guess = text.length / LETTERS_A_SECOND;
    // on a slow phone, wait until the rest will be made by the time it's needed
    const enough = this.pace < KEEPS_UP ? HEAD_START : HEAD_START + guess * Math.max(0, 1.1 - 1 / this.pace);
    return new Promise((start, stop) => {
      this.making++;
      this.maker
        .whenReady() // waits while her voice downloads
        .then(() =>
          this.maker.generate(text, style.speed, (data, rate) => {
            line.pieces.push(data);
            line.rate = rate;
            line.seconds += data.length / rate;
            line.onpiece?.(data);
            if (line.seconds >= enough) start({ line, level: 1 });
          }),
        )
        .then((made) => {
          line.done = true;
          if (line.seconds) {
            this.pace = this.pace ? this.pace * 0.5 + made.slowness * 0.5 : made.slowness;
            store.set("lilith.slowness" + VERSION, this.pace.toFixed(2));
            this.slowCount = (this.slowCount || 0) + 1;
            try {
              // now her lips can follow the exact sounds; until then they follow the tone of her voice
              if (made.phonemes) line.track = makeTrack(made.phonemes, this.joined(line));
            } catch (err) {
              console.warn("lip-sync:", err);
            }
          }
          line.ondone?.();
          start(line.seconds ? { line, level: 1 } : null);
        })
        .catch((err) => {
          // interrupted, or the engine gave up: what's there is all there will be
          line.done = line.cut = true;
          line.ondone?.();
          stop(err);
        })
        .finally(() => {
          if (!--this.making) this.onfree?.(); // ready for what she says next
        });
    });
  }
  joined({ pieces, rate }) {
    const buffer = this.ctx.createBuffer(1, pieces.reduce((n, p) => n + p.length, 0), rate);
    let at = 0;
    for (const p of pieces) buffer.copyToChannel(p, 0, at), (at += p.length);
    return buffer;
  }
  /** Plays a line piece by piece, adding each one as it's made. */
  play(item, line, gain) {
    const { ctx } = this;
    const nodes = new Set();
    let next = 0;
    let stopped = false;
    const finished = () => !stopped && line.done && !nodes.size && item.source.onended?.();
    const add = (data) => {
      if (stopped) return;
      const buffer = ctx.createBuffer(1, data.length, line.rate);
      buffer.copyToChannel(data, 0);
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.connect(gain);
      const now = ctx.currentTime;
      if (!next) next = item.startedAt = now + 0.02;
      else if (next < now) (item.startedAt += now + 0.02 - next), (next = now + 0.02), (this.gaps = (this.gaps || 0) + 1); // it wasn't ready in time
      node.start(next);
      next += buffer.duration;
      nodes.add(node);
      node.onended = () => (nodes.delete(node), finished());
    };
    const settle = () => {
      item.track = line.track;
      item.duration = line.seconds;
    };
    item.source = {
      onended: null,
      stop() {
        stopped = true;
        line.onpiece = line.ondone = null;
        // a few thousandths of a second to fade, so stopping never clicks
        gain.gain.setTargetAtTime(0, ctx.currentTime, 0.005);
        setTimeout(() => nodes.forEach((n) => n.stop()), 40);
      },
    };
    line.pieces.forEach(add);
    if (line.done) settle();
    else {
      line.onpiece = add;
      line.ondone = () => (settle(), finished());
    }
  }

  cancel() {
    this.fresh = true;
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
    this.maker.cancel();
    for (const t of this.timers) clearTimeout(t); // (also stops intervals)
    this.timers.clear();
    if (this.paused) this.resume();
  }

  async playNext() {
    const item = this.queue.shift();
    if (!item) {
      this.playing = null;
      this.fresh = true; // the next thing she says starts from silence
      return;
    }
    this.playing = item;
    let made = null;
    try {
      // If her voice is still downloading, don't keep her words waiting: show this one instead.
      const late = !this.waiting || item.text in lines ? new Promise((r) => setTimeout(r, STUCK_VOICE)) : new Promise((r) => setTimeout(r, WAIT_FOR_VOICE)).then(() => (this.maker.ready ? item.ready : null));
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
    if (!made) return this.showOnly(item, next);

    const { buffer, track, level, line } = made;
    // A short first sentence would be over before the next one is made. Better to start a moment
    // later than to stop right after starting.
    const after = this.queue[0];
    if (!line && this.fresh && after && !after.silent && !(item.text in lines) && !(after.text in lines)) {
      const hold = Math.min(this.pace > 0.8 ? SLOW_HOLD : LONGEST_HOLD, this.workFor(after.text) * 1.1 - buffer.duration - item.style.pause);
      if (hold > 0.05) await new Promise((r) => setTimeout(r, hold * 1000));
      if (item.ctrl.signal.aborted || this.playing !== item) return;
    }
    this.fresh = false;
    item.track = track;
    const gain = this.ctx.createGain();
    gain.gain.value = level * item.style.gain;
    gain.connect(this.analyser);
    const ended = () => {
      cancelAnimationFrame(this.levelRaf);
      if (this.playing !== item) return;
      item.cb.onlevel?.(0);
      // a breath before the next sentence
      const t = setTimeout(() => (this.timers.delete(t), next()), this.queue.length ? (/[,;:–—]$/.test(item.text) ? COMMA_PAUSE : item.style.pause) * 1000 : 0);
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
    if (line) {
      gain.connect(this.room);
      item.duration = Math.max(line.seconds, item.text.length / LETTERS_A_SECOND);
      this.play(item, line, gain);
      item.source.onended = ended;
    } else {
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(gain);
      source.onended = ended;
      item.source = source;
      source.start();
      item.startedAt = this.ctx.currentTime;
      item.duration = buffer.duration;
    }
    this.trackLevel(item);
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
