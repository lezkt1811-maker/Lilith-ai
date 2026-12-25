# 🌙 Lilith AI

Video-call a **live Lilith**. She listens, talks back out loud, and knows her own story, from the night spirits of Mesopotamia to the garden, the Red Sea and the women who took her name back. She works just like [Medusa](https://github.com/lezkt1811-maker/Medusa-Chatbot), with her own face, voice and background.

- **Live show mode.** Open `public/?live` for TikTok LIVE and the like: a clean picture, big captions, and a small bar where the host passes her viewers' comments. How she behaves on stage is `rooms.live` in `public/mind/guide.json`.
- **Uninvited Commentary Mode.** When a call goes quiet, she says one unnecessary thing. Turn it off or tune it under 🔊. Her comic side is written in `public/mind/guide.json`, her spare lines in `public/banter.js`.
- **Hands-free voice conversation.** Just talk. Tap her (or press `Esc`) to interrupt.
- **A living portrait.** Her lips form the actual sounds she says, she nods and blinks, her green cat eyes blaze red when she's angry, she has fangs and a snake tongue that flicks out as she talks, and fire burns behind her. The 🔥 button sets her ablaze any time.
- **Her knowledge.** Lilitu, the huluppu tree, Isaiah, the Alphabet of Ben Sira, Kabbalah, the feminist reclaiming, Lilith and Eve, Black Moon Lilith, and the 13-sign sky with Ophiuchus. She says which parts are text, which are debated and which are modern.
- **🔮 Read my wheel.** Add 2 StarChart13 screenshots (planet list and wheel) and she reads the chart, Black Moon Lilith included. Pictures are read once and not stored.
- **✦ Explore.** Lilith's Wisdom, the Shadow Mirror, Letters to Lilith, A Question for the Soul, the Lilith Library, the book, Star Chart 13 and the written conversation. All of them lead into the same conversation with her.
- **🔥 The Wrath of Lilith.** Flames rise around her while she speaks about documented wrongs done to women, and fade when the subject changes. ⚙️ has a calm-effects switch, and it follows the phone's reduce-motion setting.
- **Real help.** If someone mentions danger, abuse, suicide or an eating disorder, she drops the act and the right phone numbers appear on screen.
- **Live captions**, typing instead of talking, an optional camera, and **AI vs AI mode** so she can talk with Medusa.

## Use it

**https://lezkt1811-maker.github.io/Lilith-ai/**

No key or sign-up needed. Her free brain is a Cloudflare Worker (`worker/lilith-worker.js`, deployed as `lilith-ai`). She thinks with Google Gemini's free tier, and switches to Cloudflare's free AI when that reaches its daily limit. Her voice is Hera, a grown American woman, made by the Worker with Cloudflare's free allowance. She shares it with Medusa, and `VOICE_LETTERS_A_DAY` stops them before it runs out. After that she uses the voice built into the visitor's phone, pitched lower, until midnight UTC; a device without one makes her voice itself (a 96 MB download, slower). Her fixed lines are kept in the database the first time she says them.

The Gemini key is a secret named `GEMINI_API_KEY` on the `lilith-ai` Worker. Never put it in this repo. To stay at $0, keep billing off in the Google project that holds it.

To publish: **Settings → Pages → Deploy from a branch → `main` / `(root)`**.

## What's here

```
index.html            Sends visitors to public/
public/mind/persona.txt     Who she is and how she talks   <- edit this to change her
public/mind/library.json    Lilith, archetypes, women's history
public/mind/astrology.json  Star Chart 13: signs, houses, Ophiuchus, planets, aspects
public/mind/guide.json      What each Explore room does, and what to do when someone needs help
public/mind/book.json       The book: Amazon link, description, cover  <- change the link here
public/mind/site.json       Star Chart 13 links and buttons
public/mind.js              Picks the few pages she needs for each reply
public/rooms.js             The Explore screens · fire.js: her flames
public/lilith.js      Her moving portrait (positions of eyes and mouth are in F at the top)
public/lilith.webp    Her portrait, cut out
public/chamber.jpg    Her chamber, behind her
public/lips.js        Turns the sounds she says into mouth shapes · mesh.js bends the painting
public/sky.js         Exact 13-sign dates, worked out by code · say.js: how words are pronounced
public/app.js         The call: listening, replying, speaking, interrupting, camera
public/chart.js       Works out signs, houses and aspects from a chart screenshot
public/claude.js      Talks to her brain · voice.js: her voice · ears.js: her hearing
worker/lilith-worker.js  Her free brain (Cloudflare Worker)
server.js             Optional Node server that keeps the keys private (npm install && npm start)
```

Lilith is an AI character and says so if you sincerely ask. Astrology here is for reflection.

Changes to the files in `public/mind/` reach her within about 15 minutes; the Worker rereads them.
