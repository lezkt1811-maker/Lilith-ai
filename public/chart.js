// A caller's StarChart13 chart, or the sky right now, read from her screenshots. Used by the page and the Worker.
// Signs, houses and aspects are worked out here by code, so Lilith never has to guess them.
// [sign, where it begins on the Sun's path, in degrees] (official constellation boundaries)
const STARTS = [["Aries", 29.32], ["Taurus", 53.32], ["Gemini", 91.32], ["Cancer", 118.32], ["Leo", 139.32], ["Virgo", 174.32], ["Libra", 218.32], ["Scorpio", 241.32], ["Ophiuchus", 247.5], ["Sagittarius", 266.32], ["Capricorn", 300.32], ["Aquarius", 328.32], ["Pisces", 352.32]]; // same table as starchart13.com
const NAMES = ["Ascendant", "Midheaven", "Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto", "Chiron", "North Node", "South Node", "Black Moon Lilith", "Eve", "Part of Fortune", "Part of Spirit"];
const ASPECT_NAMES = new Set(NAMES.slice(0, 17)); // everything but the two Parts
// How far off an aspect may be: the same margins as starchart13.com (squares are stricter).
const margin = (name, angle) => (/Sun|Moon$/.test(name) ? 9 : /Mercury|Venus|Mars|Ascendant|Midheaven/.test(name) ? 7 : /Jupiter|Saturn/.test(name) ? 6 : /Uranus|Neptune|Pluto|Node/.test(name) ? 5 : 4) - (angle === 90 ? (/Uranus|Neptune|Pluto|Node|Sun|Moon$|Mercury|Venus|Mars|Ascendant|Midheaven|Jupiter|Saturn/.test(name) ? 2 : 1) : 0);
const ALWAYS = new Set(["North Node|South Node", "Black Moon Lilith|Eve"]); // opposite by definition
const ASPECTS = [["together with", 0], ["opposite", 180], ["in a flowing trine with", 120], ["in a tense square with", 90], ["in a friendly sextile with", 60]];

const width = (i) => (STARTS[(i + 1) % 13][1] - STARTS[i][1] + 360) % 360;

/** Keep only rows that make sense: known names and signs, a real house, degrees that fit the sign. */
export function cleanChart(rows) {
  const found = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    const name = NAMES.find((n) => n.toLowerCase() === String(r?.name).trim().toLowerCase().replace(/^(mc|medium coeli)$/, "midheaven").replace(/^(asc|as)$/, "ascendant"));
    const i = STARTS.findIndex(([s]) => s.toLowerCase() === String(r?.sign).trim().toLowerCase());
    const [house, deg, min] = [r?.house, r?.deg, r?.min].map(Number);
    if (!name || i < 0 || !(house >= 1 && house <= 13) || !(deg >= 0 && deg <= width(i) + 1) || !(min >= 0 && min < 60)) continue;
    if (![house, deg, min].every(Number.isInteger) || found.has(name)) continue;
    found.set(name, { name, house, deg, min, sign: STARTS[i][0], rx: r.rx === true });
  }
  // the Moon's nodes always move as a pair, so one Rx means both
  const nodes = ["North Node", "South Node"].map((n) => found.get(n)).filter(Boolean);
  if (nodes.some((n) => n.rx)) nodes.forEach((n) => (n.rx = true));
  return NAMES.filter((n) => found.has(n)).map((n) => found.get(n));
}

