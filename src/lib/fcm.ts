/**
 * ILWIR Firebase Cloud Messaging — client.
 * Single notification provider across Web, PWA (Android/iOS), and Android APK
 * (Capacitor falls back to the web SDK on Android Chrome WebView). Manages
 * SDK init, permission requests, token issuance, and registration with our
 * server. Designed to be safe to import from any client surface — heavy SDK
 * code is lazy-imported.
 */
import { supabase } from "@/integrations/supabase/client";
import { currentSession } from "@/lib/current-user";
import { isStandalone } from "@/hooks/use-pwa-install";

export type FcmPlatform =
  | "android-apk"
  | "android-pwa"
  | "ios-pwa"
  | "desktop"
  | "web";

let cachedConfig: Record<string, string> | null = null;
let cachedToken: string | null = null;
let registeringPromise: Promise<string | null> | null = null;

export function isPushSupported(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof Notification === "undefined") return false;
  if (!("serviceWorker" in navigator)) return false;
  if (!("PushManager" in window)) return false;
  return true;
}

function isLovablePreview(): boolean {
  if (typeof window === "undefined") return true;
  const h = window.location.hostname;
  if (
    h.includes("lovable.app") ||
    h.includes("lovableproject.com") ||
    h.includes("id-preview--")
  )
    return true;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function isCapacitor(): boolean {
  if (typeof window === "undefined") return false;
  return !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
    .Capacitor?.isNativePlatform?.();
}

export function detectFcmPlatform(): FcmPlatform {
  if (typeof navigator === "undefined") return "web";
  const ua = navigator.userAgent || "";
  if (isCapacitor()) return "android-apk";
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" &&
      (navigator as unknown as { maxTouchPoints?: number }).maxTouchPoints! > 1);
  const standalone = isStandalone();
  if (isIOS && standalone) return "ios-pwa";
  if (/Android/i.test(ua) && standalone) return "android-pwa";
  if (/Mobi|Tablet|Android|iPhone|iPad/i.test(ua)) return "web";
  return "desktop";
}

export function getCurrentPermission(): NotificationPermission | "unsupported" {
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

async function loadConfig(): Promise<Record<string, string> | null> {
  if (cachedConfig) return cachedConfig;
  try {
    const res = await fetch("/api/public/firebase-config", { cache: "no-store" });
    if (!res.ok) return null;
    const cfg = (await res.json()) as Record<string, string>;
    if (!cfg?.apiKey || !cfg?.projectId) return null;
    cachedConfig = cfg;
    return cfg;
  } catch {
    return null;
  }
}

async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration("/firebase-messaging-sw.js");
    if (existing) return existing;
    return await navigator.serviceWorker.register("/firebase-messaging-sw.js", { scope: "/" });
  } catch (err) {
    console.warn("[fcm] sw register failed", err);
    return null;
  }
}

/**
 * One-shot, throttled failure surface for getToken() crashes. We get a
 * single sonner toast per session with a tap-to-retry action (max 3
 * attempts/session); the third failure points users to
 * /settings/notifications instead of nagging them again.
 */
const FCM_RETRY_MAX = 3;
let fcmRegistrationAttempts = 0;
let fcmFailureToastShown = false;

function handleFcmRegistrationFailure(err: unknown) {
  fcmRegistrationAttempts += 1;
  void import("@/lib/error-reporter")
    .then(({ reportClientError }) =>
      reportClientError({
        source: "fcm-registration",
        message: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack ?? null : null,
        context: {
          attempt: fcmRegistrationAttempts,
          platform: typeof navigator !== "undefined" ? detectFcmPlatform() : "web",
        },
      }),
    )
    .catch(() => {});

  if (typeof window === "undefined") return;
  if (fcmFailureToastShown) return;
  fcmFailureToastShown = true;

  void import("sonner")
    .then(({ toast }) => {
      if (fcmRegistrationAttempts >= FCM_RETRY_MAX) {
        toast.error("Push notifications are disabled", {
          description: "Manage push notifications in Settings.",
          action: {
            label: "Open settings",
            onClick: () => {
              window.location.assign("/settings/notifications");
            },
          },
        });
        return;
      }
      toast.error("Push notifications couldn't be set up — tap to retry", {
        action: {
          label: "Retry",
          onClick: () => {
            fcmFailureToastShown = false;
            cachedToken = null;
            registeringPromise = null;
            void getDeviceToken();
          },
        },
      });
    })
    .catch(() => {});
}

/**
 * Initialize FCM and obtain the device token. Idempotent — repeated calls
 * resolve to the cached token. Returns null when push is unsupported, the
 * user has not granted permission, or Firebase config is incomplete.
 */
