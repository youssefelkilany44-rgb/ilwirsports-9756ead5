/**
 * Cloudflare Turnstile widget — themed for the ILWIR cinematic auth shell.
 * Renders invisibly until needed, calls onToken when a token is issued,
 * onExpire when it lapses. Lazy-loads the Turnstile script once.
 */
import { useEffect, useRef } from "react";
import { TURNSTILE_SCRIPT_SRC, TURNSTILE_SITE_KEY } from "@/lib/turnstile";

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        options: {
          sitekey: string;
          callback?: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
          theme?: "light" | "dark" | "auto";
          appearance?: "always" | "execute" | "interaction-only";
          action?: string;
          size?: "normal" | "compact" | "flexible";
        },
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

let scriptPromise: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = TURNSTILE_SCRIPT_SRC;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("turnstile script load failed"));
    document.head.appendChild(s);
  });
  return scriptPromise;
}

export function TurnstileWidget({
  onToken,
  onExpire,
  onStatusChange,
  action,
}: {
  onToken: (token: string) => void;
  onExpire?: () => void;
  onStatusChange?: (status: "loading" | "ready" | "error") => void;
  action?: string;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    onStatusChange?.("loading");
    loadScript()
      .then(() => {
        if (cancelled || !hostRef.current || !window.turnstile) {
          onStatusChange?.("error");
          return;
        }
        try {
          widgetIdRef.current = window.turnstile.render(hostRef.current, {
            sitekey: TURNSTILE_SITE_KEY,
            theme: "dark",
            appearance: "interaction-only",
            size: "flexible",
            action,
            callback: (token) => {
              onStatusChange?.("ready");
              onToken(token);
            },
            "expired-callback": () => onExpire?.(),
            "error-callback": () => {
              onStatusChange?.("error");
              onExpire?.();
            },
          });
          onStatusChange?.("ready");
        } catch {
          onStatusChange?.("error");
        }
      })
      .catch(() => {
        onStatusChange?.("error");
      });
    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          /* ignore */
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={hostRef} className="flex justify-center" />;
}
