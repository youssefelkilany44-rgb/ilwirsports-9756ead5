/* ILWIR Sports — Firebase Cloud Messaging service worker */
/* eslint-disable no-undef */
importScripts("https://www.gstatic.com/firebasejs/10.13.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.13.2/firebase-messaging-compat.js");

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

// P0 (audit 9.2): surface SW runtime crashes to our error pipeline. Without
// this, any throw inside the FCM background handler is silently lost and
// users just stop receiving pushes. Mirrors the push-track fire-and-forget
// shape — no auth, no awaiting, keepalive so it survives SW termination.
function reportSwError(payload) {
  try {
    fetch("/api/public/sw-error", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  } catch {}
}
self.addEventListener("error", (event) => {
  reportSwError({
    message: (event && event.message) || "Unknown SW error",
    filename: event && event.filename,
    lineno: event && event.lineno,
    colno: event && event.colno,
    stack: event && event.error && event.error.stack,
    url: self.location && self.location.href,
    userAgent: (self.navigator && self.navigator.userAgent) || "service-worker",
  });
});
self.addEventListener("unhandledrejection", (event) => {
  const reason = event && event.reason;
  reportSwError({
    message:
      (reason && (reason.message || String(reason))) ||
      "Unhandled SW promise rejection",
    stack: reason && reason.stack,
    url: self.location && self.location.href,
    userAgent: (self.navigator && self.navigator.userAgent) || "service-worker",
  });
});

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

async function track(payload) {
  try {
    await fetch("/api/public/push-track", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    });
  } catch {}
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
        targetType: data.targetType || null,
        targetId: data.targetId || null,
      },
      tag: data.tag || data.campaignId || undefined,
    });
    // Stamp delivered on a best-effort basis (FCM normally only fires this in the background).
    track({
      campaignId: data.campaignId || undefined,
      notificationId: data.notificationId || undefined,
      type: "delivered",
    });
  });
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const d = event.notification?.data || {};
  const url = d.url || "/";
  const campaignId = d.campaignId;
  const notificationId = d.notificationId;
  event.waitUntil(
    (async () => {
      await track({
        campaignId: campaignId || undefined,
        notificationId: notificationId || undefined,
        type: "clicked",
      });
      try {
        const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        for (const c of all) {
          try {
            await c.focus();
            if ("navigate" in c) await c.navigate(url);
            await track({
              campaignId: campaignId || undefined,
              notificationId: notificationId || undefined,
              type: "route_resolved",
            });
            return;
          } catch {}
        }
        await self.clients.openWindow(url);
        await track({
          campaignId: campaignId || undefined,
          notificationId: notificationId || undefined,
          type: "route_resolved",
        });
      } catch (e) {
        await track({
          campaignId: campaignId || undefined,
          notificationId: notificationId || undefined,
          type: "route_failed",
        });
      }
    })(),
  );
});
