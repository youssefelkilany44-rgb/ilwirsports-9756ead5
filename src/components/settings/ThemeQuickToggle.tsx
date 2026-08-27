/**
 * One-tap Night/Day switch for the Profile header.
 *
 * The only way to change theme was Settings -> Theme, two navigations deep.
 * This shares the same store, the same applyThemeMode, and the same circular
 * wave transition as ThemeSettings, so the two can never disagree about what
 * a tap does.
 *
 * Icon note: it uses SunMoon rather than Sun/Moon because the Profile header
 * already carries a Moon that means Deen. A second, differently-meaning moon
 * next to it would be a worse affordance than no shortcut at all.
 */
import { SunMoon } from "lucide-react";
import { useThemePrefsStore, applyThemeMode, type ThemeMode } from "@/lib/theme-prefs";
import { useCircularWaveThemeToggle } from "@/hooks/use-theme";
import { useI18n } from "@/lib/i18n";

export function ThemeQuickToggle({ className }: { className?: string }) {
  const mode = useThemePrefsStore((s) => s.mode);
  const setMode = useThemePrefsStore((s) => s.setMode);
  const toggleWithWave = useCircularWaveThemeToggle();
  const { t } = useI18n();

  const next: ThemeMode = mode === "night" ? "day" : "night";
  const label = next === "day" ? t("theme.day") : t("theme.night");

  return (
    <button
      type="button"
      // Announces the state, not just the action, so a screen reader user
      // knows which theme is active without having to toggle it.
      role="switch"
      aria-checked={mode === "day"}
      aria-label={label}
      title={label}
      onClick={(e) => {
        setMode(next);
        toggleWithWave(
          { apply: applyThemeMode, next },
          { clientX: e.clientX, clientY: e.clientY },
        );
      }}
      className={
        className ??
        "grid h-10 w-10 place-items-center rounded-full border border-border bg-card/60 text-mist transition hover:border-gold/50 hover:text-gold"
      }
    >
      <SunMoon className="h-4 w-4" />
    </button>
  );
}
