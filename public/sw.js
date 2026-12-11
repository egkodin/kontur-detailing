const cacheName = "detailing-public-v5";
const siteFiles = ["/offline.html", "/offline.css", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png"];
const studioPath = /^(?:\/|\/studio\/[a-z\d-]+\/?)$/;

async function savePage(cache, request, response) {
  await cache.put(request, response.clone());
  const markup = await response.text();
  const assets = [...markup.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1]);
  await Promise.allSettled(assets.map((asset) => cache.add(asset)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(siteFiles)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("detailing-public-") && key !== cacheName).map((key) => caches.delete(key)));
    await self.clients.claim();
    const cache = await caches.open(cacheName);
    const clients = await self.clients.matchAll({ type: "window" });
    await Promise.allSettled(clients.map(async (client) => {
      const url = new URL(client.url);
      if (!studioPath.test(url.pathname)) return;
      const page = await fetch(url.href, { cache: "reload" });
      if (!page.ok || !studioPath.test(new URL(page.url).pathname)) return;
      const slug = url.pathname.split("/")[2] || "kontur";
      await Promise.all([savePage(cache, url.href, page), cache.add("/api/studio/" + slug)]);
    }));
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const publicPage = request.mode === "navigate" && studioPath.test(url.pathname);
  const publicCatalog = /^\/api\/studio\/[a-z\d-]+(?:\/logo)?$/.test(url.pathname);
  const staticFile = url.pathname.startsWith("/assets/") || siteFiles.includes(url.pathname);
  if (!publicPage && !publicCatalog && !staticFile) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request);
    if (staticFile && cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok) {
        try {
          if (publicPage) await savePage(cache, request, response.clone());
          else await cache.put(request, response.clone());
        } catch { /* The network response still works if browser storage is full. */ }
      }
      return response;
    } catch (error) {
      if (cached) return cached;
      if (publicPage) return (await cache.match("/offline.html")) || Response.error();
      throw error;
    }
  })());
});
