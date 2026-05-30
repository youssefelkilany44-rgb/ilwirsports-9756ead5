/**
 * Compact "Enable push notifications" component. Drop into the top of
 * settings/notifications or anywhere a user can opt in. Calls the FCM
 * permission flow on click and reflects the current permission state.
 */
import { useEffect, useState } from "react";
import { Bell, BellOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  getCurrentPermission,
  isPushSupported,
  requestPushPermission,
  unregisterDevice,
} from "@/lib/fcm";

export function PushSubscribeCard() {
  const [mounted, setMounted] = useState(false);
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMounted(true);
    setPerm(getCurrentPermission());
  }, []);

  if (!mounted) return null;
  if (!isPushSupported() || perm === "unsupported") {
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
      setPerm(r);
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

  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-glow/30 bg-emerald-glow/5 p-4">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm font-semibold text-pearl">
          <Bell className="h-4 w-4 text-emerald-glow" />
          Push notifications
        </p>
        <p className="mt-0.5 text-[11px] text-mist">
          {perm === "granted"
            ? "Enabled on this device. You'll get realtime alerts for sessions, chats, and clubs."
            : perm === "denied"
              ? "Blocked — re-enable in your browser site settings."
              : "Get realtime alerts on this device."}
        </p>
      </div>
      {perm === "granted" ? (
        <button
          type="button"
          onClick={disable}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs text-mist transition hover:text-pearl disabled:opacity-50"
        >
          {busy && <Loader2 className="h-3 w-3 animate-spin" />}
          Unsubscribe
        </button>
      ) : (
        <button
          type="button"
          onClick={enable}
          disabled={busy || perm === "denied"}
          className="inline-flex items-center gap-1.5 rounded-full border border-emerald-glow/40 bg-emerald-glow/15 px-3 py-1.5 text-xs font-semibold text-pearl disabled:opacity-50"
        >
          {busy && <Loader2 className="h-3 w-3 animate-spin" />}
          Enable
        </button>
      )}
    </div>
  );
}
