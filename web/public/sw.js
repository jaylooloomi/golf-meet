self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open("club-v2")
      .then((c) => c.addAll(["/hero.webp", "/offline.html"])),
  ),
);
self.addEventListener("fetch", (e) => {
  if (e.request.mode === "navigate")
    e.respondWith(fetch(e.request).catch(() => caches.match("/offline.html")));
});
