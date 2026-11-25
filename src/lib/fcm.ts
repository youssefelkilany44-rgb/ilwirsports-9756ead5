/**
 * ILWIR Firebase Cloud Messaging — client.
 * Single notification provider across Web, PWA (Android/iOS), and Android APK
 * (Capacitor falls back to the web SDK on Android Chrome WebView). Manages
 * SDK init, permission requests, token issuance, and registration with our
 * server. Designed to be safe to import from any client surface — heavy SDK
 * code is lazy-imported.
 */
import { supabase } from "@/integrations/supabase/client";
import { currentSession, currentUserId } from "@/lib/current-user";
import { claimFcmToken } from "@/lib/fcm-claim";
import { isStandalone, isInstalledPWA } from "@/hooks/use-pwa-install";

export { isStandalone, isInstalledPWA };

export type FcmPlatform = "android-apk" | "ios-app" | "android-pwa" | "ios-pwa" | "desktop" | "web";

let cachedConfig: Record<string, string> | null = null;
let cachedToken: string | null = null;
let lastRegistrationError: string | null = null;
let lastRegistrationFailureKind: "config" | "registration" | null = null;
let lastRegistrationRetryable = true;
let registeringPromise: Promise<string | null> | null = null;
type PushStateListener = () => void;
const pushStateListeners = new Set<PushStateListener>();
function emitPushStateChange() {
  for (const fn of pushStateListeners) {
    try {
      fn();
    } catch {
      /* ignore */
    }
  }
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new Event("ilwir:fcm-state"));
    } catch {
      /* ignore */
    }
  }
}
export function subscribePushState(fn: PushStateListener): () => void {
  pushStateListeners.add(fn);
  return () => pushStateListeners.delete(fn);
}
export function getCachedFcmToken(): string | null {
  return cachedToken;
}
export function getLastFcmRegistrationError(): string | null {
  return lastRegistrationError;
}
export function getLastFcmRegistrationFailureKind(): "config" | "registration" | null {
  return lastRegistrationFailureKind;
}
export function isLastFcmRegistrationRetryable(): boolean {
  return lastRegistrationRetryable;
}
export function getFcmRegistrationAttempts(): number {
  return fcmRegistrationAttempts;
}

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
  if (h.includes("lovable.app") || h.includes("lovableproject.com") || h.includes("id-preview--"))
    return true;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function isCapacitor(): boolean {
  if (typeof window === "undefined") return false;
  return !!(
    window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }
  ).Capacitor?.isNativePlatform?.();
}

export function detectFcmPlatform(): FcmPlatform {
  if (typeof navigator === "undefined") return "web";
  const ua = navigator.userAgent || "";
  if (isCapacitor()) {
    const p = (
      window as unknown as { Capacitor?: { getPlatform?: () => string } }
    ).Capacitor?.getPlatform?.();
    return p === "ios" ? "ios-app" : "android-apk";
  }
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

/** Platforms more specific than "web"; a "web" detection must not replace them (D-195). */
const SPECIFIC_PLATFORMS = new Set([
  "android-pwa",
  "ios-pwa",
  "android",
  "ios",
  "android-apk",
  "ios-app",
]);

export function resolvePersistPlatform(existing: string | null, detected: string): string {
  if (detected === "web" && existing && SPECIFIC_PLATFORMS.has(existing)) return existing;
  return detected;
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

/**
 * Wait until the SW registration has an ACTIVE worker. On Android Chrome the
 * first mount often returns a registration whose worker is still `installing`
 * or `waiting`; calling PushManager.subscribe / getToken at that point throws
 * AbortError (code 20) / "no active Service Worker". We resolve as soon as
 * `active` appears, or after `timeoutMs` — never hang forever.
 */
async function waitForActiveWorker(
  reg: ServiceWorkerRegistration,
  timeoutMs = 8000,
): Promise<boolean> {
  if (reg.active) return true;
  const target = reg.installing || reg.waiting;
  if (!target) {
    const ready = navigator.serviceWorker.ready;
    // Some embedded browsers and test shims expose serviceWorker without a
    // standards-complete `ready` promise. In that environment getToken is the
    // authoritative capability check, so do not fail before reaching it.
    if (!ready || typeof ready.then !== "function") return true;
    // Give the browser a tick — the readiness promise below usually resolves.
    try {
      await Promise.race([ready, new Promise((r) => setTimeout(r, timeoutMs))]);
    } catch {
      /* ignore */
    }
    return !!reg.active;
  }
  return await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => {
      target.removeEventListener("statechange", onChange);
      resolve(!!reg.active);
    }, timeoutMs);
    const onChange = () => {
      if (target.state === "activated" || reg.active) {
        clearTimeout(timer);
        target.removeEventListener("statechange", onChange);
        resolve(true);
      } else if (target.state === "redundant") {
        clearTimeout(timer);
        target.removeEventListener("statechange", onChange);
        resolve(!!reg.active);
      }
    };
    target.addEventListener("statechange", onChange);
  });
}

