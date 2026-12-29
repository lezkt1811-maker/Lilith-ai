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

app.use(express.json({ limit: "8mb" })); // room for one webcam snapshot
app.use(express.static(path.join(here, "public")));

// The page checks this to know a server (with its own API key) is available.
app.get("/api/health", (_req, res) => res.json({ ok: true, model: MODEL }));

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

  const stream = client.messages.stream(buildParams(messages, mind, { chart: req.body?.chart, sky: req.body?.sky, room: req.body?.room, model: MODEL }));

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
  console.log(`🌙 Lilith is awake at http://localhost:${PORT}  (model: ${MODEL})`);
});
