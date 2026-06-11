/* ILWIR Sports — Firebase Cloud Messaging service worker */
/* eslint-disable no-undef */
importScripts("https://www.gstatic.com/firebasejs/10.13.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.13.2/firebase-messaging-compat.js");

// Bump on every SW change so error reports are versioned end-to-end.
const SW_VERSION = "fcm-sw@2026.06.11-1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

// P0 (audit 9.2): surface SW runtime crashes to our error pipeline. Without
// this, any throw inside the FCM background handler is silently lost and
// users just stop receiving pushes. Fire-and-forget, no auth, keepalive so
// the request survives SW termination.
function reportSwError(payload) {
  try {
    fetch("/api/public/sw-error", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        swVersion: SW_VERSION,
        url: (self.location && self.location.href) || null,
        userAgent:
          (self.navigator && self.navigator.userAgent) || "service-worker",
        ...payload,
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {}
}

self.addEventListener("error", (event) => {
  reportSwError({
    kind: "error",
    message: (event && event.message) || "Unknown SW error",
    filename: event && event.filename,
    lineno: event && event.lineno,
    colno: event && event.colno,
    stack: event && event.error && event.error.stack,
  });
});

self.addEventListener("unhandledrejection", (event) => {
  const reason = event && event.reason;
  reportSwError({
    kind: "unhandledrejection",
    message:
      (reason && (reason.message || String(reason))) ||
      "Unhandled SW promise rejection",
    stack: reason && reason.stack,
  });
});

// Catch fetch failures inside the SW (push payload/asset fetches mostly).
// We don't intercept all navigations — only report when our own SW-initiated
// fetches throw. The listener stays passive (no respondWith).
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (!req || req.method !== "GET") return;
  // Only monitor pushes' icon/image/sound fetches and our own /api endpoints.
  const u = (() => { try { return new URL(req.url); } catch { return null; } })();
  if (!u) return;
  const sameOrigin = u.origin === self.location.origin;
  const isPushAsset =
    /\/(icon|badge)-\d+\.png$/.test(u.pathname) ||
    u.pathname.startsWith("/api/public/push-track") ||
    u.pathname.startsWith("/api/public/firebase-config");
  if (!sameOrigin || !isPushAsset) return;
  event.waitUntil(
    (async () => {
      try {
        const res = await fetch(req.clone());
        if (!res.ok) {
          reportSwError({
            kind: "fetch",
            message: `SW fetch ${res.status} ${res.statusText}`,
            failedUrl: req.url,
          });
        }
      } catch (e) {
        reportSwError({
          kind: "fetch",
          message: (e && e.message) || "SW fetch failed",
          stack: e && e.stack,
          failedUrl: req.url,
        });
      }
    })(),
  );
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
        reportSwError({
          kind: "notificationclick",
          message: (e && e.message) || "notificationclick failed",
          stack: e && e.stack,
          failedUrl: url,
        });
        await track({
          campaignId: campaignId || undefined,
          notificationId: notificationId || undefined,
          type: "route_failed",
        });
        // Fallback notification so the user knows the tap was received and
        // can retry manually (the original notification was already closed).
        try {
          await self.registration.showNotification("ILWIR Sports", {
            body: "We couldn't open that notification. Tap to try again.",
            icon: "/icon-192.png",
            badge: "/icon-192.png",
            tag: "sw-notif-fallback",
            data: { url },
          });
        } catch {}
      }
    })(),
  );
});
