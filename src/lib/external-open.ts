/**
 * External launch helpers for WhatsApp sharing.
 *
 * Design goals (premium, native, frictionless):
 *   - The click handler must synchronously leave the app context.
 *   - Use whatsapp://send for every platform; never load web/api WhatsApp hosts in-app.
 *   - Open in a NEW TAB only (window.open _blank), never embedded.
 *   - When trapped inside an iframe/preview, break out via window.top so the
 *     destination never tries to render inside the embedded shell.
 *   - In-app webviews (Instagram, Facebook, TikTok, Line, WeChat) block
 *     window.open and custom schemes — detect them and use top-level
 *     anchor / location navigation instead.
 *   - Detect scheme denial (no app installed / user cancelled) via document
 *     visibility — if the page is still visible ~1.6s after launch, the OS
 *     never handed off and we surface an actionable copy-and-paste prompt.
 *   - No red error toasts, no manual-copy modals — only small luxury toasts
 *     with an "Open WhatsApp" action button.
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

export type WhatsAppShareFailureReason =
  | "blocked"
  | "cancelled"
  | "scheme_denied"
  | "webview_no_handoff"
  | "no_window";

type WhatsAppShareOptions = {
  context?: string;
  title?: string;
  files?: File[];
  platform?: WhatsAppPlatform;
  /** Disable the visibility-based scheme-denial watchdog (used in tests). */
  detectSchemeDenial?: boolean;
  /** Window the watchdog waits before declaring scheme denial (ms). */
  schemeDenialTimeoutMs?: number;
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

export type InAppWebViewKind =
  | "instagram"
  | "facebook"
  | "messenger"
  | "tiktok"
  | "line"
  | "wechat"
  | "twitter"
  | "snapchat"
  | "linkedin"
  | "ios_wkwebview"
  | "android_webview"
  | null;

/**
 * Identify the in-app webview a session is trapped in, if any. These
 * environments aggressively block `window.open` (returns null without a
 * user-recognised popup) AND silently swallow custom URL schemes like
 * `whatsapp://`. We need to use an anchor + top-level navigation instead.
 */
export function detectInAppWebView(
  userAgent: string = typeof navigator !== "undefined" ? navigator.userAgent : "",
): InAppWebViewKind {
  const ua = userAgent || "";
  if (/Instagram/i.test(ua)) return "instagram";
  if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(ua)) return "facebook";
  if (/Messenger/i.test(ua)) return "messenger";
  if (/TikTok|BytedanceWebview|musical_ly/i.test(ua)) return "tiktok";
  if (/\bLine\//i.test(ua)) return "line";
  if (/MicroMessenger/i.test(ua)) return "wechat";
  if (/Twitter/i.test(ua)) return "twitter";
  if (/Snapchat/i.test(ua)) return "snapchat";
  if (/LinkedInApp/i.test(ua)) return "linkedin";
  // Android WebView: contains "; wv)" in the UA token
  if (/Android.*;\s*wv\)/i.test(ua)) return "android_webview";
  // iOS WKWebView heuristic: iOS UA without Safari/CriOS/FxiOS tokens
  if (/iPhone|iPad|iPod/i.test(ua) && !/Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua)) {
    return "ios_wkwebview";
  }
  return null;
}

export function isEmbeddedPreviewContext(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function openExternal(url: string, opts: OpenExternalOptions = {}): OpenExternalResult {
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
      } catch {
        /* try next */
      }
    } else if (method === "location_href") {
      try {
        window.location.href = url;
        track("external_open", { method: "location_href", context: ctx, url });
        return { ok: true, method: "location_href" };
      } catch {
        /* try next */
      }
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
      } catch {
        /* try next */
      }
    } else if (method === "window_top" && allowTopNavigation) {
      try {
        (window.top ?? window).location.href = url;
        track("external_open", { method: "window_top", context: ctx, url });
        return { ok: true, method: "window_top" };
      } catch {
        /* try next */
      }
    }
  }

  track("external_open_blocked", { context: ctx, url });
  return { ok: false, method: "blocked" };
}

export function whatsappNativeUrl(text: string): string {
  return `whatsapp://send?text=${encodeURIComponent(text)}`;
}

export function whatsappShareUrl(
  text: string,
  _platform: WhatsAppPlatform = detectWhatsAppPlatform(),
): string {
  return whatsappNativeUrl(text);
}

/**
 * Strategy chosen for the current environment. Exported for tests + telemetry.
 */
export function pickWhatsAppLaunchStrategy(
  platform: WhatsAppPlatform,
  webview: InAppWebViewKind,
): { primary: LaunchMethod; secondary: LaunchMethod[] } {
  // In-app webviews universally block window.open AND custom schemes from
  // popups — anchor with target=_blank is the only reliable handoff.
  if (webview) {
    return { primary: "anchor", secondary: ["window_top", "location_href"] };
  }
  // Native mobile browsers: anchor click is the closest match to a user
  // gesture the OS recognises for scheme handoff.
  if (platform === "ios" || platform === "android") {
    return { primary: "anchor", secondary: ["window_open", "location_href"] };
  }
  // Desktop: a real new tab is the cleanest UX.
  return { primary: "window_open", secondary: ["anchor", "window_top"] };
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
  const webview = detectInAppWebView();
  const embedded = isEmbeddedPreviewContext();
  const shareUrl = whatsappShareUrl(text, platform);
  const strategy = pickWhatsAppLaunchStrategy(platform, webview);

  track("whatsapp_share_flow", {
    stage: "start",
    context,
    platform,
    embedded,
    webview,
    strategy: strategy.primary,
  });
  toast.success("Opening WhatsApp ⚡");

  if (typeof window === "undefined") {
    actionableFallback(text, "no_window", { context, platform, webview });
    return { ok: false, method: "blocked" };
  }

  const order: LaunchMethod[] = [strategy.primary, ...strategy.secondary];
  let lastMethod: OpenExternalMethod = "blocked";

  for (const method of order) {
    const ok = tryLaunch(method, shareUrl);
    if (ok) {
      lastMethod = method;
      track("whatsapp_share_flow", {
        stage: "opened",
        context,
        platform,
        method,
        webview,
        embedded,
      });
      // Webviews routinely accept the navigation but never actually hand off
      // to WhatsApp. The visibility watchdog catches this case.
      if (opts.detectSchemeDenial ?? true) {
        watchForSchemeDenial(text, {
          context,
          platform,
          webview,
          method,
          timeoutMs: opts.schemeDenialTimeoutMs ?? 1600,
        });
      }
      return { ok: true, method };
    }
  }

  // Every strategy refused — most often a popup-blocker on desktop.
  trackFailure("blocked", { context, platform, webview, method: lastMethod, url: shareUrl });
  actionableFallback(text, "blocked", { context, platform, webview });
  return { ok: false, method: "blocked" };
}

