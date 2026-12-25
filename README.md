# 🌙 Lilith AI

Video-call a **live Lilith**. She listens, talks back out loud, and knows her own story, from the night spirits of Mesopotamia to the garden, the Red Sea and the women who took her name back. She works just like [Medusa](https://github.com/lezkt1811-maker/Medusa-Chatbot), with her own face, voice and background.

- **Hands-free voice conversation.** Just talk. Tap her (or press `Esc`) to interrupt.
- **A living portrait.** Her lips form the actual sounds she says, she nods and blinks, her green cat eyes turn burning red when she's angry, her hair drifts, and her crescent crown lights up while she thinks.
- **Her knowledge.** Lilitu, the huluppu tree, Isaiah, the Alphabet of Ben Sira, Kabbalah, the feminist reclaiming, Lilith and Eve, Black Moon Lilith, and the 13-sign sky with Ophiuchus. She says which parts are text, which are debated and which are modern.
- **🔮 Read my wheel.** Add 2 StarChart13 screenshots (planet list and wheel) and she reads the chart, Black Moon Lilith included. Pictures are read once and not stored.
- **Live captions**, typing instead of talking, an optional camera, and **AI vs AI mode** so she can talk with Medusa.

## Use it

**https://lezkt1811-maker.github.io/Lilith-ai/**

No key or sign-up needed. Her free brain is a Cloudflare Worker (`worker/lilith-worker.js`, deployed as `lilith-ai`). She thinks with Google Gemini's free tier, and switches to Cloudflare's free AI when that reaches its daily limit. She speaks with Cloudflare's fast voice. It has a free daily amount shared with Medusa; when that's used up she switches to Kokoro, a free voice that downloads once (about 90 MB) and runs on the visitor's own device.

The Gemini key is a secret named `GEMINI_API_KEY` on the `lilith-ai` Worker. Never put it in this repo. To stay at $0, keep billing off in the Google project that holds it.

To publish: **Settings → Pages → Deploy from a branch → `main` / `(root)`**.

## What's here

```
index.html            Sends visitors to public/
public/prompt.js      Her personality and knowledge  ← edit this to change her
public/lilith.js      Her moving portrait (positions of eyes and mouth are in F at the top)
public/lilith.jpg     Her portrait
public/lips.js        Turns the sounds she says into mouth shapes · mesh.js bends the painting
public/sky.js         Exact 13-sign dates, worked out by code · say.js: how words are pronounced
public/app.js         The call: listening, replying, speaking, interrupting, camera
public/chart.js       Works out signs, houses and aspects from a chart screenshot
public/claude.js      Talks to her brain · voice.js: her voice · ears.js: her hearing
worker/lilith-worker.js  Her free brain (Cloudflare Worker)
server.js             Optional Node server that keeps the keys private (npm install && npm start)
```

Lilith is an AI character and says so if you sincerely ask. Astrology here is for reflection.
