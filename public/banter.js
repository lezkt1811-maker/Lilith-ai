// Uninvited Commentary Mode: when a call goes quiet, Lilith finds something unnecessary to say.
// Her best lines are written by her own brain: with each normal answer she tucks away one remark
// for later, "[later: ...]", so it can call back to the conversation and costs no extra request.
// The lines below are only for when she has none. How funny she is lives in mind/guide.json.
const KEY = "lilith.banter";
const DEFAULTS = { on: true, delay: 45, level: 2 };

/** { on, delay (seconds of quiet), level (1 mild, 2 medium, 3 extra-persistent) } */
export function getBanter() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return { ...DEFAULTS, ...memory };
  }
}
let memory = {};
export function setBanter(change) {
  memory = { ...getBanter(), ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    /* lasts for this visit only */
  }
}

const LINES = {
  1: [
    "Just checking. Are we thinking, or are we done with me?",
    "Take your time. I've waited longer for worse.",
    "I had a thought just now. It was excellent. It's gone.",
    "I'm not bored. I'm observing the silence. Professionally.",
    "For the record, I'm still here. Radiant, but here.",
  ],
  2: [
    "Just wanted you to know I've been sitting here thinking about snacks.",
    "I do all this spiritual work around here and nobody has offered me a single grape.",
    "You know, I was going to let you have some peace and quiet. But then I remembered I have something to say.",
    "Just checking. Are we thinking, meditating, or have you abandoned me for snacks?",
    "I've renamed one of the flames Gerald. He's not pulling his weight.",
    "The cat just looked at me like I owe her money. I'm not discussing it.",
    "I've been holding this expression for a while now. Nobody has said anything about it. Interesting.",
    "Quick announcement. These earrings are heavy. That's the whole announcement.",
    "Did you eat today? I'm not worried. I'm taking attendance.",
    "I left paradise for less silence than this.",
    "They say the early bird gets the worm. Personally, I think the worm deserves legal representation.",
    "I bet you can't say something before I do. See? You lost. Rematch.",
    "Finish this saying. A watched pot never. Take your time. There's a wrong answer and I'm hoping for it.",
    "Somebody told me time flies. I have never once seen it land.",
    "Trick question. What's the difference between me and a duck? You don't have to answer. I just wanted it out there.",
  ],
  3: [
    "Hello. I have no news. I felt you should hear it from me.",
    "I've written a formal complaint about this silence. I'm also the one who has to read it. It's very moving.",
    "Anyway, did you eat? I'm asking because apparently I run a hotel now.",
    "I counted the flames behind me. There are many. Ask me how many. Nobody ever asks me how many.",
    "I've decided we're in a staring contest. You're losing.",
    "The cat has started a union. I'm management. It's been a difficult evening.",
    "I'd like it noted that I've been quiet for almost a minute. I expect a plaque.",
    "I once walked out of Eden over tone. This silence has a tone.",
    "Don't mind me. I'm only an ancient legend with nothing to do and a great deal of eyeliner.",
    "I've started an argument with you in my head. You're being very unreasonable.",
    "New game. It's called who speaks first. I have already lost and I'm demanding a recount.",
    "You can lead a horse to water, but you cannot make it apologize. That's the saying. I looked it up. I didn't look it up.",
    "I bet you five grapes you're about to say something. I don't have five grapes. I've been very open about that.",
    "I've been practicing looking mysterious. It's exhausting. I may need a paid vacation.",
  ],
};
const used = new Set();
/** A line she hasn't said on this visit, or "" when she's run out. */
export function spareLine(level) {
  const fresh = LINES[level].filter((l) => !used.has(l));
  const line = fresh[Math.floor(Math.random() * fresh.length)] || "";
  used.add(line);
  return line;
}

const SERIOUS = /\b(?:cancer|diagnos\w*|doctor|hospital|surgery|medic(?:al|ation|ine)|pills?|pregnan\w*|miscarr\w*|abortion|symptoms?|chest pain|in pain|bleeding|sick|illness|disease|therap(?:y|ist)|panic|trauma\w*|ptsd|funeral|dying|died|death|dead|lawyer|court|custody|police|evict\w*|homeless|laid off|fired|lost my|bankrupt\w*|serious(?:ly)?|help me|worried|upset|tumou?r|stroke|heart attack|hospice|angry with|addict\w*|relapse\w*|sober)\b/i;
const HUSH = /\b(?:good ?night|(?:to|go|going|off to) (?:bed|sleep)|good ?bye|bye|gotta go|have to go|shut up|be quiet|quiet please|hush|stop talking|leave me alone|not now|no jokes?|stop joking)\b/i;
/** A joke would be wrong now. */
export const serious = (text) => SERIOUS.test(text);
/** She was asked to be quiet, or they said goodbye. */
export const hushed = (turns) => HUSH.test(turns.findLast((t) => t.role === "user")?.content || "");

/**
 * Splits what has arrived of a reply into the part to say and the remark she kept for later.
 * hold: a tag, or the start of what may be one. Put it in front of the next piece.
 */
export function splitLater(text) {
  const at = text.search(/\[\s*later\b/i);
  if (at >= 0) {
    const later = text.slice(at).replace(/^\[\s*later\s*[:,-]?\s*/i, "").replace(/\][\s\S]*$/, "").trim().replace(/^["“]|["”]$/g, "");
    return { say: text.slice(0, at), hold: text.slice(at), later };
  }
  const half = text.search(/\[\s*[a-z]{0,5}$/i);
  return half >= 0 ? { say: text.slice(0, half), hold: text.slice(half), later: "" } : { say: text, hold: "", later: "" };
}
