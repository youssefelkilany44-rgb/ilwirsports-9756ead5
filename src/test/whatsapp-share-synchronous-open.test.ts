import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), message: vi.fn(), success: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { openWhatsAppShare, whatsappWaMeUrl, whatsappWebUrl } from "@/lib/external-open";
import { toast } from "sonner";

describe("WhatsApp share — synchronous click contract", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "top", { configurable: true, get: () => window });
  });

  afterEach(() => vi.restoreAllMocks());

  it("desktop: immediately opens web.whatsapp.com in a new tab before background poster work completes", async () => {
    const posterDone = vi.fn();
    const posterPromise = new Promise<void>((resolve) => {
      queueMicrotask(() => {
        posterDone();
        resolve();
      });
    });
    window.open = vi.fn(() => ({ opener: window }) as Window) as unknown as typeof window.open;

    const result = openWhatsAppShare("hello brothers", { platform: "desktop", context: "send_to_brotherhood" });

    expect(result).toEqual({ ok: true, method: "window_open" });
    expect(window.open).toHaveBeenCalledWith(
      whatsappWebUrl("hello brothers"),
      "_blank",
      "noopener,noreferrer",
    );
    expect(posterDone).not.toHaveBeenCalled();

    await posterPromise;
    expect(posterDone).toHaveBeenCalledTimes(1);
  });

  it("iOS and Android: use stable wa.me external handoff, never web/api WhatsApp hosts", () => {
    for (const platform of ["ios", "android"] as const) {
      window.open = vi.fn(() => ({}) as Window) as unknown as typeof window.open;

      const result = openWhatsAppShare("yo akhi", { platform, context: "send_to_brotherhood" });

      expect(result.ok).toBe(true);
      expect(window.open).toHaveBeenCalledWith(whatsappWaMeUrl("yo akhi"), "_blank", "noopener,noreferrer");
      const openedUrl = String((window.open as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]);
      expect(openedUrl).toMatch(/^https:\/\/wa\.me\//);
      expect(openedUrl).not.toMatch(/api\.whatsapp\.com|web\.whatsapp\.com/);
    }
  });

  it("popup blocked: copies caption and shows only the emerald success toast", () => {
    window.open = vi.fn(() => null) as unknown as typeof window.open;
    const writeText = vi.fn();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });

    const result = openWhatsAppShare("caption", { platform: "desktop" });

    expect(result).toEqual({ ok: false, method: "blocked" });
    expect(writeText).toHaveBeenCalledWith("caption");
    expect(toast.success).toHaveBeenCalledWith("Opening WhatsApp ⚡");
    expect(toast.success).toHaveBeenCalledWith("Caption copied • open WhatsApp to paste", { duration: 4000 });
    expect(toast.error).not.toHaveBeenCalled();
  });
});