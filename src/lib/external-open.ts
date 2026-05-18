/**
 * External launch helpers for WhatsApp sharing.
 *
 * Design goals (premium, native, frictionless):
 *   - The click handler must synchronously leave the app context.
 *   - On mobile use wa.me; on desktop use WhatsApp Web.
 *   - Open in a NEW TAB only (window.open _blank), never embedded.
 *   - When trapped inside an iframe/preview, break out via window.top so the
 *     destination never tries to render inside the embedded shell.
 *   - No red error toasts, no manual-copy modals — only small luxury toasts.
 */

import { track } from "@/lib/analytics";
import { toast } from "sonner";

export type OpenExternalMethod =
  | "window_open"
  | "anchor"
  | "window_top"
  | "location_href"
  | "navigator_share"
  | "blocked";

export type OpenExternalResult = {
  ok: boolean;
  method: OpenExternalMethod;
};

type LaunchMethod = Exclude<OpenExternalMethod, "navigator_share" | "blocked">;

export type WhatsAppPlatform = "ios" | "android" | "desktop";

type WhatsAppShareOptions = {
  context?: string;
  title?: string;
  files?: File[];
  platform?: WhatsAppPlatform;
  /** Pre-reserved blank tab from a user gesture (desktop popup-blocker dodge). */
  externalWindow?: Window | null;
};

type OpenExternalOptions = {
  context?: string;
  allowTopNavigation?: boolean;
  methods?: LaunchMethod[];
};

export function detectWhatsAppPlatform(
  userAgent: string = typeof navigator !== "undefined" ? navigator.userAgent : "",
  maxTouchPoints: number = typeof navigator !== "undefined" ? navigator.maxTouchPoints || 0 : 0,
): WhatsAppPlatform {
  if (/Android/i.test(userAgent)) return "android";
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "ios";
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return "ios";
  return "desktop";
}

export function isEmbeddedPreviewContext(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

/**
 * Reserve a blank tab synchronously inside a click handler so async work
 * (poster rendering) doesn't trip Safari's popup blocker.
 */
export function reserveExternalWindow(context = "whatsapp"): Window | null {
  if (typeof window === "undefined") return null;
  if (isEmbeddedPreviewContext()) return null;
  try {
    const w = window.open("about:blank", "_blank", "noopener,noreferrer");
    if (w) {
      try { w.opener = null; } catch { /* ignore */ }
      track("external_open_reserved", { context, method: "window_open" });
    }
    return w;
  } catch {
    return null;
  }
}

export function openExternal(
  url: string,
  opts: OpenExternalOptions = {},
): OpenExternalResult {
  const ctx = opts.context ?? "unknown";
  const methods = opts.methods ?? ["window_open", "anchor", "window_top"];
  const allowTopNavigation = opts.allowTopNavigation ?? true;
  if (typeof window === "undefined") return { ok: false, method: "blocked" };

  for (const method of methods) {
    if (method === "window_open") {
      try {
        const w = window.open(url, "_blank", "noopener,noreferrer");
        if (w) {
          track("external_open", { method: "window_open", context: ctx, url });
          return { ok: true, method: "window_open" };
        }
      } catch { /* try next */ }
    } else if (method === "location_href") {
      try {
        window.location.href = url;
        track("external_open", { method: "location_href", context: ctx, url });
        return { ok: true, method: "location_href" };
      } catch { /* try next */ }
    } else if (method === "anchor") {
      try {
        const a = document.createElement("a");
        a.href = url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        a.remove();
        track("external_open", { method: "anchor", context: ctx, url });
        return { ok: true, method: "anchor" };
      } catch { /* try next */ }
    } else if (method === "window_top" && allowTopNavigation) {
      try {
        (window.top ?? window).location.href = url;
        track("external_open", { method: "window_top", context: ctx, url });
        return { ok: true, method: "window_top" };
      } catch { /* try next */ }
    }
  }

  track("external_open_blocked", { context: ctx, url });
  return { ok: false, method: "blocked" };
}

export function whatsappNativeUrl(text: string): string {
  return `whatsapp://send?text=${encodeURIComponent(text)}`;
}

export function whatsappWaMeUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function whatsappWebUrl(text: string): string {
  return `https://web.whatsapp.com/send?text=${encodeURIComponent(text)}`;
}

export function whatsappShareUrl(
  text: string,
  platform: WhatsAppPlatform = detectWhatsAppPlatform(),
): string {
  return platform === "desktop" ? whatsappWebUrl(text) : whatsappWaMeUrl(text);
}

/**
 * Launch WhatsApp via the OS / a real browser tab. Never embedded, never modal.
 */
export function openWhatsAppShare(
  text: string,
  opts: WhatsAppShareOptions = {},
): OpenExternalResult {
  const context = opts.context ?? "whatsapp";
  const platform = opts.platform ?? detectWhatsAppPlatform();
  const embedded = isEmbeddedPreviewContext();
  const shareUrl = whatsappShareUrl(text, platform);
  track("whatsapp_share_flow", { stage: "start", context, platform, embedded });
  toast.success("Opening WhatsApp ⚡");

  if (typeof window === "undefined") {
    void softFallback(text);
    return { ok: false, method: "blocked" };
  }

  try {
    const w = window.open(shareUrl, "_blank", "noopener,noreferrer");
    if (w) {
      try { w.opener = null; } catch { /* ignore */ }
      track("whatsapp_share_flow", {
        stage: "opened", context, platform, method: "window_open", embedded,
      });
      return { ok: true, method: "window_open" };
    }
  } catch { /* copy fallback below */ }

  track("external_open_blocked", { context, url: shareUrl });
  void softFallback(text);
  return { ok: false, method: "blocked" };
}

/** Quiet, premium fallback: copy caption, gold-tinted toast. No red, no modal. */
async function softFallback(text: string) {
  try { await navigator.clipboard?.writeText(text); } catch { /* ignore */ }
  toast.success("Caption copied • open WhatsApp to paste", { duration: 4000 });
  track("whatsapp_share_flow", { stage: "soft_fallback" });
}
