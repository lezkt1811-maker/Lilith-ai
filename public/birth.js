// "Make my chart": Lilith asks StarChart13's own calculator for the chart, so there is only one set of chart math.
// Inside starchart13.com the page around her makes it. On her own page a hidden copy of StarChart13 does.
const HOME = "https://starchart13.com";
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const pad = (n) => String(n).padStart(2, "0");

/** Is she being asked to make a chart? (Asking about a chart, or about astrology, doesn't count.) */
export const wantsChart = (text) =>
  !/\bwhat (?:do|did|can|would) you\b/i.test(text) &&
  /\b(?:make|do|run|create|generate|cast|draw|render|calculate|pull up|get|give|build)\b(?! (?:of|sense)\b)(?:(?! about | mean).){0,24}\b(?:birth |natal |star |astrology )?(?:chart|wheel)\b/i.test(text) && !/\b(?:screenshots?|pdf|\$?25|reading|sky|right now|today)\b/i.test(text) || (/\bi(?:['’]m| was| am) born\b/i.test(text) && !!readBirth(text).date);

/** Whatever of the date, time and city can be read from a sentence. */
export function readBirth(text) {
  const out = { date: "", time: "", city: "" };
  const t = ` ${text.replace(/\s+/g, " ")} `;
  let y, m, d;
  let hit = t.match(new RegExp(`\\b(${MONTH})\\.? (\\d{1,2})(?:st|nd|rd|th)?,? (?:of )?((?:19|20)\\d\\d)\\b`, "i"));
  if (hit) [m, d, y] = [hit[1], hit[2], hit[3]];
  else if ((hit = t.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(${MONTH})\\.?,? ((?:19|20)\\d\\d)\\b`, "i")))) [d, m, y] = [hit[1], hit[2], hit[3]];
  else if ((hit = t.match(/\b((?:19|20)\d\d)-(\d{1,2})-(\d{1,2})\b/))) [y, m, d] = [hit[1], hit[2], hit[3]];
  else if ((hit = t.match(/\b(\d{1,2})[/-](\d{1,2})[/-]((?:19|20)\d\d)\b/))) [m, d, y] = [hit[1], hit[2], hit[3]];
  if (hit) {
    m = /\d/.test(m) ? +m : MONTHS.findIndex((x) => x.startsWith(m.toLowerCase().slice(0, 3))) + 1;
    const real = new Date(Date.UTC(+y, m - 1, +d));
    if (real.getUTCMonth() === m - 1 && real.getUTCDate() === +d) out.date = `${y}-${pad(m)}-${pad(d)}`;
  }
  const clock = t.match(/\b(\d{1,2})(?::(\d\d))? ?([ap])\.? ?m\b/i);
  if (clock && +clock[1] >= 1 && +clock[1] <= 12 && +(clock[2] || 0) < 60) out.time = `${pad((+clock[1] % 12) + (/p/i.test(clock[3]) ? 12 : 0))}:${clock[2] || "00"}`;
  const place = [...t.matchAll(/\bin ([A-Z][\p{L}.'’-]*(?:,? (?!At\b|On\b|And\b|I\b)[A-Z][\p{L}.'’-]*){0,4})/gu)].map((x) => x[1].replace(/[.,]+$/, "")).filter((x) => !new RegExp(`^(?:${MONTH})\\b`, "i").test(x));
  if (place.length) out.city = place.at(-1);
  return out;
}

/** Towns that match, best first: [{ name, lat, lon, zone }]. StarChart13's own list knows nearly all of them. */
export async function findCity(words) {
  let mine = [];
  try {
    if (!globalThis.sc13Cities) await import(`${HOME}/city-search.js`);
    mine = await globalThis.sc13Cities.find(words);
  } catch {} // no list: ask the map service
  const exact = mine.filter((c) => c.exact);
  if (exact.length) return exact;
  return mine.length ? mine : findOnline(words);
}
async function findOnline(words) {
  const url = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q: words, format: "json", limit: 6, addressdetails: 1, "accept-language": "en" })}`;
  let list;
  for (let i = 0; !list; i++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error();
      list = await r.json();
    } catch {
      if (i) throw new Error("I couldn't find that city. Check the spelling and add the state or country, or try the nearest bigger town.");
      await new Promise((ok) => setTimeout(ok, 2000)); // the free map service allows about one search a second
    }
  }
  const seen = new Set();
  return list
    .map((r) => {
      const a = r.address || {};
      const town = a.city || a.town || a.village || a.hamlet || a.municipality || r.name || r.display_name.split(",")[0];
      return { name: [town, a.state, a.country === "United States" ? "" : a.country].filter(Boolean).join(", "), lat: +r.lat, lon: +r.lon };
    })
    .filter((c) => !seen.has(c.name) && seen.add(c.name));
}

let maker = null; // the StarChart13 page that does the math
function helper() {
  if (maker) return maker;
  if (new URLSearchParams(location.search).has("embed") && window.parent !== window) return (maker = Promise.resolve(window.parent));
  return (maker = new Promise((ok, no) => {
    const f = document.createElement("iframe");
    f.setAttribute("credentialless", ""); // her page is "isolated" for her voice, and only lets pages in this way
    f.title = "StarChart13's calculator";
    f.tabIndex = -1;
    f.setAttribute("aria-hidden", "true");
    f.style.cssText = "position:fixed;left:0;top:0;width:900px;height:900px;border:0;opacity:0;pointer-events:none;z-index:-1";
    const late = setTimeout(() => (f.remove(), (maker = null), no(new Error("late"))), 25000);
    window.addEventListener("message", function ready(e) {
      if (e.origin !== HOME || e.source !== f.contentWindow || e.data?.lilith !== "ready") return;
      window.removeEventListener("message", ready);
      clearTimeout(late);
      ok(f.contentWindow);
    });
    f.src = `${HOME}/?for=lilith`;
    document.body.append(f);
  }));
}

/** { chart: rows, picture: her wheel, zone } from StarChart13, or an error worth showing. */
export async function makeChart(birth) {
  const oops = "I couldn't reach StarChart13's calculator from here. Tap “Run your 13-sign chart” instead, then show me two screenshots.";
  const page = await helper().catch(() => Promise.reject(new Error(oops)));
  const id = Math.random().toString(36).slice(2);
  return new Promise((ok, no) => {
    const late = setTimeout(() => done(no, new Error(oops)), 30000);
    const done = (how, what) => (clearTimeout(late), window.removeEventListener("message", hear), how(what));
    function hear(e) {
      if (e.source !== page || !/^https:\/\/(?:www\.)?starchart13\.com$/.test(e.origin) || e.data?.lilith !== "chart" || e.data.id !== id) return;
      if (e.data.error) done(no, new Error(String(e.data.error)));
      else done(ok, e.data);
    }
    window.addEventListener("message", hear);
    // birth details go to StarChart13 only: the browser drops the message if it's any other site
    for (const site of [HOME, "https://www.starchart13.com"]) page.postMessage({ lilith: "make-chart", id, ...birth }, site);
  });
}
