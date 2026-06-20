/**
 * HitPayEmbed — drop-in (iframe) HitPay checkout rendered INSIDE ILWIR.
 * Loads hitpay.js once, calls HitPay.init(url, options) with the per-request
 * URL we already created server-side, then HitPay.toggle({ paymentRequest })
 * to open the embedded modal. No navigation away from the app.
 *
 * Failure UX (Batch 4 hardening):
 *  - SDK load failure → inline "Retry" button (no silent dead state).
 *  - iframe `onError` → onError callback fires so caller can mark the
 *    order `failed` and rewind the sheet to step 2.
 *  - User closes the embed without paying → onClose fires; caller marks
 *    the order `abandoned` so pending rows don't accumulate.
 */
import { useEffect, useRef, useState, useCallback } from "react";
import { Loader2, RefreshCw } from "lucide-react";

declare global {
  interface Window {
    HitPay?: {
      inited?: boolean;
      init: (url: string, opts: Record<string, unknown>, cbs: Record<string, unknown>) => void;
      toggle: (params: Record<string, unknown>) => void;
    };
  }
}

const SDK_URLS = {
  sandbox: "https://sandbox.hit-pay.com/hitpay.js",
  live: "https://hit-pay.com/hitpay.js",
} as const;

let sdkLoader: Promise<void> | null = null;
function loadSdk(mode: "sandbox" | "live"): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.HitPay) return Promise.resolve();
  if (sdkLoader) return sdkLoader;
  sdkLoader = new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SDK_URLS[mode];
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      sdkLoader = null;
      reject(new Error("Failed to load HitPay SDK"));
    };
    document.head.appendChild(s);
  });
  return sdkLoader;
}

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
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [retryNonce, setRetryNonce] = useState(0);
  const opened = useRef(false);

  const retry = useCallback(() => {
    sdkLoader = null;
    opened.current = false;
    setStatus("loading");
    setRetryNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadSdk(mode)
      .then(() => {
        if (cancelled || !window.HitPay) return;
        if (!window.HitPay.inited) {
          window.HitPay.init(
            url,
            {
              domain: mode === "sandbox" ? "sandbox.hit-pay.com" : "hit-pay.com",
              apiDomain: mode === "sandbox" ? "sandbox.hit-pay.com" : "hit-pay.com",
              closeOnError: false,
            },
            {
              onSuccess: (d: unknown) => onSuccess?.(d),
              onClose: (d: unknown) => onClose?.(d),
              onError: (e: unknown) => {
                setStatus("error");
                onError?.(e);
              },
            },
          );
          window.HitPay.inited = true;
        }
        setStatus("ready");
        if (!opened.current) {
          opened.current = true;
          window.HitPay.toggle({ paymentRequest: paymentRequestId });
        }
      })
      .catch((e) => {
        if (cancelled) return;
        setStatus("error");
        onError?.(e);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, paymentRequestId, mode, retryNonce]);

  return (
    <div className="rounded-xl border border-border bg-background/60 p-4 text-center">
      {status === "loading" && (
        <div className="flex items-center justify-center gap-2 text-sm text-mist">
          <Loader2 className="size-4 animate-spin" /> Opening secure checkout…
        </div>
      )}
      {status === "ready" && (
        <div className="text-[12px] text-muted-foreground">
          Secure checkout opened. Complete payment in the panel above — your spot is confirmed automatically.
        </div>
      )}
      {status === "error" && (
        <div className="space-y-2">
          <div className="text-[12px] text-rose-300">
            Could not open the embedded checkout.
          </div>
          <button
            type="button"
            onClick={retry}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-glow/40 bg-emerald-glow/10 px-3 py-1.5 text-[12px] font-medium text-emerald-glow hover:bg-emerald-glow/20 transition-colors"
          >
            <RefreshCw className="size-3.5" /> Retry
          </button>
        </div>
      )}
    </div>
  );
}
