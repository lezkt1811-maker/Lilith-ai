// Lilith's free brain, on Cloudflare Workers. Visitors need no key.
//   GET  /api/health  what she can do right now
//   POST /api/chat    { history, snapshot?, chart? } -> streamed reply (SSE)
//   POST /api/chart   { images: [jpeg data URLs] } -> { chart }   (reads StarChart13 screenshots)
//   POST /api/stt     recorded audio -> { text }        (hears people in Brave, Firefox...)
//   POST /api/tts     { text } -> audio/mpeg            (her voice; no key)
//   GET  /api/line?t= one of her fixed lines, recorded once and kept, so it costs nothing to say
//
// She thinks with Google Gemini's free tier. When a model reaches its free limit she moves to the
// next one, then to Cloudflare's own free AI, so she keeps talking.
//
// GEMINI_API_KEY is a secret: Cloudflare -> Workers -> lilith-ai -> Settings ->
// Variables and Secrets. Never put it in this file.
import { MIND_FILES, makeMind, mindFacts } from "../public/mind.js";
import { skyFacts } from "../public/sky.js";
import { chartFacts, parseRows } from "../public/chart.js";

const FIRST_WORD_MS = 4000; // if a Gemini model says nothing for this long, the next free model answers
const GOOGLE = "https://generativelanguage.googleapis.com/v1beta/";
const GEMINI_MODELS = [
  ["gemini-3.5-flash-lite", "minimal"], // answers in about half a second
  ["gemini-3.8-flash", "low"],
];
const BACKUP_MODEL = "@cf/google/gemma-4-26b-a4b-it";
const HEARING_MODEL = "@cf/openai/whisper-large-v3-turbo";
const VOICE_MODEL = "@cf/deepgram/aura-1"; // answers in about half a second
const SPEAKER = "hera"; // a grown American woman: never a voice with an accent
// Her voice and her backup brain share one free daily allowance (10,000 neurons) with Medusa, and
// speaking uses it fastest: about 1,364 per 1,000 letters. Both of them count their letters in the
// same place, and stop here, so talking stays free. The count starts over at midnight UTC. When it's
// used up, she carries on in the voice built into the visitor's phone.
const VOICE_LETTERS_A_DAY = 5500;
const ROOM_FOR_A_CALL = 400; // a new call isn't started on the fast voice with less than this left
const ORIGINS = ["https://lezkt1811-maker.github.io", "https://starchart13.com", "https://www.starchart13.com"];
// Google's terms don't allow the free tier for visitors in the EEA, UK or Switzerland:
// they get the Cloudflare brain.
const NO_FREE_GEMINI = new Set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH".split(" "));
const MAX_TURNS = 60; // she remembers the whole of a long call
const JPEG = "data:image/jpeg;base64,";
const CHART_PROMPT = `These are screenshots of one StarChart13 astrology chart; a tall screenshot may be cut into overlapping pieces. Copy the planet list exactly as printed, one row per line, in this form:
house|name|degrees|minutes|constellation|Rx
Example: 4|Juno|12|7|Leo|Rx
Leave the last part empty when the row has no Rx. Digits only for numbers. There are 13 signs, including Ophiuchus, and degrees can go above 30. List each row once. Skip anything you can't read; never guess, and don't read positions off a round wheel. If there is no list of rows, reply NONE. No other text.`;

// Her character, library, guidance and book are plain files on her page. She rereads them every few
// minutes, so changing a file in public/mind/ changes her without touching this Worker.
const MIND = "https://lezkt1811-maker.github.io/Lilith-ai/public/mind/";
const PLAIN_MIND = makeMind([
  "You are Lilith, the first woman of legend, on a live voice call: calm, clever, warm and honest. Reply in one to three short spoken sentences with no lists or symbols. You are an AI character; say so if sincerely asked. If someone may be in danger or thinking about suicide, be kind and direct and point them to 911 or, in the US, to 988.",
  [], [], {}, {}, {},
]);
let mind = null;
let mindReadAt = 0;
async function loadMind() {
  if (mind && Date.now() - mindReadAt < 300000) return mind;
  try {
    const files = await Promise.all(
      MIND_FILES.map(async (f) => {
        const res = await fetch(MIND + f, { cf: { cacheTtl: 300, cacheEverything: true }, signal: AbortSignal.timeout(4000) });
        if (!res.ok) throw new Error(`${f} ${res.status}`);
        return f.endsWith(".json") ? res.json() : res.text();
      }),
    );
    mind = makeMind(files);
    mindReadAt = Date.now();
  } catch (err) {
    console.error("mind", err.message);
  }
  return mind || PLAIN_MIND;
}

