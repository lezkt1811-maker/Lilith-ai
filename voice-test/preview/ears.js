// "Cloud ears": hears the caller in browsers without built-in speech recognition (Brave,
// Firefox) using the same free Groq key as her voice. Records from the microphone, detects when
// you start and stop talking, then transcribes that clip with Groq's Whisper.
//
//   const ears = new CloudEars({ getKey, onHearing, onText, onError });
//   await ears.prepare(audioContext)   // from a tap: asks for the microphone
//   ears.start()                       // listen for one utterance; onText(text) when done
//   ears.stop()                        // stop listening (e.g. while Lilith talks)

const STT_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
// If Groq retires one Whisper model, she falls back to the next.
const STT_MODELS = ["whisper-large-v3-turbo", "whisper-large-v3"];
const END_SILENCE_MS = 2000; // this much quiet after speech = your turn is over: room to breathe and think
const MIN_SPEECH_MS = 300; // ignore coughs and clicks
// Whisper sometimes "hears" these in near-silence
const PHANTOMS = /^(thank you\.?|thanks for watching!?|you\.?|bye\.?|\.+|thank you very much\.?)$/i;

export class CloudEars {
  constructor({ getKey, serverUrl, onHearing, onText, onError }) {
    this.getKey = getKey;
    this.serverUrl = serverUrl; // () => Lilith's own listening address, used when there's no Groq key
    this.onHearing = onHearing; // (true) when it hears you start talking
    this.onText = onText;
    this.onError = onError;
    this.wanted = false;
    // AI vs AI mode: hear another AI playing from this same phone (filters off, more patience)
    this.aiMode = false;
  }

  get ready() {
    return !!this.stream;
  }

