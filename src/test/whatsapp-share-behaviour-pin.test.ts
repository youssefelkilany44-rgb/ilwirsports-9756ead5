/**
 * Phase E Task 2, fix round 2 — REGRESSION PIN for `openWhatsAppShare`.
 *
 * Written and run GREEN against the code as it stood BEFORE the fix-round-2
 * refactor of `src/lib/external-open.ts`, then kept unchanged through it.
 *
 * Why it exists: the order-inquiry launcher needed the share flow's safety net
 * (visibility watchdog + actionable fallback), and the package asked for the
 * private watchdog/fallback to be GENERALISED rather than duplicated. A
 * generalisation is exactly where a share caption could silently start
 * copying the wrong text, retrying the wrong URL, or emitting telemetry with a
 * different payload. This file pins every observable the share flow produces:
 *
 *   - both toast calls, with the exact title, description, duration and label
 *   - the exact clipboard text
 *   - the exact retry URL the action navigates to
 *   - the ORDERED list of `track()` calls, compared as JSON so key ORDER is
 *     pinned too, not just key presence (`toEqual` would ignore it)
 *
 * The literal strings are \u-escaped copies of the source as it was, so a
 * single changed character — a straight quote for a curly one — fails here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), message: vi.fn(), success: vi.fn() } }));

import { openWhatsAppShare, whatsappNativeUrl } from "@/lib/external-open";
import { track } from "@/lib/analytics";
import { toast } from "sonner";

const OPENING = "Opening WhatsApp ⚡";
const TITLE = "Caption copied — paste into WhatsApp";
const DESC_SCHEME_DENIED =
  "WhatsApp didn't open. Tap “Open WhatsApp” to retry, or paste it manually.";
const DESC_WEBVIEW =
  "This in-app browser is blocking WhatsApp. Tap “Open WhatsApp” to try anyway, or paste in WhatsApp manually.";
const DESC_GENERIC = "Tap “Open WhatsApp” to try again, or paste it in WhatsApp.";

const DESKTOP_CHROME = "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120.0";
const IG =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Instagram 300.0.0.0";

const CAPTION = "Join my session — Sat 8pm, Court 3";

const trackMock = track as unknown as ReturnType<typeof vi.fn>;
const toastSuccess = (toast as unknown as { success: ReturnType<typeof vi.fn> }).success;

/** Every track() call as JSON — pins names, payloads AND key order. */
const trackLog = () => trackMock.mock.calls.map(([n, p]) => JSON.stringify([n, p]));

