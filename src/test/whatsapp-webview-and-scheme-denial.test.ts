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
  detectInAppWebView,
  openWhatsAppShare,
  pickWhatsAppLaunchStrategy,
  whatsappNativeUrl,
} from "@/lib/external-open";
import { track } from "@/lib/analytics";

const IG =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Instagram 300.0.0.0";
const FB =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 [FBAN/FBIOS;FBAV/450]";
const TIKTOK = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 musical_ly_2023";
const ANDROID_WV = "Mozilla/5.0 (Linux; Android 13; Pixel 7; wv) AppleWebKit/537.36";
const IOS_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1";
const IOS_WK =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
const DESKTOP_CHROME = "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120.0";

describe("detectInAppWebView", () => {
  it("identifies common in-app webview shells", () => {
    expect(detectInAppWebView(IG)).toBe("instagram");
    expect(detectInAppWebView(FB)).toBe("facebook");
    expect(detectInAppWebView(TIKTOK)).toBe("tiktok");
    expect(detectInAppWebView(ANDROID_WV)).toBe("android_webview");
    expect(detectInAppWebView(IOS_WK)).toBe("ios_wkwebview");
  });

  it("returns null for real browsers", () => {
    expect(detectInAppWebView(IOS_SAFARI)).toBeNull();
    expect(detectInAppWebView(DESKTOP_CHROME)).toBeNull();
  });
});

describe("pickWhatsAppLaunchStrategy", () => {
  it("uses anchor first in any in-app webview", () => {
    expect(pickWhatsAppLaunchStrategy("ios", "instagram").primary).toBe("anchor");
    expect(pickWhatsAppLaunchStrategy("android", "tiktok").primary).toBe("anchor");
  });
  it("uses anchor first on native mobile browsers", () => {
    expect(pickWhatsAppLaunchStrategy("ios", null).primary).toBe("anchor");
    expect(pickWhatsAppLaunchStrategy("android", null).primary).toBe("anchor");
  });
  it("uses window.open first on desktop", () => {
    expect(pickWhatsAppLaunchStrategy("desktop", null).primary).toBe("window_open");
  });
});

describe("openWhatsAppShare scheme-denial telemetry", () => {
  let visibility: DocumentVisibilityState = "visible";

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    visibility = "visible";
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => visibility,
    });
    Object.defineProperty(window, "top", { configurable: true, get: () => window });
    window.open = vi.fn(() => ({}) as Window) as unknown as typeof window.open;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("tracks scheme_denied when the tab stays visible after launch in a normal browser", () => {
    openWhatsAppShare("hi", { platform: "desktop", schemeDenialTimeoutMs: 1000 });
    vi.advanceTimersByTime(1200);
    const calls = (track as ReturnType<typeof vi.fn>).mock.calls;
    const failed = calls.find(
      ([n, p]) =>
        n === "whatsapp_share_failed" && (p as { reason: string }).reason === "scheme_denied",
    );
    expect(failed).toBeTruthy();
  });

  it("tracks webview_no_handoff when the tab stays visible inside an in-app webview", () => {
    // Spoof Instagram UA so detectInAppWebView() returns "instagram"
    Object.defineProperty(navigator, "userAgent", { configurable: true, get: () => IG });

    openWhatsAppShare("hi", { platform: "ios", schemeDenialTimeoutMs: 800 });
    vi.advanceTimersByTime(1000);
    const calls = (track as ReturnType<typeof vi.fn>).mock.calls;
    const failed = calls.find(
      ([n, p]) =>
        n === "whatsapp_share_failed" && (p as { reason: string }).reason === "webview_no_handoff",
    );
    expect(failed).toBeTruthy();
  });

  it("does NOT fire a failure event when the OS hands off (tab goes hidden)", () => {
    openWhatsAppShare("hi", { platform: "desktop", schemeDenialTimeoutMs: 1000 });
    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(2000);
    const calls = (track as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls.find(([n]) => n === "whatsapp_share_failed")).toBeFalsy();
    const handoff = calls.find(
      ([n, p]) =>
        n === "whatsapp_share_flow" && (p as { stage: string }).stage === "handoff_confirmed",
    );
    expect(handoff).toBeTruthy();
  });

  it("never opens api/web WhatsApp hosts regardless of webview", () => {
    Object.defineProperty(navigator, "userAgent", { configurable: true, get: () => IG });
    const origCreate = document.createElement.bind(document);
    const seen: string[] = [];
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = origCreate(tag) as HTMLAnchorElement;
      if (tag === "a") {
        const realClick = el.click.bind(el);
        el.click = () => {
          seen.push(el.href);
          realClick();
        };
      }
      return el;
    });
    openWhatsAppShare("hi", { platform: "ios", detectSchemeDenial: false });
    for (const href of seen) {
      expect(href).toMatch(/^whatsapp:\/\/send\?text=/);
      expect(href).not.toMatch(/api\.whatsapp\.com|web\.whatsapp\.com|wa\.me/);
    }
    expect(seen[0]).toBe(whatsappNativeUrl("hi"));
  });
});
