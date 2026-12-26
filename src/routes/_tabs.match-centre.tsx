import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, CalendarDays, Clock, MapPin, RefreshCw } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { withDeadline, SSR_SESSION_DEADLINE_MS } from "@/lib/ssr-deadline";
import { getMatchCentreData } from "@/lib/match-centre.functions";
import {
  MATCH_CENTRE_COMPETITIONS,
  MATCH_CENTRE_SOURCE_NAME,
  matchCentreCompetition,
  type MatchCentreMatch,
  type MatchCentrePayload,
} from "@/lib/match-centre";

type Lang = "en" | "ar";

const COPY: Record<Lang, Record<string, string>> = {
  en: {
    title: "Match Centre",
    subtitle: "Fixtures and results — live scores are not shown yet",
    back: "Back to home",
    switchLabel: "Language",
    source: "Source",
    updated: "Last updated",
    notUpdated: "not updated yet",
    stale: "The last refresh failed. Showing the most recent data received.",
    partial: "Some competition feeds did not answer. Showing the data received so far.",
    unavailable: "The match data could not be loaded right now.",
    retry: "Try again",
    upcomingTitle: "Upcoming fixtures",
    resultsTitle: "Recent results",
    noUpcoming: "No upcoming fixtures listed by the source right now.",
    noResults: "No recent results listed by the source right now.",
    round: "Round",
    kickoffLocal: "your local time",
    kickoffTbd: "kick-off time not listed by the source",
    fullTime: "Full time",
    venue: "Venue",
    vs: "vs",
    missingTitle: "Competitions with no data listed in the source right now",
    disclaimer:
      "Fixtures and results come from TheSportsDB. They have not been verified against official competition sources — check the official competition channel before relying on them.",
    liveNote: "Live scores are not shown: there is no confirmed live data feed yet.",
    loading: "Loading match data…",
  },
  ar: {
    title: "مركز المباريات",
    subtitle: "المباريات والنتائج — النتائج المباشرة غير معروضة حاليًا",
    back: "العودة إلى الرئيسية",
    switchLabel: "اللغة",
    source: "المصدر",
    updated: "آخر تحديث",
    notUpdated: "لم يتم التحديث بعد",
    stale: "فشل آخر تحديث. تُعرض أحدث بيانات تم استلامها.",
    partial: "بعض مصادر المسابقات لم تستجب. تُعرض البيانات التي وصلت حتى الآن.",
    unavailable: "تعذّر تحميل بيانات المباريات الآن.",
    retry: "إعادة المحاولة",
    upcomingTitle: "المباريات القادمة",
    resultsTitle: "أحدث النتائج",
    noUpcoming: "لا توجد مباريات قادمة مدرجة لدى المصدر حاليًا.",
    noResults: "لا توجد نتائج حديثة مدرجة لدى المصدر حاليًا.",
    round: "الجولة",
    kickoffLocal: "بتوقيتك المحلي",
    kickoffTbd: "وقت ضربة البداية غير مدرج لدى المصدر",
    fullTime: "انتهت",
    venue: "الملعب",
    vs: "ضد",
    missingTitle: "مسابقات لا تتوفر لها بيانات مدرجة لدى المصدر حاليًا",
    disclaimer:
      "المباريات والنتائج من TheSportsDB، ولم تُتحقق مقابل المصادر الرسمية للمسابقات — راجع القناة الرسمية للمسابقة قبل الاعتماد عليها.",
    liveNote: "لا تُعرض النتائج المباشرة: لا يتوفر مصدر بيانات مباشر مؤكَّد بعد.",
    loading: "جارٍ تحميل بيانات المباريات…",
  },
};

export const Route = createFileRoute("/_tabs/match-centre")({
  head: () => ({
    meta: [
      { title: "Match Centre — Fixtures & Results | ILWIR SPORTS" },
      {
        name: "description",
        content:
          "Upcoming fixtures and recent results for the Egyptian Premier League, Egypt League Cup, CAF Champions League and Africa Cup of Nations. Source: TheSportsDB, with the last-updated time shown.",
      },
      { property: "og:title", content: "Match Centre — Fixtures & Results | ILWIR SPORTS" },
      { property: "og:url", content: "https://ilwirsports.app/match-centre" },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/match-centre" }],
  }),
  loader: async () =>
    withDeadline(
      getMatchCentreData().catch(() => null),
      SSR_SESSION_DEADLINE_MS,
      null,
      "match-centre data",
    ),
  component: MatchCentrePage,
});

function formatKickoff(iso: string, lang: Lang, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone,
    }).format(date);
  } catch {
    return iso;
  }
}

