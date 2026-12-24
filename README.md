# 🌙 Lilith AI

Video-call a **live Lilith**. She listens, talks back out loud, and knows her own story, from the night spirits of Mesopotamia to the garden, the Red Sea and the women who took her name back. She works just like [Medusa](https://github.com/lezkt1811-maker/Medusa-Chatbot), with her own face, voice and background.

- **Hands-free voice conversation.** Just talk. Tap her (or press `Esc`) to interrupt.
- **A living portrait.** Her lips follow her voice, she blinks, her hair drifts, and the moon behind her glows while she thinks.
- **Her knowledge.** Lilitu, the huluppu tree, Isaiah, the Alphabet of Ben Sira, Kabbalah, the feminist reclaiming, Lilith and Eve, Black Moon Lilith, and the 13-sign sky with Ophiuchus. She says which parts are text, which are debated and which are modern.
- **Live captions**, typing instead of talking, an optional camera, and **AI vs AI mode** so she can talk with Medusa.

## Use it

**https://lezkt1811-maker.github.io/Lilith-ai/**

Each visitor pastes their own free **Groq API key** (no credit card, [console.groq.com/keys](https://console.groq.com/keys)). She uses it to think, hear and speak. An Anthropic key is optional: with it she thinks with Claude and can see the camera. Keys stay in that visitor's browser and go only to Groq and Anthropic. Without a Groq voice she uses Kokoro, a free voice made on the device (slower; about 90 MB, once).

To publish: **Settings → Pages → Deploy from a branch → `main` / `(root)`**.

## What's here

```
index.html            Sends visitors to public/
public/prompt.js      Her personality and knowledge  ← edit this to change her
public/lilith.js      Her moving portrait (positions of eyes, mouth and moons are in F at the top)
public/lilith.jpg     Her portrait · hair-mask.png (what ripples) · backdrop.jpg (sides on wide screens)
public/app.js         The call: listening, replying, speaking, interrupting, camera
public/claude.js      Her brain: Groq's free models, or Claude with an Anthropic key
public/voice.js       Her voice (Groq Orpheus or Kokoro) · ears.js: her hearing
server/               Optional Node server that keeps the keys private (npm install && npm start)
classic/              The original text-chat Lilith, with memory and modes; needs no key
worker/               The Cloudflare Worker that classic Lilith uses
docs/lilith-persona.md  Who she is
```

Lilith is an AI character and says so if you sincerely ask. Astrology here is for reflection.
