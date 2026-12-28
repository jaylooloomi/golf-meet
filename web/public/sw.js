self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open("club-v3")
      .then((c) => c.addAll(["/hero.webp", "/offline.html"])),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  const offline = () =>
    caches.open("club-v3").then((c) => c.match("/offline.html"));
  e.respondWith(fetch(e.request).catch(offline));
});
self.addEventListener("message", (e) => {
  const lang = e.data?.clubLang;
  if (["zh-Hant", "en", "ja"].includes(lang))
    e.waitUntil(
      caches
        .open("club-v3")
        .then((c) => c.put("/club-language", new Response(lang))),
    );
});
self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      const saved = await caches.match("/club-language");
      const lang = await saved?.text();
      const body =
        lang === "ja"
          ? "新しいお知らせがあります"
          : lang === "en"
            ? "You have a new notification"
            : "你有新的站內通知";
      await self.registration.showNotification("Pairing Club", {
        body,
        icon: "/club192.png",
      });
    })(),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow("/club"));
});
