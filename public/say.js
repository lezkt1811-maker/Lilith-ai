// How Lilith says things out loud. The captions keep the normal spelling; only the text sent to
// her voice is changed. To fix another word, add it to SAY as [how it's written, how it sounds].
const SAY = [
  [/\bOphi?u?i?u?ch?us\b/gi, "offy yookus"], // OFF-ee-YOO-kus
  [/\bOphiuchi\b/gi, "offy yookeye"],
  [/\bRasalhague\b/gi, "rassel haig"],
  [/\bCaput\b/g, "kayput"],
  [/\blilitu\b/gi, "lih lee too"],
  [/\bhuluppu\b/gi, "hoo loo poo"],
  [/\bSansenoy\b/gi, "san seh noy"],
  [/\bSenoy\b/gi, "seh noy"],
  [/\bSemangelof\b/gi, "seh mahn geh loff"],
  [/\bStar ?Chart ?13\b/gi, "Star Chart thirteen"],
  [/(?<!\d ?)\bmm+\b/gi, "hmm"], // or it's spelled out: "em em"
  [/\bIAU\b/g, "I. A. U."],
];

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const ORDINALS = "zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth".split(" ");
const small = (n) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : ""));
const ordinal = (n) => (n <= 20 ? ORDINALS[n] : n % 10 ? `${TENS[Math.floor(n / 10)]} ${ORDINALS[n % 10]}` : TENS[n / 10].replace(/y$/, "ieth"));

/** 1989 -> "nineteen eighty nine", 1905 -> "nineteen oh five", 2005 -> "two thousand five" */
function year(y) {
  const a = Math.floor(y / 100);
  const b = y % 100;
  if (y >= 2000 && y < 2010) return "two thousand" + (b ? " " + ONES[b] : "");
  return `${small(a)} ${b === 0 ? "hundred" : b < 10 ? "oh " + ONES[b] : small(b)}`;
}

/** Help lines are read one number at a time: "nine eight eight". */
const digits = (n) => [...n].map((d) => ONES[d]).join(" ");
const PHONES = [
  [/\b1-866-662-1235\b/g, () => "one, eight sixty-six, six sixty-two, one two three five"], // so many sixes: read one by one, she says too many
  [/\b1-(\d{3})-(\d{3})-(\d{4})\b/g, (_, a, b, c) => `one, ${[a, b, c].map(digits).join(", ")}`],
  [/\b88788\b/g, () => "eight eight, seven eight eight"],
  [/(?<![\d$.,:-])\b(988|911)\b(?![\d%:-]|[.,]\d)/g, (_, n) => digits(n)],
  [/\bfindahelpline\.com\b/gi, () => "find a helpline dot com"],
];

/** Removes the stage directions she writes for her face, such as [fire] and [mad]. They're never said or shown. */
export const dropTags = (text) => text.replace(/\[[^\]\d\n]{0,12}\][ \t]*/g, "");

/** The words exactly as her voice should say them. */
export function sayable(text) {
  text = dropTags(text);
  for (const [from, to] of [...SAY, ...PHONES]) text = text.replace(from, to);
  return text
    .replace(/(?<![\d$.,:])\b(1[1-9]\d\d|20\d\d)\b(?![\d%]|[,.:]\d)/g, (_, y) => year(Number(y)))
    .replace(/\b(\d{1,2})(?:st|nd|rd|th)\b/gi, (_, n) => ordinal(Number(n)))
    .replace(/\b(\d{1,2})-(?=[a-z])/gi, (_, n) => small(Number(n)) + " ") // 13-sign, 13-house
    .replace(/(?<![\d$.,:/-])\b(\d{1,2})\b(?![\d%:/-]|[.,]\d)/g, (_, n) => small(Number(n)))
    .replace(/\b(?!NASA\b)[A-Z]{3,}\b/g, (w) => w.toLowerCase()); // SIGN is a word, not letters
}

// How long she waits, quietly, before she takes your pause as the end of your turn.
const DONE_MS = 1800;
const MID_THOUGHT_MS = 3500;
const TRAILING = /(?:[,;:–—-]|\b(?:and|but|or|so|because|cause|since|if|when|while|then|than|that|which|who|what|where|why|how|like|as|with|without|about|to|too much|from|of|for|in|on|at|by|into|over|after|before|until|the|a|an|my|your|his|her|their|our|its|this|these|those|some|every|i|i'm|he|he's|she|she's|we|we're|they|they're|you're|it's|there's|is|are|was|were|am|be|been|have|has|had|do|does|did|don't|didn't|can|can't|could|would|should|will|won't|just|really|very|maybe|also|not|even|um+|uh+|er+|hmm*|you know|i mean|kind of|sort of))\s*$/i;
/** You stopped on a word like "and" or "because": you're still thinking, so she waits longer. */
export const pauseFor = (heard) => (TRAILING.test(heard.trim().replace(/’/g, "'")) ? MID_THOUGHT_MS : DONE_MS);

/** Speech-to-text writes "Opus" and the like when people say Ophiuchus. */
export function fixHeard(text) {
  return text.replace(
    /(?<!magnum )\b(?:opus|opious|opius|ophius|oph?iu?ch?us|ophiucus|(?:oh?|off?|oaf|coff)[ -]?(?:f?ee|fi|fy|y)[ -]?(?:you|yu|yoo|u)[ -]?(?:cus|kus|cuss|kiss|chus|kos))\b/gi,
    "Ophiuchus",
  );
}
