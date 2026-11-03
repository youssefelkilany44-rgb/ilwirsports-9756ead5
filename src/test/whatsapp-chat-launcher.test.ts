/**
 * Phase E Task 2, fix round 2 — the order-inquiry WhatsApp launcher.
 *
 * THE FINDING (re-review of 43235723b, controller-verified)
 *
 * "Inquire on WhatsApp" was routed through `openExternal`, and a comment
 * claimed that gave it the visibility watchdog. It did not: the watchdog
 * (`watchForSchemeDenial`) and the actionable fallback are reached only from
 * `openWhatsAppShare`. `openExternal` only ladders and tracks. So in a webview
 * that ACCEPTS the navigation but never hands off to WhatsApp — Instagram's
 * browser, an Android WebView, a desktop with no WhatsApp — the control still
 * failed silently.
 *
 * `openWhatsAppShare` cannot simply be reused: its URL is caption-only
 * (`whatsapp://send?text=`), it cannot address the store's number, and its
 * fallback copies "a caption" and retries a URL with no recipient.
 *
 * `openWhatsAppChat` is the phone-aware twin with the same safety net:
 *   - launch order from `pickWhatsAppLaunchStrategy` (anchor-first on mobile
 *     and in in-app webviews, window_open first on desktop)
 *   - the same visibility watchdog (hidden / pagehide inside the window =
 *     handoff, else denial)
 *   - an INQUIRY fallback: copies the inquiry (which carries the order ref),
 *     shows the store number so the customer can message it by hand, and
 *     offers a retry that keeps `phone=`
 *
 * Every positive here has a negative control.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), message: vi.fn(), success: vi.fn() } }));

import { openWhatsAppChat } from "@/lib/external-open";
import { whatsappOrderInquiry } from "@/lib/store/order-contact";
import { track } from "@/lib/analytics";
import { toast } from "sonner";

const ORDER_ID = "a099bd6d-1111-2222-3333-444444444444";
const STORE_NUMBER = "+60179242617";

const DESKTOP_CHROME = "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120.0";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36";
const IG =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Instagram 300.0.0.0";

const trackMock = track as unknown as ReturnType<typeof vi.fn>;
const toastSuccess = (toast as unknown as { success: ReturnType<typeof vi.fn> }).success;
const eventNames = () => trackMock.mock.calls.map(([n]) => n as string);

let visibility: DocumentVisibilityState = "visible";
let topRef: { location: { href: string } } | Window;
let ua = DESKTOP_CHROME;
let clipboardWrites: string[] = [];
/** Order in which launch methods were attempted. */
let attempts: string[] = [];