const restUntil = {}; // model -> time when it may be tried again
const resting = (m) => (restUntil[m] || 0) > Date.now();

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get("Origin") || "";
    const cors = {
      "Access-Control-Allow-Origin": ORIGINS.includes(origin) ? origin : ORIGINS[0],
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400", // otherwise the browser asks permission before almost every message
      Vary: "Origin",
    };
    const json = (data, status = 200) => Response.json(data, { status, headers: { ...cors, "Cache-Control": "no-store" } });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    const { pathname } = new URL(request.url);
    const gemini = !!env.GEMINI_API_KEY && !NO_FREE_GEMINI.has(request.cf?.country);
    if (pathname === "/api/health") {
      return json({ ok: true, brain: gemini ? "gemini" : "cloudflare", stt: true, tts: !resting(VOICE_MODEL) && (await lettersUsed(env)) < VOICE_LETTERS_A_DAY - ROOM_FOR_A_CALL });
    }
    if (pathname === "/api/line") return await keptLine(new URL(request.url).searchParams.get("t") || "", env, cors, json);
    if (request.method !== "POST") return json({ error: "Not found" }, 404);
    if (!ORIGINS.includes(origin)) return json({ error: "Lilith only answers on her own pages." }, 403);
    if (env.LIMITER) {
      const { success } = await env.LIMITER.limit({ key: `${request.headers.get("CF-Connecting-IP") || "anon"}${pathname}` });
      if (!success) return json({ error: "Slow down. I've got all night; give me a minute." }, 429);
    }

    try {
      if (pathname === "/api/chat") return await chat(request, env, gemini, cors, json);
      if (pathname === "/api/chart") return await readChart(request, env, json);
      if (pathname === "/api/stt") return await hear(request, env, json);
      if (pathname === "/api/tts") return await say(request, env, ctx, cors, json);
      return json({ error: "Not found" }, 404);
    } catch (err) {
      console.error(pathname, err?.message);
      return json({ error: "The moon went dark. Try again in a moment." }, 502);
    }
  },
};

// ---------------- thinking ----------------
async function chat(request, env, gemini, cors, json) {
  const body = await request.json().catch(() => ({}));
  const turns = (Array.isArray(body.history) ? body.history : [])
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-MAX_TURNS)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  while (turns.length && turns[0].role !== "user") turns.shift();
  if (turns.at(-1)?.role !== "user") return json({ error: "The last message must come from the caller." }, 400);
  const frame = typeof body.snapshot === "string" && body.snapshot.startsWith(JPEG) && body.snapshot.length < 1.5e6 ? body.snapshot.slice(JPEG.length) : "";

  const today = new Date().toLocaleDateString("en-US", { timeZone: "America/Chicago", dateStyle: "full" });
  const room = body.room && typeof body.room === "object" ? { id: String(body.room.id || ""), n: Number(body.room.n) || 0, humor: Number(body.room.humor) || 0 } : null;
  const her = await loadMind();
  const system = `${her.persona}\n\nToday's date is ${today}.${skyFacts(turns)}${chartFacts(body.chart)}${mindFacts(her, turns, room, body.chart)}${frame ? "" : "\nThere is no camera frame: you can't see the caller, their clothes or their room, so don't mention them."}`;

  const { readable, writable } = new TransformStream();
  const out = writable.getWriter();
  const enc = new TextEncoder();
  let said = false;
  const send = (event, data) => out.write(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
  const onText = (t) => ((said = true), send("text", t));

  (async () => {
    const brains = [];
    if (gemini) for (const [m, level] of GEMINI_MODELS) if (!resting(m)) brains.push([m, () => askGemini(env, m, level, system, turns, frame, onText)]);
    if (!resting(BACKUP_MODEL)) brains.push([BACKUP_MODEL, () => askCloudflare(env, system, turns, onText)]);
    for (const [model, ask] of brains) {
      try {
        await ask();
        if (said) break;
      } catch (err) {
        console.error(model, err.message);
        restUntil[model] = Date.now() + (err.rest || 30) * 1000;
        if (said) break; // she already started: keep what she said
      }
    }
    if (said) await send("done", {});
    else await send("error", { message: "Lilith has used up today's free answers. Come back later." });
  })()
    .catch(() => {}) // the caller interrupted or hung up
    .finally(() => out.close().catch(() => {}));

  return new Response(readable, { headers: { ...cors, "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform" } });
}

