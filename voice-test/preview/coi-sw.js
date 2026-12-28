// Lilith's helper on this site. Two jobs:
// 1. Turns on "cross-origin isolation" (GitHub Pages can't send the headers itself). That lets her voice use
//    several processor cores instead of one.
// 2. Hands out the voice engine's files as if they lived here, so its helpers may start, and keeps them, so
//    they're downloaded once. (Her voice itself is kept by the engine, in the cache "phonon-tts-v1".)
const VERSION = "0.10.2";
const ENGINE = [`https://cdn.jsdelivr.net/npm/phonon-tts@${VERSION}/`, `https://unpkg.com/phonon-tts@${VERSION}/`]; // the second is a spare
const KEPT = `lilith-engine-${VERSION}`;
// Chrome's gentler setting, where there is one. Safari only knows the strict one.
const EMBEDDER = self.navigator.userAgentData ? "credentialless" : "require-corp";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith("lilith-engine-") && name !== KEPT) await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);

async function engineFile(name) {
  const kept = await caches.open(KEPT).catch(() => null);
  const had = await kept?.match(name).catch(() => null);
  if (had) return had;
  let res;
  for (const home of ENGINE) {
    res = await fetch(home + name).catch(() => null);
    if (res?.ok) break;
  }
  if (!res) return Response.error();
  if (!res.ok) return res;
  const headers = new Headers({ "Content-Type": name.endsWith(".wasm") ? "application/wasm" : "text/javascript" });
  const whole = new Response(await res.arrayBuffer(), { headers });
  await kept?.put(name, whole.clone()).catch(() => {});
  return whole;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return; // API calls (POST) go straight to the network
  if (req.cache === "only-if-cached" && req.mode !== "same-origin") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.includes("/api/")) return;
  const scope = new URL(self.registration.scope).pathname + "engine/";
  const engine = url.pathname.startsWith(scope) && url.pathname.slice(scope.length);
  // Everything else: revalidate with the server every time (cheap 304s), so updates show up immediately
  // instead of after GitHub Pages' 10-minute cache.
  const fresh = engine ? engineFile(engine) : req.mode === "navigate" ? fetch(req.url, { cache: "no-cache" }) : fetch(new Request(req, { cache: "no-cache" }));
  e.respondWith(
    fresh.then((res) => {
      if (!res || res.status === 0 || res.type === "opaqueredirect") return res;
      const headers = new Headers(res.headers);
      headers.set("Cross-Origin-Opener-Policy", "same-origin");
      headers.set("Cross-Origin-Embedder-Policy", EMBEDDER);
      headers.set("Cross-Origin-Resource-Policy", "cross-origin");
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
    }),
  );
});