export async function getDeviceToken(): Promise<string | null> {
  if (!isPushSupported() || isLovablePreview()) return null;
  if (Notification.permission !== "granted") return null;
  if (cachedToken) return cachedToken;
  if (registeringPromise) return registeringPromise;

  registeringPromise = (async () => {
    try {
      const cfg = await loadConfig();
      if (!cfg) return null;
      const vapidKey =
        cfg.vapidKey ||
        "BCkCgOChVJcgJnJ3N41cRJZnUxpCphLW2_H887EeNLX3K2UclgZqQPuQ6qvEtrvl88rk1TQ9Jwzsjr5LDZDk_bo";

      const [{ initializeApp, getApps }, { getMessaging, getToken, onMessage, isSupported }] =
        await Promise.all([
          import("firebase/app"),
          import("firebase/messaging"),
        ]);

      if (!(await isSupported())) return null;

      const app =
        getApps().length > 0 ? getApps()[0] : initializeApp(cfg as never);
      const messaging = getMessaging(app);
      const swReg = await registerServiceWorker();
      if (!swReg) return null;

      const token = await getToken(messaging, {
        vapidKey,
        serviceWorkerRegistration: swReg,
      });
      if (!token) return null;
      cachedToken = token;

      // Foreground messages → toast (lazy import to avoid sonner SSR weight).
      onMessage(messaging, (payload) => {
        const t = payload.notification?.title || payload.data?.title;
        const b = payload.notification?.body || payload.data?.body;
        if (!t && !b) return;
        void import("sonner").then(({ toast }) =>
          toast(t || "Notification", { description: b || undefined }),
        );
      });

      await persistToken(token);
      return token;
    } catch (err) {
      console.warn("[fcm] getToken failed", err);
      handleFcmRegistrationFailure(err);
      return null;
    } finally {
      registeringPromise = null;
    }
  })();
  return registeringPromise;
}

let persistFailureToasted = false;
async function persistToken(token: string): Promise<void> {
  let uid: string | undefined;
  try {
    const sess = await currentSession();
    uid = sess?.user?.id;
    if (!uid) return;
    const platform = detectFcmPlatform();
    const ua = typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 500) : null;
    const { error } = await supabase
      .from("fcm_tokens")
      .upsert(
        {
          user_id: uid,
          token,
          platform,
          user_agent: ua,
          last_seen_at: new Date().toISOString(),
        } as never,
        { onConflict: "token" },
      );
    if (error) throw error;
  } catch (err) {
    const message = (err as Error)?.message ?? String(err);
    console.warn("[fcm] persist failed", err);
    // Surface the failure once per session so push silently breaking is
    // visible to the user instead of being swallowed.
    if (!persistFailureToasted) {
      persistFailureToasted = true;
      void import("sonner").then(({ toast }) =>
        toast.error("Push notifications setup failed", {
          description: "We couldn't register this device. Tap to retry from Settings.",
        }),
      );
    }
    // Record to client_errors so /admin/errors picks it up.
    try {
      await supabase.from("client_errors").insert({
        source: "fcm.persistToken",
        message: message.slice(0, 500),
        url: typeof window !== "undefined" ? window.location.href : null,
        user_agent: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 500) : null,
        user_id: uid ?? null,
      } as never);
    } catch {
      /* last-resort: do not escalate */
    }
  }
}

/**
 * Request notification permission then immediately try to register a token.
 * Must be called from a user gesture (button click).
 */
export async function requestPushPermission(): Promise<NotificationPermission> {
  if (!isPushSupported()) return "denied";
  if (Notification.permission === "granted") {
    void getDeviceToken();
    return "granted";
  }
  if (Notification.permission === "denied") return "denied";
  const result = await Notification.requestPermission();
  if (result === "granted") void getDeviceToken();
  return result;
}

/**
 * Unsubscribe this device — deletes the token from FCM and from our DB.
 */
export async function unregisterDevice(): Promise<void> {
  try {
    const token = cachedToken;
    cachedToken = null;
    if (token) {
      try {
        const [{ initializeApp, getApps }, { getMessaging, deleteToken }] = await Promise.all([
          import("firebase/app"),
          import("firebase/messaging"),
        ]);
        const cfg = await loadConfig();
        if (cfg) {
          const app = getApps().length > 0 ? getApps()[0] : initializeApp(cfg as never);
          await deleteToken(getMessaging(app));
        }
      } catch {
        /* token may already be invalid */
      }
      await supabase.from("fcm_tokens").delete().eq("token", token);
    }
  } catch (err) {
    console.warn("[fcm] unregister failed", err);
  }
}

/**
 * Boot hook — call once after authentication. If the user has previously
 * granted permission we silently refresh the token (and persist it to
 * whichever account is currently signed in).
 */
export async function bootFcmAfterAuth(): Promise<void> {
  if (!isPushSupported() || isLovablePreview()) return;
  if (Notification.permission !== "granted") return;
  // Force a fresh token tied to the current user.
  cachedToken = null;
  await getDeviceToken();
}