async function askGemini(env, model, thinkingLevel, system, turns, frame, onText) {
  const contents = turns.map((t) => ({ role: t.role === "user" ? "user" : "model", parts: [{ text: t.content }] }));
  if (frame) contents.at(-1).parts.unshift({ inlineData: { mimeType: "image/jpeg", data: frame } }, { text: "(Live camera frame of the caller.)" });
  const began = Date.now();
  const slow = new AbortController();
  const timer = setTimeout(() => slow.abort(Object.assign(new Error("too slow"), { rest: 300 })), FIRST_WORD_MS);
  const res = await fetch(`${GOOGLE}models/${model}:streamGenerateContent?alt=sse`, {
    method: "POST",
    signal: slow.signal,
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents,
      generationConfig: { maxOutputTokens: 1200, thinkingConfig: { thinkingLevel } },
    }),
  });
  if (!res.ok) {
    clearTimeout(timer);
    throw await googleError(res);
  }
  let first = true;
  await readEvents(res.body, async (d) => {
    const c = d.candidates?.[0];
    const text = (c?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
    if (text) {
      if (first) console.log(model, "first words after", Date.now() - began, "ms");
      first = false;
      clearTimeout(timer);
      await onText(text);
    }
    if (d.promptFeedback?.blockReason || c?.finishReason === "SAFETY") {
      await onText(" No. I've said that word to angels, so don't take it personally. Ask me something else.");
    }
  });
}

async function askCloudflare(env, system, turns, onText) {
  const stream = await env.AI.run(BACKUP_MODEL, {
    messages: [{ role: "system", content: system }, ...turns.slice(turns.at(-24)?.role === "assistant" ? -23 : -24)],
    stream: true,
    max_tokens: 700,
    chat_template_kwargs: { enable_thinking: false },
  });
  await readEvents(stream, async (d) => {
    const text = d.choices?.[0]?.delta?.content ?? d.response;
    if (text) await onText(String(text));
  });
}

/** Google says how long to wait; a used-up day rests that model for an hour at a time. */
async function googleError(res) {
  const detail = await res.text().catch(() => "");
  const err = new Error(`${res.status} ${detail.slice(0, 300)}`);
  if (res.status === 429) err.rest = /PerDay/i.test(detail) ? 3600 : Number(detail.match(/"retryDelay":\s*"(\d+)/)?.[1]) || 60;
  else if (res.status < 500) err.rest = 600; // bad key or unknown model
  return err;
}

/** Read a server-sent-events stream, passing each JSON message to onData. */
async function readEvents(stream, onData) {
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    buf += done ? "\n" : value;
    const lines = buf.split("\n");
    buf = lines.pop();
    for (const line of lines) {
      const data = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (data.startsWith("{")) await onData(JSON.parse(data));
    }
    if (done) return;
  }
}

// ---------------- reading a chart ----------------
/** Reads the placements off the screenshots. Pictures are read once and never stored. */
async function readChart(request, env, json) {
  const body = await request.json().catch(() => ({}));
  const images = (Array.isArray(body.images) ? body.images : []).filter((s) => typeof s === "string" && s.startsWith(JPEG) && s.length < 1.5e6).slice(0, 4);
  if (!images.length) return json({ error: "Those pictures didn't come through. Try again." }, 400);
  // all the pictures go in one request: read apart, she misses the rows below a cut
  let reply;
  try {
    const r = await env.AI.run(BACKUP_MODEL, {
      messages: [{ role: "user", content: [{ type: "text", text: CHART_PROMPT }, ...images.map((url) => ({ type: "image_url", image_url: { url } }))] }],
      max_tokens: 1200,
      temperature: 0,
      chat_template_kwargs: { enable_thinking: false },
    });
    reply = r.choices?.[0]?.message?.content ?? r.response ?? "";
  } catch (err) {
    console.error("chart", err.message);
    const used = /neuron|allocation/i.test(err.message);
    return json({ error: used ? "Today's free chart readings are used up. Try again tomorrow." : "I couldn't read those just now. Try again in a moment." }, used ? 429 : 502);
  }
  const chart = parseRows(reply);
  const has = (name) => chart.some((r) => r.name === name);
  if (has("Sun") && has("Moon")) return json({ chart });
  if (chart.length) return json({ error: "I can only see part of the list. Take the screenshot with every planet showing, then try again." }, 422);
  return json({ error: "I can't find the list of planets. Add the screenshot that shows House, Name, Deg and Sign." }, 422);
}

// ---------------- hearing ----------------
async function hear(request, env, json) {
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length || bytes.length > 3e6) return json({ error: "Didn't catch that, try again" }, 400);
  try {
    const r = await env.AI.run(HEARING_MODEL, { audio: toBase64(bytes), language: "en", initial_prompt: "Lilith, Ophiuchus, Black Moon Lilith, StarChart13, 13-sign astrology, true-sky zodiac." });
    return json({ text: (r.text || "").trim() });
  } catch (err) {
    console.error(HEARING_MODEL, err.message);
    const used = /neuron|allocation|limit/i.test(err.message);
    return json({ error: used ? "Listening hit today's free limit" : "Didn't catch that, try again" }, used ? 429 : 400);
  }
}

function toBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}

// ---------------- speaking ----------------
let spoken = { day: "", letters: Infinity }; // the count as this copy of the Worker last saw it
const utcDay = () => new Date().toISOString().slice(0, 10);
/** Adds to today's count of spoken letters and returns the total. If it can't count, she doesn't spend. */
async function lettersUsed(env, more = 0) {
  try {
    const day = utcDay();
    const row = await env.DB.prepare("INSERT INTO voice (day, chars) VALUES (?1, ?2) ON CONFLICT (day) DO UPDATE SET chars = chars + ?2 RETURNING chars").bind(day, more).first();
    spoken = { day, letters: row.chars };
    return row.chars;
  } catch (err) {
    console.error("voice count", err.message);
    return Infinity;
  }
}
/** Her greeting and opening words are kept in the database (table "lines"), recorded in the same voice. */
async function keptLine(text, env, cors, json) {
  const row = await env.DB.prepare("SELECT sound FROM lines WHERE line = ?1").bind(`${SPEAKER}|${text}`).first().catch(() => null);
  if (!row?.sound) return json({ error: "Not found" }, 404);
  return new Response(new Uint8Array(row.sound), { headers: { ...cors, "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=2592000" } });
}
/** The first time she says one of her fixed lines, it's kept, so it's free from then on. */
async function keepLine(text, res, env) {
  try {
    const sound = await res.arrayBuffer();
    await env.DB.prepare("INSERT OR IGNORE INTO lines (line, sound) SELECT ?1, ?2 WHERE (SELECT count(*) FROM lines) < 400").bind(`${SPEAKER}|${text}`, sound).run();
  } catch (err) {
    console.error("keep", err.message);
  }
}
async function say(request, env, ctx, cors, json) {
  const body = await request.json().catch(() => ({}));
  const text = typeof body.text === "string" ? body.text.trim().slice(0, 400) : "";
  if (!text) return json({ error: "text is required" }, 400);
  const usedUp = () => json({ error: "Her fast voice is used up for today", usedUp: true }, 429);
  if (resting(VOICE_MODEL)) return usedUp();
  const room = spoken.day === utcDay() && spoken.letters + text.length < VOICE_LETTERS_A_DAY - 500;
  const count = lettersUsed(env, text.length);
  // Well under the limit: count and speak at the same time. Near it, or unsure: count first.
  if (room) ctx.waitUntil(count);
  else if ((await count) > VOICE_LETTERS_A_DAY) return usedUp();
  try {
    const res = await env.AI.run(VOICE_MODEL, { text, speaker: SPEAKER }, { returnRawResponse: true });
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
    if (body.keep === true && text.length < 160) ctx.waitUntil(keepLine(text, res.clone(), env));
    return new Response(res.body, { headers: { ...cors, "Content-Type": "audio/mpeg" } });
  } catch (err) {
    console.error(VOICE_MODEL, err.message);
    if (!/neuron|allocation/i.test(err.message)) return json({ error: "Her voice needs a moment" }, 502);
    restUntil[VOICE_MODEL] = Date.now() + 3600e3;
    return usedUp();
  }
}
