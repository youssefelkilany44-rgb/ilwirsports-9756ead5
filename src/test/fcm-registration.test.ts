// @vitest-environment happy-dom
/**
 * FCM registration retry / toast / backoff / settings deep-link integration.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const reportMock = vi.fn().mockResolvedValue(undefined);
const toastError = vi.fn();
let toastCapturedAction: { label: string; onClick: () => void } | null = null;

vi.mock("@/lib/error-reporter", () => ({ reportClientError: reportMock }));
vi.mock("sonner", () => ({
  toast: {
    error: (msg: string, opts?: any) => {
      toastError(msg, opts);
      if (opts?.action) toastCapturedAction = opts.action;
    },
  },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    // Phase C: tokens persist through the claim_fcm_token RPC.
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    from: () => ({
      // persistToken reads the token's existing platform first (D-195).
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      upsert: vi.fn().mockResolvedValue({ error: null }),
      delete: () => ({ eq: vi.fn() }),
      insert: vi.fn(),
    }),
  },
}));
vi.mock("@/lib/current-user", () => ({ currentSession: vi.fn().mockResolvedValue(null) }));
vi.mock("@/hooks/use-pwa-install", () => ({ isStandalone: () => false }));

// Force "supported" + permission granted, and stub firebase to throw on getToken.
const getTokenMock = vi.fn();
vi.mock("firebase/app", () => ({
  initializeApp: () => ({}),
  getApps: () => [{}],
}));
vi.mock("firebase/messaging", () => ({
  getMessaging: () => ({}),
  getToken: (...args: any[]) => getTokenMock(...args),
  onMessage: () => {},
  isSupported: async () => true,
}));

beforeEach(() => {
  reportMock.mockClear();
  toastError.mockClear();
  toastCapturedAction = null;
  getTokenMock.mockReset();

  // Make isLovablePreview() return false: assign a non-lovable hostname.
  Object.defineProperty(window, "location", {
    configurable: true,
    value: {
      ...window.location,
      hostname: "ilwirsports.app",
      href: "https://ilwirsports.app/",
      assign: vi.fn(),
    },
  });
  // Notification + serviceWorker + PushManager
  (globalThis as any).Notification = function () {} as any;
  (globalThis as any).Notification.permission = "granted";
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      getRegistration: async () => ({}),
      register: async () => ({}),
    },
  });
  (window as any).PushManager = function () {};
  // Skip the iframe check
  Object.defineProperty(window, "self", { configurable: true, value: window });
  Object.defineProperty(window, "top", { configurable: true, value: window });

  // /api/public/firebase-config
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

async function flushAsync(times = 8) {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

describe("FCM registration", () => {
  it("success path: getToken resolves → no error toast, no error report", async () => {
    getTokenMock.mockResolvedValue("token-abc");
    const fcm = await freshFcm();
    const t = await fcm.getDeviceToken();
    // This harness is signed out (currentSession → null), so the token cannot
    // be persisted. Spec 018 D-198: getDeviceToken must NOT report a token that
    // never reached fcm_tokens — that is what showed a false "device
    // registered" toast. A successful getToken still raises no error UI.
    expect(t).toBeNull();
    expect(toastError).not.toHaveBeenCalled();
    expect(reportMock).not.toHaveBeenCalled();
  });

  it("success path, signed in: the persisted token is returned", async () => {
    const { currentSession } = await import("@/lib/current-user");
    (currentSession as any).mockResolvedValue({ user: { id: "u-1" } });
    getTokenMock.mockResolvedValue("token-abc");
    const fcm = await freshFcm();
    const t = await fcm.getDeviceToken();
    expect(t).toBe("token-abc");
    expect(toastError).not.toHaveBeenCalled();
    (currentSession as any).mockResolvedValue(null);
  });

  it("failure path: toasts retry, reports sanitized error with attempt + platform", async () => {
    const err = Object.assign(
      new Error(
        "messaging/token-subscribe-failed Bearer abcdefghijklmnopqrstuvwxyz1234567890abcdefgh",
      ),
      {
        name: "FirebaseError",
        code: "messaging/token-subscribe-failed",
      },
    );
    getTokenMock.mockRejectedValue(err);
    const fcm = await freshFcm();

    await fcm.getDeviceToken();
    await flushAsync();

    expect(toastError).toHaveBeenCalledWith(
      "Push notifications couldn't be set up — tap to retry",
      expect.objectContaining({ action: expect.objectContaining({ label: "Retry" }) }),
    );
    expect(reportMock).toHaveBeenCalledTimes(1);
    const payload = reportMock.mock.calls[0][0];
    expect(payload.source).toBe("fcm-registration");
    expect(payload.message).toMatch(/\[attempt 1\/3\]/);
    expect(payload.message).not.toMatch(/abcdefghijklmnopqrstuvwxyz1234567890/);
    expect(payload.message).toMatch(/\[redacted\]/);
    expect(payload.context).toMatchObject({
      attempt: 1,
      maxAttempts: 3,
      errorName: "FirebaseError",
      errorCode: "messaging/token-subscribe-failed",
      permission: "granted",
    });
  });

  it("rapid-retry guard: suppresses additional toasts within cooldown window", async () => {
    getTokenMock.mockRejectedValue(new Error("boom"));
    vi.useFakeTimers();
    const fcm = await freshFcm();

    await fcm.getDeviceToken();
    await flushAsync();
    expect(toastError).toHaveBeenCalledTimes(1);

    // 2nd auto-retry fires after ~1s backoff — toast must NOT re-appear (cooldown 4s)
    await vi.advanceTimersByTimeAsync(1_100);
    await flushAsync();
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("exponential backoff schedules attempts at ~1s then ~2s, capped at FCM_RETRY_MAX", async () => {
    getTokenMock.mockRejectedValue(new Error("boom"));
    vi.useFakeTimers();
    const fcm = await freshFcm();

    await fcm.getDeviceToken(); // attempt 1
    await flushAsync();
    expect(getTokenMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1_000); // backoff → attempt 2
    await flushAsync();
    expect(getTokenMock).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(2_000); // backoff → attempt 3 (last)
    await flushAsync();
    expect(getTokenMock).toHaveBeenCalledTimes(3);

    // No further auto-retry after the cap
    await vi.advanceTimersByTimeAsync(30_000);
    expect(getTokenMock).toHaveBeenCalledTimes(3);
  });

  it("third failure shows Settings deep-link toast that navigates to /settings/notifications", async () => {
    getTokenMock.mockRejectedValue(new Error("boom"));
    vi.useFakeTimers();
    const fcm = await freshFcm();

    await fcm.getDeviceToken();
    await vi.advanceTimersByTimeAsync(1_000);
    await vi.advanceTimersByTimeAsync(2_000);
    // settle the toast import after the 3rd failure (cooldown elapsed)
    await vi.advanceTimersByTimeAsync(5_000);
    await flushAsync();

    const finalCall = toastError.mock.calls.find((c) => c[0] === "Push notification setup failed");
    expect(finalCall).toBeDefined();
    expect(finalCall![1].description).toMatch(/Settings > Notifications/);
    expect(finalCall![1].action.label).toBe("Open settings");

    finalCall![1].action.onClick();
    expect((window.location as any).assign).toHaveBeenCalledWith("/settings/notifications");
  });
});
