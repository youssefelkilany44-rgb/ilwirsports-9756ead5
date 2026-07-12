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

/**
 * Behavioural equivalent of the Playwright check:
 * clicking "Send to brotherhood" must NEVER navigate the in-app iframe /
 * webview to api.whatsapp.com (or any whatsapp.com host) and must hand off
 * to a new tab / native scheme instead.
 */
describe("Send to brotherhood — never embeds WhatsApp inside the app", () => {
  let topHrefAssigned = false;
  let selfHrefAssigned = false;
  let openCalls: Array<{ url: string; target?: string }> = [];
  let anchorHrefs: string[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    topHrefAssigned = false;
    selfHrefAssigned = false;
    openCalls = [];
    anchorHrefs = [];

    window.open = vi.fn((url?: string | URL, target?: string) => {
      openCalls.push({ url: String(url ?? ""), target });
      return {} as Window;
    }) as unknown as typeof window.open;

    const trapTop = new Proxy(
      { href: "" },
      {
        set(_t, prop) {
          if (prop === "href") topHrefAssigned = true;
          return true;
        },
      },
    );
    Object.defineProperty(window, "top", {
      configurable: true,
      get: () => ({ location: trapTop }) as unknown as Window,
    });

    const origHref = window.location.href;
    Object.defineProperty(window.location, "href", {
      configurable: true,
      get: () => origHref,
      set: () => {
        selfHrefAssigned = true;
      },
    });

    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = origCreate(tag) as HTMLAnchorElement;
      if (tag === "a") {
        const realClick = el.click.bind(el);
        el.click = () => {
          anchorHrefs.push(el.href);
          realClick();
        };
      }
      return el;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("desktop normal browser: opens native WhatsApp handoff in a new tab only", () => {
    Object.defineProperty(window, "top", { configurable: true, get: () => window });

    const result = openWhatsAppShare("hello brothers", {
      platform: "desktop",
      context: "send_to_brotherhood",
      detectSchemeDenial: false,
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

  it("mobile: hands off via anchor to whatsapp:// — never api/web hosts, never in-frame nav", () => {
    for (const platform of ["ios", "android"] as const) {
      openCalls = [];
      anchorHrefs = [];
      topHrefAssigned = false;
      selfHrefAssigned = false;

      openWhatsAppShare("yo akhi", {
        platform,
        context: "send_to_brotherhood",
        detectSchemeDenial: false,
      });

      expect(anchorHrefs.length).toBeGreaterThan(0);
      for (const href of anchorHrefs) {
        expect(href).toMatch(/^whatsapp:\/\/send\?text=/);
        expect(href).not.toMatch(/api\.whatsapp\.com|web\.whatsapp\.com|wa\.me/);
      }
      expect(topHrefAssigned).toBe(false);
      expect(selfHrefAssigned).toBe(false);
    }
  });
});
