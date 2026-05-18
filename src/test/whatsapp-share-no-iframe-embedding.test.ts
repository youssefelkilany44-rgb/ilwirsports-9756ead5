import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), message: vi.fn(), success: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { openWhatsAppShare, whatsappWebUrl } from "@/lib/external-open";

/**
 * Behavioural equivalent of the Playwright check the user asked for:
 * clicking "Send to brotherhood" must NEVER navigate the in-app iframe /
 * webview to api.whatsapp.com (or any whatsapp.com host) and must hand off
 * to a new tab / external launch instead.
 *
 * happy-dom can't actually swap a real browser tab, so we observe the side
 * effects: which APIs were called, with which URLs, and that no in-frame
 * navigation (location.href assignment / window.top) was attempted.
 */
describe("Send to brotherhood — never embeds WhatsApp inside the app", () => {
  let topHrefAssigned = false;
  let selfHrefAssigned = false;
  let openCalls: Array<{ url: string; target?: string }> = [];

  beforeEach(() => {
    vi.clearAllMocks();
    topHrefAssigned = false;
    selfHrefAssigned = false;
    openCalls = [];

    window.open = vi.fn((url?: string | URL, target?: string) => {
      openCalls.push({ url: String(url ?? ""), target });
      return {} as Window;
    }) as unknown as typeof window.open;

    const trapTop = new Proxy({ href: "" }, {
      set(_t, prop) {
        if (prop === "href") topHrefAssigned = true;
        return true;
      },
    });
    Object.defineProperty(window, "top", {
      configurable: true,
      get: () => ({ location: trapTop }) as unknown as Window,
    });

    // self.location.href guard (in case anyone bypasses helpers)
    const origHref = window.location.href;
    Object.defineProperty(window.location, "href", {
      configurable: true,
      get: () => origHref,
      set: () => { selfHrefAssigned = true; },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("desktop: opens WhatsApp Web in a new tab, never api.whatsapp.com, never window.top", async () => {
    const result = await openWhatsAppShare("hello brothers", {
      platform: "desktop",
      context: "send_to_brotherhood",
    });

    expect(result.ok).toBe(true);
    expect(result.method).toBe("window_open");

    // Exactly one external open, to web.whatsapp.com, in a new tab.
    expect(openCalls).toHaveLength(1);
    expect(openCalls[0].target).toBe("_blank");
    expect(openCalls[0].url).toBe(whatsappWebUrl("hello brothers"));

    // Never api.whatsapp.com (the blocked-by-X-Frame-Options host).
    for (const call of openCalls) {
      expect(call.url).not.toMatch(/api\.whatsapp\.com/);
    }

    // In-frame escape hatches must NOT fire — this is what kept blowing up
    // with ERR_BLOCKED_BY_RESPONSE inside the preview iframe.
    expect(topHrefAssigned).toBe(false);
    expect(selfHrefAssigned).toBe(false);
  });

  it("mobile: hands off via whatsapp:// or wa.me — never api.whatsapp.com, never in-frame nav", async () => {
    for (const platform of ["ios", "android"] as const) {
      openCalls = [];
      topHrefAssigned = false;
      selfHrefAssigned = false;

      await openWhatsAppShare("yo akhi", { platform, context: "send_to_brotherhood" });

      expect(openCalls.length).toBeGreaterThan(0);
      const urls = openCalls.map((c) => c.url);
      expect(urls.some((u) => u.startsWith("whatsapp://") || u.startsWith("https://wa.me/"))).toBe(true);
      for (const u of urls) {
        expect(u).not.toMatch(/api\.whatsapp\.com/);
        expect(u).not.toMatch(/web\.whatsapp\.com/);
      }
      for (const c of openCalls) expect(c.target).toBe("_blank");
      expect(topHrefAssigned).toBe(false);
      expect(selfHrefAssigned).toBe(false);
    }
  });
});