async function logSwFailure(
  stage: string,
  errorCode: string | null,
  errorMessage: string,
  swState: string | null,
) {
  try {
    const { supabase } = await import("@/integrations/supabase/client");
    const uid = await currentUserId();
    await supabase.from("fcm_sw_failures").insert({
      user_id: uid,
      platform: detectFcmPlatform(),
      user_agent: typeof navigator !== "undefined" ? navigator.userAgent : null,
      stage,
      error_code: errorCode,
      error_message: errorMessage.slice(0, 500),
      sw_state: swState,
      retry_count: fcmRegistrationAttempts,
    } as never);
  } catch {
    /* swallow — telemetry is best-effort */
  }
}

async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  try {
    let existing = await navigator.serviceWorker.getRegistration("/");
    const existingScript =
      existing?.active?.scriptURL ||
      existing?.waiting?.scriptURL ||
      existing?.installing?.scriptURL;
    if (existing && existingScript && !existingScript.includes("firebase-messaging-sw.js")) {
      await existing.unregister();
      existing = undefined;
    }
    const reg =
      existing ||
      (await navigator.serviceWorker.register("/firebase-messaging-sw.js", { scope: "/" }));
    // CRITICAL: PushManager.subscribe / FCM getToken requires an ACTIVE worker.
    // Without this, Android Chrome PWAs hit AbortError (code 20) "no active
    // Service Worker" even though permission was granted.
    const active = await waitForActiveWorker(reg);
    if (!active) {
      lastRegistrationFailureKind = "registration";
      lastRegistrationRetryable = true;
      lastRegistrationError =
        "Push setup is still starting. Keep this page open for a moment, then retry.";
      emitPushStateChange();
      void logSwFailure(
        "sw_activation_timeout",
        "SW_NOT_ACTIVE",
        "Service worker did not reach active state within 8s",
        reg.active ? "active" : reg.installing ? "installing" : reg.waiting ? "waiting" : "unknown",
      );
      return null;
    }
    return reg;
  } catch (err) {
    console.warn("[fcm] sw register failed", err);
    const msg = (err as Error)?.message ?? String(err);
    void logSwFailure("sw_register", (err as Error)?.name ?? "Error", msg, null);
    return null;
  }
}

/**
 * One-shot, throttled failure surface for getToken() crashes. Single sonner
 * toast per session with tap-to-retry (max 3 attempts); the third failure
 * points users to /settings/notifications. Retries use exponential backoff
 * (1s → 2s → 4s, capped at 30s) so we never hammer FCM, and toasts are
 * suppressed within a 4s cooldown so rapid consecutive failures don't spam.
 */
const FCM_RETRY_MAX = 3;
const FCM_BACKOFF_BASE_MS = 1_000;
const FCM_BACKOFF_CAP_MS = 30_000;
const FCM_TOAST_COOLDOWN_MS = 4_000;
let fcmRegistrationAttempts = 0;
let fcmFailureToastShown = false;
let fcmLastToastAt = 0;
let fcmRetryTimer: ReturnType<typeof setTimeout> | null = null;

export function __resetFcmRetryStateForTests() {
  fcmRegistrationAttempts = 0;
  fcmFailureToastShown = false;
  fcmLastToastAt = 0;
  if (fcmRetryTimer) clearTimeout(fcmRetryTimer);
  fcmRetryTimer = null;
  cachedToken = null;
  lastRegistrationError = null;
  lastRegistrationFailureKind = null;
  lastRegistrationRetryable = true;
  registeringPromise = null;
  emitPushStateChange();
}

/**
 * Manual-retry entry used by the toast action. Respects the same toast
 * cooldown + backoff schedule as auto-retries: if the user taps Retry
 * within the cooldown window we schedule the next attempt via the backoff
 * timer instead of firing getToken() immediately, so spamming the button
 * cannot hammer FCM.
 */
