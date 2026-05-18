/**
 * External launch helpers for WhatsApp sharing.
 *
 * Design goals (premium, native, frictionless):
 *   - Use navigator.share whenever available — that triggers the real OS
 *     share sheet (Android WhatsApp chooser, iOS share sheet).
 *   - On mobile fall back to whatsapp:// then wa.me/.
 *   - On desktop open WhatsApp Web in a NEW TAB only (window.open _blank).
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
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function whatsappShareUrl(
  text: string,
  platform: WhatsAppPlatform = detectWhatsAppPlatform(),
): string {
  return platform === "desktop" ? whatsappWaMeUrl(text) : whatsappNativeUrl(text);
}

async function tryNavigatorShare(
  text: string,
  opts: { context: string; title?: string; files?: File[]; platform: WhatsAppPlatform },
): Promise<OpenExternalResult> {
  if (typeof navigator === "undefined" || !navigator.share) {
    return { ok: false, method: "blocked" };
  }
  const nav = navigator as Navigator & {
    canShare?: (data: { files?: File[] }) => boolean;
    share?: (data: ShareData & { files?: File[] }) => Promise<void>;
  };
  const files = opts.files?.length && nav.canShare?.({ files: opts.files }) ? opts.files : undefined;
  try {
    await nav.share!({ title: opts.title ?? "ILWIR share", text, ...(files ? { files } : {}) });
    track("whatsapp_share_flow", {
      stage: "opened", method: "navigator_share",
      context: opts.context, platform: opts.platform, hadFiles: !!files,
    });
    return { ok: true, method: "navigator_share" };
  } catch (e) {
    // AbortError = user cancelled — propagate so callers don't double-fire.
    if (e instanceof DOMException && (e.name === "AbortError" || e.name === "NotAllowedError")) {
      throw e;
    }
    return { ok: false, method: "blocked" };
  }
}

/**
 * Launch WhatsApp via the OS / a real browser tab. Never embedded, never modal.
 */
export async function openWhatsAppShare(
  text: string,
  opts: WhatsAppShareOptions = {},
): Promise<OpenExternalResult> {
  const context = opts.context ?? "whatsapp";
  const platform = opts.platform ?? detectWhatsAppPlatform();
  const embedded = isEmbeddedPreviewContext();
  track("whatsapp_share_flow", { stage: "start", context, platform, embedded });

  // 1. OS-native share sheet — best UX everywhere it exists (Android, iOS,
  //    modern desktop Safari/Edge). Lets the user pick WhatsApp directly.
  try {
    const native = await tryNavigatorShare(text, {
      context, title: opts.title, files: opts.files, platform,
    });
    if (native.ok) {
      toast.success("ILWIR share ready ⚡");
      return native;
    }
  } catch {
    // User cancelled the native sheet — exit quietly, no error toast.
    return { ok: false, method: "blocked" };
  }

  // 2. Mobile: hand off to the WhatsApp app via deep link.
  if (platform === "ios" || platform === "android") {
    const deep = whatsappNativeUrl(text);
    try {
      // Top-level navigation makes Android/iOS hand the URL to WhatsApp.
      (embedded ? (window.top ?? window) : window).location.href = deep;
      track("whatsapp_share_flow", {
        stage: "opened", context, platform, method: "location_href", kind: "whatsapp_native",
      });
      toast.success("Opening WhatsApp ⚡");
      // wa.me as a safety net if the protocol handler does nothing.
      setTimeout(() => {
        try {
          if (!document.hidden) {
            const wa = whatsappWaMeUrl(text);
            window.open(wa, "_blank", "noopener,noreferrer");
          }
        } catch { /* ignore */ }
      }, 1200);
      return { ok: true, method: "location_href" };
    } catch {
      const wa = openExternal(whatsappWaMeUrl(text), {
        context, methods: ["window_open", "anchor"], allowTopNavigation: false,
      });
      if (wa.ok) { toast.success("Opening WhatsApp ⚡"); return wa; }
      await softFallback(text);
      return { ok: false, method: "blocked" };
    }
  }

  // 3. Desktop: open wa.me in a NEW TAB. Never same tab, never embedded.
  const desktopUrl = whatsappWaMeUrl(text);
  const reserved = opts.externalWindow;
  if (reserved && !reserved.closed) {
    try {
      reserved.location.href = desktopUrl;
      track("whatsapp_share_flow", {
        stage: "opened", context, platform, method: "window_open", reserved: true,
      });
      toast.success("Opening WhatsApp ⚡");
      return { ok: true, method: "window_open" };
    } catch { /* fall through */ }
  }

  // If we're trapped inside an iframe, break out of it for the new-tab open.
  const topWin = embedded ? (window.top ?? window) : window;
  try {
    const w = topWin.open(desktopUrl, "_blank", "noopener,noreferrer");
    if (w) {
      try { w.opener = null; } catch { /* ignore */ }
      track("whatsapp_share_flow", {
        stage: "opened", context, platform, method: "window_open", topLevel: embedded,
      });
      toast.success("Opening WhatsApp ⚡");
      return { ok: true, method: "window_open" };
    }
  } catch { /* try anchor */ }

  // Anchor click — last legitimate new-tab path before soft fallback.
  const anchor = openExternal(desktopUrl, {
    context, methods: ["anchor"], allowTopNavigation: false,
  });
  if (anchor.ok) { toast.success("Opening WhatsApp ⚡"); return anchor; }

  await softFallback(text);
  return { ok: false, method: "blocked" };
}

/** Quiet, premium fallback: copy caption, gold-tinted toast. No red, no modal. */
async function softFallback(text: string) {
  try { await navigator.clipboard?.writeText(text); } catch { /* ignore */ }
  toast("Caption copied • open WhatsApp to paste", {
    className: "bg-[oklch(0.18_0.02_85)] text-[oklch(0.92_0.08_85)] border border-[oklch(0.55_0.12_85)]",
    duration: 4000,
  });
  track("whatsapp_share_flow", { stage: "soft_fallback" });
}
