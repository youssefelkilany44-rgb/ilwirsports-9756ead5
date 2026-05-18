import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), message: vi.fn(), success: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import {
  detectWhatsAppPlatform,
  openExternal,
  openWhatsAppShare,
  reserveExternalWindow,
  whatsappNativeUrl,
  whatsappShareUrl,
  whatsappWaMeUrl,
  whatsappWebUrl,
} from "@/lib/external-open";
import { track } from "@/lib/analytics";
import { toast } from "sonner";

const URL_FIXTURE = "https://wa.me/?text=hi";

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
  it("uses native deep links on mobile and WhatsApp Web only for desktop", () => {
    expect(detectWhatsAppPlatform("Mozilla/5.0 (iPhone)")).toBe("ios");
    expect(detectWhatsAppPlatform("Mozilla/5.0 (Linux; Android 14)")).toBe("android");
    expect(whatsappShareUrl("hello world", "ios")).toBe(whatsappNativeUrl("hello world"));
    expect(whatsappShareUrl("hello world", "android")).toBe(whatsappNativeUrl("hello world"));
    expect(whatsappShareUrl("hello world", "desktop")).toBe(whatsappWebUrl("hello world"));
    expect(whatsappWaMeUrl("hello world")).toMatch(/^https:\/\/wa\.me\/\?text=/);
  });
});

describe("openWhatsAppShare blocked-fallback toast", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "top", { configurable: true, get: () => window });
  });

  it("uses a user-gesture reserved tab for desktop instead of late anchor fallback", async () => {
    const reserved = { location: { href: "about:blank" }, opener: window } as unknown as Window;
    window.open = vi.fn(() => reserved) as unknown as typeof window.open;

    const result = await openWhatsAppShare("hi", { platform: "desktop", externalWindow: reserved });

    expect(result).toEqual({ ok: true, method: "window_open" });
    expect(reserved.location.href).toBe(whatsappWebUrl("hi"));
    expect(window.open).not.toHaveBeenCalledWith(whatsappWebUrl("hi"), "_blank", expect.anything());
  });

  it("reserves a real blank tab synchronously for async poster generation", () => {
    const reserved = { location: { href: "about:blank" }, opener: window } as unknown as Window;
    window.open = vi.fn(() => reserved) as unknown as typeof window.open;

    expect(reserveExternalWindow("test_reserve")).toBe(reserved);
    expect(window.open).toHaveBeenCalledWith("about:blank", "_blank");
    expect((reserved as unknown as { opener: Window | null }).opener).toBe(null);
  });

  it("embedded desktop blocks WhatsApp Web entirely and falls back to copied caption", async () => {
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
    const writeText = vi.fn();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    const result = await openWhatsAppShare("hi", { platform: "desktop" });
    expect(result.ok).toBe(false);
    expect(toast.error).toHaveBeenCalledWith(
      "WhatsApp couldn't open here",
      expect.objectContaining({
        description: "Caption copied — paste it into WhatsApp manually.",
        action: expect.objectContaining({ label: "Copy caption" }),
      }),
    );
    expect(window.open).not.toHaveBeenCalledWith(whatsappWebUrl("hi"), expect.anything(), expect.anything());
    expect(writeText).toHaveBeenCalledWith("hi");
  });

  it("does NOT toast when window.open succeeds", async () => {
    window.open = vi.fn(() => ({}) as Window) as unknown as typeof window.open;
    await openWhatsAppShare("hi", { platform: "android" });
    expect(toast.error).not.toHaveBeenCalled();
  });
});
