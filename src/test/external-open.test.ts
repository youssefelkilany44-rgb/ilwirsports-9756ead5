import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), message: vi.fn(), success: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import {
  detectWhatsAppPlatform,
  openExternal,
  openWhatsAppShare,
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
  it("uses stable wa.me on mobile and WhatsApp Web only for desktop", () => {
    expect(detectWhatsAppPlatform("Mozilla/5.0 (iPhone)")).toBe("ios");
    expect(detectWhatsAppPlatform("Mozilla/5.0 (Linux; Android 14)")).toBe("android");
    expect(whatsappNativeUrl("hello world")).toMatch(/^whatsapp:\/\/send\?text=/);
    expect(whatsappShareUrl("hello world", "ios")).toBe(whatsappWaMeUrl("hello world"));
    expect(whatsappShareUrl("hello world", "android")).toBe(whatsappWaMeUrl("hello world"));
    expect(whatsappShareUrl("hello world", "desktop")).toBe(whatsappWebUrl("hello world"));
    expect(whatsappWaMeUrl("hello world")).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(whatsappWebUrl("hello world")).toMatch(/^https:\/\/web\.whatsapp\.com\/send\?text=/);
  });
});

describe("openWhatsAppShare blocked-fallback toast", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "top", { configurable: true, get: () => window });
  });

  it("opens desktop WhatsApp Web synchronously in a real new tab", () => {
    window.open = vi.fn(() => ({}) as Window) as unknown as typeof window.open;

    const result = openWhatsAppShare("hi", { platform: "desktop" });

    expect(result).toEqual({ ok: true, method: "window_open" });
    expect(window.open).toHaveBeenCalledWith(whatsappWebUrl("hi"), "_blank", "noopener,noreferrer");
  });

  it("copies the caption with an emerald success toast when popup is blocked", () => {
    window.open = vi.fn(() => null) as unknown as typeof window.open;
    const writeText = vi.fn();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    const result = openWhatsAppShare("hi", { platform: "desktop" });

    expect(result.ok).toBe(false);
    expect(window.open).toHaveBeenCalledWith(whatsappWebUrl("hi"), "_blank", "noopener,noreferrer");
    expect(writeText).toHaveBeenCalledWith("hi");
    expect(toast.success).toHaveBeenCalledWith("Caption copied • open WhatsApp to paste", { duration: 4000 });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("does NOT toast when window.open succeeds", async () => {
    window.open = vi.fn(() => ({}) as Window) as unknown as typeof window.open;
    await openWhatsAppShare("hi", { platform: "android" });
    expect(toast.error).not.toHaveBeenCalled();
  });
});
