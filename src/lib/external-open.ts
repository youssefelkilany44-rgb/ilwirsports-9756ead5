/**
 * Open an external URL in a new top-level tab from any context — including
 * the Lovable preview iframe, where some target sites (e.g. WhatsApp) refuse
 * to be framed and `window.open` is sometimes coerced into same-frame
 * navigation. Result includes which strategy worked so callers can react
 * (e.g. show a manual copy/paste toast) when every strategy is blocked.
 *
 * Strategy order (must run synchronously inside a user gesture):
 *   1. window.open(_blank) — most likely to escape to a real top-level tab
 *      when the browser honors the user gesture.
 *   2. Real <a target="_blank" rel="noopener noreferrer"> click.
 *   3. window.top.location navigation as last resort.
 */

import { track } from "@/lib/analytics";
import { toast } from "sonner";

export type OpenExternalMethod =
  | "window_open"
  | "anchor"
  | "window_top"
  | "blocked";

export type OpenExternalResult = {
  ok: boolean;
  method: OpenExternalMethod;
};

export function openExternal(
  url: string,
  opts: { context?: string } = {},
): OpenExternalResult {
  const ctx = opts.context ?? "unknown";
  if (typeof window === "undefined") {
    return { ok: false, method: "blocked" };
  }

  // 1. window.open — preferred because it always targets the top-level
  //    browsing context when the gesture is honored.
  try {
    const w = window.open(url, "_blank", "noopener,noreferrer");
    if (w) {
      track("external_open", { method: "window_open", context: ctx, url });
      return { ok: true, method: "window_open" };
    }
  } catch {
    /* fall through */
  }

  // 2. Real anchor click.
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
  } catch {
    /* fall through */
  }

  // 3. Top-level navigation (cross-origin safe — wrapped in try/catch).
  try {
    (window.top ?? window).location.href = url;
    track("external_open", { method: "window_top", context: ctx, url });
    return { ok: true, method: "window_top" };
  } catch {
    /* fall through */
  }

  track("external_open_blocked", { context: ctx, url });
  return { ok: false, method: "blocked" };
}

/**
 * Build a WhatsApp share URL that works on both mobile and desktop without
 * loading web.whatsapp.com directly (which blocks iframing).
 */
export function whatsappShareUrl(text: string): string {
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
}

/**
 * Open a WhatsApp share URL, showing a manual copy/paste toast if every
 * open strategy is blocked (e.g. inside a sandboxed preview iframe where
 * WhatsApp refuses to load).
 */
export function openWhatsAppShare(
  text: string,
  opts: { context?: string } = {},
): OpenExternalResult {
  const url = whatsappShareUrl(text);
  const result = openExternal(url, { context: opts.context ?? "whatsapp" });
  if (!result.ok) {
    try {
      void navigator.clipboard?.writeText(url);
    } catch {
      /* ignore */
    }
    toast.error("WhatsApp couldn't open here", {
      description: "Link copied — paste it in a new tab to share.",
      action: {
        label: "Copy link",
        onClick: () => {
          try {
            void navigator.clipboard?.writeText(url);
          } catch {
            /* ignore */
          }
        },
      },
      duration: 10_000,
    });
  }
  return result;
}
