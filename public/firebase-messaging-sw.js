/* ILWIR Sports — Firebase Cloud Messaging service worker */
/* eslint-disable no-undef */
importScripts("https://www.gstatic.com/firebasejs/10.13.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.13.2/firebase-messaging-compat.js");

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

async function bootstrap() {
  try {
    const res = await fetch("/api/public/firebase-config", { cache: "no-store" });
    if (!res.ok) return null;
    const cfg = await res.json();
    if (!cfg?.apiKey) return null;
    if (!firebase.apps?.length) firebase.initializeApp(cfg);
    return firebase.messaging();
  } catch {
    return null;
  }
}

bootstrap().then((messaging) => {
  if (!messaging) return;
  messaging.onBackgroundMessage((payload) => {
    const n = payload.notification || {};
    const data = payload.data || {};
    const title = n.title || data.title || "ILWIR Sports";
    const body = n.body || data.body || "";
    const url = data.url || n.click_action || "/";
    const icon = n.icon || data.icon || "/icon-192.png";
    const image = n.image || data.image;
    self.registration.showNotification(title, {
      body,
      icon,
      image,
      badge: "/icon-192.png",
      data: {
        url,
        campaignId: data.campaignId || null,
        notificationId: data.notificationId || null,
        category: data.category || null,
      },
      tag: data.tag || data.campaignId || undefined,
    });
  });
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification?.data?.url || "/";
  const campaignId = event.notification?.data?.campaignId;
  const notificationId = event.notification?.data?.notificationId;
  event.waitUntil(
    (async () => {
      try {
        await fetch("/api/public/push-track", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            campaignId: campaignId || undefined,
            notificationId: notificationId || undefined,
            type: "clicked",
          }),
          keepalive: true,
        });
      } catch {}
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of all) {
        try {
          await c.focus();
          if ("navigate" in c) await c.navigate(url);
          return;
        } catch {}
      }
      await self.clients.openWindow(url);
    })(),
  );
});
