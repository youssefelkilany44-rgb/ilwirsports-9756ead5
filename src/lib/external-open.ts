/**
 * External launch helpers for share destinations that must never render inside
 * the ILWIR app shell. WhatsApp is handled as an OS/native hand-off: ILWIR
 * prepares content, then the browser/operating system opens the destination.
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
    const host = window.location?.hostname ?? "";
    const lovablePreviewHost =
      host === "localhost"
        ? false
        : host.includes("lovableproject.com") || host.startsWith("id-preview--") || host.includes("-dev.lovable.app");
    return window.self !== window.top || lovablePreviewHost;
  } catch {
    return true;
  }
}

export function reserveExternalWindow(context = "whatsapp"): Window | null {
  if (typeof window === "undefined") return null;
  if (isEmbeddedPreviewContext()) {
    track("external_open_reserved", { context, method: "suppressed_embedded" });
    return null;
  }
  try {
    const w = window.open("about:blank", "_blank");
    if (w) {
      try {
        w.opener = null;
      } catch {
        /* ignore */
      }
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
  if (typeof window === "undefined") {
    return { ok: false, method: "blocked" };
  }

  for (const method of methods) {
    if (method === "window_open") {
      try {
        const w = window.open(url, "_blank", "noopener,noreferrer");
        if (w) {
          track("external_open", { method: "window_open", context: ctx, url });
          return { ok: true, method: "window_open" };
        }
      } catch {
        /* try next method */
      }
    } else if (method === "location_href") {
      try {
        window.location.href = url;
        track("external_open", { method: "location_href", context: ctx, url });
        return { ok: true, method: "location_href" };
      } catch {
        /* try next method */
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
        /* try next method */
      }
    } else if (method === "window_top" && allowTopNavigation) {
      try {
        (window.top ?? window).location.href = url;
        track("external_open", { method: "window_top", context: ctx, url });
        return { ok: true, method: "window_top" };
      } catch {
        /* try next method */
      }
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
  return platform === "desktop" ? whatsappWebUrl(text) : whatsappNativeUrl(text);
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
    await nav.share({ title: opts.title ?? "ILWIR share", text, ...(files ? { files } : {}) });
    track("whatsapp_share_flow", {
      stage: "opened",
      method: "navigator_share",
      context: opts.context,
      platform: opts.platform,
      hadFiles: !!files,
    });
    return { ok: true, method: "navigator_share" };
  } catch {
    track("whatsapp_share_flow", {
      stage: "fallback_failed",
      method: "navigator_share",
      context: opts.context,
      platform: opts.platform,
      hadFiles: !!files,
    });
    return { ok: false, method: "blocked" };
  }
}

/**
 * Launch WhatsApp externally only. ILWIR prepares content; the browser/OS owns
 * the destination. Desktop may open a real WhatsApp Web tab only in a normal
 * top-level browser. Embedded preview/webview contexts must never attempt
 * web.whatsapp.com because it renders inside the container and is blocked.
 * Mobile uses the native whatsapp:// protocol first, then wa.me.
 */
