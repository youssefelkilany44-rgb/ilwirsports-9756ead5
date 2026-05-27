/**
 * LocaleSwitcher — crawlable hreflang anchor list. Renders as plain
 * <a> tags so search engines and AI crawlers see every locale variant
 * of the current page.
 */
import { localesForCountry, ALL_LOCALES, type Locale } from "@/lib/locales";

interface Props {
  current: Locale;
  /** Function: given a locale, return the absolute path for the same page. */
  buildHref: (locale: Locale) => string;
  /** When true, show locales from every country (not just the current one). */
  global?: boolean;
}

export function LocaleSwitcher({ current, buildHref, global = false }: Props) {
  const list = global ? ALL_LOCALES : localesForCountry(current.country);
  return (
    <nav aria-label="Language" className="mt-8 flex flex-wrap gap-2 text-[11px]">
      {list.map((l) => {
        const active = l.code === current.code;
        return (
          <a
            key={l.code}
            href={buildHref(l)}
            hrefLang={l.code}
            aria-current={active ? "page" : undefined}
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 uppercase tracking-wider transition ${
              active
                ? "border-gold bg-gold text-background"
                : "border-gold/20 bg-card/40 text-pearl hover:border-gold/40"
            }`}
          >
            <span>{l.flag}</span>
            <span>{l.code}</span>
          </a>
        );
      })}
    </nav>
  );
}
