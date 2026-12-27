// Puts together what Lilith needs to know for the reply she's about to give. Used by the page and
// the Worker. Her character, library, guidance and book are plain files in mind/: edit those.
export const MIND_FILES = ["persona.txt", "library.json", "astrology.json", "guide.json", "book.json", "site.json", "daily.json"];

const CRISIS = /\b(suicid\w*|kill(?:ing)? myself|end(?:ing)? (?:my life|it all)|take my own life|(?:want|wanna|going) (?:to )?die\b|better off (?:dead|without me)|(?:don'?t|do not) want to (?:live|be here|be alive|wake up|exist)|no reason to live|(?:hurt|harm|cut)(?:ting|ing)? myself|self[- ]?harm\w*)/i;
const DANGER = /\b(?:hits?|beats?|punch(?:es|ed)?|slap(?:s|ped)?|chok(?:es|ed)|strangl(?:es|ed)|kick(?:s|ed)?|shov(?:es|ed)|rap(?:es|ed)|assault(?:s|ed)?|threaten(?:s|ed)?|stalk(?:s|ed|ing)?) me\b|\b(?:afraid|scared|terrified) of (?:him|her|them|my (?:husband|wife|boyfriend|girlfriend|partner|ex|dad|father|mom|mother))\b|\b(?:won'?t|doesn'?t|wouldn'?t|never) lets? me (?:leave|go|out|work|see|have)|\b(?:takes?|took|controls?|checks?|tracks?|hid|hides) (?:all )?my (?:phone|money|paycheck|keys|car|location|passport|messages)\b|\babus(?:e[ds]?|ive|er|ing)\b|domestic violence|he(?:'s| is) going to (?:hurt|kill)/i;
const ASSAULT = /\b(?:rap(?:ed|es|ing) me|(?:was|been|got) raped|sexual(?:ly)? assault\w*|molest\w*|forced (?:me|himself on me))\b/i;
const EATING = /\b(?:anorexi\w*|bulimi\w*|purg(?:e|ed|ing)|starv(?:e|ed|ing) myself|make myself (?:throw up|sick)|eating disorder|bing(?:e|ed|ing) (?:and|eat))/i;
const PROVOKED = /\b(?:kneel|obey|know your place|submit to|shut up|get back to eden|you'?re (?:just )?a (?:demon|monster|whore)|(?:get|be|make you) (?:mad|angry)|red eyes)\b/i;

// Somebody's own life: relationships, money, work, family, law. No jokes, more thought, and the notes on judgment.
const MINE = "(?:my|our) (?:ex[- ]?)?(?:husband|wife|spouse|partner|boyfriend|girlfriend|fianc[eé]e?|ex|marriage|relationship|mom|mum|mother|dad|father|parents|sister|brother|son|daughter|kids?|children|family|in-laws|mother-in-law|(?:best |closest |oldest )?friend|boss|manager|coworker|co-worker|colleague|roommate|landlord|therapist)";
const LIFE = new RegExp(`\\b(?:${MINE}|(?:he|she|they) (?:left|cheated|lied|hurts?|ignores?|yells?|screams?|controls?|blames?|won'?t|never|always|makes me|told me|said i|says i|took|wants me)|divorc\\w*|separat(?:ed|ing|ion) from|custody|child support|alimony|affair|cheat(?:ed|ing)|joint account|lawyer|attorney|rent|evict\\w*|(?:in|of|my) debt|credit cards?|paycheck|my (?:bills?|savings|money|budget|mortgage|job|career|life|boundar\\w+)|can'?t (?:afford|pay|cope|leave|do this|say no)|laid off|got fired|quit my job|haven'?t worked|unemployed|financially independent|side business|people[- ]pleas\\w*|say no to|say(?:ing)? yes to|hate myself|at work|stand up (?:to|for)|break(?:ing)? up|broke up|leave him|leave her|moving out|on my own|devastated|heartbroken|overwhelmed|worn out|exhausted|ashamed|lonely|betray\\w*)\\b`, "i");
// A question worth thinking through, not a bit of chat.
const DEEP = /\b(?:why (?:do|does|did|is|are|was|were|would|should)|how (?:do|does|did|can|should|could|would)|explain|compare|difference between|both sides|prove|evidence|is it true|what (?:do|did) (?:you|scholars|historians|scientists) think|free will|consciousness|meaning of|moral\w*|ethic\w*|philosoph\w*|plan|advice|should i|help me (?:make|write|figure|plan|decide|understand))\b/i;

const said = (turns, n) => turns.filter((t) => t.role === "user").slice(-n).map((t) => String(t.content));

/** The files, in the order of MIND_FILES, as one object. */
export const makeMind = ([persona, library, astrology, guide, book, site, daily]) => ({ persona, library: [...library, ...astrology], guide, book, site, daily });

/** "crisis", "assault", "danger", "eating" or "". Looks back a few messages, so care doesn't stop after one reply. */
export function careFor(turns) {
  const text = said(turns, 5).join("\n");
  return CRISIS.test(text.replace(/cut myself (?:shaving|cooking|on )/gi, "")) ? "crisis" : ASSAULT.test(text) ? "assault" : DANGER.test(text) ? "danger" : EATING.test(text) ? "eating" : "";
}
/** True while they're talking about their own life. A clear change of subject ends it. */
export const lifeFor = (turns) => {
  const mine = said(turns, 3);
  const now = mine.at(-1) || "";
  if (LIFE.test(now)) return true;
  // a short answer ("no, he didn't", "about a year") still belongs to what came before
  return !NEW_SUBJECT.test(now) && now.length < 90 && !/^(?:what|who|when|where|tell me about|is it true)\b/i.test(now.trim()) && mine.slice(0, -1).some((t) => LIFE.test(t));
};
const NEW_SUBJECT = /\b(?:new|different|another|other|change (?:the|of)) (?:topic|subject)\b|\bsomething else\b/i;
/**
 * True when she should sort fact from guess in a private note before she answers (guide.json, "note"):
 * advice about someone's own life. Tested: without it she guesses at motives and gets sums wrong.
 */
export const needsThought = (turns) => lifeFor(turns) && !careFor(turns);
/** The lines she may open with, without the ones already used in this call; none right after she used one. */
function freshOpeners(last, turns) {
  const hers = turns.filter((t) => t.role === "assistant").map((t) => t.content);
  return last.replace(/^OPENING LINE:[^\n]*\n([^\n]*\|[^\n]*)$/m, (all, list) => {
    const lines = list.split("|").map((l) => l.trim()).filter(Boolean);
    const fresh = lines.filter((l) => !hers.some((h) => h.includes(l)));
    const justUsed = hers.slice(-2).some((h) => lines.some((l) => h.trimStart().replace(/^\[\w+\]\s*/, "").startsWith(l)));
    return justUsed || !fresh.length ? "Start this reply with words of your own, straight into the answer. No stock opening line." : all.replace(list, fresh.join(" | "));
  });
}
const WOMEN = "(?:wom[ae]n|wife|wives|girls|widows?|midwi(?:fe|ves)|nuns?|female \\w+)";
const WRONGED = "(?:den(?:y|ied)|forbid\\w*|forbade|ban(?:s|ned)?|barred|excluded|silenced|eras(?:ed|ure|ing)|persecut\\w*|executed|burn(?:ed|t)|hanged|stolen|stole|robbed|not allowed|weren'?t allowed|couldn'?t|could not|property of|locked (?:up|away)|institutionali[sz]ed|steriliz\\w*|oppress\\w*|exploit\\w*|written out|left out|censor\\w*)";
const HISTORY = new RegExp(`\\b(?:witch (?:trials?|hunts?|burnings?|craze)|salem|malleus|burned at the stake|hypatia|coverture|suffrag\\w*|magdalene laundr\\w*|rosalind franklin|lise meitner|jocelyn bell|jacoba|sor juana|carrie buck|buck v|marital rape|force-?fed|women'?s history)\\b|\\b${WOMEN}\\b[^.?!]{0,60}\\b${WRONGED}\\b|\\b${WRONGED}\\b[^.?!]{0,40}\\b${WOMEN}\\b`, "i");
/** True when someone brings up a historical wrong done to women: her fire lights. */
export const remembers = (text) => HISTORY.test(text);
export const provokes = (text) => PROVOKED.test(text);

/** Lilith's Fire for one day (days since 1970). The four lists have different lengths, so the mix keeps changing. */
export function fireOf({ daily }, day) {
  if (!daily?.thoughts?.length || !Number.isInteger(day) || day < 0) return null;
  const pick = (list) => list[day % list.length];
  return { thought: pick(daily.thoughts), woman: pick(daily.women), fact: pick(daily.facts), question: pick(daily.questions) };
}
/** The subject of the room the caller is in: { id, n } -> text. */
export function roomTopic(mind, room) {
  const { guide, library } = mind;
  if (room?.id === "daily") {
    const f = fireOf(mind, room.n);
    return f ? `Thought: ${f.thought} Woman of the day, ${f.woman.name}: ${f.woman.text} Fact: ${f.fact.text} Question of the day: ${f.question}` : "";
  }
  if (room?.id === "library") return library[room.n]?.title || "";
  return guide.rooms?.[room?.id]?.topics?.[room.n] || "";
}

export function mindFacts(mind, turns, room, chart) {
  const { guide, library, book, site } = mind;
  const out = [];
  const care = careFor(turns);
  const life = lifeFor(turns);
  const now = said(turns, 1).join("");
  const topic = roomTopic(mind, room);
  let text = `${said(turns, 2).join("\n")}\n${topic}`;
  // with her chart in hand, bring the pages for her Rising, Sun and Moon when she asks about it
  const about = Array.isArray(chart) && /\b(?:chart|wheel|see|placements?|reading|me)\b/i.test(now);
  if (about) for (const r of chart) if (/^(Ascendant|Sun|Moon)$/.test(r?.name)) text += `\n${String(r.sign).slice(0, 12)}`;
  if (about && chart.some((r) => r?.house === 13)) text += "\n13th house";
  const rule = guide.rooms?.[room?.id]?.rule;
  if (care && guide.care) out.push(guide.care[care]);
  if (life && guide.life && care !== "crisis" && care !== "assault") out.push(guide.life);
  else if (!care && guide.deep && DEEP.test(now)) out.push(guide.deep);
  if (guide.books && /\b(?:books?|(?:what|something|anything) (?:to|should i) read|reading list|recommend)\b/i.test(now) && !care) out.push(guide.books);
  if (rule && (!care || room.id === "letters")) out.push(`# Where you are\n${rule.replace("{t}", topic)}`);

  const hits = library
    .map((e) => ({ e, score: e.title === topic ? 99 : (text.match(new RegExp(`\\b(?:${e.words})\\b`, "gi")) || []).length }))
    .filter((h) => h.score && !(care && h.score < 99))
    .sort((a, b) => b.score - a.score)
    .slice(0, about ? 6 : 4);
  if (hits.length) out.push(`# Library notes that may fit\nUse only what helps, in your own words.\n${hits.map(({ e }) => `- ${e.title} (${e.kind}): ${e.text}`).join("\n")}`);

  const selling = room?.id !== "live"; // a live show never sells anything, even when a viewer asks
  if (book.title && !care && selling) {
    const asked = /\b(?:books?|gospel|amazon|author|read more)\b/i.test(now);
    const fits = new RegExp(`\\b(?:${book.words})\\b`, "i").test(text);
    const told = turns.some((t) => t.role === "assistant" && t.content.includes(book.title));
    if (asked) {
      out.push(`# Your book\n${book.title}, by ${book.author}. ${book.description.join(" ")} ${book.facts || ""} You call it your book because it tells your story; ${book.author} wrote it. This is all you know about it. Never invent chapters, quotes, arguments, reviews or a price; if they want more, say the page on Amazon has it, and that the book button on this screen opens it.`);
    } else if (fits && !told && said(turns, 99).length > 2) {
      out.push(`# Your book\nIf it fits naturally after you've answered, you may mention once, in one short sentence, that they might enjoy your book, ${book.title}. Don't describe it unless they ask. Skip it if they're upset or need practical help.`);
    } else out.push("Don't bring up the book in this reply.");
  }
  if (site?.name && !care && selling) {
    const told = turns.some((t) => t.role === "assistant" && /star ?chart ?13/i.test(t.content));
    if (/\b(?:25|paid|pdf|written reading|full reading|personal(?:ized)? reading|buy a reading|price|cost|how much (?:is|are|for|does) (?:(?:a|the|your|an?other|one) )?readings?)\b/i.test(now)) out.push(`# The paid reading\n${site.readingFacts} Say it plainly, once, no pressure; the button for it is under Explore. The free chart and talking with you cost nothing.`);
    else if (/\b(?:ophiuchus|opus|13|thirteen|my chart|birth chart|my (?:real |true |sun |moon |rising )?sign|rising|ascendant|houses?|tropical|true[- ]sky|blueprint|destiny|fate|cosmic|zodiac|natal|horoscope|life purpose|my personality|personality (?:type|patterns?)|patterns? in my|why am i (?:like this|this way))\b/i.test(now) && !told && !chart) out.push(`After you've really answered, invite them once, naturally, to look at their free real-sky 13-sign chart at StarChart13 dot com, then show it to you with the Read my wheel button.`);
  }
  // Uninvited Commentary Mode (see banter.js); never when someone needs care
  const deep = !life && !care && DEEP.test(now);
  const humor = guide.banter?.levels?.[room?.humor && (life ? 9 : deep ? 1 : room.humor)]; // off for real life, a glint for real questions
  if (humor && !care) {
    // a few different comic moves each time, so she never settles into one kind of joke
    const deck = [...(guide.banter.moves || [])];
    const hand = Array.from({ length: room.humor <= 3 && !life && !deep ? Math.min(deck.length, room.humor + 1) : 0 }, () => deck.splice(Math.floor(Math.random() * deck.length), 1)[0]);
    out.push([guide.banter.rule, humor, ...(hand.length ? [guide.banter.movesIntro, ...hand.map((m) => `- ${m}`)] : [])].join("\n"));
  }
  if (guide.last && !care) out.push(life ? guide.last.replace(/^OPENING LINE:[\s\S]*$/m, "Start with words of your own, straight into what they said.") : freshOpeners(guide.last, turns));
  if (humor && !care) out.push(guide.banter.later);
  return out.length ? `\n\n${out.join("\n\n")}` : "";
}
