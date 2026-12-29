// Lilith's brain, in one of two ways:
//  - "server": the free Cloudflare Worker in config.js (or the local Node server) holds the keys
//    and streams replies over SSE. Visitors need nothing.
//  - "browser": the Worker can't be reached, so the caller uses their own free Groq key (or
//    Anthropic key). Keys are kept only in this browser and sent only to those services.
import { buildMessages, buildParams, REFUSAL_LINE } from "./request.js";
import { MIND_FILES, makeMind, mindFacts } from "./mind.js";
import { getCloudKey } from "./voice.js";
import { skyFacts } from "./sky.js";
import { chartFacts, inHand } from "./chart.js";
import { BRAIN_URL } from "./config.js";

const SDK_URL = "https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.8.0/+esm";
const KEY_STORE = "lilith.anthropicKey";

let mode = null;
let info = {};
let base = ""; // where the server lives: "" is this same site
/** Full address of one of the server's functions, e.g. "api/stt". */
export const serverUrl = (path) => base + path;
/** What the server (if any) offers, e.g. { stt: true } when it can listen. */
export const serverInfo = () => info;
let memoryKey = ""; // used when localStorage is unavailable (private mode, etc.)
let sdkPromise = null;

export async function detectMode() {
  if (mode) return mode;
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  for (const b of local ? ["", BRAIN_URL] : [BRAIN_URL]) {
    if (!b && !local) continue;
    try {
      const res = await fetch(`${b}api/health`, { cache: "no-store", signal: AbortSignal.timeout(6000) });
      const data = res.ok ? await res.json() : null;
      if (data?.ok) {
        info = data;
        base = b;
        return (mode = "server");
      }
    } catch {
      /* not there: try the next one */
    }
  }
  return (mode = "browser");
}

/** Load the Claude SDK ahead of time so the first reply isn't delayed by it. */
export function warmup() {
  if (mode === "browser") sdkPromise ||= import(SDK_URL).catch((e) => ((sdkPromise = null), Promise.reject(e)));
  sdkPromise?.catch(() => {});
}

export function getKey() {
  try {
    return localStorage.getItem(KEY_STORE) || memoryKey;
  } catch {
    return memoryKey;
  }
}
export function setKey(key) {
  memoryKey = key.trim();
  try {
    localStorage.setItem(KEY_STORE, memoryKey);
  } catch {
    /* keep it in memory for this visit */
  }
}
export function clearKey() {
  memoryKey = "";
  try {
    localStorage.removeItem(KEY_STORE);
  } catch {}
}

let mindLoading = null;
/** Her character, library, guidance and book, from the files in mind/. */
export function loadMind() {
  mindLoading ||= Promise.all(
    MIND_FILES.map(async (f) => {
      const res = await fetch(new URL(`mind/${f}`, import.meta.url), { cache: "no-cache" });
      if (!res.ok) throw new Error(`mind/${f} ${res.status}`);
      return f.endsWith(".json") ? res.json() : res.text();
    }),
  ).then(makeMind);
  mindLoading.catch(() => (mindLoading = null));
  return mindLoading;
}

export class KeyError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code; // "need-key" | "bad-key" (Anthropic) | "bad-groq-key"
  }
}

const abortError = () => new DOMException("aborted", "AbortError");

/** Stream Lilith's reply. Calls onText(chunk) for each piece of text. Returns false if it was cut off. */
export async function streamReply({ history, snapshot, chart, sky, room, signal, onText }) {
  await detectMode();
  if (mode === "server") {
    let said = false;
    try {
      return await viaServer({ history, snapshot, chart, sky, room, signal, onText: (t) => ((said = true), onText(t)) });
    } catch (err) {
      // Shared free limit used up: carry on with this visitor's own key, if they added one.
      if (signal?.aborted || said || !(getKey() || getCloudKey())) throw err;
    }
  }
  // On static hosting: Claude if the visitor added an Anthropic key, otherwise the free Groq brain.
  if (getKey()) return viaBrowser({ history, snapshot, chart, sky, room, signal, onText });
  if (getCloudKey()) return viaGroq({ history, chart, sky, room, signal, onText });
  throw new KeyError("need-key", "Add your free Groq key so Lilith can think.");
}

// ---------------- Free brain: Groq (OpenAI-compatible chat API) ----------------
// Groq's free tier has per-model daily limits and retires models from time to time, so she
// tries these in order and moves on when one is unavailable or used up for the day.
const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODELS = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "llama-3.3-70b-versatile",
  "llama-3.1-8b-instant",
];
const groqSkipUntil = {}; // model -> time before which it isn't retried (rate-limited this visit)

