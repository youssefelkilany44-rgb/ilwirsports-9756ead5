/**
 * "Enable push notifications" card.
 *
 * Single source of truth for push state: derives from BOTH browser
 * Notification.permission AND the live FCM registration result
 * (cachedToken / lastRegistrationError exposed by `@/lib/fcm`). This
 * prevents the previous contradiction where the card showed
 * "Enabled on this device" while a toast said setup had failed.
 *
 * States:
 *   - unsupported     → install-to-home-screen hint
 *   - denied          → "Blocked in browser" with instructions, no Unsubscribe
 *   - granted + token → "Enabled on this device" with Unsubscribe
 *   - granted + err   → "Setup incomplete — tap to retry" with Retry
 *                       (max 3 attempts/session; reuses fcm.ts retry budget)
 *   - default         → "Enable" CTA
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { Bell, BellOff, AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  getCachedFcmToken,
  getCurrentPermission,
  getFcmRegistrationAttempts,
  getLastFcmRegistrationError,
  isPushSupported,
  requestPushPermission,
  subscribePushState,
  unregisterDevice,
  getDeviceToken,
} from "@/lib/fcm";

const RETRY_MAX = 3;

type PushSnapshot = {
  permission: NotificationPermission | "unsupported";
  hasToken: boolean;
  errorMessage: string | null;
  attempts: number;
};

function readSnapshot(): PushSnapshot {
  return {
    permission: getCurrentPermission(),
    hasToken: !!getCachedFcmToken(),
    errorMessage: getLastFcmRegistrationError(),
    attempts: getFcmRegistrationAttempts(),
  };
}

function subscribe(onChange: () => void): () => void {
  const unsub = subscribePushState(onChange);
  // Permission can change in browser settings without firing our events;
  // listen for visibility so we re-derive on tab focus.
  const visHandler = () => onChange();
  if (typeof window !== "undefined") {
    window.addEventListener("visibilitychange", visHandler);
    window.addEventListener("focus", visHandler);
  }
  return () => {
    unsub();
    if (typeof window !== "undefined") {
      window.removeEventListener("visibilitychange", visHandler);
      window.removeEventListener("focus", visHandler);
    }
  };
}

// Stable empty snapshot for SSR — useSyncExternalStore requires referential
// stability across SSR calls.
const SSR_SNAPSHOT: PushSnapshot = {
  permission: "default",
  hasToken: false,
  errorMessage: null,
  attempts: 0,
};

export function PushSubscribeCard() {
  const [mounted, setMounted] = useState(false);
  const snapshot = useSyncExternalStore(
    subscribe,
    readSnapshot,
    () => SSR_SNAPSHOT,
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  if (!isPushSupported() || snapshot.permission === "unsupported") {
    return (
      <div className="rounded-2xl border border-border bg-card/40 p-4 text-sm text-mist">
        <BellOff className="mb-2 h-4 w-4" />
        Push notifications aren't supported in this browser. Install ILWIR to your home
        screen for native-quality alerts.
      </div>
    );
  }

  async function enable() {
    setBusy(true);
    try {
      const r = await requestPushPermission();
      if (r === "granted") toast.success("Push enabled on this device");
      else if (r === "denied")
        toast.warning("Permission denied. Enable in your browser settings to receive alerts.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      await unregisterDevice();
      toast.success("This device unsubscribed");
    } finally {
      setBusy(false);
    }
  }

  async function retry() {
    if (snapshot.attempts >= RETRY_MAX) {
      toast.error("Setup keeps failing", {
        description: "Check Settings > Notifications for this site, then try again.",
      });
      return;
    }
    setBusy(true);
    try {
      await getDeviceToken();
    } finally {
      setBusy(false);
    }
  }

  // ---- granted ---------------------------------------------------------
  if (snapshot.permission === "granted") {
    // Setup incomplete — permission granted but no token (or token failed).
    if (!snapshot.hasToken) {
      const attemptsLeft = Math.max(0, RETRY_MAX - snapshot.attempts);
      return (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/5 p-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-semibold text-pearl">
              <AlertTriangle className="h-4 w-4 text-amber-300" />
              Push setup incomplete
            </p>
            <p className="mt-0.5 text-[11px] text-mist">
              We have permission but couldn't register this device
              {snapshot.errorMessage ? ` (${snapshot.errorMessage.slice(0, 80)})` : ""}.
              {attemptsLeft > 0
                ? ` Tap to retry — ${attemptsLeft} attempt${attemptsLeft === 1 ? "" : "s"} left.`
                : " Retry limit reached for this session — reload the page to try again."}
            </p>
          </div>
          <button
            type="button"
            onClick={retry}
            disabled={busy || attemptsLeft === 0}
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-pearl disabled:opacity-50"
          >
            {busy && <Loader2 className="h-3 w-3 animate-spin" />}
            Retry
          </button>
        </div>
      );
    }
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-glow/30 bg-emerald-glow/5 p-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-pearl">
            <Bell className="h-4 w-4 text-emerald-glow" />
            Push notifications
          </p>
          <p className="mt-0.5 text-[11px] text-mist">
            Enabled on this device. You'll get realtime alerts for sessions, chats, and clubs.
          </p>
        </div>
        <button
          type="button"
          onClick={disable}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs text-mist transition hover:text-pearl disabled:opacity-50"
        >
          {busy && <Loader2 className="h-3 w-3 animate-spin" />}
          Unsubscribe
        </button>
      </div>
    );
  }

  // ---- denied ----------------------------------------------------------
  if (snapshot.permission === "denied") {
    return (
      <div className="rounded-2xl border border-rose-400/30 bg-rose-400/5 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-pearl">
          <BellOff className="h-4 w-4 text-rose-300" />
          Blocked in browser
        </p>
        <p className="mt-1 text-[11px] text-mist">
          Push notifications are blocked for this site. To enable them, open your browser's
          site settings (tap the lock icon in the address bar) and allow Notifications,
          then reload this page.
        </p>
      </div>
    );
  }

  // ---- default ---------------------------------------------------------
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-glow/30 bg-emerald-glow/5 p-4">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm font-semibold text-pearl">
          <Bell className="h-4 w-4 text-emerald-glow" />
          Push notifications
        </p>
        <p className="mt-0.5 text-[11px] text-mist">
          Get realtime alerts on this device.
        </p>
      </div>
      <button
        type="button"
        onClick={enable}
        disabled={busy}
        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-glow/40 bg-emerald-glow/15 px-3 py-1.5 text-xs font-semibold text-pearl disabled:opacity-50"
      >
        {busy && <Loader2 className="h-3 w-3 animate-spin" />}
        Enable
      </button>
    </div>
  );
}
