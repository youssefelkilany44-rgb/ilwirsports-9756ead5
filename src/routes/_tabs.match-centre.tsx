import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  ExternalLink,
  MapPin,
  RefreshCw,
  Tv,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { withDeadline, SSR_SESSION_DEADLINE_MS } from "@/lib/ssr-deadline";
import { getMatchCentreData } from "@/lib/match-centre.functions";
import { getMatchViewingDirectory } from "@/lib/match-viewing.functions";
import {
  MATCH_CENTRE_COMPETITIONS,
  MATCH_CENTRE_SOURCE_NAME,
  filterMatchCentreMatches,
  matchCentreCompetition,
  matchTeamNameAr,
  type MatchCentreDatePreset,
  type MatchCentreFilters,
  type MatchCentreMatch,
  type MatchCentrePayload,
} from "@/lib/match-centre";
import {
  MATCH_VIEWING_LABELS,
  formatViewingCheckedDate,
  guessViewingCountryCode,
  viewingBroadcasterName,
  viewingCountryName,
  viewingCountryOptions,
  viewingDirectoryEntriesForCountry,
  viewingEntryCompetitionName,
  viewingLinkLabel,
  viewingLiveWatchLinks,
  viewingPlatformName,
  type MatchViewingCountry,
  type MatchViewingEntry,
} from "@/lib/match-viewing";

type Lang = "en" | "ar";

const VIEWING_STORAGE_KEY = "ilwir:match-viewing-country";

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
    followNote: "Fixtures and results follow Egyptian and African football. Your viewing country is separate: it only changes which official broadcaster links are shown.",
    viewingCountryPlaceholder: "Choose a viewing country",
    viewingCountryNone: "No verified viewing option available for this country yet.",
    viewingCountryNoSelection: "Choose a viewing country to see verified viewing options.",
    filtersLabel: "Filter fixtures and results",
    filterSearch: "Team or competition",
    filterSearchPlaceholder: "Search in English or Arabic…",
    filterCompetition: "Competition",
    filterAllCompetitions: "All competitions",
    filterDate: "Date",
    dateAll: "Any date", dateToday: "Today", dateTomorrow: "Tomorrow",
    dateNext7: "Next 7 days", dateNext30: "Next 30 days", dateLast7: "Last 7 days", dateLast30: "Last 30 days",
    clearFilters: "Clear filters",
    showingCount: "Showing {shown} of {total}",
    noFilterResults: "No matches for these filters. Try another team, competition or date.",
    whereToWatchTitle: "Where to Watch",
    whereToWatchSubtitle:
      "Official broadcaster links for the viewing country you choose.",
    whereToWatchIntro:
      "ILWIR SPORTS does not stream matches, sells no subscriptions and links no unlicensed streams. Availability, channels and schedules are set by the broadcaster — check its official service before the match.",
    viewingCountry: "Viewing country",
    viewingCountryHint:
      "Choose where you are watching from to see the official options for that country.",
    viewingDirectoryLoading: "Loading the viewing directory…",
    viewingDirectoryEmpty: "The viewing directory has no verified broadcaster links yet.",
    viewingCountryEmpty: "No verified viewing links for this country yet.",
    broadcaster: "Broadcaster",
    country: "Country",
    lastChecked: "Last checked",
    competition: "Competition",
    platform: "Platform",
    specificMatch: "Specific match",
    officialLinkNote: "Official broadcaster link",
    viewingSubscriptionNote:
      "Some matches may need the broadcaster's own registration or subscription; any payment is made with the broadcaster, not ILWIR SPORTS.",
    watchMatchNote: "Verified link for this match",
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
    followNote: "المباريات والنتائج لمتابعة الكرة المصرية والأفريقية. بلد المشاهدة منفصل عن ذلك: يغيّر فقط روابط القنوات الرسمية المعروضة.",
    viewingCountryPlaceholder: "اختر بلد المشاهدة",
    viewingCountryNone: "لا يوجد خيار مشاهدة موثّق متاح لهذا البلد بعد.",
    viewingCountryNoSelection: "اختر بلد المشاهدة لعرض خيارات المشاهدة الموثّقة.",
    filtersLabel: "تصفية المباريات والنتائج",
    filterSearch: "الفريق أو المسابقة",
    filterSearchPlaceholder: "ابحث بالإنجليزية أو العربية…",
    filterCompetition: "المسابقة",
    filterAllCompetitions: "كل المسابقات",
    filterDate: "التاريخ",
    dateAll: "أي تاريخ", dateToday: "اليوم", dateTomorrow: "غدًا",
    dateNext7: "خلال 7 أيام", dateNext30: "خلال 30 يومًا", dateLast7: "آخر 7 أيام", dateLast30: "آخر 30 يومًا",
    clearFilters: "مسح الفلاتر",
    showingCount: "عرض {shown} من {total}",
    noFilterResults: "لا توجد مباريات بهذه الفلاتر. جرّب فريقًا أو مسابقة أو تاريخًا آخر.",
    whereToWatchTitle: "أين تشاهد؟",
    whereToWatchSubtitle: "روابط القنوات الناقلة الرسمية حسب بلد المشاهدة الذي تختاره.",
    whereToWatchIntro:
      "ILWIR SPORTS لا يبث المباريات، ولا يبيع أي اشتراكات، ولا يضع روابط بث غير رسمية. توفر القنوات ومواعيدها تحددها القناة الناقلة — راجع خدمتها الرسمية قبل المباراة.",
    viewingCountry: "بلد المشاهدة",
    viewingCountryHint:
      "اختر بلد المشاهدة لعرض الخيارات الرسمية المتاحة له.",
    viewingDirectoryLoading: "جارٍ تحميل دليل المشاهدة…",
    viewingDirectoryEmpty: "لا يحتوي دليل المشاهدة على روابط قنوات موثّقة بعد.",
    viewingCountryEmpty: "لا توجد روابط مشاهدة موثّقة لهذا البلد بعد.",
    broadcaster: "القناة الناقلة",
    country: "البلد",
    lastChecked: "آخر تحقق",
    competition: "المسابقة",
    platform: "المنصة",
    specificMatch: "مباراة محددة",
    officialLinkNote: "رابط القناة الرسمية",
    viewingSubscriptionNote:
      "قد تتطلب بعض المباريات تسجيلًا أو اشتراكًا عبر القناة الناقلة نفسها؛ والدفع يتم مع القناة وليس مع ILWIR SPORTS.",
    watchMatchNote: "رابط موثّق لهذه المباراة",
  },
};