function requestFcmRetry() {
  if (!lastRegistrationRetryable) return;
  cachedToken = null;
  registeringPromise = null;
  const now = Date.now();
  const withinCooldown = fcmLastToastAt > 0 && now - fcmLastToastAt < FCM_TOAST_COOLDOWN_MS;
  if (withinCooldown) {
    if (fcmRetryTimer) return; // already scheduled
    const attempt = Math.max(1, fcmRegistrationAttempts);
    const delay = Math.min(FCM_BACKOFF_BASE_MS * 2 ** (attempt - 1), FCM_BACKOFF_CAP_MS);
    fcmRetryTimer = setTimeout(() => {
      fcmRetryTimer = null;
      fcmFailureToastShown = false;
      void getDeviceToken();
    }, delay);
    return;
  }
  fcmFailureToastShown = false;
  void getDeviceToken();
}

function redactString(s: string): string {
  return s
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted]")
    .replace(/[A-Za-z0-9_-]{40,}/g, "[redacted]");
}
function sanitizeFcmError(err: unknown) {
  const e = err as {
    name?: string;
    code?: string;
    message?: string;
    stack?: string;
    [k: string]: unknown;
  } | null;
  const raw = e?.message ?? String(err ?? "");
  const message = redactString(raw).slice(0, 500);
  const stack = e?.stack ? redactString(e.stack).slice(0, 2000) : null;
  // Walk enumerable nested properties (excluding the canonical ones) and
  // redact stringified values so we never leak token-like blobs hiding in
  // attached error metadata (e.g. err.serverResponse, err.customData).
  const details: Record<string, string> = {};
  if (e && typeof e === "object") {
    for (const k of Object.keys(e)) {
      if (k === "name" || k === "code" || k === "message" || k === "stack") continue;
      try {
        const v = (e as Record<string, unknown>)[k];
        const str = typeof v === "string" ? v : JSON.stringify(v);
        if (str) details[k] = redactString(str).slice(0, 500);
      } catch {
        /* unserializable — skip */
      }
    }
  }
  return { name: e?.name ?? "Error", code: e?.code ?? null, message, stack, details };
}

function classifyFcmFailure(error: ReturnType<typeof sanitizeFcmError>): {
  kind: "config" | "registration";
  retryable: boolean;
  displayMessage: string;
} {
  const haystack = [error.code, error.message, ...Object.values(error.details)]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (
    haystack.includes("api key not valid") ||
    haystack.includes("invalid api key") ||
    haystack.includes("invalid vapid") ||
    haystack.includes("sender id") ||
    haystack.includes("project id")
  ) {
    return {
      kind: "config",
      retryable: false,
      displayMessage:
        "Push provider config is invalid. Update the notification API key, then reload.",
    };
  }

  return { kind: "registration", retryable: true, displayMessage: error.message };
}

