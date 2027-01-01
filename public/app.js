import { Lilith } from "./lilith.js";
import { CloudEars } from "./ears.js";
import { streamReply, loadMind, readChart, detectMode, getKey, setKey, clearKey, KeyError, serverInfo, serverUrl, warmup } from "./claude.js";
import { cleanChart, isSkyNow } from "./chart.js";
import { findCity, makeChart, readBirth, wantsChart } from "./birth.js";
import { fixHeard, sayable, dropTags, pauseFor } from "./say.js";
import { careFor, lifeFor, provokes, remembers } from "./mind.js";
import { careReply } from "./safety.js";
import { getBanter, hushed, joking, serious, setBanter, spareLine, splitLater } from "./banter.js";
import { INTRO, initMeet, withLink } from "./meet.js";
import { initRooms, dayNumber, copyText, chatText } from "./rooms.js";
import { Voice, getCloudKey, setCloudKey, getVolume, setSpeaks, voiceSaved, VOICE_SIZE } from "./voice.js";

const $ = (id) => document.getElementById(id);
const call = $("call");
const statusEl = $("status");
const capYou = $("capYou");
const capHer = $("capHer");
// Her two faces: the round picture at the top shows the other one. The phone remembers the choice.
const savedLook = (() => { try { return localStorage.getItem("lilithLook"); } catch { return null; } })();
const lilith = new Lilith($("stage"), new URLSearchParams(location.search).get("look") || savedLook || "classic");
let look = "classic";
function paintLook() {
  look = lilith.look || lilith.wanted;
  $("lookPic").src = look === "noir" ? "lilith-face.webp" : "lilith-noir-face.webp";
  const says = look === "noir" ? "Switch to the first Lilith" : "Switch to Black Lilith";
  $("lookBtn").title = says;
  $("lookBtn").setAttribute("aria-label", says);
}
async function switchLook() {
  const next = look === "noir" ? "classic" : "noir";
  $("stage").classList.add("changing");
  await new Promise((done) => setTimeout(done, 180));
  if (await lilith.setLook(next)) { try { localStorage.setItem("lilithLook", next); } catch { /* private browsing */ } }
  paintLook();
  $("stage").classList.remove("changing");
}
paintLook();
$("lookBtn").addEventListener("click", switchLook);

// Said the instant you finish talking, while her real answer is on its way. Kept neutral, so
// they suit a silly question and a sad one.
// They're recorded in voice/lines.json, like her greeting, so change the recordings with the words.
const THINKING_ALOUD = ["Hmm, okay.", "Hmm, let me think."];
const SENTENCES = /[^.!?]+[.!?]+/g;
// Live show mode, for TikTok LIVE and the like: open the page with ?live at the end of its address.
const LIVE = new URLSearchParams(location.search).has("live");
const GREETING = LIVE
  ? "Hello, little night. I'm Lilith, the first woman. And yes, I'm an AI. Put your questions in the comments. I only bite on request."
  : "There you are. Sit, stay, leave when you like; I've always respected an exit. What should I call you?";

const STATUS_TEXT = {
  idle: LIVE ? "Tap the mic and talk, or type" : "Mic muted · tap the mic or type",
  listening: LIVE ? "Talk to her now…" : "Listening…",
  thinking: "Lilith is listening to the dark…",
  speaking: "Lilith is speaking · tap her to interrupt",
};

// ---------- state ----------
let inCall = false;
const waitingRoom = []; // live show: comments she hasn't answered yet
let micOn = true;
let camOn = false;
let ccOn = true;
let state = "idle";
let history = [];
let chart = null; // the placements read from her screenshots; kept only while the page is open
let sky = null; // where the planets are right now, read the same way
let room = null; // where in Explore the conversation started: { id, n }
let log = []; // what was said, for "Our conversation"
let timerId = null;
let callStart = 0;
// AI vs AI mode: Lilith talks with another AI playing on this same phone
let aiMode = (() => {
  try {
    return localStorage.getItem("lilith.aiMode") === "1";
  } catch {
    return false;
  }
})();

let abortCtrl = null; // in-flight /api/chat request
let replyDone = true; // server finished streaming the current reply
let pendingUtterances = 0;
let spokenSoFar = "";
let unsaid = []; // sentences waiting to be joined and made: { text, opts }
let textDone = true; // all the words of this reply are here
let saying = null; // what's being said right now: { before, sentence, p }
let replyText = "";

let meet = null; // the "Meet Lilith" introduction
let noteUntil = 0;
let lastTouch = 0; // when anything last happened
function setState(s) {
  const was = state;
  if (s !== "idle") meet?.stop(); // a real conversation always comes first
  state = s;
  call.dataset.state = s;
  showTransport();
  lilith.setState(s === "idle" ? "idle" : s);
  if (was !== s) lastTouch = performance.now(); // the quiet starts when she stops
  if (Date.now() > noteUntil) statusEl.textContent = STATUS_TEXT[s] || "";
}
let importantUntil = 0;
let beforeCall = LIVE ? "Getting her voice ready…" : "Tap “Call Lilith” to begin";
/** Show a notice in the status pill for a few seconds. Important notices aren't overwritten by routine ones. */
function note(text, ms = 5000, important = false) {
  if (!important && Date.now() < importantUntil) return;
  if (important) importantUntil = Date.now() + ms;
  statusEl.textContent = text;
  noteUntil = Date.now() + ms;
  setTimeout(() => {
    if (Date.now() >= noteUntil) statusEl.textContent = inCall ? STATUS_TEXT[state] || "" : beforeCall;
  }, ms + 50);
}

// ---------- speech output ----------
const voice = new Voice();
voice.onfree = () => sayNext();
let toldSilent = 0;
voice.onSilent = (why) => {
  if (performance.now() - toldSilent < 20000) return;
  toldSilent = performance.now();
  note(why === "volume" ? "Her volume is all the way down · tap 🔊" : "Her sound is switched off · tap the screen once", 7000, true);
};
window.addEventListener("pointerdown", () => voice.ctx && !voice.paused && voice.ctx.state !== "running" && voice.ctx.resume().catch(() => {}), true);
voice.maker.onbusy = (on) => (lilith.busy = on);
// How she's speaking right now: one of the STYLES in voice.js, chosen once for each reply.
let style = "everyday";
const SAD = /\b(?:lonely|alone|sad|cry(?:ing)?|cried|heartbroken|heartbreak|broke up|break ?up|divorc\w*|griev\w*|grief|died|passed away|miss (?:him|her|them)|anxious|anxiety|depress\w*|overwhelmed|exhausted|ashamed|worthless|hopeless|feel(?:ing)? (?:so )?(?:lost|empty|numb|down|low|broken)|betrayed|cheat(?:ed|ing) on|hurt(?:s|ing)?|scared|afraid|struggling)\b/i;
const SKY = /\b(?:astrolog\w*|ophiuchus|serpent bearer|zodiac|horoscope|birth chart|my chart|my wheel|natal|constellations?|rising|ascendant|moon|planets?|retrograde|aries|taurus|gemini|leo|virgo|libra|scorpio|sagittarius|capricorn|aquarius|pisces|sun sign|13(?:th)? (?:signs?|houses?)|thirteen(?:th)? (?:signs?|houses?)|star ?chart)\b/i;
const DEEP = /\b(?:meaning of|purpose|soul|fate|destiny|free will|truth|death|afterlife|eternity|exist(?:ence)?|consciousness|shadow|god(?:dess)?|creation|good and evil|who am i|philosoph\w*|wisdom)\b/i;
function styleFor(text, { care, angry }) {
  if (care) return "comfort";
  if (angry) return "wrath";
  if (room?.id === "letters" || SAD.test(text)) return "comfort";
  if (SKY.test(text)) return "stars";
  if (room?.id === "mirror" || room?.id === "soul" || DEEP.test(text)) return "deep";
  return "everyday";
}
// Her voice can take a while on a phone. Her words don't: if the voice isn't ready almost at once,
// show the next sentence (unlit) so nobody sits waiting for an answer that's already here.
const WORDS_AFTER_MS = 500;
let waiting = []; // sentences she hasn't started saying yet
let previewTimer = null;
function previewSoon() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => {
    const next = waiting[0];
    if (!inCall || !next || next.shown || voice.sounding) return;
    next.shown = true;
    captionFor(next.sentence);
    capHer.querySelectorAll(".said").forEach((w) => w.classList.remove("said"));
  }, WORDS_AFTER_MS);
}
/**
 * Says sentences the way a person does: joined together, so her tone carries from one to the next.
 * Made one by one, every sentence starts over at a new pitch. As much is joined as can be made
 * before she runs out of words to say; the first sentence goes alone, so she starts soon.
 */
