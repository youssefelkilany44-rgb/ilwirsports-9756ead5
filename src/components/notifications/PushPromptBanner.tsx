/**
 * PushPromptBanner
 *
 * In-app CTA that appears when this device has no registered FCM token
 * (so the user is invisibly missing pushes). We show it only when:
 *   - Push is supported on this device (or iOS where PWA install is needed)
 *   - The user has NOT explicitly denied permission
 *   - There's no cached token AND the user hasn't dismissed the prompt this session
 *
 * On iOS (in-tab, not installed):
 *   - iOS blocks web-push in browser tabs; renders an "Add to Home Screen" install CTA
 *   - Triggers the PWA install sheet rather than the push permission prompt
 *
 * When installed (any platform) or non-iOS:
 *   - Renders the standard enable-push flow
 */
import { useEffect, useState } from "react";
import { Bell, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import {
  isPushSupported,
  getCurrentPermission,
  getCachedFcmToken,
  getLastFcmRegistrationError,
  getDeviceToken,
  requestPushPermission,
  subscribePushState,
} from "@/lib/fcm";
import {
  detectPlatform,
  isInstalledPWA,
  openInstallPrompt,
} from "@/hooks/use-pwa-install";

const DISMISS_KEY = "ilwir-push-prompt-dismissed";
const DISMISS_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function dismissedRecently(): boolean {
  try {
    if (sessionStorage.getItem(DISMISS_KEY) === "1") return true;
    const at = Number(localStorage.getItem(DISMISS_KEY));
    return Number.isFinite(at) && at > 0 && Date.now() - at < DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

export function PushPromptBanner() {
  const { user, loading: authLoading } = useAuth();
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const platform = detectPlatform();
  const isInstalled = isInstalledPWA();
  const isIosNotInstalled = platform === "ios" && !isInstalled;

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (authLoading || !user) {
      setVisible(false);
      return;
    }
    if (dismissedRecently()) {
      setVisible(false);
      return;
    }

    const evaluate = () => {
      if (dismissedRecently()) {
        setVisible(false);
        return;
      }
      if (isIosNotInstalled) {
        setVisible(true);
        return;
      }
      if (!isPushSupported()) {
        setVisible(false);
        return;
      }
      const perm = getCurrentPermission();
      if (perm === "denied" || perm === "unsupported") {
        setVisible(false);
        return;
      }
      const hasToken = !!getCachedFcmToken();
      const regErr = getLastFcmRegistrationError();
      // R174: Never surface raw browser/FCM technical errors (e.g.
      // "Registration failed - push service not available") to end users.
      if (!hasToken && regErr && /push service not available|registration failed|not supported|permission denied/i.test(regErr)) {
        setVisible(false);
        return;
      }
      setVisible(!hasToken);
      if (!hasToken && regErr) {
        setStatus(t("notifications.banner.desc"));
      }
    };

    evaluate();
    const off = subscribePushState(evaluate);
    // If permission was already granted but token isn't cached yet, try to fetch.
    if (!isIosNotInstalled && getCurrentPermission() === "granted" && !getCachedFcmToken()) {
      void getDeviceToken();
    }
    return () => {
      off();
    };
  }, [authLoading, user, isIosNotInstalled]);

  if (!visible) return null;

  const dismiss = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, "1");
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
    setVisible(false);
  };

  const handleAction = async () => {
    if (isIosNotInstalled) {
      openInstallPrompt();
      toast.info(t("notifications.banner.iosInstallTitle"), {
        description: t("notifications.banner.iosInstallGuide"),
      });
      return;
    }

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
      setStatus("Securing this device…");
      const token = getCachedFcmToken() ?? (await getDeviceToken());
      if (token) {
        toast.success("Notifications on", {
          description: "This device is now registered for ILWIR pushes.",
        });
        setStatus(null);
        setVisible(false);
      } else {
        setStatus(t("notifications.banner.desc"));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="region"
      aria-label={t("notifications.banner.aria")}
      className="mx-3 mb-2 mt-2 flex items-center gap-3 rounded-xl border border-emerald-glow/30 bg-emerald-glow/5 px-3 py-2 text-sm shadow-sm sm:mx-4"
    >
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-glow/15 text-emerald-glow">
        <Bell className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-pearl">
          {isIosNotInstalled
            ? t("notifications.banner.iosInstallTitle")
            : t("notifications.banner.title")}
        </p>
        <p className="line-clamp-2 break-words text-[11px] leading-snug text-mist">
          {isIosNotInstalled
            ? t("notifications.banner.iosInstallDesc")
            : status ?? t("notifications.banner.desc")}
        </p>
      </div>
      <Button size="sm" variant="outline" onClick={handleAction} disabled={busy} className="shrink-0 border-border bg-transparent text-pearl hover:bg-white/5">
        {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
        {isIosNotInstalled
          ? t("notifications.banner.iosInstallCta")
          : busy
            ? t("notifications.banner.settingUp")
            : status
              ? t("notifications.banner.retry")
              : t("notifications.banner.enable")}
      </Button>
      <button
        type="button"
        onClick={dismiss}
        aria-label={t("notifications.banner.dismissAria")}
        className="shrink-0 rounded-md p-1 text-mist hover:bg-white/5 hover:text-pearl"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