function formatKickoffDate(isoDate: string, lang: Lang): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  try {
    return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }).format(date);
  } catch {
    return isoDate;
  }
}

/** Renders UTC on the server/first client pass, then the visitor's local zone. */
function LocalTime({ iso, lang }: { iso: string; lang: Lang }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <time dateTime={iso}>
      {formatKickoff(iso, lang, mounted ? undefined : "UTC")}
    </time>
  );
}

function competitionLabel(match: MatchCentreMatch, lang: Lang): string {
  return matchCentreCompetition(match.competitionId)?.name[lang] ?? match.competitionId;
}

function MatchMeta({
  match,
  c,
  lang,
}: {
  match: MatchCentreMatch;
  c: Record<string, string>;
  lang: Lang;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-mist">
      <span className="inline-flex items-center gap-1">
        <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
        {match.kickoffUtc ? (
          <>
            <LocalTime iso={match.kickoffUtc} lang={lang} />
            <span>· {c.kickoffLocal}</span>
          </>
        ) : (
          <>
            {match.kickoffDate ? (
              <time dateTime={match.kickoffDate}>{formatKickoffDate(match.kickoffDate, lang)}</time>
            ) : null}
            <span>· {c.kickoffTbd}</span>
          </>
        )}
      </span>
      {match.venue ? (
        <span className="inline-flex items-center gap-1">
          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{match.venue}</span>
        </span>
      ) : null}
    </div>
  );
}

function MatchCard({
  match,
  c,
  lang,
}: {
  match: MatchCentreMatch;
  c: Record<string, string>;
  lang: Lang;
}) {
  const finished = match.status === "finished";
  return (
    <li className="rounded-2xl border border-border/60 bg-card/60 p-4">
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-mist">
        <span className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-2 py-0.5 font-semibold text-emerald-glow">
          {competitionLabel(match, lang)}
        </span>
        {match.round ? (
          <span>
            {c.round} {match.round}
          </span>
        ) : null}
        {finished ? (
          <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 font-semibold text-gold">
            {c.fullTime}
          </span>
        ) : null}
      </div>

      {finished ? (
        <p className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[15px] font-bold leading-snug text-pearl">
          <span>{match.homeTeam}</span>
          <span className="rounded-lg bg-emerald-core/20 px-2 py-0.5 text-base tabular-nums text-pearl">
            {match.homeScore} – {match.awayScore}
          </span>
          <span>{match.awayTeam}</span>
        </p>
      ) : (
        <p className="mt-2 text-[15px] font-bold leading-snug text-pearl">
          {match.homeTeam} <span className="font-semibold text-mist">{c.vs}</span> {match.awayTeam}
        </p>
      )}

      <div className="mt-2">
        <MatchMeta match={match} c={c} lang={lang} />
      </div>
    </li>
  );
}

function MatchList({
  title,
  emptyText,
  matches,
  c,
  lang,
}: {
  title: string;
  emptyText: string;
  matches: MatchCentreMatch[];
  c: Record<string, string>;
  lang: Lang;
}) {
  return (
    <section className="mt-6 px-5">
      <h2 className="flex items-center gap-2 font-display text-lg font-bold text-pearl">
        <span aria-hidden="true" className="block h-4 w-1 rounded-full bg-gold" />
        {title}
      </h2>
      {matches.length === 0 ? (
        <p className="mt-2 rounded-2xl border border-border/60 bg-card/40 px-4 py-3 text-sm text-mist">
          {emptyText}
        </p>
      ) : (
        <ul className="mt-3 grid list-none gap-3 p-0">
          {matches.map((match) => (
            <MatchCard key={match.id} match={match} c={c} lang={lang} />
          ))}
        </ul>
      )}
    </section>
  );
}

