// What Lilith says when someone may be in danger and her mind (Google's free AI) can't answer in time,
// answers only halfway, or doesn't answer at all. Everything here is written in advance: it needs no AI
// request, and each paragraph is recorded in her own voice (voice/lines.json), so it works while her
// voice is still downloading too. After changing any words here, record them again.
//
// Google is asked once for each message (the Worker may try one backup). Nothing here asks again.
import { careFor } from "./mind.js";
import { splitLater } from "./banter.js";
import { dropTags } from "./say.js";
import { REFUSAL_LINE } from "./request.js";

export const SAFE_WAIT = 5000; // ms for a whole answer, before the saved message takes over

/** kind -> what she says the first time, and what she says if her mind fails again. One paragraph a line. */
export const SAVED = {
  crisis: {
    first: [
      "I'm so glad you told me. I'm sorry it hurts this much, and I want you to stay safe.",
      "I'm an AI, so I can't come to you or call anyone for you. Please reach a real person right now.",
      "In the United States, call or text 988, any time, day or night. It's free. If you might act on this now, or you're already hurt, call 911.",
      "Outside the United States, findahelpline.com lists numbers near you.",
      "If someone is close by, go to them. You can say: I'm not safe on my own right now. Please stay with me.",
      "If there's anything near you that you might use to hurt yourself, move away from it, or ask someone to take it. You don't have to solve everything tonight. Just reach one person now.",
    ],
    again: [
      "I'm still here, and I still want you safe. I can't find the right words of my own at the moment, so please don't wait for me.",
      "In the United States, call or text 988. If you're in danger right now, call 911. Outside the United States, go to findahelpline.com.",
      "Please reach one real person now, and stay with them.",
    ],
  },
  danger: {
    first: [
      "I'm glad you told me. If someone is hurting you or scaring you, that is not your fault.",
      "If you're in danger right now, call 911. I'm an AI, so I can't call for you.",
      "If it's a partner or someone in your family, the National Domestic Violence Hotline is there day and night, in the United States. Call 1-800-799-7233, or text START to 88788.",
      "They can help you think through what's safe, whatever you decide to do. If someone checks your phone, a friend's phone may be safer.",
      "Outside the United States, call your local emergency number.",
    ],
    again: [
      "I'm still here. I can't find the right words of my own at the moment, so please don't wait for me.",
      "If you're in danger right now, call 911, or your local emergency number. For the Domestic Violence Hotline, call 1-800-799-7233, or text START to 88788.",
    ],
  },
  assault: {
    first: [
      "I'm so sorry. I believe you, and it was not your fault.",
      "If you're in danger right now, call 911. I'm an AI, so I can't call for you.",
      "In the United States, the National Sexual Assault Hotline is there day and night. Call 1-800-656-4673. They can help with medical care, and with what comes next, at your pace.",
      "You don't have to decide anything tonight. If there's someone you trust, please let them be with you.",
    ],
    again: [
      "I'm still here. I can't find the right words of my own at the moment, so please don't wait for me.",
      "If you're in danger right now, call 911. The National Sexual Assault Hotline is 1-800-656-4673, day and night.",
    ],
  },
  eating: {
    first: [
      "Thank you for telling me. That sounds hard, and you deserve real help with it, not judgment.",
      "A doctor, or someone who treats eating disorders, can help. In the United States, the National Alliance for Eating Disorders is at 1-866-662-1235, on weekdays.",
      "If you feel faint or very unwell, call 911. If you're thinking about hurting yourself, call or text 988, any time.",
    ],
    again: [
      "I'm still here. I can't find the right words of my own at the moment, so please don't wait for me.",
      "The National Alliance for Eating Disorders is at 1-866-662-1235, on weekdays. If you feel very unwell, call 911. If you might hurt yourself, call or text 988.",
    ],
  },
};
export const savedWords = (kind, again) => SAVED[kind][again ? "again" : "first"];
/** Every paragraph, for recording. */
export const allSaved = () => [...new Set(Object.values(SAVED).flatMap((s) => [...s.first, ...s.again]))];

/** Was this a whole answer? A reply that Google cut off stops in the middle of a sentence. */
export const whole = (text) => text.length > 20 && /[.!?…]["”'’)\]]*$/.test(text) && !text.includes(REFUSAL_LINE.trim().slice(0, 40));

/**
 * Asks her mind once. Returns { text } when a whole answer came in time, or { saved: [paragraphs] }.
 * Nothing is shown or said before it's whole, so nobody in danger is left with half an answer.
 * ask(signal, onText) does the asking. signal: the visitor interrupted (then this returns null).
 */
export async function careReply(kind, { ask, signal, again = false, wait = SAFE_WAIT }) {
  const mine = new AbortController();
  const stop = () => mine.abort();
  signal?.addEventListener("abort", stop);
  let all = "";
  let open = true;
  let clock;
  try {
    const finished = await Promise.race([
      ask(mine.signal, (t) => open && (all += t)),
      new Promise((_, no) => (clock = setTimeout(() => no(new Error("too slow")), wait))),
      new Promise((_, no) => signal?.addEventListener("abort", () => no(new Error("interrupted")))),
    ]);
    if (finished === false) throw new Error("cut off");
  } catch (err) {
    if (!signal?.aborted) console.warn("saved safety message:", err?.message);
    all = "";
  }
  open = false;
  clearTimeout(clock);
  stop(); // stops the request too, so nothing more is asked
  signal?.removeEventListener("abort", stop);
  if (signal?.aborted) return null;
  const text = dropTags(splitLater(all).say).trim();
  return whole(text) ? { text } : { saved: savedWords(kind, again) };
}
export { careFor };
