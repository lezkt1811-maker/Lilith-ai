// Temporary speed test. Makes three lines in the new voice and times them.
const HF = "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/onnx/";
const KINDS = { cpu: ["model_quantized.onnx", "wasm", 92361116], gpu: ["model_fp16.onnx", "webgpu", 163234740] };
const say = (m, t) => self.postMessage(m, t || []);
async function file(name, total) {
  const store = await caches.open("lilith-voice-test").catch(() => null);
  const had = await store?.match(HF + name).catch(() => null);
  if (had) return new Uint8Array(await had.arrayBuffer());
  const res = await fetch(HF + name);
  if (!res.ok) throw new Error("download " + res.status);
  const parts = [];
  let got = 0;
  for (const r = res.body.getReader(); ; ) {
    const { done, value } = await r.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    say({ type: "progress", p: Math.min(99, Math.round((got / total) * 100)) });
  }
  const all = new Uint8Array(got);
  let at = 0;
  for (const p of parts) all.set(p, at), (at += p.length);
  await store?.put(HF + name, new Response(all)).catch(() => {});
  return all;
}
self.onmessage = async ({ data: kind }) => {
  try {
    const [name, device, size] = KINDS[kind];
    if (device === "webgpu") {
      const a = await navigator.gpu?.requestAdapter();
      if (!a) throw new Error("this phone's browser has no graphics speed-up");
      if (!a.features.has("shader-f16")) throw new Error("this phone's graphics can't run the faster version");
    }
    const [lines] = await Promise.all([fetch("lines.json").then((r) => r.json()), import(new URL("./kokoro.web.js", import.meta.url).href)]);
    const bytes = await file(name, size);
    say({ type: "status", text: "Getting ready…" });
    const { InferenceSession, Tensor } = self.onnxEngine;
    const s = await InferenceSession.create(bytes, { executionProviders: [device] });
    const make = async (l) => {
      const t0 = performance.now();
      const out = await s.run({ input_ids: new Tensor("int64", BigInt64Array.from(l.ids, BigInt), [1, l.ids.length]), style: new Tensor("float32", Float32Array.from(l.style), [1, 256]), speed: new Tensor("float32", new Float32Array([0.906]), [1]) });
      const w = Object.values(out)[0];
      const audio = new Float32Array(await (w.getData ? w.getData() : w.data));
      let peak = 0;
      for (const v of audio) peak = Math.max(peak, Math.abs(v));
      if (!(peak > 0.02 && peak < 4)) throw new Error("no real sound came out");
      return { audio, ms: performance.now() - t0 };
    };
    for (const l of lines) await make(l); // the first time is always slow
    for (const l of lines) {
      const { audio, ms } = await make(l);
      say({ type: "line", text: l.text, audio, ms, pace: ms / 1000 / (audio.length / 23040) }, [audio.buffer]);
    }
    say({ type: "done", threads: self.crossOriginIsolated ? navigator.hardwareConcurrency : 1 });
  } catch (err) {
    say({ type: "error", message: String(err?.message || err).slice(0, 200) });
  }
};
