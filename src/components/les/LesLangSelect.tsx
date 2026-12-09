// LES language UI: an SVG-globe button that opens a bottom sheet with all
// 8 supported locales (native name first, English label second, check on the
// current one, no flags/emoji), a compact strip of lead languages for the
// storefront header, and a one-time suggestion banner keyed off
// navigator.language (ms/ar/zh only, remembered in localStorage).
import { useEffect, useRef, useState } from "react";
import { useI18n, LOCALES, LOCALE_META, type Locale } from "@/lib/i18n";
import { lesCopy } from "@/lib/i18n/domains/les";

const SUGGEST_LOCALES: Locale[] = ["ms", "ar", "zh"];

export function LesGlobeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3a13.5 13.5 0 0 1 3.5 9 13.5 13.5 0 0 1-3.5 9" />
      <path d="M12 3a13.5 13.5 0 0 0-3.5 9 13.5 13.5 0 0 0 3.5 9" />
    </svg>
  );
}

function LesCheckIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="les-langsheet-check">
      <path d="m4.5 12.5 5 5 10-11" />
    </svg>
  );
}

export function LesLangSelect({ variant = "icon" }: { variant?: "icon" | "link" }) {
  const { t, locale, setLocale } = useI18n();
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    sheetRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Return focus to the trigger when the sheet closes (but not on mount).
  useEffect(() => {
    if (!open && wasOpen.current) btnRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  return (
    <>
      <button
        type="button"
        ref={btnRef}
        className={variant === "icon" ? "les-iconbtn" : "les-footer-linkbtn"}
        aria-label={t("les.lang.title")}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        {variant === "icon" ? (
          <>
            <LesGlobeIcon />
            <span className="les-langbtn-native">{LOCALE_META[locale].native}</span>
          </>
        ) : (
          t("les.lang.title")
        )}
      </button>
      {open && (
        <div className="les-langsheet-overlay" onClick={() => setOpen(false)}>
          <div
            className="les-langsheet"
            role="dialog"
            aria-modal="true"
            aria-label={t("les.lang.title")}
            ref={sheetRef}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="les-langsheet-title">{t("les.lang.title")}</h2>
            <ul className="les-langsheet-list">
              {LOCALES.map((l) => (
                <li key={l}>
                  <button
                    type="button"
                    className={l === locale ? "les-langsheet-row on" : "les-langsheet-row"}
                    aria-current={l === locale ? "true" : undefined}
                    onClick={() => {
                      setLocale(l);
                      setOpen(false);
                    }}
                  >
                    <span className="les-langsheet-native">{LOCALE_META[l].native}</span>
                    <span className="les-langsheet-label">{LOCALE_META[l].label}</span>
                    {l === locale && <LesCheckIcon />}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}

const LEAD_LANGUAGES: Array<{ locale: Locale; short: string }> = [
  { locale: "en", short: "EN" },
  { locale: "ms", short: "BM" },
  { locale: "ar", short: "العربية" },
  { locale: "id", short: "Indonesia" },
  { locale: "tr", short: "Türkçe" },
  { locale: "ur", short: "اردو" },
  { locale: "fr", short: "Français" },
  { locale: "zh", short: "中文" },
];

export function LesLangStrip() {
  const { t, locale, setLocale } = useI18n();
  return (
    <nav className="les-langstrip" aria-label={t("les.lang.title")}>
      {LEAD_LANGUAGES.map(({ locale: l, short }) => (
        <button
          key={l}
          type="button"
          className={l === locale ? "les-langstrip-btn on" : "les-langstrip-btn"}
          aria-pressed={l === locale}
          onClick={() => setLocale(l)}
        >
          {l === locale && (
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m4.5 12.5 5 5 10-11" />
            </svg>
          )}
          {short}
        </button>
      ))}
    </nav>
  );
}

export function LesLangSuggest() {
  const { locale, setLocale } = useI18n();
  const [target, setTarget] = useState<Locale | null>(null);

  useEffect(() => {
    if (locale !== "en") return;
    try {
      if (window.localStorage.getItem("les-lang-suggested") === "1") return;
      const nav = (navigator.language || "").slice(0, 2).toLowerCase();
      const hit = SUGGEST_LOCALES.find((l) => l === nav);
      if (hit) setTarget(hit);
    } catch {
      /* localStorage unavailable: skip suggestion */
    }
  }, [locale]);

  if (!target) return null;
  const remember = () => {
    try {
      window.localStorage.setItem("les-lang-suggested", "1");
    } catch {
      /* ignore */
    }
  };
  // Banner copy comes from the target locale so the reader understands it.
  const copy = lesCopy[target] as Record<string, string>;
  return (
    <div className="les-langsuggest" role="status">
      <span className="les-langsuggest-text">{copy["les.lang.suggest"].replace("{lang}", LOCALE_META[target].native)}</span>
      <button
        type="button"
        className="les-langsuggest-yes"
        onClick={() => {
          remember();
          setLocale(target);
          setTarget(null);
        }}
      >
        {copy["les.lang.suggestYes"]}
      </button>
      <button
        type="button"
        className="les-langsuggest-no"
        onClick={() => {
          remember();
          setTarget(null);
        }}
      >
        {copy["les.lang.suggestNo"]}
      </button>
    </div>
  );
}
