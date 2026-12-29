// Shared by server.js (Node) and claude.js (browser, GitHub Pages mode):
// turns the call history into a Claude Messages API request.
import { skyFacts } from "./sky.js";
import { chartFacts, inHand } from "./chart.js";
import { mindFacts } from "./mind.js";

// Haiku: the fastest Claude model, so Lilith answers quickly on a live call.
export const DEFAULT_MODEL = "claude-haiku-5-5";
const MAX_TURNS = 40; // keep the call history bounded
const JPEG_PREFIX = "data:image/jpeg;base64,";

/** Validate and normalise the conversation; attach the camera frame to the newest turn. */
export function buildMessages(history, snapshot) {
  if (!Array.isArray(history)) throw new Error("history must be an array");
  const turns = history
    .filter(
      (m) =>
        m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim(),
    )
    .slice(-MAX_TURNS)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));

  while (turns.length && turns[0].role !== "user") turns.shift();
  if (!turns.length || turns.at(-1).role !== "user") {
    throw new Error("the last message must come from the user");
  }

  // Only the newest turn carries a frame, so old frames don't pile up in context.
  if (typeof snapshot === "string" && snapshot.startsWith(JPEG_PREFIX)) {
    const last = turns.at(-1);
    last.content = [
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: snapshot.slice(JPEG_PREFIX.length) } },
      { type: "text", text: `(Live camera frame of the caller is attached.)\n\n${last.content}` },
    ];
  }
  return turns;
}

/** Full streaming request body for client.messages.stream(). */
export function buildParams(messages, mind, { chart, sky, room, model = DEFAULT_MODEL } = {}) {
  const turns = messages.map((m) => (typeof m.content === "string" ? m : { role: m.role, content: m.content.find((c) => c.type === "text")?.text || "" }));
  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  return {
    model,
    max_tokens: room?.id === "letters" ? 700 : 400, // short, natural spoken turns; also stops runaway rambling
    // Fastest possible first word on a live call: no thinking step, low effort.
    thinking: { type: "disabled" },
    output_config: { effort: "low" },
    system: [
      // The big persona + astrology block is stable, so it is cached across turns.
      { type: "text", text: mind.persona, cache_control: { type: "ephemeral" } },
      { type: "text", text: `Today's date is ${today}.${skyFacts(turns)}${chartFacts(chart, sky)}${mindFacts(mind, turns, room, inHand(chart, sky, turns))}` },
    ],
    messages,
  };
}

export const REFUSAL_LINE = " No. I've said that word to angels, so don't take it personally. Ask me something else.";
