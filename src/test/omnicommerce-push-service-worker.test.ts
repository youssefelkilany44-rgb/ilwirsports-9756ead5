// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const source = readFileSync(join(process.cwd(), "public/firebase-messaging-sw.js"), "utf8");
const data = {
  campaignId: "campaign",
  notificationId: "notification",
  trackToken: "v2.fixture.signature",
  url: "/notifications",
  title: "Fixture",
  body: "No network",
};

async function worker(permission = "granted") {
  const order: string[] = [];
  const listeners = new Map<string, (event: unknown) => void>();
  const receipts: Array<Record<string, unknown>> = [];
  let background: ((payload: unknown) => Promise<void>) | undefined;
  const show = vi.fn().mockResolvedValue(undefined);
  const focus = vi.fn().mockResolvedValue(undefined);
  const opened = { focus };
  const openWindow = vi.fn().mockResolvedValue(opened);
  const matchAll = vi.fn().mockResolvedValue([]);
  const fetch = vi.fn(async (url: string, options?: { body?: string }) => {
    if (url === "/api/public/firebase-config")
      return { ok: true, json: async () => ({ apiKey: "fixture" }) };
    if (url === "/api/public/push-track") receipts.push(JSON.parse(options!.body!));
    return { ok: true };
  });
  const Notification = function () {};
  Object.assign(Notification, { permission });
  Object.assign(Notification.prototype, { actions: [] });
  const self = {
    Notification,
    registration: { showNotification: show },
    location: {
      href: "https://ilwirsports.app/firebase-messaging-sw.js",
      origin: "https://ilwirsports.app",
    },
    navigator: { userAgent: "fixture" },
    clients: { matchAll, openWindow },
    addEventListener: (name: string, fn: (event: unknown) => void) => {
      order.push(name);
      listeners.set(name, fn);
    },
  };
  runInNewContext(
    source,
    {
      self,
      Notification,
      fetch,
      URL,
      Response,
      importScripts: () => order.push("firebase-import"),
      firebase: {
        apps: [],
        initializeApp: vi.fn(),
        messaging: () => ({
          onBackgroundMessage: (fn: typeof background) => {
            background = fn;
          },
        }),
      },
    },
    { timeout: 1000 },
  );
  await vi.waitFor(() => expect(background).toBeTypeOf("function"));
  async function click(payload: Record<string, unknown>, action = "") {
    let pending: Promise<void> | undefined;
    const event = {
      action,
      notification: { data: payload, close: vi.fn() },
      stopImmediatePropagation: vi.fn(),
      waitUntil: (promise: Promise<void>) => {
        pending = promise;
      },
    };
    listeners.get("notificationclick")!(event);
    await pending;
    return event;
  }
  return {
    background: background!,
    receipts,
    order,
    show,
    fetch,
    matchAll,
    openWindow,
    focus,
    click,
  };
}

describe("FCM service-worker observations", () => {
  it("installs the ILWIR click owner before Firebase and unwraps its native payload", async () => {
    const w = await worker();
    expect(w.order[0]).toBe("notificationclick");
    expect(w.order.indexOf("notificationclick")).toBeLessThan(w.order.indexOf("firebase-import"));
    const event = await w.click({ FCM_MSG: { data } });
    expect(event.stopImmediatePropagation).toHaveBeenCalledOnce();
    expect(event.notification.close).toHaveBeenCalledOnce();
    expect(w.openWindow).toHaveBeenCalledWith("/notifications");
    expect(w.receipts.map((r) => r.type)).toEqual(["clicked", "route_resolved"]);
    expect(w.receipts[0]).toMatchObject({
      trackToken: data.trackToken,
      notificationId: data.notificationId,
    });
  });

  it("records SDK receipt without duplicating Firebase's automatic notification or guessing display", async () => {
    const w = await worker();
    await w.background({ data, notification: { title: "SDK owns this" } });
    expect(w.show).not.toHaveBeenCalled();
    expect(w.receipts.map((r) => r.type)).toEqual(["received"]);
  });

  it("records display only after data-only showNotification succeeds", async () => {
    const w = await worker();
    let release!: () => void;
    w.show.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const pending = w.background({ data });
    expect(w.receipts.map((r) => r.type)).toEqual(["received"]);
    expect(w.show).toHaveBeenCalledOnce();
    release();
    await pending;
    expect(w.receipts.map((r) => r.type)).toEqual(["received", "displayed"]);
  });

  it("retains receipt but no display proof when notification display fails", async () => {
    const w = await worker();
    w.show.mockRejectedValueOnce(new Error("display refused"));
    await w.background({ data });
    expect(w.receipts.map((r) => r.type)).toEqual(["received"]);
    expect(w.fetch.mock.calls.some(([url]) => url === "/api/public/sw-error")).toBe(true);
  });

  it("does not fabricate display after permission is revoked", async () => {
    const w = await worker("denied");
    await w.background({ data });
    expect(w.show).not.toHaveBeenCalled();
    expect(w.receipts.map((r) => r.type)).toEqual(["received"]);
  });

  it("keeps urgent signed actions and plain fallback without unsigned tracking", async () => {
    const w = await worker();
    const urgent = {
      ...data,
      trackToken: undefined,
      category: "session_reminder",
      rsvpAsk: "1",
      yesUrl: "/api/public/signed-action?fixture=yes",
      releaseUrl: "/api/public/signed-action?fixture=release",
    };
    w.show.mockRejectedValueOnce(new Error("actions unsupported"));
    await w.background({ data: urgent });
    expect(w.show).toHaveBeenCalledTimes(2);
    expect(w.show.mock.calls[0][1].actions).toEqual([
      { action: "yes", title: "YES" },
      { action: "release", title: "RELEASE SPOT" },
    ]);
    expect(w.show.mock.calls[1][1]).not.toHaveProperty("actions");
    await w.click(urgent, "yes");
    expect(w.openWindow).toHaveBeenCalledWith(urgent.yesUrl);
    expect(w.receipts).toEqual([]);
  });

  it("requires an actual client result before reporting successful navigation", async () => {
    const w = await worker();
    const navigate = vi.fn().mockResolvedValue(null);
    w.matchAll.mockResolvedValue([{ navigate, focus: vi.fn() }]);
    w.openWindow.mockResolvedValue(null);
    await w.click(data);
    expect(navigate).toHaveBeenCalledWith(data.url);
    expect(w.receipts.map((r) => r.type)).toEqual(["clicked", "route_failed"]);
    expect(w.show).toHaveBeenCalledWith(
      "ILWIR Sports",
      expect.objectContaining({ tag: "sw-notif-fallback" }),
    );
  });

  it("leaves an unrelated notification's click handler alone", async () => {
    const w = await worker();
    const event = await w.click({ foreign: true });
    expect(event.stopImmediatePropagation).not.toHaveBeenCalled();
    expect(event.notification.close).not.toHaveBeenCalled();
    expect(w.openWindow).not.toHaveBeenCalled();
    expect(w.receipts).toEqual([]);
  });
});
