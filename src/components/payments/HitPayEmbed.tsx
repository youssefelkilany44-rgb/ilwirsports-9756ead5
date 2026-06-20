/**
 * HitPayEmbed — drop-in (iframe) HitPay checkout rendered INSIDE ILWIR.
 * Loads hitpay.js once, calls HitPay.init(url, options) with the per-request
 * URL we already created server-side, then HitPay.toggle({ paymentRequest })
 * to open the embedded modal. No navigation away from the app.
 *
 * Caller passes the payment_request URL + id + mode returned by
 * startFlexEntryCheckout. Success/Error/Close are surfaced via callbacks.
 *
 * Refs: https://github.com/hit-pay/hitpay-js-example
 *       https://docs.hitpayapp.com/apis/guide/online-payments (Drop-In UI)
 */
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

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
  const opened = useRef(false);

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
              onError: (e: unknown) => onError?.(e),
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
  }, [url, paymentRequestId, mode]);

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
        <div className="text-[12px] text-rose-300">
          Could not open the embedded checkout. Please try again.
        </div>
      )}
    </div>
  );
}
