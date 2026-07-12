/**
 * PushPromptBanner
 *
 * In-app CTA that appears when this device has no registered FCM token
 * (so the user is invisibly missing pushes). We show it only when:
 *   - Push is supported on this device
 *   - The user has NOT explicitly denied permission
 *   - There's no cached token AND the user hasn't dismissed the prompt this session
 *
 * Clicking "Enable" requests permission and re-attempts getDeviceToken().
 * We poll for token acquisition for a few seconds after grant so the banner
 * disappears without a reload.
 */
import { useEffect, useState } from "react";
import { Bell, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  isPushSupported,
  getCurrentPermission,
  getCachedFcmToken,
  getDeviceToken,
  requestPushPermission,
  subscribePushState,
} from "@/lib/fcm";

const DISMISS_KEY = "ilwir-push-prompt-dismissed";

export function PushPromptBanner() {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!isPushSupported()) return;
    if (sessionStorage.getItem(DISMISS_KEY) === "1") return;

    const evaluate = () => {
      const perm = getCurrentPermission();
      if (perm === "denied" || perm === "unsupported") {
        setVisible(false);
        return;
      }
      const hasToken = !!getCachedFcmToken();
      setVisible(!hasToken);
    };

    evaluate();
    const off = subscribePushState(evaluate);
    // If permission was already granted but token isn't cached yet, try to fetch.
    if (getCurrentPermission() === "granted" && !getCachedFcmToken()) {
      void getDeviceToken();
    }
    return () => {
      off();
    };
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* ignore */
    }
    setVisible(false);
  };

  const MAX_ATTEMPTS = 6;
  const BASE_DELAY_MS = 500;
  const MAX_DELAY_MS = 8_000;

  const enable = async () => {
    setBusy(true);
    setStatus("Requesting permission…");
    try {
      const perm = await requestPushPermission();
      if (perm === "denied") {
        toast.error("Notifications blocked", {
          description: "Enable them in your browser or OS settings, then reload.",
        });
        setVisible(false);
        return;
      }
      if (perm !== "granted") {
        setStatus(null);
        return;
      }
      // Exponential backoff: 0.5s → 1s → 2s → 4s → 8s → 8s (capped).
      let token: string | null = null;
      for (let i = 0; i < MAX_ATTEMPTS; i++) {
        setStatus(`Registering device… (attempt ${i + 1} of ${MAX_ATTEMPTS})`);
        token = getCachedFcmToken() ?? (await getDeviceToken());
        if (token) break;
        if (i < MAX_ATTEMPTS - 1) {
          const delay = Math.min(BASE_DELAY_MS * 2 ** i, MAX_DELAY_MS);
          await new Promise((r) => setTimeout(r, delay));
        }
      }
      if (token) {
        toast.success("Notifications on", {
          description: "This device is now registered for ILWIR pushes.",
        });
        setStatus(null);
        setVisible(false);
      } else {
        setStatus("Registration failed — you can retry, or open Settings → Notifications.");
        toast.error("Couldn't register this device", {
          description: `Gave up after ${MAX_ATTEMPTS} attempts. Check network and try again.`,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Enable notifications"
      className="mx-3 mb-2 mt-2 flex items-center gap-3 rounded-xl border border-emerald-glow/30 bg-emerald-glow/5 px-3 py-2 text-sm shadow-sm sm:mx-4"
    >
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-glow/15 text-emerald-glow">
        <Bell className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-pearl">Turn on notifications</p>
        <p className="truncate text-[11px] text-mist">
          {status ?? "Get session confirmations, MVP alerts, and reminders — no ego, just ILWIR."}
        </p>
      </div>
      <Button size="sm" onClick={enable} disabled={busy} className="shrink-0">
        {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
        Enable
      </Button>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss"
        className="shrink-0 rounded-md p-1 text-mist hover:bg-white/5 hover:text-pearl"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
