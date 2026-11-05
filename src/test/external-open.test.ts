import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), message: vi.fn(), success: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  },
}));

import {
  detectWhatsAppPlatform,
  openExternal,
  openWhatsAppShare,
  whatsappNativeUrl,
  whatsappShareUrl,
} from "@/lib/external-open";
import { track } from "@/lib/analytics";
import { toast } from "sonner";

const URL_FIXTURE = "whatsapp://send?text=hi";

describe("openExternal", () => {
  let origOpen: typeof window.open;
  beforeEach(() => {
    origOpen = window.open;
    vi.clearAllMocks();
  });
  afterEach(() => {
    window.open = origOpen;
    vi.restoreAllMocks();
  });

  it("uses window.open when it returns a window handle", () => {
    const fakeWin = {} as Window;
    window.open = vi.fn(() => fakeWin) as unknown as typeof window.open;
    const result = openExternal(URL_FIXTURE, { context: "test" });
    expect(result).toEqual({ ok: true, method: "window_open" });
    expect(window.open).toHaveBeenCalledWith(URL_FIXTURE, "_blank", "noopener,noreferrer");
    expect(track).toHaveBeenCalledWith(
      "external_open",
      expect.objectContaining({ method: "window_open", context: "test" }),
    );
  });

  it("falls back to anchor click when window.open returns null", () => {
    window.open = vi.fn(() => null) as unknown as typeof window.open;
    const clickSpy = vi.fn();
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = origCreate(tag) as HTMLAnchorElement;
      if (tag === "a") el.click = clickSpy;
      return el;
    });
    const result = openExternal(URL_FIXTURE);
    expect(result).toEqual({ ok: true, method: "anchor" });
    expect(clickSpy).toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith(
      "external_open",
      expect.objectContaining({ method: "anchor" }),
    );
  });

  it("falls back to window.top navigation when window.open and anchor both fail", () => {
    window.open = vi.fn(() => null) as unknown as typeof window.open;
    vi.spyOn(document, "createElement").mockImplementation(() => {
      throw new Error("anchor blocked");
    });
    // Stub window.top.location so we can detect navigation without actually navigating happy-dom.
    const loc = { href: "" } as Location;
    Object.defineProperty(window, "top", {
      configurable: true,
      get: () => ({ location: loc }) as unknown as Window,
    });
    const result = openExternal(URL_FIXTURE);
    expect(result).toEqual({ ok: true, method: "window_top" });
    expect(loc.href).toBe(URL_FIXTURE);
    expect(track).toHaveBeenCalledWith(
      "external_open",
      expect.objectContaining({ method: "window_top" }),
    );
  });

  it("returns blocked + tracks when every strategy fails", () => {
    window.open = vi.fn(() => null) as unknown as typeof window.open;
    vi.spyOn(document, "createElement").mockImplementation(() => {
      throw new Error("anchor blocked");
    });
    Object.defineProperty(window, "top", {
      configurable: true,
      get: () => {
        throw new Error("cross-origin");
      },
    });
    const result = openExternal(URL_FIXTURE, { context: "ctx" });
    expect(result).toEqual({ ok: false, method: "blocked" });
    expect(track).toHaveBeenCalledWith(
      "external_open_blocked",
      expect.objectContaining({ context: "ctx" }),
    );
  });
});

describe("whatsappShareUrl", () => {
  it("uses native whatsapp://send on every platform", () => {
    expect(detectWhatsAppPlatform("Mozilla/5.0 (iPhone)")).toBe("ios");
    expect(detectWhatsAppPlatform("Mozilla/5.0 (Linux; Android 14)")).toBe("android");
    expect(whatsappNativeUrl("hello world")).toMatch(/^whatsapp:\/\/send\?text=/);
    expect(whatsappShareUrl("hello world", "ios")).toBe(whatsappNativeUrl("hello world"));
    expect(whatsappShareUrl("hello world", "android")).toBe(whatsappNativeUrl("hello world"));
    expect(whatsappShareUrl("hello world", "desktop")).toBe(whatsappNativeUrl("hello world"));
  });
});

describe("openWhatsAppShare blocked-fallback toast", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "top", { configurable: true, get: () => window });
  });

  it("opens native whatsapp:// synchronously in a real new tab on desktop", () => {
    window.open = vi.fn(() => ({}) as Window) as unknown as typeof window.open;

    const result = openWhatsAppShare("hi", { platform: "desktop", detectSchemeDenial: false });

    expect(result).toEqual({ ok: true, method: "window_open" });
    expect(window.open).toHaveBeenCalledWith(
      whatsappNativeUrl("hi"),
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("when every strategy fails: copies caption and shows actionable fallback toast", async () => {
    window.open = vi.fn(() => null) as unknown as typeof window.open;
    vi.spyOn(document, "createElement").mockImplementation(() => {
      throw new Error("blocked");
    });
    Object.defineProperty(window, "top", {
      configurable: true,
      get: () => {
        throw new Error("cross-origin");
      },
    });
    // Must resolve: the fallback chains `.then()` on the clipboard promise and
    // treats a non-promise return as a copy failure.
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    const result = openWhatsAppShare("hi", { platform: "desktop", detectSchemeDenial: false });

    expect(result.ok).toBe(false);
    expect(writeText).toHaveBeenCalledWith("hi");
    // The toast is raised from the clipboard promise's `then`, so let the
    // microtask queue drain before reading the mock's calls.
    await Promise.resolve();
    await Promise.resolve();
    const fallback = (toast.success as ReturnType<typeof vi.fn>).mock.calls.find(
      ([msg]) => typeof msg === "string" && msg.startsWith("Caption copied"),
    );
    expect(fallback?.[1]?.action?.label).toBe("Open WhatsApp");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("does NOT show fallback when handoff succeeds", () => {
    window.open = vi.fn(() => ({}) as Window) as unknown as typeof window.open;
    openWhatsAppShare("hi", { platform: "android", detectSchemeDenial: false });
    expect(toast.error).not.toHaveBeenCalled();
    const fallback = (toast.success as ReturnType<typeof vi.fn>).mock.calls.find(
      ([msg]) => typeof msg === "string" && msg.startsWith("Caption copied"),
    );
    expect(fallback).toBeFalsy();
  });
});