let visibility: DocumentVisibilityState = "visible";
let topRef: { location: { href: string } } | Window;
let ua = DESKTOP_CHROME;
let clipboardWrites: string[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  visibility = "visible";
  ua = DESKTOP_CHROME;
  clipboardWrites = [];
  topRef = window;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  Object.defineProperty(window, "top", { configurable: true, get: () => topRef });
  Object.defineProperty(navigator, "userAgent", { configurable: true, get: () => ua });
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: (t: string) => (clipboardWrites.push(t), Promise.resolve()) },
  });
  window.open = vi.fn(() => ({}) as Window) as unknown as typeof window.open;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("openWhatsAppShare — pinned behaviour (must not change)", () => {
  it("does not claim the caption was copied while clipboard permission is unresolved", async () => {
    let finish!: () => void;
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => new Promise<void>((resolve) => { finish = resolve; }) },
    });
    openWhatsAppShare(CAPTION, { platform: "desktop", schemeDenialTimeoutMs: 1000 });
    vi.advanceTimersByTime(1200);
    expect(toastSuccess.mock.calls.some(([title]) => String(title).includes("copied"))).toBe(false);
    finish();
    await Promise.resolve();
    expect(toastSuccess.mock.calls.some(([title]) => String(title).includes("copied"))).toBe(true);
  });

  it("offers retry and selectable text when clipboard access is denied", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error("denied")) },
    });
    openWhatsAppShare(CAPTION, { platform: "desktop", schemeDenialTimeoutMs: 1000 });
    vi.advanceTimersByTime(1200);
    await Promise.resolve();
    expect(toastSuccess.mock.calls.some(([title]) => String(title).includes("copied"))).toBe(false);
    expect(toast.message).toHaveBeenCalledWith(
      "Couldn't copy automatically",
      expect.objectContaining({
        description: expect.stringContaining(CAPTION),
        action: expect.objectContaining({ label: "Open WhatsApp" }),
      }),
    );
  });

  it("offers manual text when the clipboard stalls", async () => {
    let finish!: () => void;
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => new Promise<void>((resolve) => { finish = resolve; }) },
    });
    openWhatsAppShare(CAPTION, { platform: "desktop", schemeDenialTimeoutMs: 1000 });
    vi.advanceTimersByTime(2600);
    expect(toast.message).toHaveBeenCalledWith(
      "Couldn't copy automatically",
      expect.objectContaining({ description: expect.stringContaining(CAPTION) }),
    );
    finish();
    await Promise.resolve();
    expect(toastSuccess.mock.calls.some(([title]) => String(title).includes("copied"))).toBe(false);
  });

  it("offers manual text when the clipboard API is unavailable", () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    openWhatsAppShare(CAPTION, { platform: "desktop", schemeDenialTimeoutMs: 1000 });
    vi.advanceTimersByTime(1200);
    expect(toast.message).toHaveBeenCalledWith(
      "Couldn't copy automatically",
      expect.objectContaining({ description: expect.stringContaining(CAPTION) }),
    );
  });

  it("DENIAL (desktop, tab stays visible): exact toasts, clipboard and ordered telemetry", async () => {
    openWhatsAppShare(CAPTION, { platform: "desktop", schemeDenialTimeoutMs: 1000 });
    vi.advanceTimersByTime(1200);
    await Promise.resolve();

    expect(toastSuccess.mock.calls[0]).toEqual([OPENING]);
    const [title, opts] = toastSuccess.mock.calls[1] as [string, any];
    expect(title).toBe(TITLE);
    expect(opts.description).toBe(DESC_SCHEME_DENIED);
    expect(opts.duration).toBe(7000);
    expect(opts.action.label).toBe("Open WhatsApp");
    expect(Object.keys(opts)).toEqual(["description", "duration", "action"]);
    expect(toastSuccess).toHaveBeenCalledTimes(2);

    expect(clipboardWrites).toEqual([CAPTION]);

    const ctx = {
      context: "whatsapp",
      platform: "desktop",
      webview: null,
      method: "window_open",
      timeoutMs: 1000,
    };
    expect(trackLog()).toEqual([
      JSON.stringify([
        "whatsapp_share_flow",
        {
          stage: "start",
          context: "whatsapp",
          platform: "desktop",
          embedded: false,
          webview: null,
          strategy: "window_open",
        },
      ]),
      JSON.stringify([
        "whatsapp_share_flow",
        {
          stage: "opened",
          context: "whatsapp",
          platform: "desktop",
          method: "window_open",
          webview: null,
          embedded: false,
        },
      ]),
      JSON.stringify(["whatsapp_share_failed", { reason: "scheme_denied", ...ctx }]),
      JSON.stringify(["whatsapp_share_flow", { stage: "failed", reason: "scheme_denied", ...ctx }]),
      JSON.stringify([
        "whatsapp_share_flow",
        { stage: "fallback_shown", reason: "scheme_denied", ...ctx },
      ]),
    ]);
  });

  it("RETRY: the action navigates the top frame to the caption-only native URL", async () => {
    openWhatsAppShare(CAPTION, { platform: "desktop", schemeDenialTimeoutMs: 1000 });
    vi.advanceTimersByTime(1200);
    await Promise.resolve();
    const [, opts] = toastSuccess.mock.calls[1] as [string, any];

    const fakeTop = { location: { href: "" } };
    topRef = fakeTop;
    trackMock.mockClear();
    opts.action.onClick();

    expect(fakeTop.location.href).toBe(whatsappNativeUrl(CAPTION));
    expect(fakeTop.location.href).toMatch(/^whatsapp:\/\/send\?text=/);
    expect(fakeTop.location.href).not.toContain("phone=");
    expect(trackLog()).toEqual([
      JSON.stringify([
        "whatsapp_share_flow",
        {
          stage: "fallback_retry",
          context: "whatsapp",
          platform: "desktop",
          webview: null,
          method: "window_open",
          timeoutMs: 1000,
          reason: "scheme_denied",
        },
      ]),
    ]);
  });

  it("WEBVIEW denial: the webview description, reason webview_no_handoff", async () => {
    ua = IG;
    openWhatsAppShare(CAPTION, { platform: "ios", schemeDenialTimeoutMs: 800 });
    vi.advanceTimersByTime(1000);
    await Promise.resolve();
    const [title, opts] = toastSuccess.mock.calls[1] as [string, any];
    expect(title).toBe(TITLE);
    expect(opts.description).toBe(DESC_WEBVIEW);
    expect(clipboardWrites).toEqual([CAPTION]);
    expect(
      trackLog().some((l) => l.includes('"whatsapp_share_failed"') && l.includes("webview_no_handoff")),
    ).toBe(true);
  });

  it("BLOCKED (every method refused): generic description, fallback shown with no method/timeout", async () => {
    window.open = vi.fn(() => null) as unknown as typeof window.open;
    const realCreate = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string, o?: any) => {
      if (tag === "a") throw new Error("anchor blocked");
      return realCreate(tag, o);
    });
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

    const res = openWhatsAppShare(CAPTION, { platform: "desktop" });
    await Promise.resolve();

    expect(res).toEqual({ ok: false, method: "blocked" });
    const [title, opts] = toastSuccess.mock.calls[1] as [string, any];
    expect(title).toBe(TITLE);
    expect(opts.description).toBe(DESC_GENERIC);
    expect(clipboardWrites).toEqual([CAPTION]);

    const base = { context: "whatsapp", platform: "desktop", webview: null };
    const log = trackLog();
    // embedded is true here only because `window.top` is a stand-in object.
    expect(log.slice(1)).toEqual([
      JSON.stringify([
        "whatsapp_share_failed",
        { reason: "blocked", ...base, method: "blocked" },
      ]),
      JSON.stringify([
        "whatsapp_share_flow",
        {
          stage: "failed",
          reason: "blocked",
          ...base,
          method: "blocked",
        },
      ]),
      JSON.stringify(["whatsapp_share_flow", { stage: "fallback_shown", reason: "blocked", ...base }]),
    ]);
    // A lineup caption can contain player names and a private join link.
    // Failure telemetry must never persist either the text or its encoded URL.
    expect(log.join("\n")).not.toContain(CAPTION);
    expect(log.join("\n")).not.toContain(encodeURIComponent(CAPTION));
  });

  it("NEGATIVE CONTROL — HANDOFF: tab goes hidden, no fallback, no clipboard, handoff_confirmed", () => {
    openWhatsAppShare(CAPTION, { platform: "desktop", schemeDenialTimeoutMs: 1000 });
    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(2000);

    expect(toastSuccess).toHaveBeenCalledTimes(1); // only "Opening WhatsApp"
    expect(clipboardWrites).toEqual([]);
    expect(trackLog().at(-1)).toBe(
      JSON.stringify([
        "whatsapp_share_flow",
        {
          stage: "handoff_confirmed",
          context: "whatsapp",
          platform: "desktop",
          webview: null,
          method: "window_open",
          timeoutMs: 1000,
        },
      ]),
    );
  });
});