function sayAll(text, opts = {}) {
  text = text.trim();
  if (text) unsaid.push({ text, opts });
  sayNext();
}
const LONGEST = 200; // letters in one breath of her voice
const LONGEST_SLOW = 110; // the same on a slow phone, so she doesn't have to wait for all of a long one
const SHORT = 50; // a last sentence this short is never made alone: by itself it comes out off-key
function sayNext() {
  while (unsaid.length) {
    const { text: first, opts } = unsaid[0];
    // captions only, still downloading, or already recorded: nothing to join
    if (!(voice.speaks || opts.aloud) || voice.broken || voice.waiting || voice.isPrepared(first)) {
      unsaid.shift();
      speak(first, opts);
      continue;
    }
    if (voice.making) return; // carries on when this line is made
    const ahead = voice.ahead;
    if (!textDone && unsaid.length === 1 && ahead > voice.workFor(first) + 2.5) return; // there's time: see what comes next
    unsaid.shift();
    let text = first;
    const longest = voice.slowness > 0.8 ? LONGEST_SLOW : LONGEST;
    // Only a very long sentence is made in two parts, where a person would take a breath: at a dash, colon or
    // semicolon if there is one, or at a comma. Past this length the voice can lose its thread.
    if (text.length > longest) {
      const near = (marks) => [...text.matchAll(marks)].map((m) => m.index + m[0].trimEnd().length).filter((i) => i > 35 && i < text.length - 30).sort((a, b) => Math.abs(a - text.length / 2) - Math.abs(b - text.length / 2))[0];
      const cut = near(/[;:]\s+(?=[^\d\s])|\s*[–—]\s*/g) || near(/,\s+(?=[^\d\s])/g);
      if (cut) {
        unsaid.unshift({ text: text.slice(cut).trim(), opts });
        speak(text.slice(0, cut), opts);
        return;
      }
    }
    while (unsaid.length) {
      const next = unsaid[0];
      const joined = `${text} ${next.text}`;
      if (next.opts.fire !== opts.fire || voice.isPrepared(next.text)) break;
      const last = textDone && unsaid.length === 1 && next.text.length < SHORT;
      if (joined.length > longest + (last ? SHORT : 0)) break;
      if (voice.workFor(joined) > (last ? ahead + 0.3 : Math.max(ahead * 0.8, 1.2))) break;
      text = joined;
      unsaid.shift();
    }
    speak(text, opts);
  }
}
function speak(sentence, { aside = false, aloud = false, fire } = {}) {
  sentence = sentence.trim();
  if (!sentence) return;
  pendingUtterances++;
  const item = { sentence };
  if (!aside) {
    waiting.push(item);
    if (waiting.length === 1) previewSoon();
  }
  let done = false;
  let light = null;
  voice.speak(sentence, {
    onprogress: (p) => {
      light?.(p);
      if (saying) saying.p = p;
    },
    onstart: () => {
      waiting = waiting.filter((w) => w !== item);
      if (fire !== undefined) lilith.setFire(fire); // read aloud: she burns only for the parts that deserve it
      // The caption appears with her voice, one sentence at a time, never ahead of it.
      saying = { before: spokenSoFar, sentence, p: 0 };
      spokenSoFar += (spokenSoFar ? " " : "") + sentence;
      light = captionFor(sentence);
      // AI vs AI: free the microphone completely while she talks, so the other AI's app has it
      if (aiMode && useCloudEars() && !holdMic) ears.release();
      if (turnStart && !aside) {
        const secs = ((performance.now() - turnStart) / 1000).toFixed(1);
        console.info(`Lilith: voice after ${secs}s`);
        turnStart = 0;
      }
      setState("speaking");
      lilith.pulseMouth(1);
    },
    onlevel: (level, shape) => lilith.setLevel(level, shape),
    onend: () => {
      if (done) return;
      done = true;
      saying = null;
      pendingUtterances = Math.max(0, pendingUtterances - 1);
      if (waiting.length) previewSoon();
      // more is coming but isn't ready yet: she's thinking, not talking
      if (!replyDone && pendingUtterances === 0 && state === "speaking") setState("thinking");
      maybeBackToListening();
    },
  }, aside ? "everyday" : lilith.ignited ? "wrath" : style, aloud);
}

/**
 * Shows the sentence she's saying. Returns a function that takes how far through it she is (0..1)
 * and lights up each word as she reaches it. Long sentences turn over like pages.
 */
function captionFor(sentence) {
  const max = LIVE ? 64 : window.innerWidth < 500 ? 95 : 180;
  const words = sentence.split(/\s+/);
  const lengths = words.map((w) => sayable(w).length + 1); // "1989" takes as long as "nineteen eighty nine"
  const total = lengths.reduce((a, b) => a + b, 0);
  const pages = [[]];
  let chars = 0;
  words.forEach((w, i) => {
    if (chars + w.length > max && pages.at(-1).length) {
      pages.push([]);
      chars = 0;
    }
    pages.at(-1).push(i);
    chars += w.length + 1;
  });
  let shown = null;
  let spans = [];
  const update = (p) => {
    let at = 0;
    for (let sum = lengths[0]; at < words.length - 1 && sum < p * total; ) sum += lengths[++at];
    const page = pages.find((g) => g.includes(at));
    if (page !== shown) {
      shown = page;
      spans = page.map((i) => Object.assign(document.createElement("span"), { textContent: words[i] + " " }));
      capHer.replaceChildren(...spans);
    }
    spans.forEach((s, k) => s.classList.toggle("said", page[k] <= at));
  };
  update(0);
  return update;
}

function maybeBackToListening() {
  if (!inCall && !pendingUtterances && !unsaid.length && state !== "idle") {
    lilith.setFire(false);
    setState("idle"); // she finished reading something aloud
    statusEl.textContent = beforeCall;
    return;
  }
  if (!inCall || !replyDone || pendingUtterances > 0 || unsaid.length) return;
  if (state === "speaking" || state === "thinking") {
    if (micOn && canHear()) startListening();
    else setState("idle");
  }
}

// ---------- a breath of night wind (WebAudio, no files) ----------
let audioCtx = null;
function nightWind(duration = 1.1, volume = 0.05) {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    const len = Math.floor(audioCtx.sampleRate * duration);
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / len) ** 2;
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    const filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 1.4;
    const now = audioCtx.currentTime;
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.linearRampToValueAtTime(760, now + duration * 0.45);
    filter.frequency.linearRampToValueAtTime(280, now + duration);
    const gain = audioCtx.createGain();
    gain.gain.value = volume;
    src.connect(filter).connect(gain).connect(audioCtx.destination);
    src.start();
  } catch {
    /* audio not available */
  }
}

// ---------- speech input (recognition) ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const recognition = SR ? new SR() : null;
let finalBuffer = "";
let unsettled = ""; // words the browser has heard but not made up its mind about
let silenceTimer = null;
let recognizing = false;

// Several browsers (Brave, Samsung Internet, Firefox) include the speech API but can't actually
// use it. With a free Groq key she always listens through the "cloud ears" instead, which work
// the same in every browser; without one she tries the browser's built-in recognition.
const builtInEars = recognition && !navigator.brave ? recognition : null;
let builtInBroken = false;
// With neither, Lilith's own server listens (no key needed).
const browserHears = () => !!builtInEars && !builtInBroken;
const useCloudEars = () => !!getCloudKey() || (!!serverInfo().stt && (aiMode || !browserHears()));
const canHear = () => browserHears() || useCloudEars();
const ears = new CloudEars({
  getKey: getCloudKey,
  serverUrl: () => serverUrl("api/stt"),
  onHearing: () => {
    if (state !== "listening") return;
    touch();
    capYou.textContent = "🎙 …";
    capHer.textContent = "";
  },
  onText: (text) => {
    if (state === "listening") sendUserMessage(text);
  },
  onError: (err) => {
    note(`⚠ ${err.message}`, 8000, true);
    if (err.status === 401 || err.status === 0) openTyping(true);
  },
});
ears.aiMode = aiMode;
function setAiMode(on) {
  if (on === aiMode) return;
  aiMode = on;
  try {
    localStorage.setItem("lilith.aiMode", on ? "1" : "0");
  } catch {}
  ears.aiMode = on;
  ears.release(); // reopen the mic with the new settings next time she listens
  if (on && !getCloudKey() && !serverInfo().stt) note("AI vs AI mode needs a free Groq key in ⚙️", 8000, true);
  else if (on) note("🤖 AI vs AI mode on", 3000);
}
function setMic(on) {
  micOn = on;
  $("micBtn").setAttribute("aria-pressed", String(on));
  call.classList.toggle("mic-on", on);
  if (!on && LIVE) ears.release(); // TikTok gets the microphone back
}
function micBlocked() {
  setMic(false);
  openTyping(true);
  note("Microphone blocked · allow it in your browser settings, or type", 8000, true);
}