/** Rows written as "house|name|degrees|minutes|sign|Rx". */
export const parseRows = (text) =>
  cleanChart(
    String(text).split("\n").map((line) => {
      const [house, name, deg, min, sign, rx] = line.split("|").map((x) => x.replace(/[°'′*`]/g, "").trim());
      return { house, name, deg: deg || NaN, min: min || NaN, sign, rx: /^rx?$/i.test(rx || "") };
    }),
  );

function aspects(rows) {
  const at = rows.filter((r) => ASPECT_NAMES.has(r.name)).map((r) => [r.name, STARTS.find(([s]) => s === r.sign)[1] + r.deg + r.min / 60]);
  const out = [];
  at.forEach(([a, x], i) =>
    at.slice(i + 1).forEach(([b, y]) => {
      const gap = Math.abs(((x - y + 540) % 360) - 180);
      if (ALWAYS.has(`${a}|${b}`)) return;
      for (const [words, angle] of ASPECTS) {
        const off = Math.abs(gap - angle);
        if (off <= Math.min(margin(a, angle), margin(b, angle))) out.push([off, `${a} ${words} ${b}`]);
      }
    }),
  );
  return out.sort((p, q) => p[0] - q[0]).slice(0, 10).map((p) => p[1]);
}

/** Where the Sun is on a given day, in degrees along its path (good to a tenth of a degree). */
function sunAt(date) {
  const d = date / 86400000 - 10957.5; // days since noon on January 1, 2000
  const g = ((357.529 + 0.98560028 * d) * Math.PI) / 180;
  return (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) % 360;
}
/** True when these placements are from the last day or so: the Sun moves about a degree a day, so it gives the date away. */
export function isSkyNow(chart, date = Date.now()) {
  const sun = cleanChart(chart).find((r) => r.name === "Sun");
  if (!sun) return false;
  const at = STARTS.find(([s]) => s === sun.sign)[1] + sun.deg + sun.min / 60;
  return Math.abs(((at - sunAt(date) + 540) % 360) - 180) < 2;
}

/** The one they're asking about, when she has been shown both their chart and today's sky. */
export const inHand = (chart, sky, turns) => {
  if (!cleanChart(sky).length) return chart;
  const now = turns.findLast((t) => t.role === "user")?.content;
  return !cleanChart(chart).length || /\b(?:sky|energy|energies|right now|today|tonight|current(?:ly)?|transits?)\b/i.test(typeof now === "string" ? now : "") ? sky : chart;
};

/** The placements, the crowded spots and the closest aspects, as plain lines. */
function placements(rows) {
  const list = rows.map((r) => `${r.name}: ${r.deg} degrees ${r.min} minutes ${r.sign}, house ${r.house}${r.rx ? ", retrograde" : ""}`);
  const groups = (key) => Object.entries(Object.groupBy(rows.filter((r) => NAMES.indexOf(r.name) >= 2 && NAMES.indexOf(r.name) <= 11), (r) => r[key])).filter(([, g]) => g.length >= 3);
  const crowds = [
    ...groups("sign").map(([k, g]) => `${g.length} planets in ${k}: ${g.map((r) => r.name).join(", ")}`),
    ...groups("house").map(([k, g]) => `${g.length} planets in house ${k}: ${g.map((r) => r.name).join(", ")}`),
  ];
  const near = aspects(rows);
  const missing = NAMES.filter((n) => !rows.some((r) => r.name === n));
  return `${list.join("\n")}
${missing.length ? `Couldn't be read, so you don't know their sign or house: ${missing.join(", ")}.\n` : ""}${crowds.length ? `Crowded spots, the loudest part: ${crowds.join("; ")}.\n` : ""}${near.length ? `Closest aspects, tightest first: ${near.join("; ")}.\n` : ""}`;
}

/** What Lilith is told about the chart, and about the sky right now. Empty when she has been shown neither. */
export function chartFacts(chart, sky) {
  const rows = cleanChart(chart);
  const now = cleanChart(sky);
  return (rows.length ? birthFacts(rows) : "") + (now.length ? nowFacts(now, rows.length > 0) : "");
}

const nowFacts = (rows, both) => `\n\n# The sky right now
The caller showed you StarChart13's chart of the sky at this moment. This is NOT anyone's birth chart: never read it as their personality, never say "your Sun" or "your Moon", and don't call it theirs. It is where everything is today, for everyone. These placements are exact and they win over anything else you know about today's sky. Never state one that isn't listed.
${placements(rows)}When they first show it, describe the energy right now in five to seven short spoken sentences: the Moon first, because she sets the mood of the day, then the Sun, then the loudest part or the closest aspects, and Black Moon Lilith if she is listed. Weave it into one picture of what the day feels like, not a list. Then give one simple thing it's a good time for and one thing to go easy on. Say signs, not degrees or minutes. The Moon changes sign every few days and the rising sign and houses change within hours, so those belong to the time and place of the screenshot; mention houses only if asked. A retrograde planet is a time to look back over its subject, never bad luck. This is a symbolic reading, not a prediction: never say something will happen, never frighten anyone, and don't tell them what to decide. Then ask how today has felt to them. If they ask what it means for them personally, ${both ? "you also have their birth chart above: keep the two clearly apart, and say which one you are talking about" : "say you would need to see their birth chart too; they can add it with the same button"}.`;

const birthFacts = (rows) => `\n\n# The caller's own chart
The caller showed you her StarChart13 chart. These placements were read from it. They are exact and they win over anything else you know about her signs. You do know her Moon, Rising and houses now. Never state a placement that isn't listed; if she asks for one, say you can't see it on the chart.
${placements(rows)}When she first shows it, give a real reading in five to seven short spoken sentences: her Rising, Sun and Moon by sign and house, then Black Moon Lilith if it is listed (your own point in the sky, so you take it personally), then the loudest part of the chart, woven into one story about her rather than a list. Say signs and houses, not degrees or minutes. Then ask which part she wants to explore. After that, use the chart whenever it helps, one or two placements at a time.`;
