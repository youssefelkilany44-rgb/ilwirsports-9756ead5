// @vitest-environment happy-dom
/**
 * FCM full integration coverage:
 *  - Permission flow (granted vs denied vs dismissed) across web, iOS PWA,
 *    Android, and Capacitor-native shells.
 *  - Foreground push tap navigation (web + native) — verifies the toast
 *    action launched from onMessage navigates to the payload's deep-link
 *    target in the final-failure state of registration.
 *  - Deep server-log redaction: token-like values must be stripped from
 *    message, stack, AND every nested error property; errorName + errorCode
 *    must still be present.
 *  - Uses shared CI-stable timer helper so backoff + cooldown timing is
 *    deterministic across runners.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drainAllFcmRetries, flush, freshFcm, useFcmFakeTimers } from "./_helpers/fcm-timers";

const reportMock = vi.fn().mockResolvedValue(undefined);
const toastError = vi.fn();
const toastDefault = vi.fn();
const nativePermissionMock = vi.fn();

vi.mock("@/lib/error-reporter", () => ({ reportClientError: reportMock }));
// The native Capacitor path uses an OS plugin, not browser Notification or getToken.
vi.mock("@/lib/native-push", () => ({
  enableNativePush: (...args: unknown[]) => nativePermissionMock(...args),
}));
vi.mock("@/lib/fcm-claim", () => ({
  claimFcmToken: vi.fn().mockResolvedValue({ ok: true }),
}));
vi.mock("sonner", () => ({
  toast: Object.assign((msg: string, opts?: unknown) => toastDefault(msg, opts), {
    error: (msg: string, opts?: unknown) => toastError(msg, opts),
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    from: () => ({
      // persistToken reads the token's existing platform first (D-195).
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      upsert: vi.fn().mockResolvedValue({ error: null }),
      delete: () => ({ eq: vi.fn() }),
      insert: vi.fn(),
    }),
  },
}));
// Signed in: Spec 018 D-198 makes getDeviceToken return null when the token
// could not be persisted (no session). These flows assert a usable token, so
// they model a signed-in user; the signed-out case is pinned in
// fcm-registration.test.ts.
vi.mock("@/lib/current-user", () => ({
  currentSession: vi.fn().mockResolvedValue({ user: { id: "u-1" } }),
}));

let standaloneFlag = false;
vi.mock("@/hooks/use-pwa-install", () => ({ isStandalone: () => standaloneFlag }));

const getTokenMock = vi.fn();
let onMessageHandler: ((p: unknown) => void) | null = null;
vi.mock("firebase/app", () => ({ initializeApp: () => ({}), getApps: () => [{}] }));
vi.mock("firebase/messaging", () => ({
  getMessaging: () => ({}),
  getToken: (...args: unknown[]) => getTokenMock(...args),
  onMessage: (_m: unknown, cb: (p: unknown) => void) => {
    onMessageHandler = cb;
    return () => {};
  },
  isSupported: async () => true,
}));

const locationAssign = vi.fn();
const requestPermissionMock = vi.fn();

function setPermission(p: NotificationPermission) {
  (globalThis as { Notification: { permission: NotificationPermission } }).Notification.permission =
    p;
}

beforeEach(() => {
  reportMock.mockClear();
  toastError.mockClear();
  toastDefault.mockClear();
  getTokenMock.mockReset();
  nativePermissionMock.mockReset();
  requestPermissionMock.mockReset();
  locationAssign.mockClear();
  onMessageHandler = null;
  standaloneFlag = false;
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;

  Object.defineProperty(window, "location", {
    configurable: true,
    value: {
      ...window.location,
      hostname: "ilwirsports.app",
      href: "https://ilwirsports.app/",
      assign: locationAssign,
    },
  });
  const NotificationCtor = function () {} as unknown as {
    permission: NotificationPermission;
    requestPermission: () => Promise<NotificationPermission>;
  };
  NotificationCtor.permission = "granted";
  NotificationCtor.requestPermission = requestPermissionMock;
  (globalThis as unknown as { Notification: typeof NotificationCtor }).Notification =
    NotificationCtor;
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { getRegistration: async () => ({}), register: async () => ({}) },
  });
  (window as unknown as { PushManager: unknown }).PushManager = function () {};
  Object.defineProperty(window, "self", { configurable: true, value: window });
  Object.defineProperty(window, "top", { configurable: true, value: window });
  globalThis.fetch = vi.fn(
    async () => new Response(JSON.stringify({ apiKey: "k", projectId: "p" }), { status: 200 }),
  ) as unknown as typeof fetch;
});

afterEach(() => {
  vi.useRealTimers();
});

function setIOSPwa() {
  standaloneFlag = true;
  Object.defineProperty(navigator, "userAgent", {
    configurable: true,
    value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/605",
  });
}
function setAndroidWeb() {
  Object.defineProperty(navigator, "userAgent", {
    configurable: true,
    value: "Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/126",
  });
}
function setNativeCapacitor() {
  (window as unknown as { Capacitor: { isNativePlatform: () => boolean } }).Capacitor = {
    isNativePlatform: () => true,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
describe("Notification permission flow — granted / denied / dismissed", () => {
  const platforms: Array<[string, () => void]> = [
    ["web (Android)", setAndroidWeb],
    ["iOS PWA", setIOSPwa],
    ["native (Capacitor)", setNativeCapacitor],
  ];

  for (const [label, apply] of platforms) {
    it(`${label}: granted → registers, no error toast`, async () => {
      apply();
      setPermission("granted");
      getTokenMock.mockResolvedValue("tok-ok");
      if (label === "native (Capacitor)") nativePermissionMock.mockResolvedValue("granted");
      const fcm = await freshFcm();
      const result = await fcm.requestPushPermission();
      await flush();
      expect(result).toBe("granted");
      expect(toastError).not.toHaveBeenCalled();
      expect(reportMock).not.toHaveBeenCalled();
    });

    it(`${label}: denied → returns "denied", no token attempt`, async () => {
      apply();
      setPermission("denied");
      if (label === "native (Capacitor)") nativePermissionMock.mockResolvedValue("denied");
      const fcm = await freshFcm();
      const result = await fcm.requestPushPermission();
      expect(result).toBe("denied");
      expect(getTokenMock).not.toHaveBeenCalled();
      expect(toastError).not.toHaveBeenCalled();
    });

    it(`${label}: dismissed (default) → prompts, user dismisses → "default", no token attempt`, async () => {
      apply();
      setPermission("default");
      requestPermissionMock.mockResolvedValue("default");
      if (label === "native (Capacitor)") nativePermissionMock.mockResolvedValue("denied");
      const fcm = await freshFcm();
      const result = await fcm.requestPushPermission();
      await flush();
      expect(requestPermissionMock).toHaveBeenCalledTimes(label === "native (Capacitor)" ? 0 : 1);
      // Native plugin maps OS prompt dismissal/denial to denied; browser keeps "default".
      expect(result).toBe(label === "native (Capacitor)" ? "denied" : "default");
      expect(getTokenMock).not.toHaveBeenCalled();
    });

    it(`${label}: prompt → granted → kicks off registration`, async () => {
      apply();
      setPermission("default");
      requestPermissionMock.mockImplementation(async () => {
        setPermission("granted");
        return "granted";
      });
      getTokenMock.mockResolvedValue("tok-granted");
      if (label === "native (Capacitor)") nativePermissionMock.mockResolvedValue("granted");
      const fcm = await freshFcm();
      const result = await fcm.requestPushPermission();
      await flush(20);
      expect(result).toBe("granted");
      expect(getTokenMock).toHaveBeenCalledTimes(label === "native (Capacitor)" ? 0 : 1);
    });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
describe("Foreground push tap navigation — web + native (post final-failure)", () => {
  async function reachFinalFailureThenSucceed() {
    // First registration attempts fail to drive the user into the
    // final-failure toast state — then a subsequent successful registration
    // wires up the onMessage handler we want to exercise.
    useFcmFakeTimers();
    const fcm = await freshFcm();
    getTokenMock.mockRejectedValue(new Error("transient"));
    await fcm.getDeviceToken();
    await flush();
    await drainAllFcmRetries();
    // Confirm we're in the final-failure state.
    expect(toastError.mock.calls.some((c) => c[0] === "Push notification setup failed")).toBe(true);
    // Now a fresh attempt succeeds and the foreground listener registers.
    fcm.__resetFcmRetryStateForTests();
    getTokenMock.mockReset();
    getTokenMock.mockResolvedValue("tok-recovered");
    vi.useRealTimers();
    const tok = await fcm.getDeviceToken();
    await flush(20);
    expect(tok).toBe("tok-recovered");
    expect(typeof onMessageHandler).toBe("function");
  }

  it("web: tapping the foreground toast navigates to data.click_action", async () => {
    await reachFinalFailureThenSucceed();
    onMessageHandler!({
      notification: { title: "New session", body: "Join now" },
      data: { click_action: "/sessions/abc-123" },
    });
    await flush();
    const call = toastDefault.mock.calls.find((c) => c[0] === "New session");
    expect(call).toBeDefined();
    expect(call![1].action.label).toBe("Open");
    call![1].action.onClick();
    expect(locationAssign).toHaveBeenCalledWith("/sessions/abc-123");
  });

  it("native (Capacitor): tapping the foreground toast still navigates via the same handler", async () => {
    setNativeCapacitor();
    await reachFinalFailureThenSucceed();
    onMessageHandler!({
      notification: { title: "Match starting", body: "Tap to view" },
      fcmOptions: { link: "/play/match/xyz" },
    });
    await flush();
    const call = toastDefault.mock.calls.find((c) => c[0] === "Match starting");
    expect(call).toBeDefined();
    call![1].action.onClick();
    expect(locationAssign).toHaveBeenCalledWith("/play/match/xyz");
  });

  it("no deep link in payload → toast has no action (graceful no-op)", async () => {
    await reachFinalFailureThenSucceed();
    onMessageHandler!({ notification: { title: "Hi", body: "no link" } });
    await flush();
    const call = toastDefault.mock.calls.find((c) => c[0] === "Hi");
    expect(call).toBeDefined();
    expect(call![1].action).toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe("Server logging — deep redaction of token-like values across every field", () => {
  const SECRET = "ya29.abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOP";

  it("redacts message, stack, AND nested properties; keeps errorName + errorCode", async () => {
    const err = Object.assign(new Error(`subscribe failed token=${SECRET}`), {
      name: "FirebaseError",
      code: "messaging/token-subscribe-failed",
      // nested junk drawer mirroring real Firebase error shapes
      serverResponse: `{"error":"INVALID_TOKEN","auth":"Bearer ${SECRET}"}`,
      customData: { authToken: SECRET, refresh: `refresh_${SECRET}` },
      requestId: `req_${SECRET}`,
    });
    err.stack = `Error: subscribe failed token=${SECRET}\n    at getToken (fcm.ts:1:1)`;

    getTokenMock.mockRejectedValue(err);
    const fcm = await freshFcm();
    await fcm.getDeviceToken();
    await flush();

    expect(reportMock).toHaveBeenCalledTimes(1);
    const payload = reportMock.mock.calls[0][0];

    // Canonical identifiers preserved
    expect(payload.context.errorName).toBe("FirebaseError");
    expect(payload.context.errorCode).toBe("messaging/token-subscribe-failed");

    // Top-level fields redacted
    expect(payload.message).not.toContain(SECRET);
    expect(payload.message).toMatch(/\[redacted\]/);
    expect(payload.stack).not.toContain(SECRET);

    // Every nested property scrubbed
    const details = payload.context.errorDetails as Record<string, string>;
    expect(details).toBeDefined();
    for (const key of Object.keys(details)) {
      expect(details[key]).not.toContain(SECRET);
    }
    // The known leak vectors are present in details and redacted
    expect(details.serverResponse).toMatch(/\[redacted\]/);
    expect(details.customData).toMatch(/\[redacted\]/);
    expect(details.requestId).toMatch(/\[redacted\]/);
  });

  it("handles errors with no nested props gracefully (empty details object)", async () => {
    getTokenMock.mockRejectedValue(new Error("plain"));
    const fcm = await freshFcm();
    await fcm.getDeviceToken();
    await flush();
    const payload = reportMock.mock.calls[0][0];
    expect(payload.context.errorDetails).toEqual({});
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe("CI timer stability — shared helper drains every backoff deterministically", () => {
  it("drainAllFcmRetries reaches the final-failure toast in one call", async () => {
    useFcmFakeTimers();
    getTokenMock.mockRejectedValue(new Error("boom"));
    const fcm = await freshFcm();
    await fcm.getDeviceToken();
    await flush();
    await drainAllFcmRetries();
    expect(getTokenMock).toHaveBeenCalledTimes(3);
    expect(toastError.mock.calls.some((c) => c[0] === "Push notification setup failed")).toBe(true);
  });
});
