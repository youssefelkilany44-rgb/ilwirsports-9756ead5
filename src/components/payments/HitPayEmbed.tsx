/**
 * HitPayEmbed — drop-in (iframe) HitPay checkout rendered INSIDE ILWIR.
 *
 * Drives HitPay's own checkout iframe DIRECTLY instead of the hitpay.js SDK:
 * the SDK relies on a `window.onmessage` *assignment* plus a page-global
 * `inited` flag, so any third-party script (ad widgets, beacons) that assigns
 * `window.onmessage` afterwards silently kills the "loaded" handshake and
 * `toggle()` then hangs forever on an invisible iframe — the exact dead panel
 * seen at store checkout. Membership "worked" only because it redirects to the
 * hosted page and never embeds.
 *
 * Here we create the same iframe the SDK would (`hitpay-iframe.html`), listen
 * with `addEventListener("message")` (which cannot be clobbered), and speak the
 * SDK's own protocol verbatim (verified against hitpay-main.js v1.0.14):
 *   parent ← iframe: {type:"loaded"} | {type:"toggle"} | {type:"success"} | {type:"error",error}
 *   parent → iframe: {type:"toggle",props:{defaultUrl,scheme,domain,apiDomain,
 *                     checkoutOptions:{paymentRequest}}}
 * No page-global state: every mount owns its iframe and removes it on unmount.
 *
 * Failure UX (kept from Batch 4 hardening):
 *  - iframe load failure → inline "Retry" button (no silent dead state).
 *  - iframe `error` message → onError so caller can mark the order `failed`.
 *  - User closes the panel → `toggle` from the iframe → onClose so the caller
 *    can mark the order `abandoned`.
 */
import { useEffect, useRef, useState, useCallback } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { useI18n } from "@/lib/i18n";

const IFRAME_HOSTS = {
  sandbox: "sandbox.hit-pay.com",
  live: "hit-pay.com",
} as const;

export function HitPayEmbed({
  url,
  paymentRequestId,
  mode,
  onSuccess,
  onClose,
  onError,
}: {
  url: string;
  paymentRequestId: string;
  mode: "sandbox" | "live";
  onSuccess?: (data: unknown) => void;
  onClose?: (data: unknown) => void;
  onError?: (err: unknown) => void;
}) {
  const { t } = useI18n();
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [retryNonce, setRetryNonce] = useState(0);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const visibleRef = useRef(false);
  const cbRef = useRef({ onSuccess, onClose, onError });
  cbRef.current = { onSuccess, onClose, onError };

  const hide = useCallback(() => {
    if (frameRef.current) frameRef.current.style.display = "none";
    document.body.style.overflow = "";
    visibleRef.current = false;
  }, []);

  const show = useCallback(() => {
    if (frameRef.current) frameRef.current.style.display = "block";
    document.body.style.overflow = "hidden";
    visibleRef.current = true;
  }, []);

  useEffect(() => {
    const host = IFRAME_HOSTS[mode];
    const frame = document.createElement("iframe");
    frame.src = `https://${host}/hitpay-iframe.html?post-parent=true`;
    frame.allow = "payment";
    frame.style.cssText =
      "position:fixed;border:0;width:100vw;height:100vh;margin:0;padding:0;z-index:99999999;top:0;left:0;display:none;";
    document.body.appendChild(frame);
    frameRef.current = frame;
    visibleRef.current = false;

    const onFrameError = () => {
      setStatus("error");
      cbRef.current.onError?.(new Error("Failed to load HitPay checkout"));
    };
    frame.addEventListener("error", onFrameError);

    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== frame.contentWindow) return;
      // Only HitPay's own frame page may drive checkout state.
      if (ev.origin !== `https://${host}`) return;
      const data = ev.data as { type?: string; error?: unknown } | null;
      if (!data || typeof data.type !== "string") return;
      if (data.type === "loaded") {
        setStatus("ready");
        if (!visibleRef.current) {
          show();
          frame.contentWindow?.postMessage(
            {
              type: "toggle",
              props: {
                defaultUrl: url,
                scheme: "https",
                domain: host,
                apiDomain: host,
                checkoutOptions: { paymentRequest: paymentRequestId },
              },
            },
            "*",
          );
        }
      } else if (data.type === "toggle") {
        if (visibleRef.current) {
          hide();
          cbRef.current.onClose?.(data);
        } else {
          show();
        }
      } else if (data.type === "success") {
        // R140: Immediately dismiss the full-screen checkout iframe and restore
        // document scroll so the parent route transition to /checkout/success is
        // never blocked by a lingering z-index overlay or locked body overflow.
        hide();
        document.body.style.overflow = "";
        cbRef.current.onSuccess?.(data);
      } else if (data.type === "error") {
        setStatus("error");
        cbRef.current.onError?.(data.error);
      }
    };
    window.addEventListener("message", onMsg);

    return () => {
      window.removeEventListener("message", onMsg);
      frame.removeEventListener("error", onFrameError);
      if (visibleRef.current) document.body.style.overflow = "";
      frame.remove();
      frameRef.current = null;
    };
  }, [url, paymentRequestId, mode, retryNonce, hide, show]);

  const retry = useCallback(() => {
    setStatus("loading");
    setRetryNonce((n) => n + 1);
  }, []);

  return (
    <div className="rounded-xl border border-border bg-background/60 p-4 text-center">
      {status === "loading" && (
        <div className="flex items-center justify-center gap-2 text-sm text-mist">
          <Loader2 className="size-4 animate-spin" /> {t("hpe.opening")}
        </div>
      )}
      {status === "ready" && (
        <div className="text-[12px] text-muted-foreground">
          {t("hpe.ready")}
        </div>
      )}
      {status === "error" && (
        <div className="space-y-2">
          <div className="text-[12px] text-rose-300">{t("hpe.error")}</div>
          <button
            type="button"
            onClick={retry}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-glow/40 bg-emerald-glow/10 px-3 py-1.5 text-[12px] font-medium text-emerald-glow hover:bg-emerald-glow/20 transition-colors"
          >
            <RefreshCw className="size-3.5" /> {t("hpe.retry")}
          </button>
        </div>
      )}
    </div>
  );
}
