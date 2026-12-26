# Vendored files

`kokoro.web.js` is the browser build of [kokoro-js](https://github.com/hexgrad/kokoro) v1.2.1 (Apache-2.0),
which bundles Transformers.js (Apache-2.0) and ONNX Runtime Web (MIT). It's used for the ONNX engine and for
turning text into speech sounds for her lips. One change: `globalThis.onnxEngine=g` shares its engine.

`voice/` is [Supertonic 2](https://github.com/supertone-inc/supertonic) (8-bit version packaged by sherpa-onnx).
`style.bin` is its fifth voice.

The script is served from this site rather than a CDN because the multi-threaded engine starts its helper
threads from this file's own URL, and browsers only allow that for same-origin files.
