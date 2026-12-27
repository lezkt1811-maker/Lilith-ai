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

/** Removes the stage directions she writes for her face, such as [fire] and [mad]. They're never said or shown. */
export const dropTags = (text) => text.replace(/\[[^\]\d\n]{0,12}\][ \t]*/g, "");

/** The words exactly as her voice should say them. */
export function sayable(text) {
  text = dropTags(text);
  for (const [from, to] of SAY) text = text.replace(from, to);
  return text
    .replace(/(?<![\d$.,:])\b(1[1-9]\d\d|20\d\d)\b(?![\d%]|[,.:]\d)/g, (_, y) => year(Number(y)))
    .replace(/\b(\d{1,2})(?:st|nd|rd|th)\b/gi, (_, n) => ordinal(Number(n)))
    .replace(/\b(\d{1,2})-(?=[a-z])/gi, (_, n) => small(Number(n)) + " ") // 13-sign, 13-house
    .replace(/(?<![\d$.,:/-])\b(\d{1,2})\b(?![\d%:/-]|[.,]\d)/g, (_, n) => small(Number(n)))
    .replace(/\b(?!NASA\b)[A-Z]{3,}\b/g, (w) => w.toLowerCase()); // SIGN is a word, not letters
}

/** Speech-to-text writes "Opus" and the like when people say Ophiuchus. */
export function fixHeard(text) {
  return text.replace(
    /(?<!magnum )\b(?:opus|opious|opius|ophius|oph?iu?ch?us|ophiucus|(?:oh?|off?|oaf|coff)[ -]?(?:f?ee|fi|fy|y)[ -]?(?:you|yu|yoo|u)[ -]?(?:cus|kus|cuss|kiss|chus|kos))\b/gi,
    "Ophiuchus",
  );
}