if (recognition) {
  recognition.lang = navigator.language || "en-US";
  recognition.continuous = true;
  recognition.interimResults = true;

  recognition.onstart = () => {
    recognizing = true;
    if (LIVE && !micOn) recognition.abort(); // switched off while it was still starting
  };
  recognition.onresult = (e) => {
    if (state !== "listening") return;
    touch();
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalBuffer += r[0].transcript + " ";
      else interim += r[0].transcript;
    }
    unsettled = interim;
    capYou.textContent = (finalBuffer + interim).trim();
    if (capYou.textContent) capHer.textContent = "";
    clearTimeout(silenceTimer);
    // A real pause after you speak = your turn is over. It's long enough to breathe and think, and
    // longer still when you stop in the middle of a sentence.
    const heard = (finalBuffer + interim).trim();
    silenceTimer = setTimeout(() => {
      if (heard && state === "listening") {
        finalBuffer = unsettled = "";
        sendUserMessage(heard);
      }
    }, pauseFor(heard));
  };
  recognition.onerror = async (e) => {
    if (e.error === "not-allowed") {
      // Some browsers say "not-allowed" when it's really their speech service that's missing.
      // Check the microphone itself before telling the caller it's blocked.
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true });
        s.getTracks().forEach((t) => t.stop());
      } catch {
        return micBlocked();
      }
    }
    if (["not-allowed", "network", "service-not-allowed", "language-not-supported"].includes(e.error)) {
      // the browser's speech service isn't available: switch to the cloud ears if we can
      builtInBroken = true;
      if (useCloudEars()) {
        if (state === "listening") startListening();
      } else {
        openTyping(true);
        note("This browser can't hear you · add a free Groq key in ⚙️, or type", 9000, true);
      }
    }
  };
  recognition.onend = () => {
    recognizing = false;
    // It can stop while you're still talking: keep the words so far, and carry on from there.
    if (unsettled) finalBuffer += unsettled + " ";
    unsettled = "";
    // Chrome stops after a while of silence: quietly restart if we're still listening
    if (inCall && micOn && state === "listening" && !useCloudEars()) {
      setTimeout(() => state === "listening" && safeStart(), 150);
    }
  };
}

function safeStart() {
  if (!builtInEars || builtInBroken || recognizing) return;
  try {
    recognition.start();
  } catch {
    /* already started */
  }
}
function stopListening() {
  clearTimeout(silenceTimer);
  ears.stop();
  if (recognition && recognizing) {
    try {
      recognition.abort();
    } catch {}
  }
}
function startListening() {
  finalBuffer = unsettled = "";
  if ($("wheelDialog").open || $("roomDialog").open) return setState("idle"); // carries on when the dialog closes
  setState("listening");
  if (!useCloudEars()) return safeStart();
  if (ears.ready) return ears.start();
  openMic();
}

// Reopen the microphone for listening. In AI vs AI mode the browser may refuse while the other
// app's window is the active one in split screen; then she quietly retries instead of switching
// her mic off, and keeps the mic for the rest of the call so nobody has to tap anything.
let micRetry = null;
function openMic(attempt = 0) {
  clearTimeout(micRetry);
  ears
    .prepare(voice.ctx)
    .then(() => {
      if (LIVE && !micOn) ears.release(); // switched off while it was still opening
      else if (state === "listening") ears.start();
    })
    .catch((err) => {
      if (!aiMode || err?.name === "NotAllowedError" && attempt === 0 && !ears.everOpened) return micBlocked();
      holdMic = true;
      if (state === "listening" && inCall) micRetry = setTimeout(() => openMic(attempt + 1), Math.min(3000, 400 + attempt * 400));
    });
}
let holdMic = false; // set when this phone won't reliably give the mic back
window.addEventListener("focus", () => {
  if (inCall && micOn && state === "listening" && useCloudEars() && !ears.ready) openMic();
});

// ---------- camera ----------
let camStream = null;
async function toggleCamera(force) {
  const want = force ?? !camOn;
  if (want) {
    try {
      camStream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" }, audio: false });
      $("selfie").srcObject = camStream;
      camOn = true;
    } catch {
      camOn = false;
      statusEl.textContent = "Camera unavailable";
    }
  } else {
    camStream?.getTracks().forEach((t) => t.stop());
    camStream = null;
    $("selfie").srcObject = null;
    camOn = false;
  }
  call.classList.toggle("cam-on", camOn);
  $("camBtn").setAttribute("aria-pressed", String(camOn));
  $("camBtn").title = camOn ? "Camera on: Lilith can see you" : "Camera off";
}

function snapshot() {
  const video = $("selfie");
  if (!camOn || !video.videoWidth) return null;
  const w = 512;
  const h = Math.round((video.videoHeight / video.videoWidth) * w);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").drawImage(video, 0, 0, w, h);
  return canvas.toDataURL("image/jpeg", 0.7);
}

// ---------- talking to the server ----------
function interrupt() {
  meet?.stop();
  abortCtrl?.abort();
  abortCtrl = null;
  voice.cancel();
  waiting = [];
  unsaid = [];
  textDone = true;
  clearTimeout(previewTimer);
  pendingUtterances = 0;
  replyDone = true;
  if (saying) {
    // several sentences can be said in one breath: keep only the words she got to
    const words = saying.sentence.split(/\s+/);
    spokenSoFar = `${saying.before} ${words.slice(0, Math.max(1, Math.ceil(words.length * saying.p))).join(" ")}`.trim();
    saying = null;
  }
  // remember what she actually managed to say
  const said = dropTags(spokenSoFar || replyText).trim();
  if (said && history.at(-1)?.role === "user") {
    history.push({ role: "assistant", content: said + " —" });
    log.push({ who: "her", text: said + " —" });
  }
}

