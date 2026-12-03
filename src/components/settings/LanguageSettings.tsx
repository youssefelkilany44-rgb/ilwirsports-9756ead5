import { useEffect, useMemo, useState } from "react";
import { Globe } from "lucide-react";
import {
  useI18n,
  useLocaleStore,
  LOCALES,
  LOCALE_META,
  inferLocale,
  type Locale,
} from "@/lib/i18n";
import { track } from "@/lib/analytics";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export function LanguageSettings() {
  const { t, locale } = useI18n();
  const setLocale = useLocaleStore((s) => s.setLocale);
  const [suggested, setSuggested] = useState<Locale | null>(null);

  function handleSelect(next: Locale) {
    if (next === locale) return;
    const fromDir = LOCALE_META[locale].dir;
    const toDir = LOCALE_META[next].dir;
    track("settings.language_changed", {
      from: locale,
      to: next,
      from_dir: fromDir,
      to_dir: toDir,
      direction_changed: fromDir !== toDir,
      suggested: suggested === next,
    });
    if (fromDir !== toDir) {
      track("settings.language_direction_changed", {
        from_dir: fromDir,
        to_dir: toDir,
        locale: next,
      });
    }
    setLocale(next);
  }

  // Infer once on mount — SSR-safe; never touches GPS.
  useEffect(() => {
    const inf = inferLocale();
    if (inf !== locale) setSuggested(inf);
  }, [locale]);

  const ordered = useMemo<Locale[]>(() => {
    if (!suggested) return [...LOCALES];
    return [suggested, ...LOCALES.filter((l) => l !== suggested)];
  }, [suggested]);

  return (
    <section id="language-settings" className="mt-4 scroll-mt-20 rounded-3xl border border-border bg-card/60 p-5 backdrop-blur-xl">
      <header className="flex items-center gap-2">
        <Globe className="h-4 w-4 text-emerald-glow" />
        <h2 className="font-display text-sm font-bold text-pearl">
          {t("settings.section.language")}
        </h2>
      </header>
      <p className="mt-2 text-[11px] text-mist">{t("lang.helper")}</p>

      {suggested && (
        <div className="mt-3 flex items-center gap-2 rounded-2xl border border-gold/30 bg-gold/5 px-3 py-2 text-[11px] text-gold">
          <DiamondIcon className="h-3.5 w-3.5" />
          <span>
            {t("lang.suggested")}: {LOCALE_META[suggested].native}
          </span>
        </div>
      )}

      <ul className="mt-4 grid grid-cols-1 gap-1.5">
        {ordered.map((l) => {
          const meta = LOCALE_META[l];
          const active = locale === l;
          return (
            <li key={l}>
              <button
                type="button"
                onClick={() => handleSelect(l)}
                className={[
                  "flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition",
                  active
                    ? "border-emerald-core/50 bg-emerald-core/10"
                    : "border-border bg-card/40 hover:border-emerald-core/30",
                ].join(" ")}
              >
                <span className="flex items-center gap-3">
                  <span className="text-lg leading-none">{meta.flag}</span>
                  <span>
                    <span className="block text-sm font-medium text-pearl notranslate" translate="no">
                      {meta.native}
                    </span>
                    <span
                      lang="en"
                      translate="no"
                      className="block text-[10px] uppercase tracking-[0.2em] text-mist notranslate"
                    >
                      {meta.label} · {meta.dir.toUpperCase()}
                    </span>
                  </span>
                </span>
                {active && (
                  <span className="rounded-full bg-emerald-glow/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
                    ✓
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