  async prepare(ctx) {
    if (this.stream) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      // In AI vs AI mode the filters are off: echo cancellation would erase the other AI's voice,
      // since it plays from this same phone.
      audio: this.aiMode
        ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
        : // On Android, echo cancellation turns the call into a "phone call": her voice moves to the quiet
          // earpiece. She never listens while she talks, so it isn't needed there. (iPhones do need it.)
          { echoCancellation: !/Android/i.test(navigator.userAgent), noiseSuppression: true, autoGainControl: true },
    });
    this.everOpened = true;
    this.ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    src.connect(this.analyser);
    this.buf = new Uint8Array(this.analyser.fftSize);
    this.floor = 0.01;
    this.mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find(
      (t) => window.MediaRecorder?.isTypeSupported?.(t),
    );
  }

  start() {
    if (!this.stream) return;
    this.wanted = true;
    this.begin();
  }

  stop() {
    this.wanted = false;
    clearInterval(this.timer);
    this.discardRecorder();
  }

  /** Stop the current recorder and ignore anything it still delivers. */
  discardRecorder() {
    const rec = this.rec;
    this.rec = null;
    if (!rec) return;
    rec.ondataavailable = null;
    rec.onstop = null;
    if (rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {}
    }
  }

  /** Turn the microphone off completely (end of call). */
  release() {
    this.stop();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  begin() {
    clearInterval(this.timer);
    // Only one recording at a time: a recorder left running would keep adding its pieces to the
    // new clip, and Groq rejects the mixed-up file ("Listening error 400").
    this.discardRecorder();
    if (this.ctx.state === "suspended") this.ctx.resume();
    const chunks = (this.chunks = []);
    const rec = (this.rec = new MediaRecorder(this.stream, this.mime ? { mimeType: this.mime } : undefined));
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.start(250);
    this.recStart = performance.now();
    this.speaking = false;
    this.speechMs = 0;
    this.loud = 0;
    this.lastVoice = 0;
    this.timer = setInterval(() => this.tick(), 50);
  }

  tick() {
    this.analyser.getByteTimeDomainData(this.buf);
    let sum = 0;
    for (let i = 0; i < this.buf.length; i++) {
      const v = (this.buf[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / this.buf.length);
    const now = performance.now();
    if (!this.speaking) this.floor = this.floor * 0.95 + rms * 0.05; // learn the room's noise
    const threshold = Math.max(0.018, this.floor * 3);

    if (rms > threshold) {
      this.lastVoice = now;
      if (this.speaking) this.speechMs += 50;
      else if (++this.loud >= 3) {
        this.speaking = true;
        this.speechMs = 150;
        this.onHearing?.(true);
      }
    } else {
      this.loud = 0;
    }

    if (this.speaking && now - this.lastVoice > (this.aiMode ? 1300 : END_SILENCE_MS)) this.finish();
    else if (!this.speaking && now - this.recStart > 15000) this.begin(); // keep clips short
  }

  finish() {
    clearInterval(this.timer);
    const speechMs = this.speechMs;
    const rec = this.rec;
    const chunks = this.chunks;
    if (!rec) return;
    rec.onstop = async () => {
      if (this.rec === rec) this.rec = null;
      if (!this.wanted) return;
      if (speechMs < MIN_SPEECH_MS) return this.begin();
      const blob = new Blob(chunks, { type: rec.mimeType || this.mime || "audio/webm" });
      try {
        const text = await this.transcribe(blob);
        if (!this.wanted) return;
        if (text && !PHANTOMS.test(text)) this.onText(text);
        else this.begin();
      } catch (err) {
        this.onError?.(err);
        if (this.wanted && err.status !== 401 && err.status !== 0) this.begin();
      }
    };
    rec.stop();
  }

  async transcribe(blob) {
    if (!this.getKey()) return this.transcribeOnServer(blob);
    let lastErr;
    for (const model of STT_MODELS) {
      try {
        return await this.transcribeWith(blob, model);
      } catch (err) {
        lastErr = err;
        if (!err.modelProblem) throw err; // only a retired or unknown model is worth retrying
      }
    }
    throw lastErr;
  }

  /** Her server's hearing takes plain WAV: one channel, 16,000 samples a second. */
  async toWav(blob) {
    const heard = await this.ctx.decodeAudioData(await blob.arrayBuffer());
    const off = new OfflineAudioContext(1, Math.ceil(heard.duration * 16000), 16000);
    const src = off.createBufferSource();
    src.buffer = heard;
    src.connect(off.destination);
    src.start();
    const wave = (await off.startRendering()).getChannelData(0);
    const v = new DataView(new ArrayBuffer(44 + wave.length * 2));
    const word = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
    word(0, "RIFF"), v.setUint32(4, 36 + wave.length * 2, true), word(8, "WAVEfmt ");
    v.setUint32(16, 16, true), v.setUint16(20, 1, true), v.setUint16(22, 1, true);
    v.setUint32(24, 16000, true), v.setUint32(28, 32000, true), v.setUint16(32, 2, true), v.setUint16(34, 16, true);
    word(36, "data"), v.setUint32(40, wave.length * 2, true);
    wave.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
    return new Blob([v], { type: "audio/wav" });
  }

  async transcribeOnServer(blob) {
    const fail = (message, status) => Object.assign(new Error(message), { status });
    let res;
    try {
      const sound = await this.toWav(blob).catch(() => blob);
      res = await fetch(this.serverUrl(), { method: "POST", headers: { "Content-Type": sound.type || "audio/webm" }, body: sound });
    } catch {
      throw fail("Couldn't reach Lilith to hear you", 0);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw fail(data.error || `Listening error ${res.status}`, res.status);
    return (data.text || "").trim();
  }

  async transcribeWith(blob, model) {
    const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
    const form = new FormData();
    form.append("file", blob, `speech.${ext}`);
    form.append("model", model);
    form.append("language", "en");
    form.append("prompt", "Lilith, Ophiuchus, Black Moon Lilith, StarChart13, 13-sign astrology, true-sky zodiac.");
    form.append("response_format", "json");
    form.append("temperature", "0");
    let res;
    try {
      res = await fetch(STT_URL, { method: "POST", headers: { Authorization: `Bearer ${this.getKey()}` }, body: form });
    } catch {
      const e = new Error("Couldn't reach Groq to hear you");
      e.status = 0;
      throw e;
    }
    if (!res.ok) {
      const detail = (await res.json().catch(() => null))?.error?.message || "";
      console.warn("Groq listening error", res.status, detail);
      const e = new Error(
        res.status === 401
          ? "The Groq key was rejected"
          : res.status === 429
            ? "Listening hit Groq's free limit for now"
            : res.status === 400
              ? "Didn't catch that, try again"
              : `Listening error ${res.status}`,
      );
      e.status = res.status;
      e.modelProblem = /model/i.test(detail) && /decommission|not found|does not exist|not supported|no longer/i.test(detail);
      throw e;
    }
    return ((await res.json()).text || "").trim();
  }
}
