const CACHE_NAME = "beboss-blockless-games-v1";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./games.json",
  "./manifest.json"
];

// Install: cache core shell files (skip individual failures so install still succeeds)
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        CORE_ASSETS.map(async (url) => {
          try {
            const res = await fetch(url, { cache: "no-cache" });
            if (res.ok) await cache.put(url, res);
          } catch (_) {
            // Ignore missing/unreachable files during install
          }
        })
      );
    }).then(() => self.skipWaiting())
  );
});

// Activate: remove older Beboss Blockless caches and take control immediately
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith("beboss-blockless-") && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

// Fetch: handle same-origin GET requests for offline support
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isCore =
    url.pathname === "/" ||
    url.pathname.endsWith("/index.html") ||
    url.pathname.endsWith("/games.json") ||
    url.pathname.endsWith("/manifest.json");

  if (isCore) {
    // Network-first for shell & catalog so updates show when online
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }))
    );
    return;
  }

  // Cache-first for game HTML files so cached games load instantly offline
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});

// Message: allow the secret Dev Menu to trigger full offline caching
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "CACHE_ALL" || !Array.isArray(data.urls)) return;

  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      let cached = 0;
      const total = data.urls.length;
      for (const rawUrl of data.urls) {
        try {
          const res = await fetch(rawUrl, { cache: "no-store" });
          if (res.ok) {
            await cache.put(rawUrl, res);
            cached++;
          }
        } catch (_) {
          // Continue caching remaining files
        }
        if (event.source) {
          event.source.postMessage({
            type: "CACHE_PROGRESS",
            cached,
            total
          });
        }
      }
      if (event.source) {
        event.source.postMessage({
          type: "CACHE_DONE",
          cached,
          total
        });
      }
    })
  );
});