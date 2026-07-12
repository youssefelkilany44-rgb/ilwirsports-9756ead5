// @vitest-environment happy-dom
/**
 * FCM link-source resolution — verifies the priority order
 *   fcmOptions.link > data.click_action > data.link
 * and that malformed/missing values gracefully degrade to a toast
 * without an Open action (no crash, no navigation).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toastSpy = vi.fn();
let onMessageHandler: ((payload: any) => void) | null = null;

vi.mock("@/lib/error-reporter", () => ({ reportClientError: vi.fn() }));
vi.mock("sonner", () => ({
  toast: Object.assign((msg: string, opts?: any) => toastSpy({ msg, opts }), {
    error: (msg: string, opts?: any) => toastSpy({ msg, opts }),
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
      upsert: async () => ({ error: null }),
      delete: () => ({ eq: vi.fn() }),
      insert: vi.fn(),
    }),
  },
}));
vi.mock("@/lib/current-user", () => ({ currentSession: vi.fn().mockResolvedValue(null) }));
vi.mock("@/hooks/use-pwa-install", () => ({ isStandalone: () => false }));
vi.mock("firebase/app", () => ({ initializeApp: () => ({}), getApps: () => [{}] }));
vi.mock("firebase/messaging", () => ({
  getMessaging: () => ({}),
  getToken: async () => "tok",
  onMessage: (_m: unknown, cb: any) => {
    onMessageHandler = cb;
  },
  isSupported: async () => true,
}));

beforeEach(() => {
  toastSpy.mockClear();
  onMessageHandler = null;
  Object.defineProperty(window, "location", {
    configurable: true,
    value: {
      ...window.location,
      hostname: "ilwirsports.app",
      href: "https://ilwirsports.app/",
      assign: vi.fn(),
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

afterEach(() => vi.useRealTimers());

async function setup() {
  vi.resetModules();
  const mod = await import("@/lib/fcm");
  mod.__resetFcmRetryStateForTests();
  await mod.getDeviceToken();
  return mod;
}

async function dispatch(payload: any) {
  toastSpy.mockClear();
  onMessageHandler!(payload);
  await new Promise((r) => setTimeout(r, 0));
  for (let i = 0; i < 16; i++) await Promise.resolve();
  return toastSpy.mock.calls[0]?.[0];
}

describe("FCM link sources", () => {
  beforeEach(async () => {
    await setup();
  });

  it("fcmOptions.link takes precedence over data.click_action and data.link", async () => {
    const c = await dispatch({
      notification: { title: "T", body: "B" },
      fcmOptions: { link: "/from-fcmoptions" },
      data: { click_action: "/from-click-action", link: "/from-data-link" },
    });
    c.opts.action.onClick();
    expect((window.location as any).assign).toHaveBeenCalledWith("/from-fcmoptions");
  });

  it("falls back to data.click_action when fcmOptions.link missing", async () => {
    const c = await dispatch({
      notification: { title: "T", body: "B" },
      data: { click_action: "/from-click-action", link: "/from-data-link" },
    });
    c.opts.action.onClick();
    expect((window.location as any).assign).toHaveBeenCalledWith("/from-click-action");
  });

  it("falls back to data.link when click_action missing", async () => {
    const c = await dispatch({
      notification: { title: "T", body: "B" },
      data: { link: "/from-data-link" },
    });
    c.opts.action.onClick();
    expect((window.location as any).assign).toHaveBeenCalledWith("/from-data-link");
  });

  it("no link anywhere → toast renders without Open action (graceful fallback)", async () => {
    const c = await dispatch({ notification: { title: "T", body: "B" }, data: {} });
    expect(c.opts.action).toBeUndefined();
  });

  it("empty-string link is treated as missing (no Open action, no crash)", async () => {
    const c = await dispatch({
      notification: { title: "T", body: "B" },
      fcmOptions: { link: "" },
      data: { click_action: "", link: "" },
    });
    expect(c.opts.action).toBeUndefined();
  });

  it("malformed payload with only title/body still renders toast", async () => {
    const c = await dispatch({ notification: { title: "Heads up" } });
    expect(c.msg).toBe("Heads up");
    expect(c.opts.action).toBeUndefined();
  });

  it("completely empty payload → no toast (nothing to surface)", async () => {
    await dispatch({ data: {} });
    expect(toastSpy).not.toHaveBeenCalled();
  });
});