function MatchCentrePage() {
  const { locale, setLocale } = useI18n();
  const lang: Lang = locale === "ar" ? "ar" : "en";
  const c = COPY[lang];
  const loaderPayload = Route.useLoaderData() as MatchCentrePayload | null | undefined;
  const [payload, setPayload] = useState<MatchCentrePayload | null>(loaderPayload ?? null);
  const [loading, setLoading] = useState(!loaderPayload);
  const fetchMatchCentre = useServerFn(getMatchCentreData);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const next = await fetchMatchCentre();
      setPayload(next);
    } catch {
      setPayload(
        (prev) =>
          prev ?? {
            ok: false,
            source: MATCH_CENTRE_SOURCE_NAME,
            updatedAt: null,
            stale: false,
            partial: false,
            upcoming: [],
            results: [],
          },
      );
    } finally {
      setLoading(false);
    }
  }, [fetchMatchCentre]);

  useEffect(() => {
    if (loaderPayload) return;
    void load();
  }, [loaderPayload, load]);

  const upcoming = payload?.upcoming ?? [];
  const results = payload?.results ?? [];
  const covered = new Set<string>();
  for (const match of [...upcoming, ...results]) covered.add(match.competitionId);
  const missingCompetitions = MATCH_CENTRE_COMPETITIONS.filter((comp) => !covered.has(comp.id));
  const failed = !loading && payload !== null && !payload.ok;

  return (
    <div className="pb-10">
      <section className="px-5 pt-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              to="/"
              aria-label={c.back}
              className="tap-44 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border/60 bg-card/40 text-pearl transition-colors hover:text-emerald-glow"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </Link>
            <h1 className="min-w-0 break-words font-display text-2xl font-bold text-pearl">
              {c.title}
            </h1>
          </div>
          <div
            className="flex shrink-0 items-center gap-1 rounded-full border border-border/60 bg-card/40 p-1"
            role="group"
            aria-label={c.switchLabel}
          >
            <button
              type="button"
              onClick={() => setLocale("en")}
              aria-pressed={lang === "en"}
              className={
                lang === "en"
                  ? "min-h-11 min-w-11 rounded-full bg-emerald-core px-3 text-[12px] font-bold text-onyx"
                  : "min-h-11 min-w-11 rounded-full px-3 text-[12px] font-semibold text-mist hover:text-pearl"
              }
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLocale("ar")}
              aria-pressed={lang === "ar"}
              className={
                lang === "ar"
                  ? "min-h-11 min-w-11 rounded-full bg-emerald-core px-3 text-[12px] font-bold text-onyx"
                  : "min-h-11 min-w-11 rounded-full px-3 text-[12px] font-semibold text-mist hover:text-pearl"
              }
            >
              العربية
            </button>
          </div>
        </div>

        <p className="mt-1.5 text-sm text-mist">{c.subtitle}</p>

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-mist">
          <span>
            {c.source}:{" "}
            <strong className="font-semibold text-pearl">
              {payload?.source ?? MATCH_CENTRE_SOURCE_NAME}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {c.updated}:{" "}
            {payload?.updatedAt ? (
              <LocalTime iso={payload.updatedAt} lang={lang} />
            ) : (
              <span>{c.notUpdated}</span>
            )}
          </span>
        </div>

        {payload?.stale ? (
          <p className="mt-3 rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3 text-[12.5px] text-pearl">
            {c.stale}
          </p>
        ) : null}

        {payload?.partial && !payload?.stale ? (
          <p className="mt-3 rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3 text-[12.5px] text-pearl">
            {c.partial}
          </p>
        ) : null}

        {failed ? (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl border border-border/60 bg-card/40 px-4 py-3 text-sm text-mist">
            <span>{c.unavailable}</span>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-emerald-core/40 px-4 text-[12px] font-bold text-emerald-glow"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {c.retry}
            </button>
          </div>
        ) : null}

        {loading ? (
          <p className="mt-4 text-sm text-mist" role="status">
            {c.loading}
          </p>
        ) : null}
      </section>

      {!failed ? (
        <>
          <MatchList
            title={c.upcomingTitle}
            emptyText={c.noUpcoming}
            matches={upcoming}
            c={c}
            lang={lang}
          />
          <MatchList
            title={c.resultsTitle}
            emptyText={c.noResults}
            matches={results}
            c={c}
            lang={lang}
          />

          {missingCompetitions.length > 0 && !loading ? (
            <section className="mt-6 px-5">
              <p className="text-[11.5px] text-mist">{c.missingTitle}</p>
              <ul className="mt-2 flex list-none flex-wrap gap-2 p-0">
                {missingCompetitions.map((comp) => (
                  <li
                    key={comp.id}
                    className="rounded-full border border-border/60 bg-card/40 px-3 py-1 text-[12px] text-pearl"
                  >
                    {comp.name[lang]}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}

      <footer className="mt-8 grid gap-2 px-5 text-[11.5px] leading-relaxed text-mist">
        <p className="m-0">{c.disclaimer}</p>
        <p className="m-0">{c.liveNote}</p>
      </footer>
    </div>
  );
}