let hummedAt = -Infinity;
/** A quick "hmm", only when an answer is really slow (6 seconds with nothing yet), and at most once in 5 minutes. */
function thinkAloud(ctrl) {
  setTimeout(() => {
    if (abortCtrl !== ctrl || pendingUtterances || replyText || performance.now() - hummedAt < 300000) return;
    const ready = THINKING_ALOUD.filter((l) => voice.isPrepared(l));
    if (!ready.length) return;
    hummedAt = performance.now();
    speak(ready[Math.floor(Math.random() * ready.length)], { aside: true });
  }, 6000);
}
const savedSaid = {}; // which saved safety messages she has given in this call
/** Someone may be in danger: a whole answer from her mind, or the saved message. Never half of one, never an error. */
async function answerCarefully(kind, ctrl) {
  const answer = await careReply(kind, {
    again: savedSaid[kind],
    signal: ctrl.signal,
    ask: (signal, onText) => streamReply({ history, snapshot: snapshot(), chart, sky, room, signal, onText }),
  });
  if (!answer || abortCtrl !== ctrl) return; // interrupted
  const words = answer.saved || [answer.text];
  if (answer.saved) {
    savedSaid[kind] = true;
    showCare(kind, answer.saved); // the whole message stays on screen, whatever happens to her voice
  }
  replyText = words.join("\n\n");
  history.push({ role: "assistant", content: replyText });
  log.push({ who: "her", text: replyText });
  abortCtrl = null;
  replyDone = textDone = true;
  for (const part of words) for (const s of answer.saved ? [part] : part.match(/[^.!?…]+(?:[.!?…]+["”'’)\]]*(?=\s|$)|[.!?…]+|$)/g)) sayAll(s);
}
let turnStart = 0; // when you finished talking, to measure how fast she answers
async function sendUserMessage(text) {
  touch(true);
  lilith.smug = false;
  forLater = "";
  text = fixHeard(text);
  if (!LIVE && !room?.id && wantsChart(text) && !careFor([...history, { role: "user", content: text }])) return offerChart(text);
  turnStart = performance.now();
  if (!inCall) return;
  if (state === "speaking" || state === "thinking") interrupt();
  stopListening();
  if (LIVE) setMic(false); // one question for each tap of the mic

  history.push({ role: "user", content: text });
  log.push({ who: "you", text });
  const care = careFor(history);
  showCare(care);
  lilith.gentle = !!care;
  const lit = !care && (remembers(text) || room?.fire === text);
  style = styleFor(text, { care, angry: lit });
  if (lit) lilith.setFire(true);
  else if (care) ignite(false); // no fire when someone needs gentleness
  capYou.textContent = text;
  capHer.textContent = "";
  spokenSoFar = "";
  replyText = "";
  replyDone = false;
  textDone = false;
  unsaid = [];
  pendingUtterances = 0;
  setState("thinking");
  if (!care) nightWind();

  const ctrl = new AbortController();
  abortCtrl = ctrl;
  if (care) return answerCarefully(care, ctrl);
  thinkAloud(ctrl);
  let moodRead = false;
  let sentenceBuf = "";
  let held = ""; // may be the start of her [later: ...] remark
  /** Says one sentence. A [fire] inside it isn't spoken: she burns from that sentence on. */
  const sayIt = (words) => sayAll(dropTags(words), !care && /\[\s*fire\s*\]/i.test(words) ? { fire: true } : {});
  const flushSentences = (final = false) => {
    // Whole sentences only: cut at a comma, her tone falls apart. sayAll joins them.
    const sentence = /^([\s\S]*?[.!?…]+["”')\]]*)(\s+|$)/;
    let m;
    while ((m = sentenceBuf.match(sentence)) && (m[2] || final)) {
      sayIt(m[1]);
      sentenceBuf = sentenceBuf.slice(m[0].length);
    }
    if (final && sentenceBuf.trim()) {
      sayIt(sentenceBuf);
      sentenceBuf = "";
    }
  };

  try {
    const ask = () => streamReply({
      history,
      snapshot: snapshot(),
      chart,
      sky,
      room: banter.on ? { ...room, humor: heavy() ? 9 : banter.level } : room,
      signal: ctrl.signal,
      onText: (data) => {
        if (abortCtrl !== ctrl) return;
        const { say, hold, later } = splitLater(held + data);
        held = hold;
        if (later) forLater = later;
        replyText += say;
        sentenceBuf += say;
        if (!moodRead) {
          // She starts a reply with [mad] when something angers her: her eyes turn red, and it isn't spoken.
          const start = sentenceBuf.trimStart();
          if (!start || (start[0] === "[" && !start.includes("]") && start.length < 14) || /^\[[^\]]*\]\s*$/.test(start)) return;
          moodRead = true;
          const tags = start.match(/^(?:\[[^\]]{0,12}\]\s*)*/)[0];
          const mad = !care && (/mad|angry/i.test(tags) || provokes(text));
          const fire = !care && (lit || /fire/i.test(tags));
          lilith.setMad(mad);
          lilith.setFire(fire);
          style = styleFor(text, { care, angry: mad || fire });
          sentenceBuf = replyText = start.slice(tags.length);
        }
        flushSentences();
      },
    });
    await ask();
    // Now and then her mind stops after an opening line ("Go on, then."). A question gets a real answer: ask once more.
    if (abortCtrl === ctrl && !care && text.includes("?") && voice.isPrepared(dropTags(replyText).trim())) {
      flushSentences(true);
      replyText += " ";
      held = "";
      await ask().catch((err) => {
        if (err.name === "AbortError") throw err;
      });
    }
    textDone = true;
    flushSentences(true);
    sayNext();
    if (abortCtrl === ctrl) {
      abortCtrl = null;
      replyText = dropTags(replyText);
      history.push({ role: "assistant", content: replyText.trim() || "…" });
      log.push({ who: "her", text: replyText.trim() });
      loadMind().then(({ book }) => $("bookBtn").classList.toggle("glow", replyText.includes(book.title)), () => {});
      replyDone = true;
      maybeBackToListening();
    }
  } catch (err) {
    if (err.name === "AbortError") return;
    console.error(err);
    replyDone = textDone = true;
    sayNext();
    history.pop(); // drop the unanswered user turn so they can retry
    if (err.hers) {
      // resting or slow: she says so, instead of going silent
      capHer.textContent = err.message;
      abortCtrl = null;
      (err.message.match(/[^.!?]+[.!?]+/g) || [err.message]).forEach((s) => sayAll(s));
      return;
    }
    capHer.textContent = `⚠ ${err.message}`;
    if (err instanceof KeyError) {
      if (err.code === "bad-key") clearKey();
      if (err.code === "bad-groq-key") setCloudKey("");
      stopListening();
      setState("idle");
      askForKey(() => startListening());
      return;
    }
    if (micOn && canHear()) startListening();
    else setState("idle");
  }
}

// ---------- call lifecycle ----------
function tick() {
  const s = Math.floor((Date.now() - callStart) / 1000);
  $("timer").textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function readyVoice() {
  voice.unlock(); // we're inside the tap, so audio may start
  preloadVoice(); // downloads once, the first time it's needed
}
async function startCall({ first = "", keep = false, say = "", mic = true } = {}) {
  inCall = true;
  voice.inCall = true;
  readyVoice();
  call.classList.add("in-call");
  $("callBtn").title = "End call";
  callStart = Date.now();
  tick();
  timerId = setInterval(tick, 1000);
  for (const k in savedSaid) delete savedSaid[k];
  if (!keep) history = [
    { role: "user", content: "(The caller has just joined the video call.)" },
    { role: "assistant", content: GREETING },
  ];
  // On a live show the microphone is TikTok's. She borrows it for one question when the host taps the mic.
  setMic(!LIVE && mic && canHear());
  if (!micOn && !LIVE) openTyping(true);
  // ask for the microphone now, while we're inside the tap
  // (in AI vs AI mode the mic stays free until she has finished her greeting)
  if (micOn && useCloudEars() && !aiMode) ears.prepare(voice.ctx).catch(micBlocked);
  nightWind(1.8, 0.07);

  // Lilith greets you first
  replyDone = true;
  spokenSoFar = "";
  capYou.textContent = "";
  style = "everyday";
  setState("thinking"); // she starts "speaking" when her voice is actually heard
  if (say) {
    // a question with a set answer, kept word for word: no AI is asked
    history = [{ role: "user", content: first }, { role: "assistant", content: say }];
    log.push({ who: "you", text: first }, { who: "her", text: say });
    capYou.textContent = first;
    say.match(SENTENCES).forEach((s) => speak(s));
  } else if (first) {
    if (!keep) history = [];
    sendUserMessage(first);
  } else {
    log.push({ who: "her", text: GREETING });
    GREETING.match(SENTENCES).forEach((s) => speak(s));
  }
  $("copyBtn").hidden = false; // there's a chat to copy now
  if (!voice.speaks) note("Her voice is turned off · tap 🔊 to turn it on", 9000, true);
  if (LIVE) stageOn();
  else if (!canHear()) note("This browser can't hear you · add a free Groq key in ⚙️, or type", 9000, true);
}

function endCall() {
  interrupt();
  stopListening();
  ears.release();
  inCall = false;
  voice.inCall = false;
  clearInterval(timerId);
  call.classList.remove("in-call");
  $("callBtn").title = "Call Lilith";
  toggleCamera(false);
  openTyping(false);
  capYou.textContent = "";
  ignite(false);
  lilith.smug = false;
  forLater = "";
  setRoom(null);
  stageOff();
  capHer.textContent = "Call ended. She was never one for long goodbyes.";
  setState("idle");
  statusEl.textContent = "Tap “Call Lilith” to begin";
}

// ---------- Uninvited Commentary Mode ----------
let banter = getBanter();
let forLater = ""; // the remark she thought of during her last answer
let mayButtIn = true; // one remark for each quiet spell
let gettingReady = false;
/** Something happened. fresh: the visitor did it, so the next quiet spell is a new one. */
function touch(fresh = false) {
  lastTouch = performance.now();
  if (fresh) mayButtIn = true;
}
const quietNow = () =>
  inCall && banter.on && (mayButtIn || LIVE) && !(LIVE && micOn) && !waitingRoom.length && !$("liveAsk").value.trim() && !aiMode &&
  (state === "listening" || state === "idle") && replyDone && !pendingUtterances && !voice.playing && !meet?.playing &&
  !ears.speaking && !document.hidden && !document.querySelector("dialog[open]") && !$("typeInput").value.trim() &&
  $("care").hidden && performance.now() - lastTouch > banter.delay * 1000;
/** Something sad or serious came up in the last few messages. */
const heavy = () => history.filter((m) => m.role === "user").slice(-4).some((m) => (SAD.test(m.content) && !joking(m.content)) || serious(m.content)) || lifeFor(history);
const jokesFit = () => !/^none\b/i.test(forLater) && !careFor(history) && !heavy() && !hushed(history) && !remembers(history.at(-2)?.content || "");

async function buttIn() {
  if (gettingReady || !quietNow() || !jokesFit()) return;
  if (voice.speaks && voice.waiting) return; // her voice is still downloading
  const line = forLater || spareLine(banter.level);
  if (!line) return;
  forLater = line;
  gettingReady = true;
  await voice.prepare(line).catch(() => {}); // made while she's still listening, so she never talks over anyone
  gettingReady = false;
  if (forLater !== line || !quietNow()) return; // something happened meanwhile: keep it for the next quiet spell
  mayButtIn = false;
  forLater = "";
  stopListening();
  capYou.textContent = "";
  spokenSoFar = "";
  style = "everyday";
  lilith.smug = true;
  // she remembers what she said, so she can bring it back later
  const last = history.at(-1);
  if (last?.role === "assistant") last.content += `\n(A quiet moment passes.) ${line}`;
  log.push({ who: "her", text: line });
  speak(line);
}
setInterval(buttIn, 1000);
for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, () => touch(true), true);
$("typeInput").addEventListener("input", () => touch(true));
document.addEventListener("visibilitychange", () => touch());
$("banterOn").addEventListener("change", (e) => (setBanter({ on: e.target.checked }), (banter = getBanter())));
$("banterDelay").addEventListener("change", (e) => (setBanter({ delay: Number(e.target.value) }), (banter = getBanter())));
$("banterLevel").addEventListener("change", (e) => (setBanter({ level: Number(e.target.value) }), (banter = getBanter())));

// ---------- Explore: rooms, letters, library, book ----------
const PLACE = document.querySelector(".topbar .muted");
const HOME_LINE = PLACE.textContent;
async function setRoom(next) {
  room = next?.id ? next : null;
  const name = room && (await loadMind().catch(() => null))?.guide.rooms[room.id]?.name;
  PLACE.textContent = name ? `· ${name}` : HOME_LINE;
}
/** Start talking about something chosen in Explore, or carry on the call that's already open. */
function begin(text, where, { keep = false } = {}) {
  setRoom(where);
  if (inCall) {
    if (text) sendUserMessage(text);
  } else startCall({ first: text, keep });
}
/** A letter is answered in writing. It joins the conversation, so she remembers it if they talk. */
async function sendLetter(letter, signal, onText) {
  const turns = [...history.filter((m) => m.content !== "(The caller has just joined the video call.)"), { role: "user", content: letter }];
  showCare(careFor(turns));
  let answer = "";
  const care = careFor(turns);
  if (care) {
    const got = await careReply(care, { signal, ask: (stop, hear) => streamReply({ history: turns, room: { id: "letters" }, signal: stop, onText: hear }), wait: 9000 });
    if (!got) throw new DOMException("aborted", "AbortError");
    answer = got.text || got.saved.join("\n\n");
    onText(answer);
  } else await streamReply({
    history: turns,
    room: { id: "letters" },
    signal,
    onText: (t) => {
      answer += t;
      const shown = dropTags(answer).trimStart();
      if (shown && !/^\[[^\]]*$/.test(shown)) onText(shown);
    },
  });
  answer = dropTags(answer).trim();
  if (!answer) throw new Error("She couldn’t answer just now. Your letter is still here; try again in a moment.");
  history = [...turns, { role: "assistant", content: answer }];
  log.push({ who: "you", text: letter }, { who: "her", text: answer });
  return answer;
}
/** Text, or parts: [{ text, fire }], where she burns while saying the ones marked fire. */
function readAloud(text, how = "comfort") {
  if (state === "speaking" || state === "thinking") interrupt();
  stopListening();
  readyVoice();
  capYou.textContent = "";
  style = how;
  replyDone = true;
  setState("thinking");
  for (const part of typeof text === "string" ? [{ text }] : text)
    (part.text.replace(/\s+/g, " ").match(/[^.!?]+[.!?]+["”')\]]*|[^.!?]+$/g) || []).filter((s) => /\w/.test(s)).forEach((s) => sayAll(s, { aloud: true, fire: part.fire }));
}
const rooms = initRooms({ dialog: $("roomDialog"), loadMind, begin, sendLetter, readAloud, getLog: () => log });
const pauseEars = () => {
  if (state !== "listening") return;
  setState("idle"); // she doesn't listen while you're reading or writing
  stopListening();
};
const more = (open) => {
  call.classList.toggle("more", open);
  $("moreBtn").setAttribute("aria-expanded", String(open));
};
$("moreBtn").addEventListener("click", () => more(!call.classList.contains("more")));
$("exploreBtn").addEventListener("click", () => (pauseEars(), rooms.open("home")));
$("bookBtn").addEventListener("click", () => (pauseEars(), rooms.open("book")));
$("copyBtn").addEventListener("click", () => copyText(chatText(log), $("copyBtn")));
// Lilith's Fire: the button glows until today's page has been opened. Only the date is kept, on this device.
const today = dayNumber();
try {
  $("dailyBtn").classList.toggle("glow", localStorage.getItem("lilith.fireSeen") !== String(today));
} catch {}
$("dailyBtn").addEventListener("click", () => {
  pauseEars();
  $("dailyBtn").classList.remove("glow");
  try {
    localStorage.setItem("lilith.fireSeen", String(today));
  } catch {}
  rooms.open("daily");
});
$("roomDialog").addEventListener("close", () => {
  document.querySelector(".panel").prepend($("care"));
  if (inCall && state === "idle" && micOn && canHear()) startListening();
});

// ---------- real help, on screen, when someone may need it ----------
const HELP = {
  crisis: ["If you might hurt yourself, please reach a person now. In the US:", [["tel:988", "Call 988"], ["sms:988", "Text 988"], ["tel:911", "Emergency: 911"]]],
  danger: ["If you’re in danger right now, call 911. For someone to talk to and plan with, any time (US):", [["tel:911", "Call 911"], ["tel:18007997233", "Call 1-800-799-7233"], ["sms:88788?body=START", "Text START to 88788"]]],
  assault: ["You deserve help from someone trained for this, any time (US):", [["tel:18006564673", "Call 1-800-656-4673"], ["tel:911", "Emergency: 911"]]],
  eating: ["People who understand eating disorders can help (US, weekdays):", [["tel:18666621235", "Call 1-866-662-1235"], ["tel:988", "Any time: 988"]]],
};
let careShown = "";
let careSaved = null;
/** saved: the paragraphs of a saved safety message, shown in full. */
function showCare(kind, saved = null) {
  if (!kind || (kind === careShown && !saved)) return;
  if (saved) careSaved = saved;
  else if (kind !== careShown) careSaved = null;
  careShown = kind;
  const [text, links] = HELP[kind];
  $("careText").replaceChildren(...(careSaved || [text]).map((textContent) => Object.assign(document.createElement("span"), { textContent })));
  $("care").classList.toggle("whole", !!careSaved);
  $("careLinks").replaceChildren(
    ...links.map(([href, textContent]) => Object.assign(document.createElement("a"), { href, textContent })),
    Object.assign(document.createElement("a"), { href: "https://findahelpline.com", target: "_blank", rel: "noopener", textContent: "Outside the US" }),
  );
  const open = $("roomDialog").open ? $("roomDialog") : document.querySelector(".panel");
  open.prepend($("care")); // an open dialog covers the page, so the card goes inside it
  $("care").hidden = false;
  document.querySelector(".panel").scrollTop = 0;
}
$("careClose").addEventListener("click", () => {
  $("care").hidden = true;
  careShown = ""; // comes back if it's needed again
});

// ---------- calm effects ----------
const wantsCalm = matchMedia("(prefers-reduced-motion: reduce)");
const calmChoice = () => {
  try {
    return localStorage.getItem("lilith.calm");
  } catch {
    return null;
  }
};
function applyCalm() {
  const on = calmChoice() === null ? wantsCalm.matches : calmChoice() === "1";
  lilith.setCalm(on);
  $("calmMode").checked = on;
}
wantsCalm.addEventListener?.("change", applyCalm);
$("calmMode").addEventListener("change", (e) => {
  try {
    localStorage.setItem("lilith.calm", e.target.checked ? "1" : "0");
  } catch {
    /* lasts for this visit only */
  }
  lilith.setCalm(e.target.checked);
});
applyCalm();

// ---------- making the chart from their birthday ----------
let made = null; // { picture, who }: the wheel StarChart13 drew, kept only while the page is open
const ASK_BIRTH = "Give me your day, your hour and your city, and I'll pull your sky down.";
/** They asked her for a chart out loud or in writing: open the form with whatever they already said filled in. */
function offerChart(text) {
  if (state === "speaking" || state === "thinking") interrupt();
  stopListening();
  // the birthday stays out of the conversation that goes to her AI
  history.push({ role: "user", content: "Can you make my birth chart?" }, { role: "assistant", content: ASK_BIRTH });
  log.push({ who: "you", text }, { who: "her", text: ASK_BIRTH });
  capYou.textContent = text;
  capHer.textContent = "";
  openBirth(readBirth(text));
  replyDone = true;
  speak(ASK_BIRTH);
}
function openBirth(known = {}) {
  if (known.date) $("bDate").value = known.date;
  if (known.time) ($("bTime").value = known.time), ($("bNoTime").checked = false);
  if (known.city) $("bCity").value = known.city;
  $("bDate").max = new Date().toISOString().slice(0, 10);
  noTime();
  town = null;
  $("bTowns").replaceChildren();
  $("birthNote").textContent = "";
  $("birthGo").disabled = false;
  $("birthDialog").showModal();
}
const noTime = () => ($("bTime").disabled = $("bNoTime").checked);
let town = null; // the one they picked, when several places share the name
let making = 0; // counts attempts, so a cancelled one is ignored when it comes back
$("bNoTime").addEventListener("change", noTime);
$("bCity").addEventListener("input", () => ((town = null), $("bTowns").replaceChildren()));
$("birthBtn").addEventListener("click", () => {
  if (made) return showChart();
  pauseEars();
  openBirth();
});
$("birthCancel").addEventListener("click", () => $("birthDialog").close());
$("birthDialog").addEventListener("close", () => {
  making++;
  listenAgain();
});
$("birthForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if ($("birthGo").disabled) return;
  voice.unlock(); // we're inside the tap, so she may speak when the chart is ready
  const attempt = ++making;
  const words = $("bCity").value.trim();
  $("birthGo").disabled = true;
  $("birthNote").textContent = "Finding your city…";
  try {
    if (!town) {
      const towns = await findCity(words);
      if (attempt !== making) return;
      if (!towns.length) throw new Error("I couldn't find that city. Check the spelling and add the state or country.");
      if (towns.length > 1) {
        $("birthNote").textContent = "Which one? Tap it.";
        $("bTowns").replaceChildren(
          ...towns.map((t) => {
            const b = Object.assign(document.createElement("button"), { type: "button", textContent: t.name });
            b.addEventListener("click", () => {
              $("bCity").value = t.name;
              town = t;
              $("bTowns").replaceChildren();
              $("birthForm").requestSubmit();
            });
            return b;
          }),
        );
        $("birthGo").disabled = false;
        return;
      }
      town = towns[0];
    }
    $("birthNote").textContent = "StarChart13 is making your chart…";
    const time = $("bNoTime").checked ? "" : $("bTime").value;
    const got = await makeChart({ date: $("bDate").value, time, city: town.name, lat: town.lat, lon: town.lon, zone: town.zone || "" });
    if (attempt !== making) return;
    // without a birth time the rising sign, the angles and the two Parts mean nothing, so she never sees them
    const rows = cleanChart(got.chart).filter((r) => time || !/Ascendant|Midheaven|Part of/.test(r.name));
    if (!rows.some((r) => r.name === "Sun")) throw new Error("That chart came back empty. Try once more.");
    chart = rows;
    const [y, m, d] = $("bDate").value.split("-").map(Number);
    const day = new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
    const hour = time && new Date(2000, 0, 1, ...time.split(":").map(Number)).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    made = { picture: /^data:image\/png;base64,/.test(got.picture) ? got.picture : "", who: `${day} · ${hour || "birth time unknown"} · ${town.name}`, timed: !!time };
    $("birthDialog").close();
    $("birthBtn").textContent = "✨ See my chart";
    $("wheelBtn").textContent = KINDS.birth.done;
    showChart();
    const say = time ? KINDS.birth.say : "Here's my chart! I don't know my birth time, so please leave out my Rising sign and every house, and my Moon could be a little off. What do you see?";
    if (inCall) sendUserMessage(say);
    else startCall({ first: say });
  } catch (err) {
    if (attempt !== making) return;
    $("birthNote").textContent = err.message;
    $("birthGo").disabled = false;
  }
});
// The same table as starchart13.com: house order, the site's colors, degrees and minutes.
const SIGN_LOOK = { Aries: ["♈", "#ff0000"], Taurus: ["♉", "#ff5500"], Gemini: ["♊", "#ffaa00"], Cancer: ["♋", "#ffdd00"], Leo: ["♌", "#aaff00"], Virgo: ["♍", "#00ff44"], Libra: ["♎", "#00ffaa"], Scorpio: ["♏", "#00ddff"], Ophiuchus: ["Φ", "#0088ff"], Sagittarius: ["♐", "#4488ff"], Capricorn: ["♑", "#6600ff"], Aquarius: ["♒", "#aa00ff"], Pisces: ["♓", "#ff00aa"] };
const PLANET_LOOK = {"Sun": "#ffe600", "Moon": "#4d94ff", "Mercury": "#FF00C8", "Venus": "#ff0000", "Mars": "#ff7a00", "Jupiter": "#00ff00", "Saturn": "#b388ff", "Uranus": "#00F0FF", "Neptune": "#4d94ff", "Pluto": "#FF00C8", "North Node": "#00ff00", "South Node": "#ff0000", "Chiron": "#ffe600", "Ascendant": "#ffffff", "Black Moon Lilith": "#8a2be2", "Eve": "#ff8fab", "Part of Fortune": "#ffd700", "Part of Spirit": "#b0c4ff"};
function chartTable(rows, timed) {
  const cell = (tag, textContent, color) => {
    const c = Object.assign(document.createElement(tag), { textContent });
    if (color) c.style.color = color;
    return c;
  };
  const row = (...cells) => {
    const r = document.createElement("tr");
    r.append(...cells);
    return r;
  };
  // no Midheaven row, like the site; without a birth time, houses mean nothing and are left out
  const order = Object.keys(SIGN_LOOK);
  const start = order.indexOf(rows.find((r) => r.name === "Ascendant")?.sign);
  const along = (r) => (r.name === "Ascendant" ? -1 : ((order.indexOf(r.sign) - start + 13) % 13) * 60 + r.deg + r.min / 60);
  const list = rows.filter((r) => r.name !== "Midheaven");
  if (timed) list.sort((a, b) => a.house - b.house || along(a) - along(b));
  const head = ["House", "Name", "Deg", "Sign", "Min", "Constellation", "Rx"].slice(timed ? 0 : 1);
  return [
    row(...head.map((h) => Object.assign(cell("th", h), { scope: "col" }))),
    ...list.map((r) => {
      const [glyph, color] = SIGN_LOOK[r.sign];
      const own = r.name === "Ascendant" ? "#fff" : color;
      return row(...[cell("td", r.house), cell("td", r.name, PLANET_LOOK[r.name]), cell("td", `${r.deg}°`, own), cell("td", `${glyph}\uFE0E`, color), cell("td", `${r.min}'`, own), cell("td", r.sign, color), cell("td", r.rx ? "Rx" : "", "#ff4444")].slice(timed ? 0 : 1));
    }),
  ];
}
function showChart() {
  $("myChartWho").textContent = made.who + (made.timed ? "" : ". Without a birth time, the Rising sign and houses drawn on this wheel aren't reliable.");
  $("myChartPic").hidden = $("myChartSave").hidden = !made.picture;
  if (made.picture) $("myChartPic").src = $("myChartSave").href = made.picture;
  $("myChartList").replaceChildren(...chartTable(chart, made.timed));
  $("myChart").showModal();
}
$("myChart").addEventListener("close", listenAgain);
$("myChartNew").addEventListener("click", () => ($("myChart").close(), pauseEars(), openBirth()));
function forgetMade() {
  made = null;
  $("birthBtn").textContent = "✨ Make my chart";
}
function listenAgain() {
  if (inCall && state === "idle" && micOn && canHear() && !document.querySelector("dialog[open]")) startListening();
}

// ---------- reading her wheel, or today's sky, from screenshots ----------
const WHEEL_BUTTON = $("wheelBtn").textContent;
const KINDS = {
  birth: { say: "Here's my chart! What do you see?", go: "Read my chart", forget: "Forget my chart", wait: "Reading your chart… this takes a few seconds.", done: "🔮 Wheel loaded ✓" },
  sky: { say: "Here's the sky right now! What energy do you see?", go: "Read the sky", forget: "Forget the sky", wait: "Reading the sky… this takes a few seconds.", done: "🌙 Sky loaded ✓" },
};
let kind = "birth";
let shotsRead = false; // these pictures have been read already, so the other choice starts empty
const shots = [null, null]; // { url (small picture for the dialog), images (what gets read) }
let slot = 0;
let readingChart = 0; // counts attempts, so a cancelled one is ignored when it comes back

function drawShots() {
  document.querySelectorAll(".shot").forEach((b, i) => {
    const s = shots[i];
    b.classList.toggle("full", !!s);
    const what = i ? "Wheel" : "Planet list";
    b.setAttribute("aria-label", s ? `${what} added. Tap to change it` : `Add ${what.toLowerCase()} screenshot`);
    if (s) b.replaceChildren(Object.assign(new Image(), { src: s.url, alt: "" }));
    else b.innerHTML = `<span>＋<br>${what}</span>`;
  });
  $("wheelGo").disabled = !shots.some(Boolean);
  $("wheelForget").hidden = !(kind === "sky" ? sky : chart);
  $("wheelForget").textContent = KINDS[kind].forget;
  $("wheelGo").textContent = KINDS[kind].go;
  document.querySelectorAll(".kind").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === kind)));
  $("wheelHow").hidden = kind !== "birth";
  $("skyHow").hidden = kind !== "sky";
}

/** Tall screenshots are read as two overlapping halves: the small print stays sharp and it's faster. */
async function loadShot(file) {
  const bmp = await createImageBitmap(file);
  const w = Math.min(1080, bmp.width);
  const h = Math.round((bmp.height * w) / bmp.width);
  const cut = (y, height, outW = w) => {
    const c = document.createElement("canvas");
    const k = outW / w;
    c.width = outW;
    c.height = Math.round(height * k);
    c.getContext("2d").drawImage(bmp, 0, -y * k, outW, h * k);
    return c.toDataURL("image/jpeg", 0.85);
  };
  const half = Math.ceil(h * 0.54);
  const images = h > w * 1.4 ? [cut(0, half), cut(h - half, half)] : [cut(0, h)];
  const url = cut(0, h, 300);
  bmp.close();
  return { url, images };
}

$("wheelBtn").addEventListener("click", () => {
  if (state === "listening") {
    setState("idle"); // she doesn't listen while you're picking pictures
    stopListening();
  }
  $("wheelNote").textContent = "";
  drawShots();
  $("wheelDialog").showModal();
});
document.querySelectorAll(".kind").forEach((b) =>
  b.addEventListener("click", () => {
    if (kind === b.dataset.kind) return;
    kind = b.dataset.kind;
    readingChart++; // a reading of the other kind is cancelled
    if (shotsRead) shots.fill(null);
    shotsRead = false;
    $("wheelNote").textContent = "";
    drawShots();
  }),
);
document.querySelectorAll(".shot").forEach((b, i) =>
  b.addEventListener("click", () => {
    slot = i;
    $("wheelFiles").value = "";
    $("wheelFiles").click();
  }),
);
$("wheelFiles").addEventListener("change", async (e) => {
  const files = [...e.target.files].slice(0, 2);
  try {
    const loaded = await Promise.all(files.map(loadShot));
    if (loaded.length === 2) [shots[0], shots[1]] = loaded;
    else if (loaded.length) shots[slot] = loaded[0];
    if (loaded.length) shotsRead = false;
    $("wheelNote").textContent = "";
  } catch {
    $("wheelNote").textContent = "That picture wouldn't open. Try another screenshot.";
  }
  drawShots();
});
$("wheelForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if ($("wheelGo").disabled) return;
  voice.unlock(); // we're inside the tap, so she may speak when the chart is ready
  const attempt = ++readingChart;
  $("wheelGo").disabled = true;
  const asked = kind;
  $("wheelNote").textContent = KINDS[asked].wait;
  try {
    const found = await readChart(shots.filter(Boolean).flatMap((s) => s.images));
    if (attempt !== readingChart) return;
    if (asked === "sky" && !isSkyNow(found)) throw new Error("Those planets aren't from today. For a birth chart, tap My birth chart above. For today, tap Show me the sky now on StarChart13 and take new screenshots.");
    if (asked === "sky") sky = found;
    else (chart = found), forgetMade();
    shotsRead = true;
    $("wheelBtn").textContent = KINDS[asked].done;
    $("wheelDialog").close();
    if (inCall) sendUserMessage(KINDS[asked].say);
    else startCall({ first: KINDS[asked].say });
  } catch (err) {
    if (attempt !== readingChart) return;
    $("wheelNote").textContent = err.message;
    $("wheelGo").disabled = false;
  }
});
$("wheelCancel").addEventListener("click", () => $("wheelDialog").close());
$("wheelForget").addEventListener("click", () => {
  if (kind === "sky") sky = null;
  else (chart = null), forgetMade();
  shots.fill(null);
  $("wheelBtn").textContent = chart ? KINDS.birth.done : sky ? KINDS.sky.done : WHEEL_BUTTON;
  $("wheelDialog").close();
});
$("wheelDialog").addEventListener("close", () => {
  readingChart++; // closing it cancels a reading in progress
  if (inCall && state === "idle" && micOn && canHear()) startListening();
});

function openTyping(open) {
  const form = $("typeForm");
  form.hidden = !open;
  $("typeBtn").setAttribute("aria-pressed", String(open));
  if (open) $("typeInput").focus();
}

// ---------- controls ----------
$("callBtn").addEventListener("click", async () => {
  if (inCall) return endCall();
  if (starter) return openStarter();
  if ((await detectMode()) === "browser" && !getKey() && !getCloudKey()) return askForKey(startCall);
  startCall();
});

// ---------- API key (GitHub Pages / static hosting only) ----------
let afterKey = null;
function askForKey(then) {
  afterKey = then;
  $("keyInput").value = "";
  $("keyInput").placeholder = getKey() ? "Saved ✓ (leave blank to keep)" : "sk-ant-... (optional)";
  $("cloudInput").value = "";
  $("cloudInput").placeholder = getCloudKey() ? "Saved ✓ (leave blank to keep)" : "Paste your free Groq key (gsk_…)";
  $("aiMode").checked = aiMode;
  $("keyDialog").showModal();
}
$("keyForm").addEventListener("submit", (e) => {
  const key = $("keyInput").value.trim();
  if (e.submitter?.value === "cancel") return;
  if (document.body.classList.contains("byok") && !key && !getKey() && !$("cloudInput").value.trim() && !getCloudKey()) {
    e.preventDefault();
    $("cloudInput").focus();
    return;
  }
  if (key) setKey(key);
  const cloudKey = $("cloudInput").value.trim();
  if (cloudKey) setCloudKey(cloudKey);
  setAiMode($("aiMode").checked);
  call.classList.add("has-key");
  const next = afterKey;
  afterKey = null;
  next?.();
});
$("forgetKey").addEventListener("click", () => {
  clearKey();
  setCloudKey("");
  call.classList.remove("has-key");
  $("keyDialog").close();
  capHer.textContent = "Keys forgotten. They're no longer stored in this browser.";
});
$("keyBtn").addEventListener("click", () => askForKey(null));
detectMode().then((m) => {
  call.classList.toggle("byok", m === "browser");
  document.body.classList.toggle("byok", m === "browser");
  call.classList.toggle("has-key", !!(getKey() || getCloudKey()));
  warmup();
  // Already on this device: get it ready now, so her first answer comes sooner.
  if (LIVE || voiceSaved()) preloadVoice();
  setTimeout(() => voice.fetchLines(), 300);
});

// ---------- her voice ----------
let voiceReady = false;
function preloadVoice() {
  voice.preload((s) => {
    if (s.type === "progress" && !voiceReady) note(`Loading Lilith's voice… ${s.progress}% (one time only)`, 4000);
    else if (s.type === "rescue") {
      note("One second, fixing her voice…", 6000);
    } else if (s.type === "ready") {
      voiceReady = true;
      console.info(`voice ready on ${s.device} (${s.threads} thread${s.threads === 1 ? "" : "s"}), warm-up ${s.warmupMs}ms`);
      note("Lilith's voice is ready 🌙", 3000);
    } else if (s.type === "error") {
      console.warn("Free voice failed to load:", s.message);
      note("Couldn't load her voice · showing captions instead", 6000);
    }
  });
}
let lastLine = 0;
$("voiceBtn").addEventListener("click", () => {
  $("speaks").checked = voice.speaks;
  $("volume").value = getVolume() * 100;
  $("banterOn").checked = banter.on;
  $("soundNote").textContent = voice.speaks ? "" : "Her voice is turned off. Tick the box to hear her.";
  $("voiceSize").textContent = VOICE_SIZE;
  $("speedNote").textContent = voice.slowCount ? `On this phone, 1 second of speech takes her ${voice.slowness.toFixed(1)} seconds to make.` : "";
  $("banterDelay").value = String(banter.delay);
  $("banterLevel").value = String(banter.level);
  $("voiceDialog").showModal();
});
document.querySelector(".top-right").addEventListener("click", (e) => e.stopPropagation()); // or the tap would interrupt her
$("voiceDone").addEventListener("click", () => $("voiceDialog").close());
$("voiceDialog").addEventListener("click", (e) => e.target === $("voiceDialog") && $("voiceDialog").close());
$("speaks").addEventListener("change", (e) => {
  voice.speaks = e.target.checked;
  $("soundNote").textContent = voice.speaks ? "" : "Her voice is turned off. Tick the box to hear her.";
  setSpeaks(voice.speaks);
});
$("volume").addEventListener("input", (e) => voice.setVolume(e.target.value / 100));
$("hearVoice").addEventListener("click", () => {
  if (state === "speaking" || state === "thinking") return; // she's already talking
  if (performance.now() - lastLine < 6000) return;
  lastLine = performance.now();
  voice.unlock();
  for (const line of ["They told you I was a warning.", "I'd call it an invitation."])
    voice.speak(line, { onlevel: (level, shape) => lilith.setLevel(level, shape) }, "everyday", true);
});

// ---------- Meet Lilith ----------
meet = initMeet($("meetBtn"), {
  onStart() {
    if (state === "speaking" || state === "thinking") interrupt(); // stops her other voice
    stopListening(); // so she doesn't hear herself
    setState("idle");
    if (!inCall) statusEl.textContent = beforeCall;
    touch(true);
    if (log.at(-1)?.text !== INTRO) {
      log.push({ who: "her", text: INTRO });
      if (inCall) history.push({ role: "assistant", content: INTRO }); // so "what did you mean?" makes sense
    }
    capYou.textContent = "";
    const words = Object.assign(document.createElement("em"), { className: "intro", tabIndex: 0 });
    words.append(withLink(INTRO));
    capHer.replaceChildren(words);
    const lips = setInterval(() => {
      if (!meet.playing) return clearInterval(lips);
      if (!meet.talking) return;
      const t = performance.now() / 1000;
      lilith.setLevel(0.1 + 0.3 * Math.abs(Math.sin(t * 9) * Math.sin(t * 2.3 + 1))); // gentle talking movement
    }, 50);
  },
  onEnd() {
    touch();
    if (inCall && state === "idle" && micOn && canHear()) startListening();
  },
  onFail: (why) => note(why, 7000, true),
});

// Speak, Pause and Stop, beside her captions
const lastReply = () => (log.at(-1)?.who === "her" ? log.at(-1).text : log.findLast?.((l) => l.who === "her")?.text) || "";
function showTransport() {
  const talking = state === "speaking";
  $("sayBtn").hidden = talking || state === "thinking" || !lastReply();
  $("pauseBtn").hidden = $("stopBtn").hidden = !talking;
  $("pauseBtn").textContent = voice.paused ? "▶ Resume" : "⏸ Pause";
}
$("transport").addEventListener("click", (e) => e.stopPropagation()); // or the tap would interrupt her
function ignite(on) {
  lilith.ignite(on);
  $("fireBtn").setAttribute("aria-pressed", String(on));
}
$("fireBtn").addEventListener("click", () => ignite(!lilith.ignited));
$("sayBtn").addEventListener("click", () => readAloud(lastReply(), style));
$("pauseBtn").addEventListener("click", () => {
  voice.paused ? voice.resume() : voice.pause();
  showTransport();
});
$("stopBtn").addEventListener("click", () => {
  if (inCall) return interruptAndListen();
  interrupt();
  setState("idle");
});

$("micBtn").addEventListener("click", () => {
  if (!canHear()) return openTyping(true);
  if (LIVE && !micOn && state !== "idle") interrupt(), setState("idle"); // the host has something to say
  setMic(!micOn);
  if (!micOn) {
    stopListening();
    if (state === "listening") setState("idle");
  } else if (state === "idle") {
    startListening();
  }
});

$("camBtn").addEventListener("click", () => toggleCamera());
$("ccBtn").addEventListener("click", () => {
  ccOn = !ccOn;
  $("ccBtn").setAttribute("aria-pressed", String(ccOn));
  call.classList.toggle("cc-off", !ccOn);
});
$("typeBtn").addEventListener("click", () => openTyping($("typeForm").hidden));

$("typeForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = $("typeInput");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  sendUserMessage(text);
});

// Tap Lilith (or press Esc) to interrupt her
function interruptAndListen() {
  if (!inCall || (state !== "speaking" && state !== "thinking")) return;
  interrupt();
  capHer.textContent = "";
  if (micOn && canHear()) startListening();
  else setState("idle");
}
document.querySelector(".tile.lilith").addEventListener("click", () => (LIVE && inCall ? showHostBar($("liveForm").hidden) : interruptAndListen()));
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") interruptAndListen();
});