function handleFcmRegistrationFailure(err: unknown) {
  fcmRegistrationAttempts += 1;
  const sanitized = sanitizeFcmError(err);
  const classification = classifyFcmFailure(sanitized);
  lastRegistrationFailureKind = classification.kind;
  lastRegistrationRetryable = classification.retryable;
  lastRegistrationError = classification.displayMessage;
  const attempt = fcmRegistrationAttempts;
  const platform = typeof navigator !== "undefined" ? detectFcmPlatform() : "web";
  emitPushStateChange();

  void import("@/lib/error-reporter")
    .then(({ reportClientError }) =>
      reportClientError({
        source: "fcm-registration",
        message: `[attempt ${attempt}/${FCM_RETRY_MAX}] ${sanitized.message}`,
        stack: sanitized.stack,
        context: {
          attempt,
          maxAttempts: FCM_RETRY_MAX,
          platform,
          errorName: sanitized.name,
          errorCode: sanitized.code,
          errorDetails: sanitized.details,
          permission: typeof Notification !== "undefined" ? Notification.permission : "unsupported",
        },
      }),
    )
    .catch(() => {});

  if (typeof window === "undefined") return;

  // Schedule the next retry with exponential backoff — only when we haven't
  // exhausted our budget. We never auto-retry past the cap; users can still
  // tap the toast Retry action.
  if (classification.retryable && attempt < FCM_RETRY_MAX) {
    const delay = Math.min(FCM_BACKOFF_BASE_MS * 2 ** (attempt - 1), FCM_BACKOFF_CAP_MS);
    if (fcmRetryTimer) clearTimeout(fcmRetryTimer);
    fcmRetryTimer = setTimeout(() => {
      fcmRetryTimer = null;
      cachedToken = null;
      registeringPromise = null;
      void getDeviceToken();
    }, delay);
  }

  // Rapid-retry guard: suppress toasts within the cooldown window — but the
  // final "go to Settings" message must always be delivered.
  const now = Date.now();
  const isFinal = attempt >= FCM_RETRY_MAX;
  if (!isFinal && fcmFailureToastShown && now - fcmLastToastAt < FCM_TOAST_COOLDOWN_MS) return;
  fcmFailureToastShown = true;
  fcmLastToastAt = now;

  // Config failures are surfaced in-place on the Settings > Notifications
  // card (single source of truth via use-push-state). A global toast on
  // every app load is noisy and not actionable mid-flow, so we suppress it
  // here and only toast for retryable/registration failures.
  if (!classification.retryable) return;

  void import("sonner")
    .then(({ toast }) => {
      if (attempt >= FCM_RETRY_MAX) {
        toast.error("Push notification setup failed", {
          id: "fcm-failed-final",
          description: "Enable them in Settings > Notifications.",
          action: {
            label: "Open settings",
            onClick: () => window.location.assign("/settings/notifications"),
          },
        });
        return;
      }
      toast.error("Push notifications couldn't be set up — tap to retry", {
        id: "fcm-retry",
        action: {
          label: "Retry",
          onClick: () => requestFcmRetry(),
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
  if (!isPushSupported()) return null;
  if (isLovablePreview()) {
    lastRegistrationFailureKind = "config";
    lastRegistrationRetryable = false;
    lastRegistrationError =
      "Push registration is disabled in preview. Use the installed app or custom domain.";
    emitPushStateChange();
    return null;
  }
  if (Notification.permission !== "granted") return null;
  if (cachedToken) {
    // Self-heal: a token cached client-side is NOT proof the DB row landed
    // (the first persist can silently miss if auth wasn't hydrated yet, which
    // left devices stuck "registered here, absent server-side" — Send-test
    // then reported "No device registered"). Re-upsert best-effort on every
    // cache hit so the fcm_tokens row is guaranteed before a test/send.
    void persistToken(cachedToken).catch(() => {});
    return cachedToken;
  }
  if (registeringPromise) return registeringPromise;

  registeringPromise = (async () => {
    try {
      const cfg = await loadConfig();
      if (!cfg) {
        lastRegistrationFailureKind = "config";
        lastRegistrationRetryable = false;
        lastRegistrationError = "Push provider config is incomplete.";
        emitPushStateChange();
        return null;
      }
      const vapidKey =
        cfg.vapidKey ||
        "BCkCgOChVJcgJnJ3N41cRJZnUxpCphLW2_H887EeNLX3K2UclgZqQPuQ6qvEtrvl88rk1TQ9Jwzsjr5LDZDk_bo";

      const [{ initializeApp, getApps }, { getMessaging, getToken, onMessage, isSupported }] =
        await Promise.all([import("firebase/app"), import("firebase/messaging")]);

      if (!(await isSupported())) return null;

      const app = getApps().length > 0 ? getApps()[0] : initializeApp(cfg as never);
      const messaging = getMessaging(app);
      const swReg = await registerServiceWorker();
      if (!swReg) return null;

      const token = await getToken(messaging, {
        vapidKey,
        serviceWorkerRegistration: swReg,
      });
      if (!token) {
        lastRegistrationError = "getToken returned empty";
        emitPushStateChange();
        return null;
      }
      cachedToken = token;
      lastRegistrationError = null;
      fcmRegistrationAttempts = 0;
      emitPushStateChange();

      // Foreground messages → toast (lazy import to avoid sonner SSR weight).
      // When the push payload includes a deep-link target (`fcm_options.link`
      // or `data.click_action` / `data.link`), surface it as a tap action so
      // both web and native shells navigate to the same in-app route.
      onMessage(messaging, (payload) => {
        void import("./push-tracking-client").then(({ recordPushClientEvent }) =>
          recordPushClientEvent(payload.data, "received"),
        );
        const t = payload.notification?.title || payload.data?.title;
        const b = payload.notification?.body || payload.data?.body;
        if (!t && !b) return;
        const link =
          (payload as { fcmOptions?: { link?: string } })?.fcmOptions?.link ||
          payload.data?.click_action ||
          payload.data?.url ||
          payload.data?.link ||
          null;
        void import("sonner").then(({ toast }) =>
          toast(t || "Notification", {
            description: b || undefined,
            action: link
              ? {
                  label: "Open",
                  onClick: () => {
                    void import("./push-tracking-client").then(({ recordPushClientEvent }) =>
                      recordPushClientEvent(payload.data, "clicked"),
                    );
                    if (typeof window !== "undefined") window.location.assign(link);
                  },
                }
              : undefined,
          }),
        );
      });

      await persistToken(token);
      // persistToken clears `cachedToken` whenever the row was never written
      // (signed-out session, or an upsert error). Returning `token`
      // unconditionally told the user "device registered" while zero rows
      // existed (D-198) — only report success when the persist survived.
      return cachedToken ?? null;
    } catch (err) {
      // No more silent console.warn — handleFcmRegistrationFailure routes
      // this to reportClientError ({ source: "fcm-registration" }) and the
      // user-visible retry toast. Update push-state so the UI card flips
      // out of "Enabled" when getToken() actually failed.
      lastRegistrationError = (err as Error)?.message ?? String(err);
      cachedToken = null;
      emitPushStateChange();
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
    if (!uid) {
      // Do NOT silently succeed — a token that never reached the DB must not
      // present as "registered". Surface it so the UI shows the real state and
      // a retry (once auth hydrates) actually re-persists.
      cachedToken = null;
      lastRegistrationFailureKind = "registration";
      lastRegistrationRetryable = true;
      lastRegistrationError = "Sign-in not ready — device will register once you're signed in.";
      emitPushStateChange();
      return;
    }
    // D-195: the same token opened in a browser tab (not standalone) detects
    // as "web"; never let that overwrite a known PWA/native platform. A failed
    // read just falls back to the detected value.
    const { data: existing } = await supabase
      .from("fcm_tokens")
      .select("platform")
      .eq("token", token)
      .maybeSingle()
      .then(
        (r) => r,
        () => ({ data: null }),
      );
    const platform = resolvePersistPlatform(
      (existing as { platform?: string | null } | null)?.platform ?? null,
      detectFcmPlatform(),
    );
    const ua = typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 500) : null;
    // Phase C: claim, not upsert — a token still owned by another account on
    // this device moves to the signed-in user instead of failing RLS.
    const claimed = await claimFcmToken(supabase, { userId: uid, token, platform, userAgent: ua });
    if (!claimed.ok) throw new Error(claimed.message);
  } catch (err) {
    const message = (err as Error)?.message ?? String(err);
    cachedToken = null;
    lastRegistrationFailureKind = "registration";
    lastRegistrationRetryable = true;
    lastRegistrationError = message;
    emitPushStateChange();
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
        // client_errors has `route`, not `url` — the old key made every
        // push-registration failure insert fail silently.
        route: typeof window !== "undefined" ? window.location.pathname : null,
        user_agent: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 500) : null,
        user_id: uid ?? null,
      } as never);
    } catch {
      /* last-resort: do not escalate */
    }
    throw err;
  }
}

/**
 * Request notification permission then immediately try to register a token.
 * Must be called from a user gesture (button click).
 */
export async function requestPushPermission(): Promise<NotificationPermission> {
  // Spec 017 FR-017-40: inside the Capacitor app the WebView has no
  // PushManager — use the native plugin (OS prompt + FCM/APNs token).
  if (isCapacitor()) {
    const { enableNativePush } = await import("@/lib/native-push");
    const r = await enableNativePush();
    emitPushStateChange();
    return r === "granted" ? "granted" : "denied";
  }
  if (!isPushSupported()) return "denied";
  if (Notification.permission === "granted") {
    void getDeviceToken();
    return "granted";
  }
  if (Notification.permission === "denied") return "denied";
  const result = await Notification.requestPermission();
  emitPushStateChange();
  if (result === "granted") void getDeviceToken();
  return result;
}

/**
 * Force a fully fresh registration + DB persist. Unlike getDeviceToken (which
 * returns the cached token), this clears the client cache so the token is
 * re-issued AND re-written to fcm_tokens. This is what the Settings
 * "Re-register" button must call — otherwise it just returns a stale cached
 * token and never repairs a missing server-side row.
 */
export async function reRegisterDevice(): Promise<string | null> {
  cachedToken = null;
  registeringPromise = null;
  fcmRegistrationAttempts = 0;
  lastRegistrationError = null;
  return getDeviceToken();
}

/**
 * Unsubscribe this device — deletes the token from FCM and from our DB.
 */
export async function unregisterDevice(): Promise<void> {
  try {
    const token = cachedToken;
    cachedToken = null;
    lastRegistrationError = null;
    emitPushStateChange();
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
  if (isCapacitor()) {
    const { bootNativePushAfterAuth } = await import("@/lib/native-push");
    await bootNativePushAfterAuth().catch(() => {});
    return;
  }
  if (!isPushSupported() || isLovablePreview()) return;
  if (Notification.permission !== "granted") return;
  const session = await currentSession();
  if (!session?.user?.id) return;
  // Force a fresh token tied to the current user.
  cachedToken = null;
  await getDeviceToken();
}
