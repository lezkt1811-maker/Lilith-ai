# Vendored files

`kokoro.web.js` is the browser build of [kokoro-js](https://github.com/hexgrad/kokoro) v1.2.1 (Apache-2.0),
which bundles Transformers.js (Apache-2.0) and ONNX Runtime Web (MIT). It's used for the ONNX engine and for
turning text into speech sounds for her lips. One change: `globalThis.onnxEngine=g` shares its engine.

`voice/` is [Supertonic 3](https://github.com/supertone-inc/supertonic) (8-bit version packaged by sherpa-onnx).
`style-american.bin` is its first voice (American; the fifth, used before, has an English accent). In the `.onnx`
files the 8-bit weights are unpacked with plain Cast/Sub/Mul steps, so the engine does that once, at load.

The script is served from this site rather than a CDN because the multi-threaded engine starts its helper
threads from this file's own URL, and browsers only allow that for same-origin files.
