// @vitest-environment happy-dom
/**
 * FCM registration — extended integration coverage:
 *  - iOS PWA failure flow (retry, toast, settings deep-link)
 *  - Settings deep-link works in web AND native (Capacitor) environments
 *  - __resetFcmRetryStateForTests resets cooldown + backoff + counter
 *  - Multiple error shapes report errorName/errorCode without leaking secrets
 *  - Manual retry button respects toast cooldown and uses backoff
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const reportMock = vi.fn().mockResolvedValue(undefined);
const toastError = vi.fn();

vi.mock("@/lib/error-reporter", () => ({ reportClientError: reportMock }));
vi.mock("sonner", () => ({
  toast: { error: (msg: string, opts?: any) => toastError(msg, opts) },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    from: () => ({ upsert: vi.fn(), delete: () => ({ eq: vi.fn() }), insert: vi.fn() }),
  },
}));
vi.mock("@/lib/current-user", () => ({ currentSession: vi.fn().mockResolvedValue(null) }));

let standaloneFlag = false;
vi.mock("@/hooks/use-pwa-install", () => ({ isStandalone: () => standaloneFlag }));

const getTokenMock = vi.fn();
vi.mock("firebase/app", () => ({ initializeApp: () => ({}), getApps: () => [{}] }));
vi.mock("firebase/messaging", () => ({
  getMessaging: () => ({}),
  getToken: (...args: any[]) => getTokenMock(...args),
  onMessage: () => {},
  isSupported: async () => true,
}));

const locationAssign = vi.fn();

beforeEach(() => {
  reportMock.mockClear();
  toastError.mockClear();
  getTokenMock.mockReset();
  locationAssign.mockClear();
  standaloneFlag = false;
  delete (window as any).Capacitor;

  Object.defineProperty(window, "location", {
    configurable: true,
    value: {
      ...window.location,
      hostname: "ilwirsports.app",
      href: "https://ilwirsports.app/",
      assign: locationAssign,
    },
  });
  (globalThis as any).Notification = function () {} as any;
  (globalThis as any).Notification.permission = "granted";
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { getRegistration: async () => ({}), register: async () => ({}) },
  });
  (window as any).PushManager = function () {};
  Object.defineProperty(window, "self", { configurable: true, value: window });
  Object.defineProperty(window, "top", { configurable: true, value: window });
  globalThis.fetch = vi.fn(
    async () => new Response(JSON.stringify({ apiKey: "k", projectId: "p" }), { status: 200 }),
  ) as any;
});

afterEach(() => {
  vi.useRealTimers();
});

async function freshFcm() {
  vi.resetModules();
  const mod = await import("@/lib/fcm");
  mod.__resetFcmRetryStateForTests();
  return mod;
}

async function flush(times = 10) {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

function setIOSPwa() {
  standaloneFlag = true;
  Object.defineProperty(navigator, "userAgent", {
    configurable: true,
    value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/605",
  });
}

function setNativeCapacitor() {
  (window as any).Capacitor = { isNativePlatform: () => true };
}

describe("FCM iOS PWA failure flow", () => {
  it("retries, toasts, and shows settings deep-link with platform=ios-pwa", async () => {
    setIOSPwa();
    getTokenMock.mockRejectedValue(new Error("ios-fail"));
    vi.useFakeTimers();
    const fcm = await freshFcm();

    await fcm.getDeviceToken();
    await flush();
    expect(toastError).toHaveBeenCalledWith(
      "Push notifications couldn't be set up — tap to retry",
      expect.objectContaining({ action: expect.objectContaining({ label: "Retry" }) }),
    );
    expect(reportMock.mock.calls[0][0].context.platform).toBe("ios-pwa");

    await vi.advanceTimersByTimeAsync(1_000);
    await flush();
    await vi.advanceTimersByTimeAsync(2_000);
    await vi.advanceTimersByTimeAsync(5_000);
    await flush();

    const finalToast = toastError.mock.calls.find((c) => c[0] === "Push notification setup failed");
    expect(finalToast).toBeDefined();
    expect(finalToast![1].description).toMatch(/Settings > Notifications/);
    finalToast![1].action.onClick();
    expect(locationAssign).toHaveBeenCalledWith("/settings/notifications");
  });
});

describe("Settings deep-link in web + native", () => {
  async function exhaustAttempts(fcm: any) {
    await fcm.getDeviceToken();
    await flush();
    await vi.advanceTimersByTimeAsync(1_000);
    await flush();
    await vi.advanceTimersByTimeAsync(2_000);
    await vi.advanceTimersByTimeAsync(5_000);
    await flush();
  }

  it("web: clicking Open settings navigates via location.assign", async () => {
    getTokenMock.mockRejectedValue(new Error("web-fail"));
    vi.useFakeTimers();
    const fcm = await freshFcm();
    await exhaustAttempts(fcm);
    const final = toastError.mock.calls.find((c) => c[0] === "Push notification setup failed")!;
    final[1].action.onClick();
    expect(locationAssign).toHaveBeenCalledWith("/settings/notifications");
  });

  it("native (Capacitor): clicking Open settings still navigates to /settings/notifications", async () => {
    setNativeCapacitor();
    getTokenMock.mockRejectedValue(new Error("native-fail"));
    vi.useFakeTimers();
    const fcm = await freshFcm();
    await exhaustAttempts(fcm);
    const final = toastError.mock.calls.find((c) => c[0] === "Push notification setup failed")!;
    final[1].action.onClick();
    expect(locationAssign).toHaveBeenCalledWith("/settings/notifications");
    // Platform reflects native shell
    expect(reportMock.mock.calls[0][0].context.platform).toBe("android-apk");
  });
});

describe("__resetFcmRetryStateForTests cleanly resets between sessions", () => {
  it("resets attempt counter, cooldown, and cancels pending backoff", async () => {
    getTokenMock.mockRejectedValue(new Error("boom"));
    vi.useFakeTimers();
    const fcm = await freshFcm();

    await fcm.getDeviceToken();
    await flush();
    expect(reportMock.mock.calls[0][0].context.attempt).toBe(1);
    expect(toastError).toHaveBeenCalledTimes(1);

    // Reset — counter back to 0, cooldown cleared, pending backoff cancelled.
    fcm.__resetFcmRetryStateForTests();
    reportMock.mockClear();
    toastError.mockClear();

    // Advance past the previously-scheduled backoff: must NOT fire because reset cleared it.
    await vi.advanceTimersByTimeAsync(5_000);
    await flush();
    expect(getTokenMock).toHaveBeenCalledTimes(1);

    // New session — failure should be reported as attempt 1 again and toast shows again.
    await fcm.getDeviceToken();
    await flush();
    expect(reportMock.mock.calls[0][0].context.attempt).toBe(1);
    expect(toastError).toHaveBeenCalledTimes(1);
  });
});

describe("server logging includes errorName/errorCode for multiple shapes; no secrets", () => {
  const SECRET = "ya29.abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOP";

  it.each([
    [
      "FirebaseError",
      Object.assign(new Error(`subscribe failed token=${SECRET}`), {
        name: "FirebaseError",
        code: "messaging/token-subscribe-failed",
      }),
      { errorName: "FirebaseError", errorCode: "messaging/token-subscribe-failed" },
    ],
    [
      "TypeError",
      Object.assign(new TypeError(`vapid invalid Bearer ${SECRET}`), {}),
      { errorName: "TypeError", errorCode: null },
    ],
    [
      "AbortError-with-code",
      Object.assign(new Error(`aborted ${SECRET}`), { name: "AbortError", code: "ABORT_ERR" }),
      { errorName: "AbortError", errorCode: "ABORT_ERR" },
    ],
  ])("shape: %s", async (_label, err, expected) => {
    getTokenMock.mockRejectedValue(err);
    const fcm = await freshFcm();
    await fcm.getDeviceToken();
    await flush();

    expect(reportMock).toHaveBeenCalledTimes(1);
    const payload = reportMock.mock.calls[0][0];
    expect(payload.source).toBe("fcm-registration");
    expect(payload.context).toMatchObject(expected);
    // Secrets must be redacted in both message and stack.
    expect(payload.message).not.toContain(SECRET);
    expect(payload.message).toMatch(/\[redacted\]/);
    if (payload.stack) expect(payload.stack).not.toContain(SECRET);
  });
});

describe("manual Retry button respects cooldown + uses backoff", () => {
  it("rapid Retry taps within cooldown do not fire immediate getToken calls", async () => {
    getTokenMock.mockRejectedValue(new Error("boom"));
    vi.useFakeTimers();
    const fcm = await freshFcm();

    await fcm.getDeviceToken();
    await flush();
    expect(getTokenMock).toHaveBeenCalledTimes(1);

    const retryAction = toastError.mock.calls[0][1].action;
    // Spam the Retry button — all clicks land inside the 4s cooldown.
    retryAction.onClick();
    retryAction.onClick();
    retryAction.onClick();
    await flush();
    expect(getTokenMock).toHaveBeenCalledTimes(1); // no immediate re-call

    // The first click schedules a backoff timer (1s for attempt 1). After it
    // elapses, exactly one additional getToken should fire — not three.
    await vi.advanceTimersByTimeAsync(1_000);
    await flush();
    expect(getTokenMock).toHaveBeenCalledTimes(2);
  });

  it("Retry tapped AFTER cooldown elapsed fires immediately", async () => {
    getTokenMock.mockRejectedValue(new Error("boom"));
    vi.useFakeTimers();
    const fcm = await freshFcm();

    await fcm.getDeviceToken();
    await flush();
    const retryAction = toastError.mock.calls[0][1].action;
    // Reset so we're back to a clean "attempt 0, no cooldown" state and the
    // manual retry below is unambiguously the immediate path.
    fcm.__resetFcmRetryStateForTests();
    const before = getTokenMock.mock.calls.length;

    retryAction.onClick();
    await flush(20);
    expect(getTokenMock.mock.calls.length).toBeGreaterThan(before);
  });
});
