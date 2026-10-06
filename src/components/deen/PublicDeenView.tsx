/**
 * Spec 016 FR-016-33 — the public face of the Deen tab.
 *
 * Rendered for signed-out visitors and crawlers. It shows ONLY shared library
 * content (sports duas, Quran reflection cards) from `getPublicDeenContent`
 * plus a sincere intro and FAQ. Prayer logs, streaks, bookmarks, dhikr counts
 * and Deen settings are private and never fetched or rendered here.
 */
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BookOpen, Lock, Moon } from "lucide-react";
import { getPublicDeenContent } from "@/lib/deen.functions";
import { useI18n } from "@/lib/i18n";

export const DEEN_FAQ_KEYS = [
  ["deen.public.faq.q1", "deen.public.faq.a1"],
  ["deen.public.faq.q2", "deen.public.faq.a2"],
  ["deen.public.faq.q3", "deen.public.faq.a3"],
  ["deen.public.faq.q4", "deen.public.faq.a4"],
] as const;

type PublicDua = {
  id: string;
  title?: string | null;
  arabic?: string | null;
  transliteration?: string | null;
  meaning?: string | null;
  category?: string | null;
};
type PublicCard = {
  id: string;
  ayah_ref?: string | null;
  arabic?: string | null;
  translation?: string | null;
  reflection?: string | null;
};

export function PublicDeenView() {
  const { t } = useI18n();
  const fn = useServerFn(getPublicDeenContent);
  const { data, isLoading } = useQuery({
    queryKey: ["deen-public"],
    queryFn: () => fn(),
    staleTime: 10 * 60_000,
    retry: 1,
    throwOnError: false,
  });
  const duas = ((data?.duas ?? []) as PublicDua[]).slice(0, 12);
  const cards = ((data?.cards ?? []) as PublicCard[]).slice(0, 3);

  return (
    <div className="pb-12" data-testid="deen-public">
      <section className="px-5 pt-6">
        <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
          {t("deen.public.eyebrow")}
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold text-pearl">{t("deen.public.h1")}</h1>
        <p className="mt-3 max-w-prose text-sm leading-relaxed text-mist">{t("deen.public.intro")}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            to="/login"
            search={{ redirect: "/deen" }}
            className="tap-44 inline-flex items-center gap-2 rounded-full bg-gold px-5 py-2.5 text-xs font-bold uppercase tracking-[0.18em] text-ink hover:bg-gold/90"
          >
            <Moon className="h-4 w-4" aria-hidden /> {t("deen.public.cta")}
          </Link>
          <Link
            to="/blog/match-day-prayer-scheduling"
            className="tap-44 inline-flex items-center text-xs font-semibold text-pearl underline underline-offset-4 hover:text-gold"
          >
            {t("deen.public.guideLink")}
          </Link>
        </div>
        <p className="mt-4 flex items-center gap-2 text-xs text-mist">
          <Lock className="h-3.5 w-3.5" aria-hidden /> {t("deen.public.privacy")}
        </p>
      </section>

      {cards.length > 0 && (
        <section className="mt-8 px-5" aria-labelledby="deen-public-quran">
          <h2 id="deen-public-quran" className="font-display text-lg font-bold text-pearl">
            {t("deen.public.quranHeading")}
          </h2>
          <ul className="mt-3 space-y-3">
            {cards.map((c) => (
              <li key={c.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                {c.arabic && (
                  <p dir="rtl" lang="ar" className="font-arabic text-lg leading-loose text-pearl">
                    {c.arabic}
                  </p>
                )}
                {c.translation && <p className="mt-2 text-sm text-mist">{c.translation}</p>}
                {c.ayah_ref && <p className="mt-2 text-[11px] uppercase tracking-[0.2em] text-gold">{c.ayah_ref}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8 px-5" aria-labelledby="deen-public-duas">
        <h2 id="deen-public-duas" className="flex items-center gap-2 font-display text-lg font-bold text-pearl">
          <BookOpen className="h-4 w-4 text-gold" aria-hidden /> {t("deen.dua.sportsDuas")}
        </h2>
        {isLoading ? (
          <p className="mt-3 text-sm text-mist" role="status">{t("common.loading")}</p>
        ) : duas.length === 0 ? (
          <p className="mt-3 text-sm text-mist">{t("deen.public.duasEmpty")}</p>
        ) : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {duas.map((d) => (
              <li key={d.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                {d.title && <p className="text-sm font-semibold text-pearl">{d.title}</p>}
                {d.arabic && (
                  <p dir="rtl" lang="ar" className="mt-2 font-arabic text-base leading-loose text-pearl">
                    {d.arabic}
                  </p>
                )}
                {d.transliteration && <p className="mt-1 text-xs italic text-mist">{d.transliteration}</p>}
                {d.meaning && <p className="mt-1 text-xs text-mist">{d.meaning}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10 px-5" aria-labelledby="deen-public-faq">
        <h2 id="deen-public-faq" className="font-display text-lg font-bold text-pearl">
          {t("deen.public.faqHeading")}
        </h2>
        <dl className="mt-3 divide-y divide-white/10 rounded-2xl border border-white/10 bg-white/[0.03]">
          {DEEN_FAQ_KEYS.map(([q, a]) => (
            <div key={q} className="p-4">
              <dt className="text-sm font-semibold text-pearl">{t(q)}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-mist">{t(a)}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
