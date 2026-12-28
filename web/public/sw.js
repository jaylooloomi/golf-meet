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
self.addEventListener("push", (event) =>
  event.waitUntil(
    self.registration.showNotification("同組 Pairing Club", {
      body: "你有新的站內通知",
      icon: "/club192.png",
      data: "/club",
    }),
  ),
);
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow("/club"));
});