async function viaGroq({ history, chart, sky, room, signal, onText }) {
  const mind = await loadMind();
  const apiKey = getCloudKey();
  const today = new Date().toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const messages = [
    { role: "system", content: `${mind.persona}\n\nToday's date is ${today}.${skyFacts(history)}${chartFacts(chart, sky)}${mindFacts(mind, history, room, inHand(chart, sky, history))}` },
    ...buildMessages(history, null), // text only: the free models don't see the camera
  ];

  let lastError = null;
  for (const model of GROQ_MODELS) {
    if (groqSkipUntil[model] > Date.now()) continue;
    const body = { model, messages, max_tokens: 400, temperature: 0.9, stream: true };
    if (model.startsWith("openai/gpt-oss")) Object.assign(body, { reasoning_effort: "low", include_reasoning: false });

    let res;
    try {
      res = await fetch(GROQ_CHAT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(body),
        signal,
      });
    } catch (err) {
      if (signal?.aborted) throw abortError();
      throw new Error("Could not reach Groq. Check your connection.", { cause: err });
    }

    if (res.status === 401 || res.status === 403) {
      throw new KeyError("bad-groq-key", "That Groq key was rejected. Make a new one at console.groq.com/keys.");
    }
    if (!res.ok || !res.body) {
      const err = await res.json().catch(() => ({}));
      const msg = err?.error?.message || `Groq error ${res.status}`;
      // Retired, unknown or rate-limited model: try the next one.
      if (res.status === 429 || res.status === 404 || /decommission|not found|does not exist|model/i.test(msg)) {
        const wait = Number(res.headers.get("retry-after")) || 60;
        groqSkipUntil[model] = Date.now() + Math.max(wait, 30) * 1000;
        lastError = res.status === 429 ? new Error("Lilith has spoken too much today on the free tier. Try again later.") : new Error(msg);
        continue;
      }
      throw new Error(msg);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf("\n")) !== -1) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (data === "[DONE]") return;
          let chunk;
          try {
            chunk = JSON.parse(data);
          } catch {
            continue;
          }
          if (chunk.error) throw new Error(chunk.error.message || "Groq error");
          const text = chunk.choices?.[0]?.delta?.content;
          if (text) onText(text);
        }
      }
    } catch (err) {
      if (signal?.aborted) throw abortError();
      throw err;
    }
    return;
  }
  throw lastError || new Error("Lilith couldn't find a free voice to think with right now. Try again later.");
}

/** Reads the planets off chart screenshots (JPEG data URLs). */
export async function readChart(images) {
  if ((await detectMode()) !== "server") throw new Error("I can't read pictures right now. Try again in a moment.");
  const res = await fetch(serverUrl("api/chart"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ images }),
    signal: AbortSignal.timeout(75000),
  }).catch(() => null);
  const data = await res?.json().catch(() => null);
  if (!res?.ok || !data?.chart) throw new Error(data?.error || "I couldn't read those just now. Try again in a moment.");
  return data.chart;
}

/** Why she can't answer, written so she can say it aloud. */
const inHerWords = (message) => Object.assign(new Error(message), { hers: true });

async function viaServer({ history, snapshot, chart, sky, room, signal, onText }) {
  const res = await fetch(serverUrl("api/chat"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ history, snapshot, chart, sky, room }),
    signal,
  });
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({}));
    throw err.error ? inHerWords(err.error) : new Error(`HTTP ${res.status}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n\n")) !== -1) {
      const raw = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const event = raw.match(/^event: (.*)$/m)?.[1];
      const dataLine = raw.match(/^data: (.*)$/m)?.[1];
      if (!event || dataLine === undefined) continue;
      const data = JSON.parse(dataLine);
      if (event === "text") onText(data);
      else if (event === "error") throw inHerWords(data.message);
      else if (event === "done") return data.whole; // false: Google stopped in the middle
    }
  }
  return false; // the connection ended before she did
}

async function viaBrowser({ history, snapshot, chart, sky, room, signal, onText }) {
  const mind = await loadMind();
  const apiKey = getKey();
  if (!apiKey) throw new KeyError("need-key", "An Anthropic API key is needed to talk to Lilith here.");

  sdkPromise ||= import(SDK_URL);
  const { default: Anthropic } = await sdkPromise.catch((e) => {
    sdkPromise = null;
    throw new Error("Couldn't load the Claude SDK. Check your connection.", { cause: e });
  });
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });

  try {
    const stream = client.messages.stream(buildParams(buildMessages(history, snapshot), mind, { chart, sky, room }), { signal });
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") onText(event.delta.text);
    }
    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") onText(REFUSAL_LINE);
  } catch (err) {
    if (signal?.aborted || err instanceof Anthropic.APIUserAbortError) throw abortError();
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      throw new KeyError("bad-key", "That API key was rejected.");
    }
    if (err instanceof Anthropic.RateLimitError) throw new Error("Too many seekers at once. Breathe, then ask again.");
    if (err instanceof Anthropic.APIConnectionError) throw new Error("Could not reach Claude. Check your connection.");
    if (err instanceof Anthropic.APIError) throw new Error(err.message);
    throw err;
  }
}
