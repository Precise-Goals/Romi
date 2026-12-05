const CACHE_NAME = "romi-v1";

const SHELL_URLS = [
  "/",
  "/start",
  "/home",
  "/explore",
  "/saathi",
  "/trips",
  "/safety",
];

const DATA_URLS = [
  "/data/metro.json",
  "/data/stations.geojson",
  "/data/places.geojson",
  "/data/hospitals.geojson",
  "/data/police.geojson",
  "/data/stays.geojson",
];

const PRECACHE_URLS = [...SHELL_URLS, ...DATA_URLS];

function isCacheFirstAsset(pathname) {
  if (
    pathname.startsWith("/data/") &&
    (pathname.endsWith(".json") || pathname.endsWith(".geojson"))
  ) {
    return true;
  }
  if (pathname.startsWith("/icons/") || pathname.startsWith("/worklets/")) {
    return true;
  }
  return false;
}

function offlineApiResponse() {
  return new Response(
    JSON.stringify({
      error: {
        code: "OFFLINE",
        message: "You are offline. Reconnect and retry.",
      },
    }),
    {
      status: 503,
      headers: {
        "Content-Type": "application/json",
      },
    },
  );
}

function normalizeCachedResponse(response) {
  if (!response || !response.redirected) {
    return response;
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await Promise.allSettled(
        PRECACHE_URLS.map(async (url) => {
          try {
            const response = await fetch(url, { cache: "reload" });
            if (response.ok) {
              await cache.put(url, normalizeCachedResponse(response));
            }
          } catch {
            // Individual precache failure should not prevent SW installation
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

async function handleApiRequest(request) {
  try {
    // NEVER cache /api/* responses so auth/PII/secrets never enter CacheStorage
    return await fetch(request);
  } catch {
    return offlineApiResponse();
  }
}

async function handleCacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) {
    return cached;
  }

  const networkResponse = await fetch(request);
  if (networkResponse && networkResponse.ok && networkResponse.type === "basic") {
    await cache.put(request, networkResponse.clone());
  }
  return networkResponse;
}

async function handleNavigationRequest(request) {
  try {
    return await fetch(request);
  } catch {
    const cache = await caches.open(CACHE_NAME);
    const directMatch = await cache.match(request, { ignoreSearch: true });
    if (directMatch) {
      return normalizeCachedResponse(directMatch);
    }

    for (const fallbackUrl of ["/home", "/start", "/"]) {
      const fallback = await cache.match(fallbackUrl);
      if (fallback) {
        return normalizeCachedResponse(fallback);
      }
    }

    return new Response(
      "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Romi — Offline</title></head><body style=\"margin:0;background:#0A0914;color:#F4F4FA;font-family:sans-serif;display:grid;place-items:center;min-height:100dvh;padding:24px;text-align:center\"><div><h1>You are offline</h1><p>Reconnect to continue using Romi.</p></div></body></html>",
      {
        status: 503,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      },
    );
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    event.respondWith(handleApiRequest(request));
    return;
  }

  if (isCacheFirstAsset(url.pathname)) {
    event.respondWith(handleCacheFirst(request));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(handleNavigationRequest(request));
  }
});
