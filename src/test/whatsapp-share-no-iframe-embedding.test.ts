import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), message: vi.fn(), success: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { openWhatsAppShare, whatsappNativeUrl } from "@/lib/external-open";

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

  it("desktop embedded preview: breaks out (new tab or top-nav) before any in-frame render", async () => {
    const result = await openWhatsAppShare("hello brothers", {
      platform: "desktop",
      context: "send_to_brotherhood",
    });

    expect(result.ok).toBe(true);
    // Either a real new tab (popup-retry) or a top-frame breakout is valid.
    // What matters: WhatsApp is NEVER rendered inside the in-app iframe.
    expect(["window_open", "window_top"]).toContain(result.method);
    expect(selfHrefAssigned).toBe(false);
    for (const call of openCalls) {
      expect(call.url).not.toMatch(/api\.whatsapp\.com/);
      expect(call.target).toBe("_blank");
    }
  });

  it("desktop normal browser: opens native WhatsApp handoff in a new tab only", async () => {
    Object.defineProperty(window, "top", { configurable: true, get: () => window });

    const result = await openWhatsAppShare("hello brothers", {
      platform: "desktop",
      context: "send_to_brotherhood",
    });

    expect(result.ok).toBe(true);
    expect(result.method).toBe("window_open");
    expect(openCalls).toHaveLength(1);
    expect(openCalls[0].target).toBe("_blank");
    expect(openCalls[0].url).toBe(whatsappNativeUrl("hello brothers"));
    expect(openCalls[0].url).not.toMatch(/api\.whatsapp\.com|web\.whatsapp\.com|wa\.me/);
    expect(topHrefAssigned).toBe(false);
    expect(selfHrefAssigned).toBe(false);
  });

  it("mobile: opens native WhatsApp handoff — never api/web WhatsApp hosts, never in-frame nav", () => {
    for (const platform of ["ios", "android"] as const) {
      openCalls = [];
      topHrefAssigned = false;
      selfHrefAssigned = false;

      openWhatsAppShare("yo akhi", { platform, context: "send_to_brotherhood" });

      expect(openCalls).toHaveLength(1);
      expect(openCalls[0].target).toBe("_blank");
      expect(openCalls[0].url).toMatch(/^whatsapp:\/\/send\?text=/);
      expect(openCalls[0].url).not.toMatch(/api\.whatsapp\.com|web\.whatsapp\.com|wa\.me/);
      expect(topHrefAssigned).toBe(false);
      expect(selfHrefAssigned).toBe(false);
    }
  });
});
