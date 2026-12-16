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

/**
 * Analytics-safe form of a launch URL: scheme + host + path only.
 *
 * Query strings and fragments carry invitation tokens, post-login
 * destinations and message text. They must never reach the analytics buffer,
 * the `ilwir:analytics` event or the `analytics_events` table, so every
 * `external_open*` event records this redacted form instead of the raw URL.
 * The launch itself still uses the untouched URL.
 */
export function redactUrlForAnalytics(url: string): string {
  if (typeof url !== "string" || url.length === 0) return "empty";
  try {
    // Relative target: keep only its path.
    if (url.startsWith("/")) {
      const parsed = new URL(url, "https://internal.invalid");
      return parsed.pathname || "/";
    }
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
  } catch {
    return "unparseable";
  }
}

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

  // Never log the raw target: it may carry invitation tokens or a post-login
  // destination. The launch below still uses the untouched URL.
  const trackedUrl = redactUrlForAnalytics(url);

  for (const method of methods) {
    if (method === "window_open") {
      try {
        const w = window.open(url, "_blank", "noopener,noreferrer");
        if (w) {
          track("external_open", { method: "window_open", context: ctx, url: trackedUrl });
          return { ok: true, method: "window_open" };
        }
      } catch {
        /* try next */
      }
    } else if (method === "location_href") {
      try {
        window.location.href = url;
        track("external_open", { method: "location_href", context: ctx, url: trackedUrl });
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
        track("external_open", { method: "anchor", context: ctx, url: trackedUrl });
        return { ok: true, method: "anchor" };
      } catch {
        /* try next */
      }
    } else if (method === "window_top" && allowTopNavigation) {
      try {
        (window.top ?? window).location.href = url;
        track("external_open", { method: "window_top", context: ctx, url: trackedUrl });
        return { ok: true, method: "window_top" };
      } catch {
        /* try next */
      }
    }
  }

  track("external_open_blocked", { context: ctx, url: trackedUrl });
  return { ok: false, method: "blocked" };
}

export function whatsappNativeUrl(text: string): string {
  return `whatsapp://send?text=${encodeURIComponent(text)}`;
}

