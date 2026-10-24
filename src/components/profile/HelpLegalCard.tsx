import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useI18n } from "@/lib/i18n";

/**
 * Help & Legal on the Profile tab. The app has no navigation drawer (MORE_NAV_ITEMS is empty by
 * owner decision), so the public help and policy pages are reachable from here and from the footer.
 * Every destination is a published route. "About the author" links to a real author profile,
 * because no authors index page exists.
 *
 * Links are written out one by one so TanStack Router checks each path against the route tree.
 */
const ROW_CLASS =
  "flex min-h-11 items-center justify-between gap-3 py-2.5 text-sm text-pearl transition-colors hover:text-emerald-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-core rounded-md";

export function HelpLegalCard() {
  const { t } = useI18n();
  const navLabel = t("profile.helpLegal.title");
  return (
    <section aria-labelledby="help-legal-heading" className="mx-5 mt-6">
      <div className="rounded-3xl border border-border bg-card p-5 shadow-elegant">
        <h2 id="help-legal-heading" className="font-display text-lg font-bold text-pearl">
          {navLabel}
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-mist">{t("profile.helpLegal.intro")}</p>
        <nav aria-label={navLabel} className="mt-3 divide-y divide-border/60">
          <Link to="/about" className={ROW_CLASS}>
            <span>{t("profile.helpLegal.about")}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-mist rtl:rotate-180" />
          </Link>
          <Link to="/contact" className={ROW_CLASS}>
            <span>{t("profile.helpLegal.contact")}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-mist rtl:rotate-180" />
          </Link>
          <Link to="/faq" className={ROW_CLASS}>
            <span>{t("profile.helpLegal.faq")}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-mist rtl:rotate-180" />
          </Link>
          <Link to="/privacy" className={ROW_CLASS}>
            <span>{t("profile.helpLegal.privacy")}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-mist rtl:rotate-180" />
          </Link>
          <Link to="/cookies" className={ROW_CLASS}>
            <span>{t("profile.helpLegal.cookies")}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-mist rtl:rotate-180" />
          </Link>
          <Link to="/terms" className={ROW_CLASS}>
            <span>{t("profile.helpLegal.terms")}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-mist rtl:rotate-180" />
          </Link>
          <Link to="/disclaimer" className={ROW_CLASS}>
            <span>{t("profile.helpLegal.disclaimer")}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-mist rtl:rotate-180" />
          </Link>
          <Link to="/editorial-policy" className={ROW_CLASS}>
            <span>{t("profile.helpLegal.editorial")}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-mist rtl:rotate-180" />
          </Link>
          <Link to="/authors/$slug" params={{ slug: "yusuf-hatem" }} className={ROW_CLASS}>
            <span>{t("profile.helpLegal.authors")}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-mist rtl:rotate-180" />
          </Link>
        </nav>
      </div>
    </section>
  );
}
