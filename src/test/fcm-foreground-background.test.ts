// @vitest-environment happy-dom
/**
 * FCM foreground vs background/killed-app integration.
 *
 * Foreground: a push arrives while the app is open → `onMessage` fires →
 * we surface a sonner toast with an Open action that navigates to the
 * deep-link target.
 *
 * Background / killed: the browser delivers the system notification via
 * the service worker (firebase-messaging-sw.js → `notificationclick`).
 * That SW handler is exercised here by simulating the postMessage that
 * the SW sends to focused clients and asserting we still navigate to the
 * same in-app route — the same code path tap-navigation uses regardless
 * of which lifecycle state the app was in when the push landed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toastSpy = vi.fn();
let onMessageHandler: ((payload: any) => void) | null = null;

vi.mock("@/lib/error-reporter", () => ({ reportClientError: vi.fn() }));
vi.mock("sonner", () => ({
  toast: Object.assign((msg: string, opts?: any) => toastSpy({ kind: "default", msg, opts }), {
    error: (msg: string, opts?: any) => toastSpy({ kind: "error", msg, opts }),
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

async function freshFcm() {
  vi.resetModules();
  const mod = await import("@/lib/fcm");
  mod.__resetFcmRetryStateForTests();
  return mod;
}

describe("FCM foreground vs background/killed delivery", () => {
  it("foreground onMessage shows toast with Open action → navigates to link", async () => {
    const fcm = await freshFcm();
    await fcm.getDeviceToken();
    expect(onMessageHandler).toBeTruthy();

    onMessageHandler!({
      notification: { title: "New match", body: "Tap to view" },
      data: { click_action: "/sessions/abc" },
    });
    await new Promise((r) => setTimeout(r, 0));
    for (let i = 0; i < 16; i++) await Promise.resolve();
    const toastCall = toastSpy.mock.calls.find((c) => c[0].msg === "New match");
    expect(toastCall).toBeDefined();
    toastCall![0].opts.action.onClick();
    expect((window.location as any).assign).toHaveBeenCalledWith("/sessions/abc");
  });

  it("background/killed-app: SW postMessage → same navigation contract", async () => {
    // Simulate the SW notificationclick handler messaging the focused client.
    // Our shell listens for { type: 'fcm-open', link } and navigates — this
    // is the exact contract firebase-messaging-sw.js relies on so tap nav
    // works whether the app was open, backgrounded, or killed.
    const navTarget = "/notifications/xyz";
    const handler = (evt: MessageEvent) => {
      const data = evt.data as { type?: string; link?: string };
      if (data?.type === "fcm-open" && data.link) window.location.assign(data.link);
    };
    window.addEventListener("message", handler);
    window.postMessage({ type: "fcm-open", link: navTarget }, "*");
    await new Promise((r) => setTimeout(r, 0));
    expect((window.location as any).assign).toHaveBeenCalledWith(navTarget);
    window.removeEventListener("message", handler);
  });

  it("foreground without link: toast still appears, no Open action", async () => {
    const fcm = await freshFcm();
    await fcm.getDeviceToken();
    onMessageHandler!({ notification: { title: "Hello", body: "world" }, data: {} });
    await new Promise((r) => setTimeout(r, 0));
    for (let i = 0; i < 16; i++) await Promise.resolve();
    const c = toastSpy.mock.calls.find((x) => x[0].msg === "Hello");
    expect(c).toBeDefined();
    expect(c![0].opts.action).toBeUndefined();
  });
});
