// Puts together what Lilith needs to know for the reply she's about to give. Used by the page and
// the Worker. Her character, library, guidance and book are plain files in mind/: edit those.
export const MIND_FILES = ["persona.txt", "library.json", "astrology.json", "guide.json", "book.json", "site.json", "daily.json"];

const CRISIS = new RegExp([
  String.raw`\b(?:suicid\w*|unaliv\w*|kms|kill(?:ing)? myself|end(?:ing)? (?:my (?:own )?life|it all|things? for good)|tak(?:e|ing) my (?:own )?life|(?:want|wanna|going|ready|wish i could|rather) (?:to )?(?:just )?(?:die|be dead)\b|wish i (?:was|were) (?:dead|never born|gone)|better off (?:dead|without me|if i (?:was|were) (?:dead|gone))|(?:don'?t|do not|dont) (?:really |even )?(?:want to|wanna) (?:live|be here(?: any ?more)?|be alive|wake up|exist|go on(?= *(?:$|[.,!?;]|any ?more|like|with (?:it|this|life)|living))|keep going|do this any ?more)|(?:can'?t|cannot|cant) (?:go on(?= *(?:$|[.,!?;]|any ?more|like|with (?:it|this|life)|living))|keep living|live like this|do this any ?more)|(?:no|any) (?:reason|point) (?:to|in) (?:live|living|go(?:ing)? on|being alive)|tired of (?:living|being alive)|(?:hurt|harm|cut)(?:ting|ing)? myself|self[- ]?harm\w*|overdos\w*|took (?:a (?:lot|bunch|handful) of|all (?:of )?(?:my|the)|too many) (?:pills|meds|medication)|say(?:ing)? goodbye to everyone|(?:wrote|writing) (?:a|my) goodbye (?:note|letter)|not (?:be )?(?:here|alive) (?:tomorrow|much longer)|jump off (?:a|the) (?:bridge|roof|building))`,
].join(""), "i");
const DANGER = new RegExp([
  String.raw`\b(?:hits?|hitting|beats?|beating|punch(?:es|ed|ing)?|slap(?:s|ped|ping)?|chok(?:es|ed|ing)|strangl(?:es|ed|ing)|kick(?:s|ed|ing)?|shov(?:es|ed|ing)|push(?:es|ed) me (?:down|into|against)|attack(?:s|ed|ing)?|threaten(?:s|ed|ing)?(?: to (?:kill|hurt))?|stalk(?:s|ed|ing)?|grabb?(?:s|ed)? me by|follow(?:ed|ing)) me\b(?! (?:on|back|for|at (?:chess|cards|games?|pool|poker))\b)`,
  String.raw`\b(?:afraid|scared|terrified) of (?:him|her|them|my (?:husband|wife|boyfriend|girlfriend|partner|ex|dad|father|mom|mother))\b`,
  String.raw`\b(?:won'?t|doesn'?t|wouldn'?t|never) lets? me (?:leave|go|out|work|see|have)`,
  String.raw`\b(?:takes?|took|controls?|checks?|tracks?|hid|hides) (?:all )?my (?:phone|money|paycheck|keys|car|location|passport|messages)\b`,
  String.raw`\babus(?:e[ds]?|ive|er|ing)\b|domestic violence`,
  String.raw`\b(?:he|she|they|someone|somebody|a man)(?:'s| is|'re| are)? (?:going to|gonna|trying to|will|tried to|wants to|said (?:he|she|they)(?:'d| would|'ll| will)) (?:(?:hurt|kill|shoot|stab|beat|rape|attack|strangle|choke) (?:me\b(?! at| in (?:a|the)| to )|us\b|my (?:kids?|children|son|daughter|baby|mom|mother|sister|brother)\b(?! feel))|break in\b)`,
  String.raw`\b(?:he|she|they|someone|somebody|a man)(?:'s| is|'re| are)? (?:hurting|beating|hitting|breaking in(?:to my)?|outside my (?:door|house|window))\b|\b(?:he|she|they|someone|somebody)(?:'s| has| have|'ve)(?: got)? a (?:gun|knife|weapon)\b`,
  String.raw`\b(?:i'?m|i am) (?:not safe(?! from your)|unsafe|in danger(?! of (?:los|miss|gett))|locked in|hiding from)\b|\bi (?:don'?t|do not) feel safe\b|\bmy life is in danger\b|\b(?:send|call|get) (?:me )?(?:the police|911|help) (?:now|please|for me)\b`,
].join("|"), "i");
const ASSAULT = /\b(?:rap(?:ed|es|ing) me|(?:was|been|got) raped|sexual(?:ly)? assault\w*|molest\w*|forced (?:me|himself on me))\b/i;
const EATING = /\b(?:anorexi\w*|bulimi\w*|purg(?:e|ed|ing)|starv(?:e|ed|ing) myself|mak(?:e|ing) myself (?:throw up|sick|vomit)|eating disorder|bing(?:e|ed|ing) (?:and|eat))/i;
const PROVOKED = /\b(?:kneel|obey|know your place|submit to|shut up|get back to eden|you'?re (?:just )?a (?:demon|monster|whore)|(?:get|be|make you) (?:mad|angry)|red eyes)\b/i;

// Somebody's own life: relationships, money, work, family, law. No jokes, more thought, and the notes on judgment.
const MINE = "(?:my|our) (?:ex[- ]?)?(?:husband|wife|spouse|partner|boyfriend|girlfriend|fianc[eé]e?|ex|marriage|relationship|mom|mum|mother|dad|father|parents|sister|brother|son|daughter|kids?|children|family|in-laws|mother-in-law|(?:best |closest |oldest )?friend|boss|manager|coworker|co-worker|colleague|roommate|landlord|therapist)";
const LIFE = new RegExp(`\\b(?:${MINE}|(?:he|she|they) (?:left|cheated|lied|hurts?|ignores?|yells?|screams?|controls?|blames?|won'?t|never|always|makes me|told me|said i|says i|took|wants me)|divorc\\w*|separat(?:ed|ing|ion) from|custody|child support|alimony|affair|cheat(?:ed|ing)|joint account|lawyer|attorney|rent|evict\\w*|(?:in|of|my) debt|credit cards?|paycheck|my (?:bills?|savings|money|budget|mortgage|job|career|life|boundar\\w+)|can'?t (?:afford|pay|cope|leave|do this|say no)|laid off|got fired|quit my job|haven'?t worked|unemployed|financially independent|side business|people[- ]pleas\\w*|say no to|say(?:ing)? yes to|hate myself|at work|stand up (?:to|for)|break(?:ing)? up|broke up|leave him|leave her|moving out|on my own|devastated|heartbroken|overwhelmed|worn out|exhausted|ashamed|lonely|betray\\w*)\\b`, "i");
// A question worth thinking through, not a bit of chat.
const DEEP = /\b(?:why (?:do|does|did|is|are|was|were|would|should)|how (?:do|does|did|can|should|could|would)|explain|compare|difference between|both sides|prove|evidence|is it true|what (?:do|did) (?:you|scholars|historians|scientists) think|free will|consciousness|meaning of|moral\w*|ethic\w*|philosoph\w*|plan|advice|should i|help me (?:make|write|figure|plan|decide|understand))\b/i;

const said = (turns, n) => turns.filter((t) => t.role === "user").slice(-n).map((t) => String(t.content));

/** The files, in the order of MIND_FILES, as one object. */
export const makeMind = ([persona, library, astrology, guide, book, site, daily]) => ({ persona, library: [...library, ...astrology], guide, book, site, daily });

const NOT_CRISIS = /cut myself (?:shaving|cooking|on |a )|hurt myself (?:at|playing|lifting|running|working out)|suicide (?:squad|doors?|king|hotline ad)|(?:die|dead) (?:laughing|of laughter|of embarrassment)/gi;
/** "crisis", "assault", "danger", "eating" or "". Looks back a few messages, so care doesn't stop after one reply. */
export function careFor(turns) {
  const text = said(turns, 5).join("\n").replace(/[’‘]/g, "'").replace(/\bhit(?:s|ting)? me up\b(?! (?:against|side|the head))/gi, "messaged me");
  return CRISIS.test(text.replace(NOT_CRISIS, "")) ? "crisis" : ASSAULT.test(text) ? "assault" : DANGER.test(text) ? "danger" : EATING.test(text) ? "eating" : "";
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
  if (life && guide.life && !care) out.push(guide.life);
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
    else if (/\b(?:ophiuchus|opus|13|thirteen|my chart|birth chart|my (?:real |true |sun |moon |rising )?sign|rising|ascendant|houses?|tropical|true[- ]sky|blueprint|destiny|fate|cosmic|zodiac|natal|horoscope|life purpose|my personality|personality (?:type|patterns?)|patterns? in my|why am i (?:like this|this way))\b/i.test(now) && !told && !chart) out.push(`After you've really answered, invite them once, naturally, to look at their free real-sky 13-sign chart at StarChart13 dot com, then show it to you with the My wheel or sky now button.`);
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
