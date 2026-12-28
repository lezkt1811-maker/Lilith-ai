// Turns words into speech sounds, so her lips can follow what she says (see lips.js).
// voice/words.txt lists about 9,400 common words; the rest are sounded out by the rules below.
let words = null;
let loading = null;
/** Gets the word list. Her mouth follows the tone of her voice until it's here. */
export const loadSounds = () =>
  (loading ||= fetch(new URL("./voice/words.txt", import.meta.url))
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`words ${r.status}`))))
    .then((t) => {
      words = new Map(t.split("\n").map((l) => l.split(" ")));
    })
    .catch(() => (loading = null)));

// letters -> sounds, first match wins
const RULES = [
  [/^kn/, "n"], [/^wr/, "ɹ"], [/^ps/, "s"], [/^wh/, "w"], [/^x/, "z"],
  [/^tion/, "ʃən"], [/^sion/, "ʒən"], [/^cious|^tious/, "ʃəs"], [/^ture/, "ʧɚ"], [/^ough/, "ɔː"], [/^augh/, "ɔː"], [/^eigh/, "eɪ"], [/^igh/, "aɪ"],
  [/^tch/, "ʧ"], [/^sch/, "sk"], [/^ch/, "ʧ"], [/^sh/, "ʃ"], [/^th/, "θ"], [/^ph/, "f"], [/^gh/, ""], [/^ng/, "ŋ"], [/^ck/, "k"], [/^qu/, "kw"], [/^dge/, "ʤ"],
  [/^ee|^ea|^ie/, "iː"], [/^oo|^ou(?=p)/, "uː"], [/^ai|^ay|^ei|^ey/, "eɪ"], [/^oa|^ow$/, "oʊ"], [/^ou|^ow/, "aʊ"], [/^oi|^oy/, "ɔɪ"], [/^au|^aw/, "ɔː"], [/^ue|^ew|^eu/, "uː"],
  [/^ar/, "ɑːɹ"], [/^or/, "ɔːɹ"], [/^(?:er|ir|ur)/, "ɚ"],
  [/^a(?=[^aeiou]e$)/, "eɪ"], [/^e(?=[^aeiou]e$)/, "iː"], [/^i(?=[^aeiou]e$)/, "aɪ"], [/^o(?=[^aeiou]e$)/, "oʊ"], [/^u(?=[^aeiou]e$)/, "uː"], [/^e$/, ""],
  [/^([bcdfgklmnprstz])\1/, null], // a doubled letter is said once
  [/^c(?=[eiy])/, "s"], [/^g(?=[eiy])/, "ʤ"], [/^y$/, "i"], [/^a$/, "ə"], [/^o$/, "oʊ"], [/^i$/, "i"], [/^u$/, "uː"],
];
const LETTER = { a: "æ", b: "b", c: "k", d: "d", e: "ɛ", f: "f", g: "ɡ", h: "h", i: "ɪ", j: "ʤ", k: "k", l: "l", m: "m", n: "n", o: "ɑː", p: "p", q: "k", r: "ɹ", s: "s", t: "t", u: "ʌ", v: "v", w: "w", x: "ks", y: "ɪ", z: "z" };
function soundOut(w) {
  let out = "";
  let i = 0;
  const start = 5; // the first rules are only for the start of a word
  while (i < w.length) {
    const rest = w.slice(i);
    let hit = null;
    for (let k = i ? start : 0; k < RULES.length && !hit; k++) {
      const m = rest.match(RULES[k][0]);
      if (m) hit = [m[0].length, RULES[k][1] ?? LETTER[m[1]] ?? ""];
    }
    out += hit ? hit[1] : LETTER[rest[0]] || "";
    i += hit ? hit[0] : 1;
  }
  return out.replace(/[aɑæeɛiɪoɔuʌəɚ]/, "ˈ$&");
}
const HARD = /[ptkfθ]$/;
const HISS = /[szʃʒʧʤ]$/;
/** One word: from the list, from the list without its ending, or sounded out. */
function say(w) {
  const known = words.get(w);
  if (known) return known;
  const base = (cut, ...adds) => adds.map((a) => words.get(w.slice(0, -cut) + a)).find(Boolean);
  let m;
  if (/(?:'s|s)$/.test(w) && (m = base(w.endsWith("'s") ? 2 : 1, "") || (w.endsWith("es") && base(2, "")))) return m + (HISS.test(m) ? "ɪz" : HARD.test(m) ? "s" : "z");
  if (w.endsWith("ed") && (m = base(2, "", "e"))) return m + (/[td]$/.test(m) ? "ɪd" : HARD.test(m) || HISS.test(m) ? "t" : "d");
  if (w.endsWith("ing") && (m = base(3, "", "e"))) return m + "ɪŋ";
  if (w.endsWith("ly") && (m = base(2, ""))) return m + "li";
  if (w.endsWith("er") && (m = base(2, "", "e"))) return m + "ɚ";
  for (let i = w.length - 3; i > 2; i--) if (words.has(w.slice(0, i)) && words.has(w.slice(i))) return words.get(w.slice(0, i)) + words.get(w.slice(i)); // two words in one
  return soundOut(w);
}
const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const count = (n) => (n < 20 ? ONES[n] : n < 100 ? TENS[(n / 10 | 0) - 2] + (n % 10 ? " " + ONES[n % 10] : "") : n < 1000 ? ONES[n / 100 | 0] + " hundred" + (n % 100 ? " " + count(n % 100) : "") : n < 1e6 ? count(n / 1000 | 0) + " thousand" + (n % 1000 ? " " + count(n % 1000) : "") : "million");
/** "Hi, you." -> "hˈaɪ, juː." Empty until the word list is here. */
export function soundsOf(text) {
  if (!words) return "";
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[‘’´`]/g, "'")
    .replace(/\$\s?(\d[\d,]*)/g, "$1 dollars")
    .replace(/%/g, " percent")
    .replace(/&/g, " and ")
    .replace(/\d[\d,]*/g, (n) => count(Number(n.replace(/,/g, ""))))
    .toLowerCase()
    .replace(/[a-z]+(?:'[a-z]+)*/g, say)
    .replace(/["()*_]/g, "")
    .trim();
}
