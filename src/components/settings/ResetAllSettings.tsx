import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { RotateCcw, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { resetAllSettings } from "@/lib/account.functions";
import { clearLocaleCookie, useI18n } from "@/lib/i18n";
import { clearThemeModeCookie } from "@/lib/theme-prefs";

/**
 * Single button that wipes every user preference back to factory defaults:
 * server-side (profiles_private columns) + local zustand-persisted prefs
 * (theme, motion, haptics, locale, region). Identity, legal consent, and
 * the account-deletion grace marker are intentionally preserved.
 */
export function ResetAllSettings() {
  const { t } = useI18n();
  const reset = useServerFn(resetAllSettings);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  async function run() {
    setBusy(true);
    try {
      await reset({ data: { confirm: "RESET" } });
      // Wipe persisted client-side prefs so the UI snaps to defaults.
      try {
        for (const key of Object.keys(localStorage)) {
          if (key.startsWith("ilwir.")) localStorage.removeItem(key);
        }
      } catch {
        /* storage may be unavailable; non-fatal */
      }
      clearLocaleCookie();
      clearThemeModeCookie();
      toast.success("All settings reset to defaults.");
      setOpen(false);
      // Hard reload so every store re-hydrates fresh.
      setTimeout(() => window.location.reload(), 400);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Couldn't reset settings.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <button
          type="button"
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border border-border bg-card/60 px-6 py-3.5 font-display text-sm font-bold tracking-[0.14em] text-mist transition hover:text-pearl"
        >
          <RotateCcw className="h-4 w-4" />
          {t("settings.resetAll")}
        </button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Reset every preference?</AlertDialogTitle>
          <AlertDialogDescription>
            Theme, language, region, motion, haptics, notifications, Barakah, and privacy choices
            will return to ILWIR defaults. Your account, data, and legal consent stay intact.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              run();
            }}
            disabled={busy}
            className="gap-2"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RotateCcw className="h-4 w-4" />
            )}
            {busy ? "Resetting…" : "Reset everything"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
