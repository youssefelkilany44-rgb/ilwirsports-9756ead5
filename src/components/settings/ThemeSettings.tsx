import { useEffect, useState } from "react";
import { Contrast, Moon, Sun } from "lucide-react";
import {
  useThemePrefsStore,
  applyThemeMode,
  applyClarityMode,
  type ThemeMode,
} from "@/lib/theme-prefs";
import { useCircularWaveThemeToggle } from "@/hooks/use-theme";
import { hapticSelection } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

const OPTIONS: { key: ThemeMode; labelKey: string; subKey: string; Icon: typeof Sun }[] = [
  { key: "night", labelKey: "theme.night", subKey: "theme.nightHint", Icon: Moon },
  { key: "day", labelKey: "theme.day", subKey: "theme.dayHint", Icon: Sun },
];

/**
 * Theme preference UI for /settings. Persists via zustand and applies the
 * `.light` class and `data-clarity="high"` attribute on <html> immediately.
 */
export function ThemeSettings() {
  const mode = useThemePrefsStore((s) => s.mode);
  const setMode = useThemePrefsStore((s) => s.setMode);
  const clarity = useThemePrefsStore((s) => s.clarity);
  const setClarity = useThemePrefsStore((s) => s.setClarity);
  const toggleWithWave = useCircularWaveThemeToggle();
  const { t } = useI18n();
  const [hydratedClarity, setHydratedClarity] = useState<"standard" | "high">("standard");
  const [mounted, setMounted] = useState(false);

  // Sync persisted DOM/cookie clarity on client mount so SSR and CSR render identically
  // on initial hydration (preventing React #418) while syncing the switch right after mount.
  useEffect(() => {
    setMounted(true);
    const domHigh = document.documentElement.getAttribute("data-clarity") === "high";
    const resolved = domHigh || clarity === "high" ? "high" : "standard";
    setHydratedClarity(resolved);
    if (resolved !== clarity) {
      setClarity(resolved);
    }
  }, []);

  useEffect(() => {
    if (!mounted) return;
    setHydratedClarity(clarity);
    applyClarityMode(clarity);
  }, [clarity, mounted]);

  // Keep the document in sync whenever the store changes.
  useEffect(() => {
    applyThemeMode(mode);
  }, [mode]);

  const highClarity = hydratedClarity === "high";

  return (
    <section className="mt-4 rounded-3xl border border-border bg-card/60 p-5 backdrop-blur-xl">
      <header className="flex items-center gap-2">
        <Sun className="h-4 w-4 text-gold" />
        <h2 className="font-display text-sm font-bold text-pearl">{t("theme.title")}</h2>
      </header>
      <p className="mt-1 text-[11px] text-mist">{t("theme.helper")}</p>

      <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Theme preference">
        {OPTIONS.map((o) => {
          const active = mode === o.key;
          const Icon = o.Icon;
          return (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={(e) => {
                if (active) return;
                // Persist preference first (store → applyThemeMode), then let
                // the View Transition animate the already-flipped document.
                setMode(o.key);
                toggleWithWave(
                  { apply: applyThemeMode, next: o.key },
                  { clientX: e.clientX, clientY: e.clientY },
                );
              }}
              className={cn(
                "cursor-pointer rounded-2xl border px-3 py-2.5 text-left transition",
                active
                  ? "border-emerald-glow/60 bg-emerald-glow/15 text-pearl shadow-[0_0_18px_-6px_var(--emerald-glow)]"
                  : "border-border bg-onyx/30 text-mist hover:text-pearl",
              )}
            >
              <Icon className={cn("h-3.5 w-3.5", active ? "text-emerald-glow" : "text-mist")} />
              <p className="mt-1 text-[11px] font-bold">{t(o.labelKey)}</p>
              <p className="text-[10px] text-mist">{t(o.subKey)}</p>
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-border bg-onyx/30 px-3.5 py-2.5">
        <div className="flex min-w-0 items-start gap-2.5">
          <Contrast
            className={cn(
              "mt-0.5 h-4 w-4 shrink-0",
              highClarity ? "text-gold" : "text-mist",
            )}
          />
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-pearl">
              High Clarity{" "}
              <span className="ml-1 rounded-full border border-border bg-card px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-gold">
                {highClarity ? "On" : "Standard"}
              </span>
            </p>
            <p className="text-[10px] text-mist">
              Adapts to Night, Day &amp; Barakah — sharper borders and deeper contrast outdoors &amp; on dimmed OLED
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={highClarity}
          aria-label="Toggle High Clarity mode"
          onClick={() => {
            hapticSelection();
            const next = highClarity ? "standard" : "high";
            setHydratedClarity(next);
            setClarity(next);
          }}
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors",
            highClarity
              ? "border-gold/60 bg-gold/25"
              : "border-border bg-graphite/60",
          )}
        >
          <span
            className={cn(
              "inline-block h-4 w-4 rounded-full transition-transform",
              highClarity
                ? "translate-x-5 rtl:-translate-x-5 bg-gold shadow-sm"
                : "translate-x-1 rtl:-translate-x-1 bg-mist",
            )}
          />
        </button>
      </div>
    </section>
  );
}
