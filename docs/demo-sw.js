const root = new URL(self.registration.scope);
const cacheName = "kontur-demo-v1:" + root.pathname;
const file = (path) => new URL(path, root).href;

async function updatePage(cache, response) {
  const html = await response.clone().text();
  const assets = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((match) => new URL(match[1], root).href)
    .filter((url) => url.startsWith(file("assets/")));
  const fresh = new Set(assets);
  await cache.addAll([...fresh]);
  await cache.put(root.href, response);
  const old = await cache.keys();
  await Promise.all(old.filter((request) => request.url.startsWith(file("assets/")) && !fresh.has(request.url))
    .map((request) => cache.delete(request)));
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(["manifest.webmanifest", "icon-192.png", "icon-512.png"].map(file));
    const page = await fetch(root, { cache: "reload" });
    if (!page.ok) throw new Error("Demo page unavailable");
    await updatePage(cache, page);
  })());
});

self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || !request.url.startsWith(root.href)) return;
  if (request.mode === "navigate" && new URL(request.url).pathname === root.pathname) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      try {
        const response = await fetch(request);
        if (!response.ok) return await cache.match(root.href) || response;
        await updatePage(cache, response.clone()).catch(() => undefined);
        return response;
      } catch {
        return await cache.match(root.href) || Response.error();
      }
    })());
  } else {
    event.respondWith(caches.open(cacheName).then(async (cache) => await cache.match(request) || fetch(request)));
  }
});
