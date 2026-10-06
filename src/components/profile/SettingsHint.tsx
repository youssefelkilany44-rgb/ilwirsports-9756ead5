/**
 * Spec 016 FR-016-40 — one-time hint anchored to the Profile header gear.
 *
 * Shown once per device after mount (SSR-safe), dismissed on tap or after
 * 8 s, never again (localStorage). No overlay, no dimming; motion is a plain
 * fade that `motion-reduce` disables.
 */
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export const SETTINGS_HINT_KEY = "ilwir:profile_settings_hint_v1";

export function SettingsHint() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(SETTINGS_HINT_KEY)) return;
    } catch {
      return;
    }
    const show = window.setTimeout(() => setOpen(true), 900);
    return () => window.clearTimeout(show);
  }, []);

  useEffect(() => {
    if (!open) return;
    const hide = window.setTimeout(() => dismiss(), 8000);
    return () => window.clearTimeout(hide);
  }, [open]);

  function dismiss() {
    setOpen(false);
    try {
      window.localStorage.setItem(SETTINGS_HINT_KEY, "1");
    } catch {
      /* private mode: the hint simply shows again next visit */
    }
  }

  if (!open) return null;
  return (
    <div
      role="status"
      data-testid="profile-settings-hint"
      className="absolute right-0 top-12 z-30 w-56 rounded-2xl border border-gold/40 bg-ink/95 p-3 text-left shadow-elegant transition-opacity duration-300 motion-reduce:transition-none"
    >
      <span aria-hidden className="absolute -top-1.5 right-4 h-3 w-3 rotate-45 border-l border-t border-gold/40 bg-ink/95" />
      <div className="flex items-start gap-2">
        <p className="flex-1 text-xs leading-relaxed text-pearl">{t("profile.settingsHint")}</p>
        <button
          type="button"
          onClick={dismiss}
          aria-label={t("profile.settingsHintDismiss")}
          className="tap-44 -m-2 grid place-items-center p-2 text-mist hover:text-pearl"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
