import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), message: vi.fn(), success: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { openExternal, openWhatsAppShare, whatsappShareUrl } from "@/lib/external-open";
import { track } from "@/lib/analytics";
import { toast } from "sonner";

const URL_FIXTURE = "https://api.whatsapp.com/send?text=hi";

describe("openExternal", () => {
  let origOpen: typeof window.open;
  beforeEach(() => {
    origOpen = window.open;
    vi.clearAllMocks();
  });
  afterEach(() => {
    window.open = origOpen;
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
  it("uses the un-framed api.whatsapp.com deep link, never web.whatsapp.com", () => {
    const url = whatsappShareUrl("hello world");
    expect(url).toMatch(/^https:\/\/api\.whatsapp\.com\/send\?text=/);
    expect(url).not.toContain("web.whatsapp.com");
    expect(url).toContain(encodeURIComponent("hello world"));
  });
});

describe("openWhatsAppShare blocked-fallback toast", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows a toast with manual copy action when every open strategy is blocked", () => {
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

    const result = openWhatsAppShare("hi");
    expect(result.ok).toBe(false);
    expect(toast.error).toHaveBeenCalledWith(
      "WhatsApp couldn't open here",
      expect.objectContaining({
        description: expect.stringContaining("Link copied"),
        action: expect.objectContaining({ label: "Copy link" }),
      }),
    );
    expect(writeText).toHaveBeenCalledWith(whatsappShareUrl("hi"));
  });

  it("does NOT toast when window.open succeeds", () => {
    window.open = vi.fn(() => ({}) as Window) as unknown as typeof window.open;
    openWhatsAppShare("hi");
    expect(toast.error).not.toHaveBeenCalled();
  });
});