export async function openWhatsAppShare(
  text: string,
  opts: WhatsAppShareOptions = {},
): Promise<OpenExternalResult> {
  const context = opts.context ?? "whatsapp";
  const platform = opts.platform ?? detectWhatsAppPlatform();
  const hadFiles = !!opts.files?.length;
  const embedded = isEmbeddedPreviewContext();
  track("whatsapp_share_flow", { stage: "start", context, platform, hadFiles, embedded });

  const useReservedWindow = (url: string, kind: string): OpenExternalResult | null => {
    const reserved = opts.externalWindow;
    if (!reserved) return null;
    // Safari / popup-blocker: the reserved handle may be null OR closed by the time
    // poster generation finishes. Caller should pass null in that case; we treat
    // a `.closed` handle the same as missing and let the retry path take over.
    try {
      if ((reserved as Window).closed) {
        track("whatsapp_share_flow", {
          stage: "reserved_closed",
          context,
          platform,
          kind,
          hadFiles,
          embedded,
        });
        return null;
      }
    } catch {
      return null;
    }
    try {
      reserved.location.href = url;
      track("whatsapp_share_flow", {
        stage: "opened",
        context,
        platform,
        kind,
        method: "window_open",
        hadFiles,
        embedded,
        reserved: true,
      });
      return { ok: true, method: "window_open" };
    } catch {
      return null;
    }
  };

  const attempt = (url: string, kind: string, methods: LaunchMethod[], allowTopNavigation = false) => {
    track("whatsapp_share_flow", { stage: "attempt", context, platform, kind, hadFiles, embedded, methods });
    const result = openExternal(url, {
      context,
      allowTopNavigation,
      methods,
    });
    track("whatsapp_share_flow", {
      stage: result.ok ? "opened" : "fallback",
      context,
      platform,
      kind,
      method: result.method,
      hadFiles,
      embedded,
    });
    return result;
  };

  if (platform === "desktop" && embedded) {
    track("whatsapp_share_flow", {
      stage: "embedded_web_suppressed",
      context,
      platform,
      hadFiles,
      embedded,
    });

    const nativeShare = await tryNavigatorShare(text, { context, title: opts.title, files: opts.files, platform });
    if (nativeShare.ok) return nativeShare;

    const nativeResult = attempt(
      whatsappNativeUrl(text),
      "whatsapp_native_desktop_embedded",
      ["window_top"],
      true,
    );
    if (nativeResult.ok) return nativeResult;

    return blockedWhatsAppFallback(text, null, context, platform, opts.files);
  }

  if (platform === "desktop") {
    const desktopUrl = whatsappWebUrl(text);
    const reservedResult = useReservedWindow(desktopUrl, "whatsapp_web");
    if (reservedResult?.ok) {
      toast.success("WhatsApp opened in new tab");
      return reservedResult;
    }

    // Popup-blocker retry: if the reserved tab was null/closed/blocked, try a
    // direct window.open one more time before falling back to a top-level
    // breakout. Safari often blocks the first synchronous open but allows a
    // second one inside the same click/gesture frame.
    if (!reservedResult) {
      track("whatsapp_share_flow", {
        stage: "popup_retry",
        context,
        platform,
        kind: "whatsapp_web",
        hadFiles,
        embedded,
      });
      const retry = attempt(desktopUrl, "whatsapp_web", ["window_open"], false);
      if (retry.ok) {
        toast.success("WhatsApp opened in new tab");
        return retry;
      }
    }

    const result = attempt(
      desktopUrl,
      "whatsapp_web",
      embedded ? ["window_top"] : ["window_open"],
      embedded,
    );
    if (result.ok) {
      if (result.method !== "window_open") {
        copyWhatsAppText(text, desktopUrl);
        downloadWhatsAppFiles(opts.files);
      }
      toast.success("WhatsApp opened in new tab");
      return result;
    }
    const native = await tryNavigatorShare(text, { context, title: opts.title, files: opts.files, platform });
    if (native.ok) return native;
    return blockedWhatsAppFallback(text, desktopUrl, context, platform, opts.files);
  }

  const nativeResult = attempt(
    whatsappNativeUrl(text),
    "whatsapp_native",
    embedded ? ["window_top", "location_href"] : ["location_href"],
    embedded,
  );
  if (nativeResult.ok) return nativeResult;

  const fallbackUrl = whatsappWaMeUrl(text);
  const waMeResult = attempt(
    fallbackUrl,
    "wa_me",
    embedded ? ["window_top", "window_open", "anchor"] : ["location_href", "window_open", "anchor"],
    embedded,
  );
  if (waMeResult.ok) return waMeResult;

  const nativeShare = await tryNavigatorShare(text, { context, title: opts.title, files: opts.files, platform });
  if (nativeShare.ok) return nativeShare;

  return blockedWhatsAppFallback(text, fallbackUrl, context, platform, opts.files);
}

function blockedWhatsAppFallback(
  text: string,
  finalUrl: string | null,
  context: string,
  platform: WhatsAppPlatform,
  files?: File[],
): OpenExternalResult {
  copyWhatsAppText(text, finalUrl);
  downloadWhatsAppFiles(files);
  track("whatsapp_share_flow", { stage: "blocked", context, platform, finalUrl });
  toast.error("WhatsApp couldn't open here", {
    description: finalUrl ? `Copy/paste manually: ${finalUrl}` : "Caption copied — paste it into WhatsApp manually.",
    action: {
      label: finalUrl ? "Copy link" : "Copy caption",
      onClick: () => {
        copyWhatsAppText(text, finalUrl);
      },
    },
    duration: 12_000,
  });
  return { ok: false, method: "blocked" };
}

function copyWhatsAppText(text: string, finalUrl: string | null) {
  const manualText = finalUrl ? `${text}\n\n${finalUrl}` : text;
  try {
    void navigator.clipboard?.writeText(manualText);
  } catch {
    /* ignore */
  }
}

function downloadWhatsAppFiles(files?: File[]) {
  if (!files?.[0] || typeof document === "undefined" || typeof URL === "undefined") return;
  try {
    const u = URL.createObjectURL(files[0]);
    const a = document.createElement("a");
    a.href = u;
    a.download = files[0].name || "ilwir-whatsapp-share.png";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  } catch {
    /* ignore */
  }
}