// ---------- live show ----------
// Viewers' comments wait their turn, so she's never cut off by the next one.
let awake = null; // keeps the screen on
function showHostBar(on) {
  $("liveForm").hidden = !on;
  call.classList.toggle("host-hidden", !on);
}
function countWaiting() {
  if (waitingRoom.length) $("stageIdea").dataset.waiting = waitingRoom.length;
  else delete $("stageIdea").dataset.waiting;
  $("liveCount").textContent = waitingRoom.length ? `${waitingRoom.length} waiting for her` : "Type to her here";
}
async function keepAwake() {
  try {
    awake = await navigator.wakeLock?.request("screen");
  } catch {
    /* not possible here */
  }
}
function stageOn() {
  room = { id: "live", n: 0 };
  showHostBar(false); // the close-up, with its small buttons; ⌨️ or a tap on her brings the typing bar
  keepAwake();
}
function stageOff() {
  waitingRoom.length = 0;
  if (!LIVE) return;
  countWaiting();
  $("liveForm").hidden = true;
  call.classList.remove("host-hidden");
  awake?.release().catch(() => {});
  awake = null;
}
function nextComment() {
  if (!inCall || !waitingRoom.length || !replyDone || pendingUtterances || (state !== "idle" && state !== "listening")) return;
  const text = waitingRoom.shift();
  countWaiting();
  sendUserMessage(text);
}
const LIVE_QUESTIONS = [
  "Lilith, who are you really?",
  "Why did you leave the garden?",
  "What do people get wrong about you?",
  "What do you think of Eve?",
  "What is Ophiuchus?",
  "Why was the 13th sign left out?",
  "What is Black Moon Lilith?",
  "What does the 13th house mean?",
  "Why did my sign change?",
  "Tell us about a woman history forgot.",
  "What really happened in the witch trials?",
  "Why were people so afraid of midwives?",
  "What does the serpent stand for?",
  "What makes you angry?",
  "How do I say no without feeling guilty?",
  "What would you tell a woman starting over?",
  "Which sign is the most stubborn?",
  "Roast my sign: Scorpio.",
  "What's the best comeback you ever had?",
  "What do you think of Capricorns?",
  "What do you think of Leos?",
  "What does a full moon mean to you?",
  "What did Eve really want?",
  "What's one thing every woman should know?",
  "What are you afraid of?",
  "Do you ever get lonely?",
  "What's your opinion on small talk?",
  "Which goddess would you invite to dinner?",
  "What would you say to the first woman who was told to be quiet?",
  "Give us one thing to think about before bed.",
];
if (LIVE) {
  document.body.classList.add("show");
  PLACE.textContent = "· AI character";
  document.querySelector(".call-label").textContent = "Start the show";
  setInterval(nextComment, 600);
  setInterval(() => {
    // nobody asked anything after all: give the microphone back
    if (state !== "listening" || ears.speaking || performance.now() - lastTouch < 12000) return;
    setMic(false);
    stopListening();
    setState("idle");
  }, 1000);
  // The show starts once her voice is ready, so she's never silent on air.
  const start = $("callBtn");
  start.disabled = true;
  const wait = setInterval(() => {
    const { ready, failed } = voice.maker;
    if (!failed && !ready) return;
    clearInterval(wait);
    start.disabled = false;
    noteUntil = importantUntil = 0;
    statusEl.textContent = beforeCall = failed ? "Her voice couldn't load · close this page and open it again" : "She's ready · tap “Start the show”";
  }, 300);
  document.addEventListener("visibilitychange", () => !document.hidden && inCall && keepAwake());
  $("liveHide").addEventListener("click", () => showHostBar(false));
  // Each tap puts the next ready-made question in the box; the host sends it, changes it or taps again.
  let idea = 0;
  try {
    idea = Number(localStorage.getItem("lilith-live-idea")) || 0;
  } catch {}
  const nextIdea = () => {
    const question = LIVE_QUESTIONS[idea++ % LIVE_QUESTIONS.length];
    try {
      localStorage.setItem("lilith-live-idea", String(idea % LIVE_QUESTIONS.length));
    } catch {}
    return question;
  };
  $("liveIdea").addEventListener("click", () => {
    $("liveWho").value = "";
    $("liveAsk").value = nextIdea();
  });
  // In the close-up there's no box to fill, so a tap asks her straight away.
  $("stageIdea").addEventListener("click", () => {
    waitingRoom.push(nextIdea());
    countWaiting();
    nextComment();
  });
  let backToCloseUp = false; // typing was opened from the close-up: go back once it's sent
  $("stageType").addEventListener("click", () => {
    showHostBar(true);
    backToCloseUp = true;
    $("liveAsk").focus();
  });
  $("liveForm").addEventListener("submit", (e) => {
    e.preventDefault();
    // "Maria: how old are you?" pasted in one go works too
    const pasted = $("liveWho").value.trim() ? null : $("liveAsk").value.match(/^@?([\w .'-]{2,30}):\s+(.+)$/s);
    const who = (pasted ? pasted[1] : $("liveWho").value).replace(/[^\p{L}\p{N} .'_-]/gu, "").trim();
    const what = (pasted ? pasted[2] : $("liveAsk").value).trim();
    if (!what) return;
    waitingRoom.push(who ? `${who} asks: ${what}` : what);
    $("liveWho").value = $("liveAsk").value = "";
    if (backToCloseUp) $("liveAsk").blur(), showHostBar(false);
    else $("liveAsk").focus();
    backToCloseUp = false;
    countWaiting();
    nextComment();
  });
}

// ---------- opened from starchart13.com ----------
// Her page can sit inside StarChart13 (?embed), and open on one of its questions (?start=shift|house|pdf).
const asked = new URLSearchParams(location.search);
const STARTERS = {
  shift: { first: "Why did my sign shift?" },
  house: { first: "What's my 13th house?" },
  // facts about something for sale are said exactly as the site says them
  pdf: {
    first: "What's in the $25 PDF?",
    say: "It's a full written reading of your 13-sign, 13-house chart. You get a deep dive into Ophiuchus and your 13th house, and a comparison of your usual signs with the real sky. It's written by AI from your exact placements, houses and aspects, not by a human astrologer. You pay $25 once, there's no subscription, and the PDF is emailed to you, usually within a few minutes. Make your free chart first, because the reading is written from it. What would you want to know about your chart?",
  },
};
let starter = LIVE ? null : Object.hasOwn(STARTERS, asked.get("start") || "") ? STARTERS[asked.get("start")] : null;
/** Starts on their question, with the microphone off until they tap it. */
function openStarter() {
  const s = starter;
  starter = null;
  if (s && !inCall) startCall({ ...s, mic: false });
}
if (asked.has("embed") && window.parent !== window) {
  // links to StarChart13 go to the page that's already open, not to a second copy of it
  document.addEventListener("click", (e) => {
    const to = e.target.closest?.("a[href]")?.href;
    if (!to || new URL(to).hostname !== "starchart13.com") return;
    e.preventDefault();
    window.parent.postMessage({ lilith: "go", to: new URL(to).hash }, "*");
  });
}

setState("idle");
statusEl.textContent = beforeCall;
if (starter) {
  statusEl.textContent = beforeCall = `Tap “Call Lilith” to hear: ${starter.first}`;
  // browsers only allow sound after a tap; the tap on StarChart13 usually counts
  readyVoice();
  const until = Date.now() + 1500;
  const go = setInterval(() => {
    if (inCall || !starter) return clearInterval(go);
    if (voice.ctx?.state === "running") return clearInterval(go), openStarter();
    if (Date.now() > until) clearInterval(go); // no luck: they tap Call Lilith, and it starts there
  }, 100);
}
