// Turns on "cross-origin isolation" for this site (GitHub Pages can't send the headers itself).
// That lets Lilith's voice model use every CPU core instead of one, so she speaks without pauses.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return; // API calls (POST) go straight to the network
  if (req.cache === "only-if-cached" && req.mode !== "same-origin") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.includes("/api/")) return;
  // Revalidate with the server every time (cheap 304s), so updates show up immediately
  // instead of after GitHub Pages' 10-minute cache.
  const fresh = req.mode === "navigate" ? fetch(req.url, { cache: "no-cache" }) : fetch(new Request(req, { cache: "no-cache" }));
  e.respondWith(
    fresh.then((res) => {
      if (!res || res.status === 0 || res.type === "opaqueredirect") return res;
      const headers = new Headers(res.headers);
      headers.set("Cross-Origin-Opener-Policy", "same-origin");
      headers.set("Cross-Origin-Embedder-Policy", "credentialless");
      headers.set("Cross-Origin-Resource-Policy", "cross-origin");
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
    }),
  );
});
