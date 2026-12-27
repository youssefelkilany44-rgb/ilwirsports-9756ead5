/**
 * Spec 016 FR-016-33 + R163 — the public, SSR-indexable face of the Deen tab.
 *
 * Rendered for signed-out visitors and search crawlers. Exposes ONLY shared
 * public library content (Morning & Evening Adhkar reference table, Malaysia
 * JAKIM prayer zone reference table, Sports & Match-Day Duas, Quran cards,
 * and FAQ). Personal prayer logs, streaks, bookmarks, dhikr counts, and Deen
 * settings stay 100% private and are never fetched or rendered here.
 */
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BookOpen, Clock, Lock, Sparkles, Sun } from "lucide-react";
import { DeenHubNav, DeenHubSections } from "@/components/deen/DeenHub";
import { getPublicDeenContent } from "@/lib/deen.functions";
import { getAdhkarForPeriod } from "@/lib/adhkar-catalog";
import { useI18n } from "@/lib/i18n";

export const DEEN_FAQ_KEYS = [
  ["deen.public.faq.q1", "deen.public.faq.a1"],
  ["deen.public.faq.q2", "deen.public.faq.a2"],
  ["deen.public.faq.q3", "deen.public.faq.a3"],
  ["deen.public.faq.q4", "deen.public.faq.a4"],
] as const;

