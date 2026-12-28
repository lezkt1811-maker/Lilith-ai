# Lilith's voice

She has one voice, "Lilith 4", chosen by Katy on December 28, 2026. It's the same on every device.

- `lilith.safetensors` is her voice as [Pocket TTS](https://huggingface.co/kyutai/pocket-tts) hears it: 17 seconds of a clip we made
  ourselves with computer voices (a mix of three from [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), Apache-2.0). No real person was copied.
- `config.json` describes the model to the engine.
- The model, Pocket TTS by Kyutai (CC BY 4.0, 8-bit copy by lmz), and its tokenizer come from Hugging Face. The visitor's browser keeps them.
- The engine, [Phonon](https://github.com/gradium-ai/phonon) 0.10.2 by Gradium (Apache-2.0 or MIT), comes from jsDelivr through `../../coi-sw.js`, which keeps it.

`../lines.json` and `../v5-*.mp3` are her quick opening lines, recorded in the same voice. `../words.txt` is how common words sound, for her lips
(made with espeak-ng). The voices she had before are in the branch `backup-before-fast-lilith`.
