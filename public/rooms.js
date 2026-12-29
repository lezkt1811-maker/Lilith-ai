// Everything behind "Explore": Lilith's Wisdom, the Shadow Mirror, letters, the library, the book,
// the chart page and the written conversation. They all lead into the same conversation with her.
import { withLink } from "./meet.js";
import { fireOf } from "./mind.js";

/** Days since 1970 on the visitor's own calendar: the daily page changes at their midnight. */
export const dayNumber = (d = new Date()) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
const INJUSTICE = "Silenced, then found"; // she burns when she tells these

const el = (tag, props = {}, ...kids) => {
  const { dataset, ...rest } = props;
  const n = Object.assign(document.createElement(tag), rest);
  if (dataset) Object.assign(n.dataset, dataset);
  n.append(...kids.filter(Boolean));
  return n;
};
const link = (href, text, className = "big") => el("a", { href, className, target: "_blank", rel: "noopener", textContent: text });

/** Copies text, then shows it worked on the button that was tapped. */
export async function copyText(text, button) {
  const label = (button.dataset.label ||= button.textContent);
  let done = await navigator.clipboard?.writeText(text).then(() => true, () => false);
  if (!done) {
    // older browsers, and browsers inside other apps
    const area = el("textarea", { value: text, readOnly: true, className: "copy-area" });
    (button.closest("dialog") || document.body).append(area);
    area.select();
    area.setSelectionRange(0, text.length);
    try {
      done = document.execCommand("copy");
    } catch {}
    area.remove();
    button.focus({ preventScroll: true });
  }
  button.textContent = done ? "✓ Copied" : "Couldn’t copy · hold the text to select it";
  clearTimeout(button.timer);
  button.timer = setTimeout(() => (button.textContent = label), 2500);
}
/** The whole conversation as plain text. */
export const chatText = (log) => log.map((m) => `${m.who === "you" ? "You" : "Lilith"}: ${m.text}`).join("\n\n");