function tryLaunch(method: LaunchMethod, url: string): boolean {
  try {
    if (method === "window_open") {
      const w = window.open(url, "_blank", "noopener,noreferrer");
      if (!w) return false;
      try {
        w.opener = null;
      } catch {
        /* ignore */
      }
      return true;
    }
    if (method === "anchor") {
      const a = document.createElement("a");
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      a.remove();
      return true;
    }
    if (method === "window_top") {
      (window.top ?? window).location.href = url;
      return true;
    }
    if (method === "location_href") {
      window.location.href = url;
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

type DenialCtx = {
  context: string;
  platform: WhatsAppPlatform;
  webview: InAppWebViewKind;
  method: OpenExternalMethod;
  timeoutMs: number;
};

/**
 * If the OS hands off to WhatsApp, this tab becomes hidden / fires `pagehide`
 * almost immediately. If neither happens within `timeoutMs`, the scheme was
 * silently denied (no app installed, blocked by webview, or user cancelled
 * the system prompt). We then surface an actionable fallback.
 */
function watchForSchemeDenial(text: string, ctx: DenialCtx) {
  if (typeof document === "undefined") return;
  let settled = false;

  const settle = (reason: "handoff" | WhatsAppShareFailureReason) => {
    if (settled) return;
    settled = true;
    cleanup();
    if (reason === "handoff") {
      track("whatsapp_share_flow", { stage: "handoff_confirmed", ...ctx });
      return;
    }
    trackFailure(reason, ctx);
    actionableFallback(text, reason, ctx);
  };

  const onHide = () => {
    if (document.visibilityState === "hidden") settle("handoff");
  };
  const onPageHide = () => settle("handoff");
  const onFocus = () => {
    // Browser returned focus before the timeout — user dismissed the OS prompt.
    if (!settled) settle("cancelled");
  };

  document.addEventListener("visibilitychange", onHide, { once: false });
  window.addEventListener("pagehide", onPageHide, { once: true });
  // `focus` after a short delay = scheme prompt dismissed without launching.
  let focusArmed = false;
  const armFocus = setTimeout(() => {
    focusArmed = true;
    window.addEventListener("focus", onFocus, { once: true });
  }, 400);

  const timer = setTimeout(() => {
    // Still visible after timeout → either denied silently (no app) or
    // blocked by the webview shell.
    const reason: WhatsAppShareFailureReason = ctx.webview ? "webview_no_handoff" : "scheme_denied";
    settle(reason);
  }, ctx.timeoutMs);

  function cleanup() {
    clearTimeout(timer);
    clearTimeout(armFocus);
    document.removeEventListener("visibilitychange", onHide);
    window.removeEventListener("pagehide", onPageHide);
    if (focusArmed) window.removeEventListener("focus", onFocus);
  }
}

function trackFailure(
  reason: WhatsAppShareFailureReason,
  ctx: {
    context: string;
    platform: WhatsAppPlatform;
    webview: InAppWebViewKind;
    method?: OpenExternalMethod;
    url?: string;
  },
) {
  track("whatsapp_share_failed", { reason, ...ctx });
  track("whatsapp_share_flow", { stage: "failed", reason, ...ctx });
}

/**
 * Premium fallback: copy caption + show an actionable toast with an
 * "Open WhatsApp" button that retries the handoff via top-level navigation
 * (the most permissive path). No red modal, no manual copy dialog.
 */
function actionableFallback(
  text: string,
  reason: WhatsAppShareFailureReason,
  ctx: { context: string; platform: WhatsAppPlatform; webview: InAppWebViewKind },
) {
  try {
    void navigator.clipboard?.writeText(text);
  } catch {
    /* ignore */
  }
  const shareUrl = whatsappNativeUrl(text);
  toast.success("Caption copied — paste into WhatsApp", {
    description:
      reason === "webview_no_handoff"
        ? "This in-app browser is blocking WhatsApp. Tap “Open WhatsApp” to try anyway, or paste in WhatsApp manually."
        : reason === "scheme_denied"
          ? "WhatsApp didn't open. Tap “Open WhatsApp” to retry, or paste it manually."
          : "Tap “Open WhatsApp” to try again, or paste it in WhatsApp.",
    duration: 7000,
    action: {
      label: "Open WhatsApp",
      onClick: () => {
        track("whatsapp_share_flow", { stage: "fallback_retry", ...ctx, reason });
        try {
          (window.top ?? window).location.href = shareUrl;
        } catch {
          try {
            window.location.href = shareUrl;
          } catch {
            /* ignore */
          }
        }
      },
    },
  });
  track("whatsapp_share_flow", { stage: "fallback_shown", reason, ...ctx });
}
