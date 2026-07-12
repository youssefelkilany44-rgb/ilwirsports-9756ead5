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

import { openWhatsAppShare, whatsappNativeUrl } from "@/lib/external-open";
import { toast } from "sonner";

const COMMON_OPTS = { detectSchemeDenial: false as const };

describe("WhatsApp share — synchronous click contract", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "top", { configurable: true, get: () => window });
  });

  afterEach(() => vi.restoreAllMocks());

  it("desktop: immediately opens native WhatsApp handoff before background poster work completes", async () => {
    const posterDone = vi.fn();
    const posterPromise = new Promise<void>((resolve) => {
      queueMicrotask(() => {
        posterDone();
        resolve();
      });
    });
    window.open = vi.fn(() => ({ opener: window }) as Window) as unknown as typeof window.open;

    const result = openWhatsAppShare("hello brothers", {
      platform: "desktop",
      context: "send_to_brotherhood",
      ...COMMON_OPTS,
    });

    expect(result).toEqual({ ok: true, method: "window_open" });
    expect(window.open).toHaveBeenCalledWith(
      whatsappNativeUrl("hello brothers"),
      "_blank",
      "noopener,noreferrer",
    );
    expect(posterDone).not.toHaveBeenCalled();

    await posterPromise;
    expect(posterDone).toHaveBeenCalledTimes(1);
  });

  it("iOS and Android: hand off via anchor click using the whatsapp:// scheme, never web/api hosts", () => {
    for (const platform of ["ios", "android"] as const) {
      const clickSpy = vi.fn();
      const origCreate = document.createElement.bind(document);
      const createSpy = vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
        const el = origCreate(tag) as HTMLAnchorElement;
        if (tag === "a") el.click = clickSpy;
        return el;
      });

      const result = openWhatsAppShare("yo akhi", {
        platform,
        context: "send_to_brotherhood",
        ...COMMON_OPTS,
      });

      expect(result.ok).toBe(true);
      expect(result.method).toBe("anchor");
      expect(clickSpy).toHaveBeenCalled();
      // The anchor's href should be the whatsapp:// scheme
      const anchorCalls = createSpy.mock.results
        .map((r) => r.value as HTMLAnchorElement)
        .filter((el) => el.tagName === "A");
      const opened = anchorCalls[anchorCalls.length - 1]?.href ?? "";
      expect(opened).toMatch(/^whatsapp:\/\/send\?text=/);
      expect(opened).not.toMatch(/api\.whatsapp\.com|web\.whatsapp\.com|wa\.me/);
      createSpy.mockRestore();
    }
  });

  it("popup blocked on desktop: anchor fallback succeeds before the blocked path triggers", () => {
    window.open = vi.fn(() => null) as unknown as typeof window.open;

    const result = openWhatsAppShare("caption", { platform: "desktop", ...COMMON_OPTS });

    // Desktop secondary strategy is anchor → still succeeds without surfacing
    // the blocked toast.
    expect(result.ok).toBe(true);
    expect(result.method).toBe("anchor");
    expect(toast.success).toHaveBeenCalledWith("Opening WhatsApp ⚡");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("fully blocked (all strategies fail): copies caption and shows actionable fallback toast", () => {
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
    const writeText = vi.fn();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });

    const result = openWhatsAppShare("caption", { platform: "desktop", ...COMMON_OPTS });

    expect(result).toEqual({ ok: false, method: "blocked" });
    expect(writeText).toHaveBeenCalledWith("caption");
    // Actionable toast with an "Open WhatsApp" action button
    const fallbackCall = (toast.success as ReturnType<typeof vi.fn>).mock.calls.find(
      ([msg]) => typeof msg === "string" && msg.startsWith("Caption copied"),
    );
    expect(fallbackCall).toBeTruthy();
    expect(fallbackCall?.[1]?.action?.label).toBe("Open WhatsApp");
    expect(toast.error).not.toHaveBeenCalled();
  });
});
