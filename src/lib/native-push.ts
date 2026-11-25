/**
 * Spec 017 FR-017-40 — native push for the Capacitor Android / iOS apps.
 *
 * Inside the installed app the WebView has no PushManager, so the web FCM path
 * can never register (android-apk had 0 tokens ever). This module uses
 * `@capacitor/push-notifications` when running natively:
 *   - requests the OS permission (Android 13+ POST_NOTIFICATIONS prompt, iOS
 *     alert/sound/badge prompt) from a user gesture,
 *   - registers with FCM (Android) / APNs→FCM (iOS, via the AppDelegate
 *     Messaging bridge documented in MOBILE_DEPLOYMENT.md),
 *   - stores the FCM token in `fcm_tokens` with platform android-apk / ios-app,
 *   - routes notification taps to the in-app deep link.
 * Lock-screen display is done by the OS (the server sends a `notification`
 * block with android priority high + apns-priority 10), so it works with the
 * app closed. On the web build every function is a no-op.
 */
import { supabase } from "@/integrations/supabase/client";
import { claimFcmToken } from "@/lib/fcm-claim";
import { recordPushClientEvent } from "@/lib/push-tracking-client";
import type { PushNotificationsPlugin } from "@capacitor/push-notifications";

type CapGlobal = { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } };

export function isNativeApp(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean((window as unknown as CapGlobal).Capacitor?.isNativePlatform?.());
}

export function nativePlatform(): "android-apk" | "ios-app" | null {
  if (!isNativeApp()) return null;
  const p = (window as unknown as CapGlobal).Capacitor?.getPlatform?.();
  return p === "ios" ? "ios-app" : "android-apk";
}

async function loadPlugin(): Promise<PushNotificationsPlugin | null> {
  try {
    const mod = await import("@capacitor/push-notifications");
    return mod.PushNotifications ?? null;
  } catch {
    return null;
  }
}

let listenersBound = false;

async function persistNativeToken(token: string, platform: string) {
  const { data } = await supabase.auth.getSession();
  const uid = data.session?.user?.id;
  if (!uid) return;
  const r = await claimFcmToken(supabase, {
    userId: uid,
    token,
    platform,
    userAgent: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 500) : null,
  });
  if (!r.ok) console.warn("[native-push] token not persisted", r.code);
}

/** Call from a user gesture (e.g. "Turn on notifications"). */
export async function enableNativePush(
  navigate?: (url: string) => void,
): Promise<"granted" | "denied" | "unavailable"> {
  const platform = nativePlatform();
  if (!platform) return "unavailable";
  const Push = await loadPlugin();
  if (!Push) return "unavailable";

  if (!listenersBound) {
    listenersBound = true;
    await Push.addListener("registration", (t: { value: string }) => {
      void persistNativeToken(t.value, platform);
    });
    await Push.addListener("registrationError", (e: unknown) => {
      console.warn("[native-push] registration error", e);
    });
    await Push.addListener("pushNotificationReceived", (notification: { data?: unknown }) => {
      void recordPushClientEvent(notification.data, "received");
    });
    await Push.addListener("pushNotificationActionPerformed", (a) => {
      void recordPushClientEvent(a?.notification?.data, "clicked");
      const url = a?.notification?.data?.url;
      if (typeof url === "string" && url.startsWith("/")) {
        if (navigate) navigate(url);
        else window.location.assign(url);
      }
    });
  }

  let perm = await Push.checkPermissions();
  if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") {
    perm = await Push.requestPermissions();
  }
  if (perm.receive !== "granted") return "denied";
  // Android 8+: a high-importance channel so pushes show heads-up and on the
  // lock screen (the server targets channel "ilwir_default").
  try {
    await Push.createChannel?.({
      id: "ilwir_default",
      name: "ILWIR alerts",
      description: "Sessions, Flex matches, payments and orders",
      importance: 5,
      visibility: 1,
      sound: "default",
      vibration: true,
    });
  } catch {
    /* iOS has no channels */
  }
  await Push.register();
  return "granted";
}

/** Re-register silently after sign-in when permission was already granted. */
export async function bootNativePushAfterAuth(): Promise<void> {
  if (!nativePlatform()) return;
  const Push = await loadPlugin();
  if (!Push) return;
  const perm = await Push.checkPermissions();
  if (perm.receive === "granted") await enableNativePush();
}
