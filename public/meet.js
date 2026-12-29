// The "Meet Lilith" button: she introduces herself, on screen and out loud. No keys, no paid services.

/** What she says, exactly. The web address in it becomes a link wherever it's shown. */
export const INTRO =
  "Hi, I'm Lilith. I'm here to walk you through your StarChart13 readings from starchart13.com, break down your placements, and help you explore your chart without any fluff. Unlike standard 12-sign astrology, this system uses the full 13-sign wheel and 13 houses—restoring the complete sky and the 13th slice so your chart reflects real astronomical alignment. Whenever you're ready, ask me a question to dive in.";

// ---------- HER RECORDED VOICE ----------
// She says it in her own voice, "Lilith 4", from public/lilith-intro.mp3. To change it, replace that file.
// If INTRO changes, record it again. To use the phone's voice instead: const RECORDING = "";
// If the recording can't play, the phone's voice reads it.
const RECORDING = "./lilith-intro.mp3";

/** The intro, with starchart13.com as a link you can tap. */
export function withLink(text) {
  const box = document.createDocumentFragment();
  text.split(/(\bstarchart13\.com\b)/).forEach((part) => {
    if (part !== "starchart13.com") return box.append(part);
    box.append(Object.assign(document.createElement("a"), { href: "https://starchart13.com", target: "_blank", rel: "noopener", textContent: part }));
  });
  return box;
}

/** The same words, written the way they're said. */
const spoken = (text) => text.replace(/\bstarchart13\.com\b/g, "StarChart 13 dot com").replace(/\bStarChart13\b/g, "StarChart 13").replace(/—/g, ", ");

// ---------- choosing the phone's voice ----------
const synth = window.speechSynthesis;
let voices = [];
const loadVoices = () => (voices = synth?.getVoices() || []);
loadVoices(); // often empty at first:
if (synth) synth.onvoiceschanged = loadVoices; // the list arrives a moment later

const FEMALE = /female|woman|samantha|ava\b|allison|susan|zoe|nicky|joelle|jenny|aria|michelle|zira|google us english|en-us-x-(?:sfg|tpc|tpf|iob|iog)/i;
const MALE = /\bmale|\bman\b|\balex\b|\bfred\b|\btom\b|aaron|evan|nathan|guy|david|mark\b|en-us-x-(?:iol|iom|tpd)/i;
/** A natural American woman's voice if there is one; otherwise any American voice; otherwise the phone chooses. */
function pickVoice() {
  if (!voices.length) loadVoices();
  const score = (v) => (FEMALE.test(v.name) ? 4 : 0) + (/natural|neural|enhanced|premium/i.test(v.name) ? 2 : 0) + (v.default ? 1 : 0) - (MALE.test(v.name) && !FEMALE.test(v.name) ? 4 : 0);
  return voices.filter((v) => /^en[-_]US/i.test(v.lang)).sort((a, b) => score(b) - score(a))[0];
}

/**
 * Sets up the button. onStart runs inside the tap, before she speaks. onEnd runs once, when she finishes or
 * is stopped. onFail gets a short message when there's no sound. Returns { stop, playing }.
 */
export function initMeet(button, { onStart, onEnd, onFail }) {
  let run = 0; // each playing has a number, so late events from an old one are ignored
  let playing = false;
  let audio = null;
  let watch = 0;

  const show = () => {
    button.textContent = playing ? "⏹ Stop Lilith" : "👋 Meet Lilith";
    button.classList.toggle("speaking", playing);
  };
  function stop() {
    synth?.cancel();
    audio?.pause();
    audio = null;
    clearInterval(watch);
    if (!playing) return;
    playing = false;
    run++;
    show();
    onEnd();
  }

  /** Reads it with the phone's own voice. Every sentence is handed over at once, inside the tap. */
  function speakWithPhone(mine) {
    if (!synth || !window.SpeechSynthesisUtterance) return fail(mine);
    const voice = pickVoice();
    // one sentence at a time: some phones cut off a long speech partway
    const lines = spoken(INTRO).match(/(?:[^.!?]|[.!?](?=\S))+[.!?]+/g);
    let left = lines.length;
    let started = false;
    let quiet = 0;
    speakWithPhone.lines = lines.map((line) => {
      const u = new SpeechSynthesisUtterance(line.trim());
      u.lang = voice?.lang || "en-US";
      if (voice) u.voice = voice;
      u.rate = 0.95;
      u.pitch = 1;
      u.onstart = () => (started = true);
      u.onend = () => mine === run && playing && --left <= 0 && stop();
      u.onerror = () => mine === run && playing && fail(mine);
      return u; // kept above: some browsers forget a sentence nobody is holding on to
    });
    synth.resume();
    speakWithPhone.lines.forEach((u) => synth.speak(u));
    // some phones never say when they've finished or that they couldn't start
    clearInterval(watch);
    watch = setInterval(() => {
      if (mine !== run) return clearInterval(watch);
      quiet = synth.speaking || synth.pending ? 0 : quiet + 1;
      if (quiet >= 6) started ? stop() : fail(mine);
    }, 500);
  }

  /** Plays public/lilith-intro.mp3. Used only when RECORDING is set, at the top of this file. */
  function playRecording(mine) {
    audio = new Audio(RECORDING);
    const sound = audio;
    let failed = false;
    const usePhone = () => {
      if (failed || mine !== run || !playing) return;
      failed = true;
      sound.pause();
      speakWithPhone(mine);
    };
    sound.onended = () => mine === run && stop();
    sound.onerror = usePhone;
    sound.play().catch(usePhone);
  }

  function fail(mine) {
    if (mine !== run || !playing) return;
    stop();
    onFail("Your phone's voice didn't start · you can read her hello here");
  }

  button.addEventListener("click", () => {
    if (playing) return stop();
    synth?.cancel(); // anything still being read aloud
    onStart(); // puts the message on screen and quiets everything else
    playing = true;
    const mine = ++run;
    show();
    RECORDING ? playRecording(mine) : speakWithPhone(mine);
  });
  window.addEventListener("pagehide", stop);
  show();
  return {
    stop,
    get playing() {
      return playing;
    },
    /** True while there's really sound, so her mouth moves only then. */
    get talking() {
      return playing && (audio && !audio.paused ? audio.currentTime > 0 : !!synth?.speaking);
    },
  };
}
