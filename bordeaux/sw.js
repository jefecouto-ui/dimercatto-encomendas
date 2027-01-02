const version = "dm-bordeaux5-1",
  files = [
    "./",
    "index.html",
    "loja.js",
    "vitrine.js",
    "vitrine.css",
    "catalogo.json",
    "origem.json",
    "app.webmanifest",
    ...[
      "logo.webp",
      "icons.svg",
      "icon-192.png",
      "icon-180.png",
      "icon-512.png",
      "ramo.svg",
      "italic.woff2",
      "serif.woff2",
      "sans.woff2",
    ].map((s) => "assets/" + s),
  ];
const paths = new Set(files.map((f) => new URL(f, self.location).href));
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(version);
      await cache.addAll(files);
      const source = await (await cache.match("origem.json")).json();
      const photos = Object.values(source.photos).filter((name) =>
        /^(MARM|MING|SOPA)-/.test(name),
      );
      await Promise.allSettled(
        photos.map((file) => cache.add("midia/" + file)),
      );
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith("dm-bordeaux5-") && k !== version)
          await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  const req = e.request,
    u = new URL(req.url);
  if (req.method !== "GET" || !u.href.startsWith(self.registration.scope))
    return;
  const photo = u.href.startsWith(self.registration.scope + "midia/");
  if (req.mode === "navigate") u.search = "";
  if (!photo && !paths.has(u.href)) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(version);
      const hit = await cache.match(u.href);
      if (photo && hit) return hit;
      try {
        const r = await fetch(req);
        if (r.ok && !r.redirected && !u.search && req.url === u.href)
          await cache.put(u.href, r.clone()).catch(() => {});
        return r.ok ? r : hit || r;
      } catch {
        return hit || Response.error();
      }
    })(),
  );
});