export function initRooms({ dialog, loadMind, begin, sendLetter, readAloud, getLog }) {
  const body = dialog.querySelector(".room-body");
  const title = dialog.querySelector("h2");
  const back = dialog.querySelector(".room-back");
  let writing = null; // the letter being answered, so it can be stopped
  let lastSoul = -1;

  const go = (id, n, text, fire = false) => {
    dialog.close();
    begin(text, { id, n, ...(fire && { fire: text }) }); // the first thing said here lights her fire
  };
  const show = (heading, nodes, home = true) => {
    title.textContent = heading;
    back.hidden = !home;
    body.replaceChildren(...nodes);
    body.scrollTop = 0;
  };
  const p = (textContent, className = "") => el("p", { textContent, className });
  const button = (textContent, onclick, className = "choice") => el("button", { type: "button", textContent, onclick, className });

  const views = {
    home({ guide, site, library }) {
      const card = (icon, name, line, onclick) =>
        el("button", { type: "button", className: "card", onclick }, el("span", { className: "icon", textContent: icon, ariaHidden: "true" }), el("span", {}, el("strong", { textContent: name }), el("small", { textContent: line })));
      const r = guide.rooms;
      const found = discovery(library);
      show("Explore with Lilith", [
        card(r.daily.icon, r.daily.name, r.daily.line, () => open("daily")),
        card("🗝️", "Today’s discovery", found.title, () => open("library", library.indexOf(found))),
        card("🗣️", "Ask Lilith", "Talk about anything at all", () => go("", 0, "")),
        card(r.wisdom.icon, r.wisdom.name, r.wisdom.line, () => open("wisdom")),
        card(r.mirror.icon, r.mirror.name, r.mirror.line, () => open("mirror")),
        card(r.letters.icon, r.letters.name, r.letters.line, () => open("letters")),
        card(r.soul.icon, r.soul.name, r.soul.line, () => {
          const n = r.soul.topics.length;
          let i = Math.floor(Math.random() * n);
          if (i === lastSoul) i = (i + 1) % n;
          lastSoul = i;
          go("soul", i, r.soul.say);
        }),
        card(r.library.icon, r.library.name, r.library.line, () => open("library")),
        card("📖", "The book", "The Gospel of Lilith and Eve", () => open("book")),
        card(site.blueprint.icon, site.blueprint.name, site.blueprint.line, () => open("site")),
        card("💬", "Our conversation", "Read back what you two said", () => open("log")),
      ], false);
    },
    topics({ guide }, id) {
      const r = guide.rooms[id];
      show(r.name, [
        p(id === "mirror" ? "She asks one question at a time. There are no wrong answers, and you can stop whenever you like. Which pattern do you want to look at?" : "What’s on your mind?"),
        ...r.topics.map((t, n) => button(t[0].toUpperCase() + t.slice(1), () => go(id, n, r.say.replace("{t}", t)))),
      ]);
    },
    letters({ guide }) {
      const text = el("textarea", { rows: 9, maxLength: 3500, placeholder: "Dear Lilith…", ariaLabel: "Your letter" });
      const note = p("", "note");
      note.setAttribute("role", "status");
      const reply = el("div", { className: "letter", hidden: true });
      const after = el("div", { className: "after", hidden: true });
      const send = button("Send your letter", async () => {
        const letter = text.value.trim();
        if (!letter) return text.focus();
        writing?.abort();
        const mine = (writing = new AbortController());
        send.disabled = true;
        after.hidden = true;
        reply.hidden = false;
        reply.textContent = "";
        note.textContent = "She’s reading it…";
        try {
          const answer = await sendLetter(letter, mine.signal, (all) => {
            note.textContent = "";
            reply.textContent = all;
          });
          after.replaceChildren(
            button("🔊 Hear her read it", () => (dialog.close(), readAloud(answer))),
            button("🗣️ Talk with her about it", () => (dialog.close(), begin("I wrote you that letter. Can we talk about it?", { id: "" }, { keep: true }))),
          );
          after.hidden = false;
        } catch (err) {
          if (mine.signal.aborted) return;
          reply.hidden = !reply.textContent;
          note.textContent = err.message || "She couldn’t answer just now. Your letter is still here; try again in a moment.";
        } finally {
          if (writing === mine) send.disabled = false;
        }
      }, "big");
      show(guide.rooms.letters.name, [
        p("Write what’s hard to say out loud. She’ll write back."),
        text,
        send,
        note,
        reply,
        after,
        p("How private is this? Your letter isn’t saved by this page, and it’s gone when you close it. To answer, it’s sent to Google’s Gemini or Cloudflare’s AI, and Google may review messages sent to its free service. So leave out real names, addresses and anything that could identify you. If someone checks your phone, use a device they can’t see.", "fine"),
      ]);
    },
    daily(mind) {
      const day = dayNumber();
      const f = fireOf(mind, day);
      const r = mind.guide.rooms.daily;
      const part = (label, text, fire, ...rest) => el("section", { className: `ember${fire ? " lit" : ""}` }, el("small", { textContent: label }), p(text), ...rest);
      const more = ({ page }) => {
        const at = page ? mind.library.findIndex((x) => x.id === page) : -1;
        return at > -1 ? button("Read more, with sources", () => open("library", at)) : null;
      };
      show(r.name, [
        p(new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }), "sub"),
        part("A thought", f.thought),
        part(`A woman: ${f.woman.name}`, f.woman.text, f.woman.fire, more(f.woman)),
        part("They left this out", f.fact.text, f.fact.fire, more(f.fact)),
        part("Think for yourself", f.question),
        button("🔊 Hear Lilith read it", () => (dialog.close(), readAloud([
          { text: f.thought, fire: false },
          { text: `Today's woman: ${f.woman.name}. ${f.woman.text}`, fire: !!f.woman.fire },
          { text: f.fact.text, fire: !!f.fact.fire },
          { text: `And a question. ${f.question}`, fire: false },
        ], "deep")), "big"),
        button("🗣️ Talk with her about it", () => go("daily", day, r.say), "big second"),
        p("A new one every day at midnight. No account, and nothing about you is saved.", "fine"),
      ]);
    },
    library({ library, guide }, at) {
      const groups = Map.groupBy ? Map.groupBy(library, (x) => x.group) : library.reduce((m, x) => m.set(x.group, [...(m.get(x.group) || []), x]), new Map());
      const find = el("input", { type: "search", placeholder: "Search: Ophiuchus, 13th house, Eve…", ariaLabel: "Search the library" });
      const list = el("div");
      const entry = (x) =>
        el("details", { className: "entry" },
          el("summary", {}, el("strong", { textContent: x.title }), el("small", { textContent: x.kind })),
          p(x.text),
          x.sources?.length ? el("p", { className: "sources" }, "Sources: ", ...x.sources.flatMap((s, i) => [i ? " · " : "", s.url ? link(s.url, s.name, "") : s.name])) : null,
          button("Ask her about this", () => go("library", library.indexOf(x), `Tell me about this: ${x.title}.`, x.group === INJUSTICE)));
      const draw = () => {
        const q = find.value.trim().toLowerCase();
        if (q) {
          const hits = library.filter((x) => `${x.title} ${x.kind} ${x.text}`.toLowerCase().includes(q));
          list.replaceChildren(...(hits.length ? hits.map(entry) : [p("Nothing under that name. Ask her instead; she may know.")]));
        } else list.replaceChildren(...[...groups].map(([name, items]) => el("details", { className: "group" }, el("summary", { textContent: `${name} (${items.length})` }), ...items.map(entry))));
      };
      find.oninput = draw;
      draw();
      show(guide.rooms.library.name, [p(`${library.length} pages so far. Each one says what it is: history, myth, belief, astronomy or interpretation, and what's still argued about.`), find, list]);
      if (library[at]) {
        const one = entry(library[at]);
        one.open = true;
        list.prepend(one);
      }
    },
    book({ book, site }) {
      const cover = book.cover
        ? el("img", { className: "cover", src: book.cover, alt: `Cover of ${book.title}` })
        : el("div", { className: "cover plate", ariaHidden: "true" }, el("span", { textContent: "☾" }), el("b", { textContent: book.title }), el("small", { textContent: book.author }));
      show("The book", [
        cover,
        el("h3", { textContent: book.title }),
        book.subtitle && p(book.subtitle, "sub"),
        p(`by ${book.author}`, "sub"),
        ...book.description.map((t) => p(t)),
        link(book.amazonUrl, "Get the book on Amazon"),
        button("Ask Lilith about the book", () => go("", 0, "Tell me about your book.")),
        ...(site.guides || []).map((x) => link(x.url, x.title, "big second")), // more books and guides, listed in site.json
      ].filter(Boolean));
    },
    site({ site, library }) {
      const b = site.blueprint;
      show(b.name, [
        p(b.intro),
        ...b.pages.map((id) => library.findLast((x) => x.id === id)).map((x) => el("details", { className: "entry" }, el("summary", {}, el("strong", { textContent: x.title }), el("small", { textContent: x.kind })), p(x.text), button("Ask her about this", () => go("library", library.indexOf(x), `Tell me about this: ${x.title}.`)))),
        el("h3", { textContent: site.heading }),
        p(b.note),
        link(site.chartUrl, site.chartButton),
        link(site.readingUrl, site.readingButton, "big second"),
        p("Already have your chart? Close this and tap My wheel or sky now. She can read your birth chart, or the energy in the sky today, free."),
      ]);
    },
    log() {
      const log = getLog();
      show("Our conversation", [
        ...(log.length ? [el("div", { className: "copy-all" }, button("📋 Copy chat", (e) => copyText(chatText(getLog()), e.currentTarget), "big"))] : []),
        ...(log.length ? log.map((m) => el("div", { className: `msg ${m.who}` }, el("small", { textContent: m.who === "you" ? "You" : "Lilith" }), el("p", {}, withLink(m.text)), button("Copy", (e) => copyText(m.text, e.currentTarget), "copy-one"))) : [p("You haven’t talked yet. Close this and tap Call Lilith.")]),
        p("Kept only while this page is open.", "fine"),
      ]);
      body.scrollTop = body.scrollHeight;
    },
  };

  /** One library page a day, history and myth only. A long stride, so neighbors on the shelf don't come up in a row. */
  function discovery(library) {
    const pages = library.filter((x) => x.sources || x.group === INJUSTICE);
    return pages[(dayNumber() * 37) % pages.length];
  }

  async function open(view = "home", at) {
    if (!dialog.open) dialog.showModal();
    try {
      const mind = await loadMind();
      if (view === "wisdom" || view === "mirror") views.topics(mind, view);
      else views[view](mind, at);
    } catch {
      show("Explore with Lilith", [p("This part didn’t load. Check your connection and try again.")], false);
    }
  }
  back.onclick = () => open("home");
  dialog.querySelector(".room-close").onclick = () => dialog.close();
  dialog.addEventListener("click", (e) => e.target === dialog && dialog.close());
  dialog.addEventListener("close", () => {
    writing?.abort();
    writing = null;
  });
  return { open };
}
