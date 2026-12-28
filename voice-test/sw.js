// Test page only. Two jobs: let the voice use several processor cores (the two headers),
// and hand out the voice engine's files as if they lived here, so its helpers may start.
const ENGINE = "https://cdn.jsdelivr.net/npm/phonon-tts@0.10.2/";
const HERE = new URL("engine/", self.location.href).href;
// Lets the test page ask how much memory the voice engine holds.
const METER = `
{ let held; const M = WebAssembly.Memory;
  WebAssembly.Memory = class extends M { constructor(d) { super(d); held = this; } };
  for (const f of ["instantiate", "instantiateStreaming"]) { const go = WebAssembly[f]; WebAssembly[f] = async (...a) => { const r = await go.apply(WebAssembly, a); held ??= (r.instance ?? r).exports?.memory; return r; }; }
  const c = new BroadcastChannel("voice-test-memory"); c.onmessage = (e) => e.data === "ask" && held && c.postMessage(held.buffer.byteLength); }
`;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || !req.url.startsWith(self.location.origin)) return;
  const engine = req.url.startsWith(HERE);
  const got = engine ? fetch(ENGINE + req.url.slice(HERE.length)) : fetch(req.url, { cache: "no-cache" });
  e.respondWith(
    got.then(async (res) => {
      const h = new Headers(res.headers);
      h.set("Cross-Origin-Opener-Policy", "same-origin");
      h.set("Cross-Origin-Embedder-Policy", "require-corp");
      h.set("Cross-Origin-Resource-Policy", "same-origin");
      if (engine) h.delete("Content-Encoding"), h.delete("Content-Length");
      const body = req.url === HERE + "worker.js" && res.ok ? (await res.text()) + METER : res.body;
      return new Response(body, { status: res.status, statusText: res.statusText, headers: h });
    }),
  );
});