export const Route = createFileRoute("/_tabs/match-centre")({
  head: () => ({
    meta: [
      { title: "Match Centre — Fixtures & Results | ILWIR SPORTS" },
      {
        name: "description",
        content:
          "Upcoming fixtures and recent results for the Egyptian Premier League, Egypt League Cup, CAF Champions League and Africa Cup of Nations. Source: TheSportsDB, with the last-updated time shown and official Where to Watch links.",
      },
      { property: "og:title", content: "Match Centre — Fixtures & Results | ILWIR SPORTS" },
      { property: "og:url", content: "https://ilwirsports.app/match-centre" },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/match-centre" }],
  }),
  loader: async () => {
    const [payload, viewing] = await Promise.all([
      withDeadline(
        getMatchCentreData().catch(() => null),
        SSR_SESSION_DEADLINE_MS,
        null,
        "match-centre data",
      ),
      withDeadline(
        getMatchViewingDirectory().catch(() => null),
        SSR_SESSION_DEADLINE_MS,
        null,
        "match viewing directory",
      ),
    ]);
    return { payload, viewing };
  },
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

function TeamName({ name, lang }: { name: string; lang: Lang }) {
  const ar = lang === "ar" ? matchTeamNameAr(name) : null;
  if (!ar) return <>{name}</>;
  return (<><span>{ar}</span><span dir="ltr" className="ms-1 text-[11px] font-normal text-mist">({name})</span></>);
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

function ViewingAnchor({
  entry,
  lang,
  note,
}: {
  entry: MatchViewingEntry;
  lang: Lang;
  note?: string;
}) {
  const label = viewingLinkLabel(entry, lang);
  return (
    <div className="mt-3">
      <a
        href={entry.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={label}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-emerald-core/50 bg-emerald-core/15 px-4 text-[12px] font-bold text-emerald-glow transition-colors hover:bg-emerald-core/25"
      >
        <Tv className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{label}</span>
        <ExternalLink className="h-3 w-3" aria-hidden="true" />
      </a>
      {note ? <p className="mt-1.5 text-[11px] text-mist">{note}</p> : null}
    </div>
  );
}

function MatchCard({
  match,
  c,
  lang,
  viewing,
  viewingCountry,
}: {
  match: MatchCentreMatch;
  c: Record<string, string>;
  lang: Lang;
  viewing: MatchViewingEntry[];
  viewingCountry: string;
}) {
  const finished = match.status === "finished";
  const liveLinks = viewingLiveWatchLinks(viewing, match, viewingCountry);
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
          <span><TeamName name={match.homeTeam} lang={lang} /></span>
          <span className="rounded-lg bg-emerald-core/20 px-2 py-0.5 text-base tabular-nums text-pearl">
            {match.homeScore} – {match.awayScore}
          </span>
          <span><TeamName name={match.awayTeam} lang={lang} /></span>
        </p>
      ) : (
        <p className="mt-2 text-[15px] font-bold leading-snug text-pearl">
          <TeamName name={match.homeTeam} lang={lang} /> <span className="font-semibold text-mist">{c.vs}</span>{" "}
          <TeamName name={match.awayTeam} lang={lang} />
        </p>
      )}

      <div className="mt-2">
        <MatchMeta match={match} c={c} lang={lang} />
      </div>

      {liveLinks.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {liveLinks.map((entry) => (
            <ViewingAnchor
              key={entry.id}
              entry={entry}
              lang={lang}
              note={`${viewingBroadcasterName(entry, lang)} · ${viewingCountryName(entry, lang)} · ${c.lastChecked}: ${formatViewingCheckedDate(entry.last_checked_on, lang)}`}
            />
          ))}
        </div>
      ) : null}
    </li>
  );
}

function MatchList({
  title,
  emptyText,
  matches,
  c,
  lang,
  viewing,
  viewingCountry,
}: {
  title: string;
  emptyText: string;
  matches: MatchCentreMatch[];
  c: Record<string, string>;
  lang: Lang;
  viewing: MatchViewingEntry[];
  viewingCountry: string;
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
            <MatchCard
              key={match.id}
              match={match}
              c={c}
              lang={lang}
              viewing={viewing}
              viewingCountry={viewingCountry}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function WhereToWatchSection({
  entries,
  viewingLoaded,
  selectedCountry,
  onSelectCountry,
  matches,
  countryOptions,
  c,
  lang,
}: {
  entries: MatchViewingEntry[];
  viewingLoaded: boolean;
  selectedCountry: string;
  onSelectCountry: (code: string) => void;
  matches: MatchCentreMatch[];
  countryOptions: MatchViewingCountry[];
  c: Record<string, string>;
  lang: Lang;
}) {
  const countryEntries = viewingDirectoryEntriesForCountry(
    entries,
    selectedCountry,
    matches,
  );

  return (
    <section className="mt-6 px-5" aria-labelledby="where-to-watch-heading">
      <h2
        id="where-to-watch-heading"
        className="flex items-center gap-2 font-display text-lg font-bold text-pearl"
      >
        <span aria-hidden="true" className="block h-4 w-1 rounded-full bg-gold" />
        {c.whereToWatchTitle}
      </h2>
      <p className="mt-1 text-sm text-mist">{c.whereToWatchSubtitle}</p>
      <p className="mt-2 rounded-2xl border border-border/60 bg-card/40 px-4 py-3 text-[12.5px] leading-relaxed text-mist">
        {c.whereToWatchIntro}
      </p>

      <div className="mt-3">
        <label htmlFor="match-viewing-country" className="text-[11.5px] font-semibold text-mist">
          {c.viewingCountry}
        </label>
        <select
          id="match-viewing-country"
          value={selectedCountry}
          onChange={(event) => onSelectCountry(event.target.value)}
          className="mt-2 block min-h-11 w-full rounded-xl border border-border/60 bg-card/60 px-3 text-[13px] font-semibold text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-core"
        >
          <option value="">{c.viewingCountryPlaceholder}</option>
          {countryOptions.map((country) => (
            <option key={country.code} value={country.code}>{country.name[lang]}</option>
          ))}
        </select>
        <p className="mt-2 text-[11.5px] text-mist">{c.viewingCountryHint}</p>
        <p className="mt-1 text-[11.5px] text-mist">{c.followNote}</p>
      </div>

      {!viewingLoaded ? (
        <p className="mt-3 text-sm text-mist" role="status">
          {c.viewingDirectoryLoading}
        </p>
      ) : !selectedCountry ? (
        <p className="mt-3 rounded-2xl border border-border/60 bg-card/40 px-4 py-3 text-sm text-mist">
          {c.viewingCountryNoSelection}
        </p>
      ) : countryEntries.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-border/60 bg-card/40 px-4 py-3 text-sm text-mist">
          {c.viewingCountryNone}
        </p>
      ) : (
        <ul className="mt-3 grid list-none gap-3 p-0">
          {countryEntries.map((entry) => {
            const competitionName = viewingEntryCompetitionName(entry, lang);
            const platform = viewingPlatformName(entry, lang);
            const match = entry.match_id
              ? matches.find((candidate) => candidate.id === entry.match_id)
              : null;
            const isLiveEvent = entry.link_kind === "live_event";
            return (
              <li
                key={entry.id}
                className="rounded-2xl border border-border/60 bg-card/60 p-4"
              >
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-mist">
                  <span className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-2 py-0.5 font-semibold text-emerald-glow">
                    {viewingBroadcasterName(entry, lang)}
                  </span>
                  {competitionName ? (
                    <span>
                      {c.competition}: {competitionName}
                    </span>
                  ) : null}
                  {isLiveEvent ? (
                    <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 font-semibold text-gold">
                      {MATCH_VIEWING_LABELS.watchMatch[lang]}
                    </span>
                  ) : null}
                </div>
                <p className="mt-2 text-[15px] font-bold leading-snug text-pearl">
                  {viewingBroadcasterName(entry, lang)}
                  {platform ? (
                    <span className="ms-2 text-[12px] font-semibold text-mist">
                      · {platform}
                    </span>
                  ) : null}
                </p>
                <dl className="mt-2 grid grid-cols-1 gap-1 text-[12px] text-mist sm:grid-cols-2">
                  <div>
                    <dt className="inline">{c.broadcaster}: </dt>
                    <dd className="inline text-pearl">
                      {viewingBroadcasterName(entry, lang)}
                    </dd>
                  </div>
                  <div>
                    <dt className="inline">{c.country}: </dt>
                    <dd className="inline text-pearl">
                      {viewingCountryName(entry, lang)}
                    </dd>
                  </div>
                  <div>
                    <dt className="inline">{c.lastChecked}: </dt>
                    <dd className="inline text-pearl">
                      <time dateTime={entry.last_checked_on}>
                        {formatViewingCheckedDate(entry.last_checked_on, lang)}
                      </time>
                    </dd>
                  </div>
                  {platform ? (
                    <div>
                      <dt className="inline">{c.platform}: </dt>
                      <dd className="inline text-pearl">{platform}</dd>
                    </div>
                  ) : null}
                </dl>
                {isLiveEvent ? (
                  <p className="mt-2 text-[12px] text-pearl">
                    {match
                      ? `${match.homeTeam} ${c.vs} ${match.awayTeam}`
                      : c.specificMatch}
                  </p>
                ) : null}
                <ViewingAnchor
                  entry={entry}
                  lang={lang}
                  note={isLiveEvent ? c.watchMatchNote : c.officialLinkNote}
                />
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-3 text-[11.5px] leading-relaxed text-mist">
        {c.viewingSubscriptionNote}
      </p>
    </section>
  );
}

function MatchCentrePage() {
  const { locale, setLocale } = useI18n();
  const lang: Lang = locale === "ar" ? "ar" : "en";
  const c = COPY[lang];
  const loaderData = Route.useLoaderData() as
    | {
        payload: MatchCentrePayload | null;
        viewing: MatchViewingEntry[] | null;
      }
    | null
    | undefined;
  const loaderPayload = loaderData?.payload ?? null;
  const loaderViewing = Array.isArray(loaderData?.viewing) ? loaderData!.viewing : null;
  const [payload, setPayload] = useState<MatchCentrePayload | null>(loaderPayload);
  const [loading, setLoading] = useState(!loaderPayload);
  const [viewing, setViewing] = useState<MatchViewingEntry[]>(loaderViewing ?? []);
  const [viewingLoaded, setViewingLoaded] = useState(loaderViewing !== null);
  const [viewingCountry, setViewingCountry] = useState("");
  const fetchMatchCentre = useServerFn(getMatchCentreData);
  const fetchViewingDirectory = useServerFn(getMatchViewingDirectory);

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

  useEffect(() => {
    if (viewingLoaded) return;
    let cancelled = false;
    fetchViewingDirectory()
      .then((rows) => {
        if (cancelled) return;
        setViewing(Array.isArray(rows) ? rows : []);
        setViewingLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setViewing([]);
        setViewingLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [viewingLoaded, fetchViewingDirectory]);

  const countryOptions = useMemo(() => viewingCountryOptions(viewing), [viewing]);

  useEffect(() => {
    if (viewingCountry) return;
    let saved = "";
    try { saved = window.localStorage.getItem(VIEWING_STORAGE_KEY) ?? ""; } catch { saved = ""; }
    const next = saved || guessViewingCountryCode();
    if (next) setViewingCountry(next);
  }, [viewingCountry]);

  const chooseViewingCountry = useCallback((code: string) => {
    setViewingCountry(code);
    try {
      if (code) window.localStorage.setItem(VIEWING_STORAGE_KEY, code);
      else window.localStorage.removeItem(VIEWING_STORAGE_KEY);
    } catch { /* storage unavailable */ }
  }, []);

  const [query, setQuery] = useState("");
  const [competitionFilter, setCompetitionFilter] = useState("all");
  const [datePreset, setDatePreset] = useState<MatchCentreDatePreset>("all");
  const filters: MatchCentreFilters = {
    competitionId: competitionFilter === "all" ? "" : competitionFilter,
    query, datePreset,
  };
  const filtersActive = query.trim().length > 0 || competitionFilter !== "all" || datePreset !== "all";
  const [nowMs] = useState(() => Date.now());
  const upcoming = payload?.upcoming ?? [];
  const results = payload?.results ?? [];
  const filteredUpcoming = useMemo(
    () => filterMatchCentreMatches(upcoming, filters, nowMs), [upcoming, competitionFilter, query, datePreset, nowMs]);
  const filteredResults = useMemo(
    () => filterMatchCentreMatches(results, filters, nowMs), [results, competitionFilter, query, datePreset, nowMs]);
  const totalMatches = upcoming.length + results.length;
  const shownMatches = filteredUpcoming.length + filteredResults.length;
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
        <section className="mt-5 px-5" aria-label={c.filtersLabel}>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-[11.5px] font-semibold text-mist">
              {c.filterSearch}
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
                placeholder={c.filterSearchPlaceholder}
                className="min-h-11 w-full rounded-xl border border-border/60 bg-card/60 px-3 text-[13px] font-normal text-pearl placeholder:text-mist focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-core" />
            </label>
            <label className="flex flex-col gap-1 text-[11.5px] font-semibold text-mist">
              {c.filterCompetition}
              <select value={competitionFilter} onChange={(e) => setCompetitionFilter(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-border/60 bg-card/60 px-3 text-[13px] font-semibold text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-core">
                <option value="all">{c.filterAllCompetitions}</option>
                {MATCH_CENTRE_COMPETITIONS.map((comp) => (
                  <option key={comp.id} value={comp.id}>{comp.name[lang]}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11.5px] font-semibold text-mist">
              {c.filterDate}
              <select value={datePreset} onChange={(e) => setDatePreset(e.target.value as MatchCentreDatePreset)}
                className="min-h-11 w-full rounded-xl border border-border/60 bg-card/60 px-3 text-[13px] font-semibold text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-core">
                <option value="all">{c.dateAll}</option>
                <option value="today">{c.dateToday}</option>
                <option value="tomorrow">{c.dateTomorrow}</option>
                <option value="next7">{c.dateNext7}</option>
                <option value="next30">{c.dateNext30}</option>
                <option value="last7">{c.dateLast7}</option>
                <option value="last30">{c.dateLast30}</option>
              </select>
            </label>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px] text-mist">
            <span>{c.showingCount.replace("{shown}", String(shownMatches)).replace("{total}", String(totalMatches))}</span>
            {filtersActive ? (
              <button type="button"
                onClick={() => { setQuery(""); setCompetitionFilter("all"); setDatePreset("all"); }}
                className="inline-flex min-h-11 items-center rounded-full border border-border/60 px-3 text-[11.5px] font-semibold text-pearl">
                {c.clearFilters}
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {!failed ? (
        <>
          <MatchList
            title={c.upcomingTitle}
            emptyText={filtersActive ? c.noFilterResults : c.noUpcoming}
            matches={filteredUpcoming}
            c={c}
            lang={lang}
            viewing={viewing}
            viewingCountry={viewingCountry}
          />
          <MatchList
            title={c.resultsTitle}
            emptyText={filtersActive ? c.noFilterResults : c.noResults}
            matches={filteredResults}
            c={c}
            lang={lang}
            viewing={viewing}
            viewingCountry={viewingCountry}
          />
        </>
      ) : null}

      <WhereToWatchSection
        entries={viewing}
        viewingLoaded={viewingLoaded}
        selectedCountry={viewingCountry}
        onSelectCountry={chooseViewingCountry}
        matches={[...upcoming, ...results]}
        countryOptions={countryOptions}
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

      <footer className="mt-8 grid gap-2 px-5 text-[11.5px] leading-relaxed text-mist">
        <p className="m-0">{c.disclaimer}</p>
        <p className="m-0">{c.liveNote}</p>
      </footer>
    </div>
  );
}
