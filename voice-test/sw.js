// Test page only. Two jobs: let the voice use several processor cores (the two headers),
// and hand out the voice engine's files as if they lived here, so its helpers may start.
const ENGINE = "https://cdn.jsdelivr.net/npm/phonon-tts@0.10.2/";
const HERE = new URL("engine/", self.location.href).href;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || !req.url.startsWith(self.location.origin)) return;
  const engine = req.url.startsWith(HERE);
  const got = engine ? fetch(ENGINE + req.url.slice(HERE.length)) : fetch(req.url, { cache: "no-cache" });
  e.respondWith(
    got.then((res) => {
      const h = new Headers(res.headers);
      h.set("Cross-Origin-Opener-Policy", "same-origin");
      h.set("Cross-Origin-Embedder-Policy", "require-corp");
      h.set("Cross-Origin-Resource-Policy", "same-origin");
      if (engine) h.delete("Content-Encoding"), h.delete("Content-Length");
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
    }),
  );
});