const MALAYSIA_JAKIM_ZONES = [
  { code: "WLY01", area: "Kuala Lumpur & Putrajaya", method: "JAKIM Official (e-Solat)", notes: "Klang Valley evening futsal, football & padel hub" },
  { code: "SGR01", area: "Selangor (Gombak, Petaling, Sepang, Hulu Langat, Shah Alam)", method: "JAKIM Official (e-Solat)", notes: "Subang, PJ & Shah Alam sports arenas" },
  { code: "JHR02", area: "Johor Bahru, Kota Tinggi & Mersing", method: "JAKIM Official (e-Solat)", notes: "Southern Malaysia community leagues" },
  { code: "PNG01", area: "Pulau Pinang (All Areas)", method: "JAKIM Official (e-Solat)", notes: "Northern badminton, pickleball & futsal venues" },
  { code: "SBH07", area: "Kota Kinabalu, Penampang & Tuaran", method: "JAKIM Official (e-Solat)", notes: "Sabah East Malaysia solar offset" },
  { code: "SWK08", area: "Kuching, Bau, Lundu & Samarahan", method: "JAKIM Official (e-Solat)", notes: "Sarawak East Malaysia solar offset" },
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

export interface PublicDeenViewProps {
  initialData?: { duas?: PublicDua[]; cards?: PublicCard[] } | null;
}

export function PublicDeenView({ initialData }: PublicDeenViewProps = {}) {
  const { t } = useI18n();
  const fn = useServerFn(getPublicDeenContent);
  const { data, isLoading } = useQuery({
    queryKey: ["deen-public"],
    queryFn: () => fn(),
    initialData: initialData ?? undefined,
    staleTime: 10 * 60_000,
    retry: 1,
    throwOnError: false,
  });
  const duas = ((data?.duas ?? initialData?.duas ?? []) as PublicDua[]).slice(0, 12);
  const cards = ((data?.cards ?? initialData?.cards ?? []) as PublicCard[]).slice(0, 3);
  const morningAdhkar = getAdhkarForPeriod("morning");
  const eveningAdhkar = getAdhkarForPeriod("evening");

  return (
    <div className="pb-16" data-testid="deen-public">
      <section className="px-5 pt-6">
        <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold-ink">
          {t("deen.public.eyebrow")}
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold text-foreground">{t("deen.public.h1")}</h1>
        <p className="mt-3 max-w-prose text-sm leading-relaxed text-muted-foreground">{t("deen.public.intro")}</p>
        <div className="mt-5">
          <DeenHubNav />
        </div>
        <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
          <Lock className="h-3.5 w-3.5" aria-hidden /> {t("deen.public.privacy")}
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          {t("deen.hub.noAccount")}{" "}
          <Link
            to="/login"
            search={{ redirect: "/deen" }}
            className="font-semibold text-foreground underline underline-offset-4 hover:text-gold-ink"
          >
            {t("deen.hub.signIn")}
          </Link>
        </p>
        <p className="mt-4 flex flex-wrap items-center gap-3">
          <a
            href="#deen-public-adhkar"
            className="tap-44 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground hover:border-emerald-400/50"
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-ink" aria-hidden /> Morning &amp; Evening Adhkar
          </a>
          <Link
            to="/blog/match-day-prayer-scheduling"
            className="tap-44 inline-flex min-h-11 items-center text-xs font-semibold text-foreground underline underline-offset-4 hover:text-gold-ink"
          >
            {t("deen.public.guideLink")}
          </Link>
        </p>
      </section>

      <DeenHubSections mode="public" />

      {/* Public Morning & Evening Adhkar Reference Table (SSR-indexed for Google Search) */}
      <section id="deen-public-adhkar" className="mt-8 px-5" aria-labelledby="deen-public-adhkar-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="deen-public-adhkar-heading" className="flex items-center gap-2 font-display text-lg font-bold text-foreground">
            <Sun className="h-4 w-4 text-emerald-ink" aria-hidden /> Morning &amp; Evening Adhkar (Adhkar al-Sabah wal-Masa&apos;)
          </h2>
          <span className="text-xs text-muted-foreground">{morningAdhkar.length} Morning · {eveningAdhkar.length} Evening</span>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          Authentic daily remembrances from the Qur&apos;an and Hisn al-Muslim for Muslim athletes before training and after evening matches.
        </p>
        <div className="mt-3 overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Remembrance</th>
                <th scope="col" className="px-4 py-3 font-semibold">Arabic &amp; Translation</th>
                <th scope="col" className="px-4 py-3 font-semibold">Count</th>
                <th scope="col" className="px-4 py-3 font-semibold">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {morningAdhkar.map((item) => (
                <tr key={item.id} className="align-top">
                  <td className="px-4 py-3 font-semibold text-foreground">{item.title}</td>
                  <td className="px-4 py-3 space-y-1">
                    <p dir="rtl" lang="ar" className="font-arabic text-base leading-loose text-foreground">
                      {item.arabic}
                    </p>
                    <p className="italic text-muted-foreground">{item.transliteration}</p>
                    <p className="text-foreground/85">{item.translation}</p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums text-emerald-ink">
                    {item.targetCount}×
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{item.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Public Malaysia JAKIM Prayer Zones Reference Table */}
      <section className="mt-8 px-5" aria-labelledby="deen-public-jakim">
        <h2 id="deen-public-jakim" className="flex items-center gap-2 font-display text-lg font-bold text-foreground">
          <Clock className="h-4 w-4 text-emerald-ink" aria-hidden /> Malaysia JAKIM Prayer Zones &amp; Match-Day Timing
        </h2>
        <p className="mt-1.5 text-xs text-muted-foreground">
          ILWIR schedules sports sessions around official JAKIM e-Solat zones so players never miss Maghrib or Isha on match night.
        </p>
        <div className="mt-3 overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full min-w-[540px] border-collapse text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">JAKIM Zone</th>
                <th scope="col" className="px-4 py-3 font-semibold">Coverage Area</th>
                <th scope="col" className="px-4 py-3 font-semibold">Authority</th>
                <th scope="col" className="px-4 py-3 font-semibold">Match-Day Context</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {MALAYSIA_JAKIM_ZONES.map((z) => (
                <tr key={z.code}>
                  <td className="whitespace-nowrap px-4 py-3 font-mono font-bold text-emerald-ink">{z.code}</td>
                  <td className="px-4 py-3 font-medium text-foreground">{z.area}</td>
                  <td className="px-4 py-3 text-muted-foreground">{z.method}</td>
                  <td className="px-4 py-3 text-muted-foreground">{z.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {cards.length > 0 && (
        <section className="mt-8 px-5" aria-labelledby="deen-public-quran">
          <h2 id="deen-public-quran" className="font-display text-lg font-bold text-foreground">
            {t("deen.public.quranHeading")}
          </h2>
          <ul className="mt-3 space-y-3">
            {cards.map((c) => (
              <li key={c.id} className="rounded-2xl border border-border bg-card p-4">
                {c.arabic && (
                  <p dir="rtl" lang="ar" className="font-arabic text-lg leading-loose text-foreground">
                    {c.arabic}
                  </p>
                )}
                {c.translation && <p className="mt-2 text-sm text-muted-foreground">{c.translation}</p>}
                {c.ayah_ref && <p className="mt-2 text-[11px] uppercase tracking-[0.2em] text-gold-ink">{c.ayah_ref}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8 px-5" aria-labelledby="deen-public-duas">
        <h2 id="deen-public-duas" className="flex items-center gap-2 font-display text-lg font-bold text-foreground">
          <BookOpen className="h-4 w-4 text-gold-ink" aria-hidden /> {t("deen.dua.sportsDuas")}
        </h2>
        {isLoading && duas.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground" role="status">{t("common.loading")}</p>
        ) : duas.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{t("deen.public.duasEmpty")}</p>
        ) : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {duas.map((d) => (
              <li key={d.id} className="rounded-2xl border border-border bg-card p-4">
                {d.title && <p className="text-sm font-semibold text-foreground">{d.title}</p>}
                {d.arabic && (
                  <p dir="rtl" lang="ar" className="mt-2 font-arabic text-base leading-loose text-foreground">
                    {d.arabic}
                  </p>
                )}
                {d.transliteration && <p className="mt-1 text-xs italic text-muted-foreground">{d.transliteration}</p>}
                {d.meaning && <p className="mt-1 text-xs text-muted-foreground">{d.meaning}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10 px-5" aria-labelledby="deen-public-faq">
        <h2 id="deen-public-faq" className="font-display text-lg font-bold text-foreground">
          {t("deen.public.faqHeading")}
        </h2>
        <dl className="mt-3 divide-y divide-border rounded-2xl border border-border bg-card">
          {DEEN_FAQ_KEYS.map(([q, a]) => (
            <div key={q} className="p-4">
              <dt className="text-sm font-semibold text-foreground">{t(q)}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">{t(a)}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
