import express from "express";
import Anthropic from "@anthropic-ai/sdk";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MIND_FILES, makeMind } from "./public/mind.js";
import { buildMessages, buildParams, DEFAULT_MODEL, REFUSAL_LINE } from "./public/request.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const mind = makeMind(MIND_FILES.map((f) => {
  const text = fs.readFileSync(path.join(here, "public", "mind", f), "utf8");
  return f.endsWith(".json") ? JSON.parse(text) : text;
}));
const app = express();
const client = new Anthropic(); // reads ANTHROPIC_API_KEY (or an `ant auth login` profile)

const MODEL = process.env.LILITH_MODEL || DEFAULT_MODEL;
const PORT = Number(process.env.PORT) || 3000;
const VOICE_KEY = process.env.GROQ_API_KEY || ""; // instant voice (Groq Orpheus, free key)

app.use(express.json({ limit: "8mb" })); // room for one webcam snapshot
app.use(express.static(path.join(here, "public")));

// The page checks this to know a server (with its own API key) is available.
app.get("/api/health", (_req, res) => res.json({ ok: true, model: MODEL, tts: !!VOICE_KEY }));

// Instant voice: proxies Groq's Orpheus text-to-speech so the key stays on the server.
const VOICES = new Set(["hannah", "autumn", "diana"]);
app.post("/api/tts", async (req, res) => {
  if (!VOICE_KEY) return res.status(501).json({ error: "GROQ_API_KEY is not set" });
  const text = typeof req.body?.text === "string" ? req.body.text.trim().slice(0, 200) : "";
  if (!text) return res.status(400).json({ error: "text is required" });
  const voice = VOICES.has(req.body?.voice) ? req.body.voice : "autumn";
  try {
    const upstream = await fetch("https://api.groq.com/openai/v1/audio/speech", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${VOICE_KEY}` },
      body: JSON.stringify({ model: "canopylabs/orpheus-v1-english", voice, input: text, response_format: "wav" }),
    });
    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => "");
      console.error("Groq voice error", upstream.status, detail);
      return res.status(upstream.status).json({ error: { message: detail.slice(0, 300) } });
    }
    res.set("Content-Type", "audio/wav");
    res.send(Buffer.from(await upstream.arrayBuffer()));
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: "Could not reach the voice service" });
  }
});

app.post("/api/chat", async (req, res) => {
  let messages;
  try {
    messages = buildMessages(req.body?.history, req.body?.snapshot);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  const stream = client.messages.stream(buildParams(messages, mind, { chart: req.body?.chart, room: req.body?.room, model: MODEL }));

  let aborted = false;
  res.on("close", () => {
    if (!res.writableEnded) {
      aborted = true;
      stream.abort(); // caller interrupted Lilith or hung up
    }
  });

  try {
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        send("text", event.delta.text);
      }
    }
    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") send("text", REFUSAL_LINE);
    send("done", { stop_reason: final.stop_reason });
  } catch (err) {
    if (aborted) return;
    console.error(err);
    let message = "The moon went dark. Try again in a moment.";
    if (err instanceof Anthropic.AuthenticationError || /authentication method/i.test(err.message)) {
      message = "Server is missing a valid ANTHROPIC_API_KEY.";
    }
    else if (err instanceof Anthropic.RateLimitError) message = "Too many voices at once. Breathe, then ask again.";
    else if (err instanceof Anthropic.APIConnectionError) message = "Could not reach Claude. Check the server's network.";
    send("error", { message });
  }
  res.end();
});

app.listen(PORT, () => {
  console.log(`🌙 Lilith is awake at http://localhost:${PORT}  (model: ${MODEL}, voice: ${VOICE_KEY ? "Groq instant" : "free in-browser"})`);
});
