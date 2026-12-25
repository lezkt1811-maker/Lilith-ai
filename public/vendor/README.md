# Vendored files

`kokoro.web.js` is the browser build of [kokoro-js](https://github.com/hexgrad/kokoro) v1.2.1
(Apache-2.0), which bundles Transformers.js (Apache-2.0) and ONNX Runtime Web (MIT).

`lilith-voice.onnx` is Kokoro v1.0 (Apache-2.0) with its weights stored in 8 and 16 bits, run at full
precision, and most of the silence around each line left out.

`af_heart.bin` is Kokoro's "Heart" voice (Apache-2.0).

The script is served from this site rather than a CDN because the multi-threaded voice engine starts its
helper threads from this file's own URL, and browsers only allow that for same-origin files.