/** The browser link. Used when the app handoff does not take. */
export function whatsappWebUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function whatsappShareUrl(
  text: string,
  platform: WhatsAppPlatform = detectWhatsAppPlatform(),
): string {
  const encoded = encodeURIComponent(text);
  // Android browsers increasingly refuse a bare `whatsapp://` from a link and
  // land the user on nothing. An explicit intent names the package, so the OS
  // either opens WhatsApp or tells us it cannot. The watchdog still falls back
  // to wa.me when nothing takes it.
  if (platform === "android") {
    return `intent://send?text=${encoded}#Intent;scheme=whatsapp;package=com.whatsapp;end`;
  }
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
 * Telemetry event names for one kind of WhatsApp launch. The share flow keeps
 * its historical names exactly; the order-inquiry chat flow gets its own, so
 * an inquiry failure never shows up as a "share" failure in the dashboards.
 */
type WhatsAppFlowEvents = { flow: string; failed: string };

const SHARE_EVENTS: WhatsAppFlowEvents = {
  flow: "whatsapp_share_flow",
  failed: "whatsapp_share_failed",
};

const CHAT_EVENTS: WhatsAppFlowEvents = {
  flow: "whatsapp_chat_flow",
  failed: "whatsapp_chat_failed",
};

/**
 * What the actionable fallback copies, says and retries.
 *
 * Phase E Task 2 fix round 2 generalised this out of the share flow. Before,
 * the fallback was hard-wired to a share CAPTION: it copied `text` and retried
 * `whatsappNativeUrl(text)`, which carries no `phone=` — so it could not serve
 * an order inquiry addressed to the store. `openWhatsAppShare` builds the exact
 * spec it always had (pinned byte-for-byte by
 * `src/test/whatsapp-share-behaviour-pin.test.ts`); `openWhatsAppChat` builds
 * one that fits an inquiry.
 */
type WhatsAppFallbackSpec = {
  copyText: string;
  retryUrl: string;
  title: string;
  description: (reason: WhatsAppShareFailureReason) => string;
  actionLabel: string;
  duration: number;
  events: WhatsAppFlowEvents;
};

type FallbackCtx = {
  context: string;
  platform: WhatsAppPlatform;
  webview: InAppWebViewKind;
  method?: OpenExternalMethod;
  timeoutMs?: number;
};

/** The share flow's fallback, exactly as it has always read. */
function shareFallback(text: string): WhatsAppFallbackSpec {
  return {
    copyText: text,
    // wa.me, not the scheme: this is the path taken when the scheme did not
    // hand off, so repeating the thing that failed would fail again.
    retryUrl: whatsappWebUrl(text),
    title: "Caption copied — paste into WhatsApp",
    description: (reason) =>
      reason === "webview_no_handoff"
        ? "This in-app browser is blocking WhatsApp. Tap “Open WhatsApp” to try anyway, or paste in WhatsApp manually."
        : reason === "scheme_denied"
          ? "WhatsApp didn't open. Tap “Open WhatsApp” to retry, or paste it manually."
          : "Tap “Open WhatsApp” to try again, or paste it in WhatsApp.",
    actionLabel: "Open WhatsApp",
    duration: 7000,
    events: SHARE_EVENTS,
  };
}

type WhatsAppLaunchFlow = {
  url: string;
  events: WhatsAppFlowEvents;
  fallback: WhatsAppFallbackSpec;
  context: string;
  platform: WhatsAppPlatform;
  detectSchemeDenial: boolean;
  schemeDenialTimeoutMs: number;
  /** Runs after the `start` event and before the first launch attempt. */
  beforeLaunch?: () => void;
};

/**
 * The one launch path both WhatsApp flows share:
 *   1. try methods in `pickWhatsAppLaunchStrategy` order (anchor-first on
 *      mobile and in in-app webviews, window_open first on desktop);
 *   2. after a launch the browser ACCEPTED, run the visibility watchdog —
 *      hidden / pagehide inside the window is a handoff, anything else is a
 *      silent denial;
 *   3. on denial, or when every method is refused, show the actionable
 *      fallback.
 *
 * `openExternal` does step 1 only (with a desktop-ordered default ladder). It
 * has no watchdog and no fallback — which is why an order inquiry routed
 * through it still failed silently in a webview that swallowed the scheme.
 */
function launchWhatsApp(flow: WhatsAppLaunchFlow): OpenExternalResult {
  const { context, platform, url, events, fallback } = flow;
  const webview = detectInAppWebView();
  const embedded = isEmbeddedPreviewContext();
  const strategy = pickWhatsAppLaunchStrategy(platform, webview);

  track(events.flow, {
    stage: "start",
    context,
    platform,
    embedded,
    webview,
    strategy: strategy.primary,
  });
  flow.beforeLaunch?.();

  if (typeof window === "undefined") {
    showActionableFallback(fallback, "no_window", { context, platform, webview });
    return { ok: false, method: "blocked" };
  }

  const order: LaunchMethod[] = [strategy.primary, ...strategy.secondary];
  let lastMethod: OpenExternalMethod = "blocked";

  for (const method of order) {
    const ok = tryLaunch(method, url);
    if (ok) {
      lastMethod = method;
      track(events.flow, {
        stage: "opened",
        context,
        platform,
        method,
        webview,
        embedded,
      });
      // Webviews routinely accept the navigation but never actually hand off
      // to WhatsApp. The visibility watchdog catches this case.
      if (flow.detectSchemeDenial) {
        const ctx: DenialCtx = {
          context,
          platform,
          webview,
          method,
          timeoutMs: flow.schemeDenialTimeoutMs,
        };
        watchForSchemeDenial(ctx, events, (reason) => showActionableFallback(fallback, reason, ctx));
      }
      return { ok: true, method };
    }
  }

  // Every strategy refused — most often a popup-blocker on desktop.
  // The URL embeds the user's message (and may include private join links).
  // Keep it for the retry only; never put it in analytics events.
  trackFailure("blocked", { context, platform, webview, method: lastMethod }, events);
  showActionableFallback(fallback, "blocked", { context, platform, webview });
  return { ok: false, method: "blocked" };
}

/**
 * Launch WhatsApp via the OS / a real browser tab. Never embedded, never modal.
 */
export function openWhatsAppShare(
  text: string,
  opts: WhatsAppShareOptions = {},
): OpenExternalResult {
  const platform = opts.platform ?? detectWhatsAppPlatform();
  // Desktop has no WhatsApp app to hand off to, so the scheme lands nowhere and
  // the share sheet looks broken. Send desktop straight to the wa.me link: it
  // opens WhatsApp Web in a tab the user can also copy from.
  const desktop = platform === "desktop" && !detectInAppWebView();
  return launchWhatsApp({
    url: desktop ? whatsappWebUrl(text) : whatsappShareUrl(text, platform),
    events: SHARE_EVENTS,
    fallback: shareFallback(text),
    context: opts.context ?? "whatsapp",
    platform,
    detectSchemeDenial: opts.detectSchemeDenial ?? true,
    schemeDenialTimeoutMs: opts.schemeDenialTimeoutMs ?? 1600,
    beforeLaunch: () => {
      toast.success("Opening WhatsApp ⚡");
    },
  });
}

/**
 * A chat addressed to a SPECIFIC number — the store, about one order.
 *
 * `url` must be a `whatsapp://send?phone=…&text=…` scheme URL (never wa.me,
 * which 302s to api.whatsapp.com and dies in the preview iframe). `message`
 * and `phone` are only for the failure path: the fallback copies `message`
 * and shows `phone` so the customer can still reach the number by hand.
 */
export type WhatsAppChatTarget = {
  url: string;
  message: string;
  phone: string;
};

export type WhatsAppChatOptions = {
  context?: string;
  platform?: WhatsAppPlatform;
  /** Disable the visibility-based scheme-denial watchdog (used in tests). */
  detectSchemeDenial?: boolean;
  /** Window the watchdog waits before declaring scheme denial (ms). */
  schemeDenialTimeoutMs?: number;
  /**
   * One sentence appended to the fallback description, naming an in-app way
   * to reach the same people (e.g. the order card's support control). The
   * launcher does not know the page it runs on, so the caller supplies it.
   */
  fallbackHint?: string;
};

/** The fallback for an inquiry: copy the inquiry, show the number, retry WITH the phone. */
function chatFallback(target: WhatsAppChatTarget, hint?: string): WhatsAppFallbackSpec {
  const manual = `Message ${target.phone} on WhatsApp and paste your inquiry — it includes your order reference.`;
  const tail = hint ? ` ${hint}` : "";
  return {
    copyText: target.message,
    retryUrl: target.url,
    title: "Inquiry copied — message us on WhatsApp",
    description: (reason) =>
      (reason === "webview_no_handoff"
        ? `This in-app browser is blocking WhatsApp. ${manual}`
        : reason === "scheme_denied"
          ? `WhatsApp didn't open. ${manual}`
          : manual) + tail,
    actionLabel: "Retry WhatsApp",
    // Longer than the share toast: there is a phone number to read.
    duration: 10000,
    events: CHAT_EVENTS,
  };
}

/**
 * Open a WhatsApp chat with a specific number, with the share flow's whole
 * safety net: strategy-ordered launch, visibility watchdog, actionable
 * fallback. No "Opening WhatsApp" toast — the inquiry either hands off or the
 * fallback says exactly what to do instead.
 */
export function openWhatsAppChat(
  target: WhatsAppChatTarget,
  opts: WhatsAppChatOptions = {},
): OpenExternalResult {
  return launchWhatsApp({
    url: target.url,
    events: CHAT_EVENTS,
    fallback: chatFallback(target, opts.fallbackHint),
    context: opts.context ?? "whatsapp_chat",
    platform: opts.platform ?? detectWhatsAppPlatform(),
    detectSchemeDenial: opts.detectSchemeDenial ?? true,
    schemeDenialTimeoutMs: opts.schemeDenialTimeoutMs ?? 1600,
  });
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
 * the system prompt). `onDenied` then surfaces the flow's own fallback.
 */
function watchForSchemeDenial(
  ctx: DenialCtx,
  events: WhatsAppFlowEvents,
  onDenied: (reason: WhatsAppShareFailureReason) => void,
) {
  if (typeof document === "undefined") return;
  let settled = false;

  const settle = (reason: "handoff" | WhatsAppShareFailureReason) => {
    if (settled) return;
    settled = true;
    cleanup();
    if (reason === "handoff") {
      track(events.flow, { stage: "handoff_confirmed", ...ctx });
      return;
    }
    trackFailure(reason, ctx, events);
    onDenied(reason);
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
  },
  events: WhatsAppFlowEvents = SHARE_EVENTS,
) {
  track(events.failed, { reason, ...ctx });
  track(events.flow, { stage: "failed", reason, ...ctx });
}

/**
 * Premium fallback: copy the flow's text + show an actionable toast whose
 * button retries the handoff via top-level navigation (the most permissive
 * path). No red modal, no manual copy dialog. What is copied, said and retried
 * comes from the flow's `WhatsAppFallbackSpec`.
 */
function showActionableFallback(
  spec: WhatsAppFallbackSpec,
  reason: WhatsAppShareFailureReason,
  ctx: FallbackCtx,
) {
  const retryUrl = spec.retryUrl;
  let settled = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const show = (copied: boolean) => {
    if (settled) return;
    settled = true;
    if (timeout !== undefined) clearTimeout(timeout);
    const options = {
      description: copied
        ? spec.description(reason)
        : `${spec.description(reason)} Copy this message manually: ${spec.copyText}`,
      duration: copied ? spec.duration : 15000,
      action: {
        label: spec.actionLabel,
        onClick: () => {
          track(spec.events.flow, { stage: "fallback_retry", ...ctx, reason });
          try {
            (window.top ?? window).location.href = retryUrl;
          } catch {
            try {
              window.location.href = retryUrl;
            } catch {
              /* ignore */
            }
          }
        },
      },
    };
    if (copied) toast.success(spec.title, options);
    else toast.message("Couldn't copy automatically", options);
    track(spec.events.flow, { stage: "fallback_shown", reason, ...ctx });
  };

  try {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      show(false);
      return;
    }
    // A denied or stalled clipboard must still leave a retry and selectable text.
    timeout = setTimeout(() => show(false), 1500);
    void navigator.clipboard.writeText(spec.copyText).then(
      () => show(true),
      () => show(false),
    );
  } catch {
    show(false);
  }
}
