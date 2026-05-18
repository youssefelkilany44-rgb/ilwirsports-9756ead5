import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), message: vi.fn(), success: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import {
  openWhatsAppShare,
  reserveExternalWindow,
  whatsappWebUrl,
} from "@/lib/external-open";

/**
 * Safari + desktop popup-blocker contract:
 *   1. The reserved about:blank tab is opened SYNCHRONOUSLY on click (before
 *      any await for poster generation).
 *   2. After async poster generation resolves, that same reserved tab is
 *      redirected to web.whatsapp.com — never api.whatsapp.com, never the
 *      in-app iframe.
 *   3. If the reserved handle came back null OR was closed (popup blocker),
 *      openWhatsAppShare retries window.open one more time before giving up.
 */
describe("WhatsApp share — popup blocker reserved-tab contract", () => {
  let origTop: PropertyDescriptor | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    origTop = Object.getOwnPropertyDescriptor(window, "top");
    // Pretend we are NOT inside an iframe so the desktop path takes
    // window_open instead of window_top.
    Object.defineProperty(window, "top", { configurable: true, get: () => window });
  });

  afterEach(() => {
    if (origTop) Object.defineProperty(window, "top", origTop);
    vi.restoreAllMocks();
  });

  it("reserves about:blank synchronously on click, then redirects after poster generation", async () => {
    const reserved = { location: { href: "about:blank" }, opener: window, closed: false } as unknown as Window;
    window.open = vi.fn(() => reserved) as unknown as typeof window.open;

    // Step 1: synchronous reservation on click — runs BEFORE any await.
    const handle = reserveExternalWindow("send_to_brotherhood");
    expect(handle).toBe(reserved);
    expect(window.open).toHaveBeenCalledTimes(1);
    expect(window.open).toHaveBeenCalledWith("about:blank", "_blank");
    expect(reserved.location.href).toBe("about:blank");

    // Step 2: async "poster generation" resolves.
    await new Promise((r) => setTimeout(r, 5));
    expect(reserved.location.href).toBe("about:blank");

    // Step 3: hand off — same reserved tab is redirected, no extra window.open call.
    const result = await openWhatsAppShare("hello brothers", {
      platform: "desktop",
      externalWindow: handle,
    });

    expect(result).toEqual({ ok: true, method: "window_open" });
    expect(reserved.location.href).toBe(whatsappWebUrl("hello brothers"));
    expect(reserved.location.href).not.toMatch(/api\.whatsapp\.com/);
    expect(window.open).toHaveBeenCalledTimes(1); // reservation only — no second open
  });

  it("retries window.open when the reserved tab handle is null (popup blocked)", async () => {
    let firstCall = true;
    const fallbackTab = { location: { href: "" }, opener: window, closed: false } as unknown as Window;
    window.open = vi.fn(() => {
      if (firstCall) {
        firstCall = false;
        return null; // simulate Safari blocking the first sync open
      }
      return fallbackTab;
    }) as unknown as typeof window.open;

    // First reservation returns null (blocked).
    const handle = reserveExternalWindow("send_to_brotherhood");
    expect(handle).toBeNull();

    // openWhatsAppShare should retry window.open since the reserved handle was null.
    const result = await openWhatsAppShare("hello brothers", {
      platform: "desktop",
      externalWindow: handle,
    });

    expect(result).toEqual({ ok: true, method: "window_open" });
    // First call was the blocked reservation, second is the retry to web.whatsapp.com.
    const calls = (window.open as unknown as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls.length).toBeGreaterThanOrEqual(2);
    const retryCall = calls[calls.length - 1];
    expect(String(retryCall[0])).toBe(whatsappWebUrl("hello brothers"));
    expect(String(retryCall[0])).not.toMatch(/api\.whatsapp\.com/);
  });

  it("retries window.open when the reserved tab is closed before redirect", async () => {
    const closedTab = { location: { href: "about:blank" }, opener: window, closed: true } as unknown as Window;
    const retryTab = { location: { href: "" }, opener: window, closed: false } as unknown as Window;
    let count = 0;
    window.open = vi.fn(() => {
      count += 1;
      return count === 1 ? closedTab : retryTab;
    }) as unknown as typeof window.open;

    const handle = reserveExternalWindow("send_to_brotherhood");
    expect(handle).toBe(closedTab);

    const result = await openWhatsAppShare("hi", {
      platform: "desktop",
      externalWindow: handle,
    });

    expect(result.ok).toBe(true);
    expect(closedTab.location.href).toBe("about:blank"); // never redirected (was closed)
    const calls = (window.open as unknown as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls.length).toBe(2);
    expect(String(calls[1][0])).toBe(whatsappWebUrl("hi"));
  });
});

/**
 * Platform handoff contract — iOS / Android must hand off via the native
 * whatsapp:// scheme or wa.me, and must NEVER render web.whatsapp.com or
 * api.whatsapp.com inside the in-app webview.
 */
describe("WhatsApp share — mobile native handoff", () => {
  let topHrefAssigned: string[] = [];
  let openCalls: string[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    topHrefAssigned = [];
    openCalls = [];

    window.open = vi.fn((url?: string | URL) => {
      openCalls.push(String(url ?? ""));
      return {} as Window;
    }) as unknown as typeof window.open;

    const trap = new Proxy({ href: "" }, {
      set(_t, prop, value) {
        if (prop === "href") topHrefAssigned.push(String(value));
        return true;
      },
    });
    Object.defineProperty(window, "top", {
      configurable: true,
      get: () => ({ location: trap }) as unknown as Window,
    });
  });

  afterEach(() => vi.restoreAllMocks());

  for (const platform of ["ios", "android"] as const) {
    it(`${platform}: uses whatsapp:// (and falls back to wa.me) — never web/api.whatsapp.com, never in-app webview`, async () => {
      const result = await openWhatsAppShare("yo akhi", { platform, context: "send_to_brotherhood" });
      expect(result.ok).toBe(true);

      const allUrls = [...topHrefAssigned, ...openCalls];
      expect(allUrls.length).toBeGreaterThan(0);

      // Must use whatsapp:// or wa.me only.
      for (const url of allUrls) {
        expect(url).not.toMatch(/api\.whatsapp\.com/);
        expect(url).not.toMatch(/web\.whatsapp\.com/);
      }
      const usedNative = allUrls.some((u) => u.startsWith("whatsapp://send"));
      const usedWaMe = allUrls.some((u) => u.startsWith("https://wa.me/"));
      expect(usedNative || usedWaMe).toBe(true);

      // Mobile should not pop a new browser tab inside the app shell —
      // the OS handles the deep link via top-level navigation.
      expect(openCalls).toHaveLength(0);
    });
  }
});
