import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), message: vi.fn(), success: vi.fn() }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { openWhatsAppShare } from "@/lib/external-open";

/**
 * navigator.share contract:
 *   - When the OS share sheet is available, openWhatsAppShare MUST call
 *     navigator.share with the caption (and poster file when allowed).
 *   - This is what surfaces WhatsApp in the Android chooser / iOS share sheet.
 *   - It must NEVER fall back to opening web.whatsapp.com or api.whatsapp.com
 *     inside the in-app browser when navigator.share succeeded.
 *   - User-cancelled share (AbortError) must exit silently — no deep-link retry.
 */
describe("WhatsApp share — navigator.share opens OS share sheet", () => {
  let origShare: PropertyDescriptor | undefined;
  let origCanShare: PropertyDescriptor | undefined;
  let origLocationHref: PropertyDescriptor | undefined;
  let hrefAssignments: string[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    hrefAssignments = [];
    origShare = Object.getOwnPropertyDescriptor(Navigator.prototype, "share");
    origCanShare = Object.getOwnPropertyDescriptor(Navigator.prototype, "canShare");
    origLocationHref = Object.getOwnPropertyDescriptor(window.location, "href");

    // Trap window.location.href assignments so we can detect any deep-link
    // attempts that happen after a successful navigator.share call.
    try {
      Object.defineProperty(window.location, "href", {
        configurable: true,
        get: () => "http://localhost/",
        set: (v: string) => { hrefAssignments.push(String(v)); },
      });
    } catch { /* jsdom may refuse — tests that need it will skip */ }

    window.open = vi.fn(() => ({} as Window)) as unknown as typeof window.open;
  });

  afterEach(() => {
    if (origShare) Object.defineProperty(Navigator.prototype, "share", origShare);
    else delete (Navigator.prototype as unknown as { share?: unknown }).share;
    if (origCanShare) Object.defineProperty(Navigator.prototype, "canShare", origCanShare);
    else delete (Navigator.prototype as unknown as { canShare?: unknown }).canShare;
    if (origLocationHref) {
      try { Object.defineProperty(window.location, "href", origLocationHref); } catch { /* ignore */ }
    }
    vi.restoreAllMocks();
  });

  for (const platform of ["ios", "android"] as const) {
    it(`${platform}: calls navigator.share with caption + poster so WhatsApp appears in the OS share sheet`, async () => {
      const shareSpy = vi.fn().mockResolvedValue(undefined);
      const canShareSpy = vi.fn(() => true);
      Object.defineProperty(Navigator.prototype, "share", {
        configurable: true, writable: true, value: shareSpy,
      });
      Object.defineProperty(Navigator.prototype, "canShare", {
        configurable: true, writable: true, value: canShareSpy,
      });

      const poster = new File([new Uint8Array([1, 2, 3])], "ilwir.png", { type: "image/png" });
      const result = await openWhatsAppShare("yo akhi — join the run", {
        platform,
        title: "ILWIR session",
        files: [poster],
        context: "send_to_brotherhood",
      });

      expect(result).toEqual({ ok: true, method: "navigator_share" });
      expect(shareSpy).toHaveBeenCalledTimes(1);

      const payload = shareSpy.mock.calls[0][0] as {
        title?: string;
        text?: string;
        files?: File[];
      };
      expect(payload.text).toBe("yo akhi — join the run");
      expect(payload.title).toBe("ILWIR session");
      expect(payload.files).toEqual([poster]);

      // canShare gate: WhatsApp file selection only works when the OS confirms
      // it can accept the file payload.
      expect(canShareSpy).toHaveBeenCalledWith({ files: [poster] });

      // No deep-link / new-tab fallback should fire when the OS sheet succeeded.
      expect(hrefAssignments).toEqual([]);
      expect(window.open).not.toHaveBeenCalled();
    });

    it(`${platform}: when canShare(files) is false, still opens OS share sheet with caption-only (WhatsApp text picker)`, async () => {
      const shareSpy = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(Navigator.prototype, "share", {
        configurable: true, writable: true, value: shareSpy,
      });
      Object.defineProperty(Navigator.prototype, "canShare", {
        configurable: true, writable: true, value: vi.fn(() => false),
      });

      const poster = new File([new Uint8Array([1])], "ilwir.png", { type: "image/png" });
      const result = await openWhatsAppShare("caption only", {
        platform, files: [poster], context: "send_to_brotherhood",
      });

      expect(result.ok).toBe(true);
      expect(shareSpy).toHaveBeenCalledTimes(1);
      const payload = shareSpy.mock.calls[0][0] as { files?: File[]; text?: string };
      expect(payload.files).toBeUndefined();
      expect(payload.text).toBe("caption only");
    });

    it(`${platform}: AbortError from native share (user cancelled) exits silently — no whatsapp:// fallback`, async () => {
      const abort = new DOMException("user cancelled", "AbortError");
      const shareSpy = vi.fn().mockRejectedValue(abort);
      Object.defineProperty(Navigator.prototype, "share", {
        configurable: true, writable: true, value: shareSpy,
      });

      const result = await openWhatsAppShare("hi", { platform, context: "send_to_brotherhood" });

      expect(result).toEqual({ ok: false, method: "blocked" });
      expect(shareSpy).toHaveBeenCalledTimes(1);
      // Crucially: NO deep-link assignment, NO new-tab open — user cancelled, we stop.
      expect(hrefAssignments).toEqual([]);
      expect(window.open).not.toHaveBeenCalled();
    });
  }

  it("desktop: when navigator.share exists (Edge/Safari), uses OS sheet instead of opening web.whatsapp.com", async () => {
    const shareSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(Navigator.prototype, "share", {
      configurable: true, writable: true, value: shareSpy,
    });
    // No reserved window — covers the path where the OS sheet wins outright.
    const result = await openWhatsAppShare("hello", { platform: "desktop" });

    expect(result).toEqual({ ok: true, method: "navigator_share" });
    expect(shareSpy).toHaveBeenCalledTimes(1);
    expect(window.open).not.toHaveBeenCalled();
  });
});