function target() {
  const t = whatsappOrderInquiry(STORE_NUMBER, ORDER_ID);
  if (!t) throw new Error("fixture: inquiry target must exist");
  return t;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  visibility = "visible";
  ua = DESKTOP_CHROME;
  clipboardWrites = [];
  attempts = [];
  topRef = window;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  Object.defineProperty(window, "top", { configurable: true, get: () => topRef });
  Object.defineProperty(navigator, "userAgent", { configurable: true, get: () => ua });
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: (t: string) => (clipboardWrites.push(t), Promise.resolve()) },
  });
  window.open = vi.fn((url?: string | URL) => {
    attempts.push(`window_open:${String(url)}`);
    return {} as Window;
  }) as unknown as typeof window.open;
  const realCreate = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation((tag: string, o?: any) => {
    const el = realCreate(tag, o);
    if (tag === "a") {
      // Record the attempt; do not let happy-dom try to fetch a custom scheme.
      (el as HTMLAnchorElement).click = () => {
        attempts.push(`anchor:${(el as HTMLAnchorElement).href}`);
      };
    }
    return el;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("whatsappOrderInquiry — the target the launcher is given", () => {
  it("carries a phone-bearing scheme URL, the inquiry text and a readable number", () => {
    const t = target();
    expect(t.url).toMatch(/^whatsapp:\/\/send\?phone=60179242617&text=/);
    expect(t.message).toContain("#A099BD6D");
    expect(decodeURIComponent(t.url)).toContain(t.message);
    expect(t.phone).toBe("+60179242617");
  });

  it("NEGATIVE CONTROL: no usable number -> no target at all", () => {
    expect(whatsappOrderInquiry(null, ORDER_ID)).toBeNull();
    expect(whatsappOrderInquiry("", ORDER_ID)).toBeNull();
    expect(whatsappOrderInquiry("+6012", ORDER_ID)).toBeNull();
    expect(whatsappOrderInquiry(STORE_NUMBER, "")).toBeNull();
  });

  it("never builds a wa.me / api / web WhatsApp URL", () => {
    expect(target().url).not.toMatch(/wa\.me|api\.whatsapp\.com|web\.whatsapp\.com/);
  });
});

describe("openWhatsAppChat — launch order follows pickWhatsAppLaunchStrategy", () => {
  it("desktop: window_open is tried FIRST", () => {
    openWhatsAppChat(target(), { platform: "desktop", detectSchemeDenial: false });
    expect(attempts[0]).toMatch(/^window_open:whatsapp:\/\/send\?phone=/);
  });

  it("in-app webview: the anchor is tried FIRST, window.open is never called", () => {
    ua = IG;
    openWhatsAppChat(target(), { platform: "ios", detectSchemeDenial: false });
    expect(attempts[0]).toMatch(/^anchor:whatsapp:\/\/send\?phone=/);
    expect(window.open).not.toHaveBeenCalled();
  });

  it("native mobile browser: the anchor is tried FIRST", () => {
    ua = ANDROID_CHROME;
    openWhatsAppChat(target(), { platform: "android", detectSchemeDenial: false });
    expect(attempts[0]).toMatch(/^anchor:/);
    expect(window.open).not.toHaveBeenCalled();
  });

  it("every attempt carries the phone — never the caption-only share URL", () => {
    openWhatsAppChat(target(), { platform: "desktop", detectSchemeDenial: false });
    for (const a of attempts) expect(a).toContain("phone=60179242617");
  });
});

describe("openWhatsAppChat — the watchdog and the inquiry fallback", () => {
  it("shows the inquiry for manual copying when the clipboard rejects", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error("denied")) },
    });
    openWhatsAppChat(target(), { platform: "desktop", schemeDenialTimeoutMs: 1000 });
    vi.advanceTimersByTime(1200);
    await Promise.resolve();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(toast.message).toHaveBeenCalledWith(
      "Couldn't copy automatically",
      expect.objectContaining({
        description: expect.stringContaining(target().message),
        action: expect.objectContaining({ label: "Retry WhatsApp" }),
      }),
    );
    expect(JSON.stringify(trackMock.mock.calls)).not.toContain(ORDER_ID);
  });

  it("DENIAL: launch accepted but the tab stays visible -> fallback with the store number", async () => {
    openWhatsAppChat(target(), { platform: "desktop", schemeDenialTimeoutMs: 1000 });
    expect(toastSuccess).not.toHaveBeenCalled(); // nothing before the window closes
    vi.advanceTimersByTime(1200);
    await Promise.resolve();

    expect(toastSuccess).toHaveBeenCalledTimes(1);
    const [title, opts] = toastSuccess.mock.calls[0] as [string, any];
    expect(title).toMatch(/inquiry copied/i);
    expect(opts.description).toContain(STORE_NUMBER);
    expect(opts.description).toMatch(/didn.t open/i);
    expect(opts.action.label).toMatch(/retry whatsapp/i);
  });

  it("DENIAL: the clipboard gets the INQUIRY (with the order ref), not a caption", () => {
    openWhatsAppChat(target(), { platform: "desktop", schemeDenialTimeoutMs: 1000 });
    vi.advanceTimersByTime(1200);
    expect(clipboardWrites).toEqual([target().message]);
    expect(clipboardWrites[0]).toContain("#A099BD6D");
  });

  it("DENIAL: retry navigates the top frame to the PHONE-bearing URL", async () => {
    openWhatsAppChat(target(), { platform: "desktop", schemeDenialTimeoutMs: 1000 });
    vi.advanceTimersByTime(1200);
    await Promise.resolve();
    const [, opts] = toastSuccess.mock.calls[0] as [string, any];
    const fakeTop = { location: { href: "" } };
    topRef = fakeTop;
    opts.action.onClick();
    expect(fakeTop.location.href).toBe(target().url);
    expect(fakeTop.location.href).toContain("phone=60179242617");
  });

  it("WEBVIEW denial says the in-app browser is the blocker, and still shows the number", async () => {
    ua = IG;
    openWhatsAppChat(target(), { platform: "ios", schemeDenialTimeoutMs: 800 });
    vi.advanceTimersByTime(1000);
    await Promise.resolve();
    const [, opts] = toastSuccess.mock.calls[0] as [string, any];
    expect(opts.description).toMatch(/in-app browser/i);
    expect(opts.description).toContain(STORE_NUMBER);
    expect(
      trackMock.mock.calls.some(
        ([n, p]) => n === "whatsapp_chat_failed" && (p as any).reason === "webview_no_handoff",
      ),
    ).toBe(true);
  });

  it("NEGATIVE CONTROL: tab goes HIDDEN inside the window -> no fallback, no clipboard", () => {
    openWhatsAppChat(target(), { platform: "desktop", schemeDenialTimeoutMs: 1000 });
    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(3000);
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(clipboardWrites).toEqual([]);
    expect(
      trackMock.mock.calls.some(
        ([n, p]) => n === "whatsapp_chat_flow" && (p as any).stage === "handoff_confirmed",
      ),
    ).toBe(true);
  });

  it("NEGATIVE CONTROL: pagehide inside the window also counts as a handoff", () => {
    openWhatsAppChat(target(), { platform: "desktop", schemeDenialTimeoutMs: 1000 });
    window.dispatchEvent(new Event("pagehide"));
    vi.advanceTimersByTime(3000);
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(clipboardWrites).toEqual([]);
  });

  it("BLOCKED: every method refused -> fallback appears after copying, no watchdog timer needed", async () => {
    window.open = vi.fn(() => null) as unknown as typeof window.open;
    (document.createElement as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      (tag: string) => {
        if (tag === "a") throw new Error("anchor blocked");
        return {} as HTMLElement;
      },
    );
    topRef = {
      location: {
        set href(_v: string) {
          throw new Error("top navigation blocked");
        },
        get href() {
          return "";
        },
      },
    } as unknown as { location: { href: string } };

    const res = openWhatsAppChat(target(), { platform: "desktop" });
    await Promise.resolve();

    expect(res).toEqual({ ok: false, method: "blocked" });
    expect(toastSuccess).toHaveBeenCalledTimes(1); // no advanceTimersByTime
    const [, opts] = toastSuccess.mock.calls[0] as [string, any];
    expect(opts.description).toContain(STORE_NUMBER);
    expect(clipboardWrites).toEqual([target().message]);
    const telemetry = JSON.stringify(trackMock.mock.calls);
    expect(telemetry).not.toContain(target().url);
    expect(telemetry).not.toContain(ORDER_ID);
    expect(telemetry).not.toContain("60179242617");
  });

  it("emits its OWN telemetry stream and never pollutes the share analytics", () => {
    openWhatsAppChat(target(), { platform: "desktop", schemeDenialTimeoutMs: 1000 });
    vi.advanceTimersByTime(1200);
    const names = eventNames();
    expect(names).toContain("whatsapp_chat_flow");
    expect(names).toContain("whatsapp_chat_failed");
    expect(names.some((n) => n.startsWith("whatsapp_share"))).toBe(false);
  });
});
