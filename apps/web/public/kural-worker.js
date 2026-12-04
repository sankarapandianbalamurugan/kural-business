/* global self, caches, fetch, Response, URL */
const CACHE = "kural-static-v018-1";
const OFFLINE = "/offline.html";
const ICONS = ["/icon-192.png", "/icon-512.png", "/kural-logo.png"];
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll([OFFLINE, ...ICONS])),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      await Promise.all(
        (await caches.keys())
          .filter((name) => name.startsWith("kural-static-") && name !== CACHE)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("message", (event) => {
  if (event.data === "ACTIVATE_UPDATE") event.waitUntil(self.skipWaiting());
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    request.headers.has("Authorization")
  )
    return;
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(
        async () => (await caches.match(OFFLINE)) || Response.error(),
      ),
    );
    return;
  }
  if (
    url.search ||
    (!ICONS.includes(url.pathname) &&
      !/^\/assets\/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{6,}\.(js|css|woff2|png|svg)$/.test(
        url.pathname,
      ))
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (
        response.ok &&
        response.type === "basic" &&
        !response.redirected &&
        !/private|no-store/i.test(response.headers.get("Cache-Control") || "")
      ) {
        try {
          await cache.put(request, response.clone());
        } catch {
          // Cache quota or an uncacheable response must not block the live asset.
        }
      }
      return response;
    })(),
  );
});
