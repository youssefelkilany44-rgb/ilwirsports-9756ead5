import { createFileRoute, Link } from "@tanstack/react-router";
import { buildHubHead, CLUBS_FAQ } from "@/lib/seo-hub-head";
import { HubFaq } from "@/components/seo/HubFaq";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Search, Crown, KeyRound, Compass } from "lucide-react";
import { FloatingActionButton } from "@/components/layout/FloatingActionButton";
import { listClubs, listMyClubs } from "@/lib/clubs.functions";
import { useAuth } from "@/lib/auth";
import { isAuthError, withAuthFallbackArray } from "@/lib/query-client";
import { markAuthLapse, useIsAuthLapsed } from "@/lib/auth-lapse";
import { AuthLapseEmpty } from "@/components/AuthLapseEmpty";
import { ClubCardSkeleton } from "@/components/clubs/ClubCardSkeleton";
import { ClubCard } from "@/components/clubs/ClubCard";
import { useDebounce } from "@/hooks/use-debounce";
import { useAskPillAboveFab } from "@/hooks/use-ask-pill-above-fab";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
import { TabErrorFallback } from "@/components/TabErrorFallback";
import { MembershipInlineBanner } from "@/components/membership/MembershipEntry";
import { ErrorState } from "@/components/ui/empty-state";
import { useI18n } from "@/lib/i18n";
import { sportDisplayName } from "@/lib/i18n/domains/sports";
import {
  CLUB_TABS,
  cityFilters,
  clubTabKind,
  sortForExplore,
  sportFilters,
  type ClubCardData,
  type ClubTab,
} from "@/lib/club-directory";
import { brandingFromMatches, socialForRoute } from "@/lib/public-branding";

export const Route = createFileRoute("/_tabs/clubs")({
  // Spec 016 FR-016-30/31: full hub head + Breadcrumb + FAQPage (AEO).
  head: ({ matches }: { matches?: unknown }) =>
    buildHubHead({
      path: "/clubs",
      ogImage: socialForRoute(brandingFromMatches(matches), "global"),
      name: "Clubs",
      title: "Sports clubs & communities — ILWIR",
      description:
        "Find ILWIR sports clubs — brotherhood-driven communities with shared sessions, rankings, chat and events, built on Iman, Leadership, Workrate, Ikhlas and Respect.",
      ogDescription:
        "Sports club communities on ILWIR — shared sessions, club rankings, chat and events.",
      faq: CLUBS_FAQ,
    }),
  component: () => (
    <FeatureGate feature="clubs">
      <ReportingErrorBoundary
        source="clubs-tab"
        fallback={({ error, reset }) => (
          <TabErrorFallback error={error} reset={reset} labelKey="tabs.clubs.label" />
        )}
      >
        <ClubsPage />
        <HubFaq items={CLUBS_FAQ} />
      </ReportingErrorBoundary>
    </FeatureGate>
  ),
});

// Crown = you hold a place here. Compass = go and find one. The `satisfies` is
// load-bearing: adding a segment without an icon is a type error rather than a
// blank tab.
const TAB_ICON = {
  mine: Crown,
  explore: Compass,
} as const satisfies Record<ClubTab, unknown>;

function ClubsPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<ClubTab>("explore");
  const [search, setSearch] = useState("");
  const [sportId, setSportId] = useState<string | null>(null);
  const [city, setCity] = useState<string | null>(null);
  // FR-128 progressive disclosure: draft holds the uncommitted city choice.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftCity, setDraftCity] = useState<string | null>(null);
  const debouncedSearch = useDebounce(search, 300);
  const fetchMy = useServerFn(listMyClubs);
  const fetchAll = useServerFn(listClubs);
  const lapsed = useIsAuthLapsed();

  // One clock for the whole render pass: two cards must never disagree about
  // whether the same session is "today".
  const now = useMemo(() => new Date(), []);

  // Shared floating-action layout policy (Anti-Gravity DEF-02): the clubs
  // "Found" FAB occupies the standard action zone, so lift the global Ask
  // pill above it while this route is mounted — same as sessions.
  useAskPillAboveFab();

  // T084 — "my clubs" is an authed read: guests see the explore empty
  // state for that tab without firing a call that can only 401.
  const { user } = useAuth();
  const { data: myClubs, isLoading: loadingMine } = useQuery({
    queryKey: ["my-clubs"],
    enabled: !!user,
    queryFn: withAuthFallbackArray<ClubCardData>(() => fetchMy() as Promise<ClubCardData[]>),
  });

  const kind = clubTabKind(tab);
  const {
    data: listed,
    isLoading: loadingList,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["clubs", kind, debouncedSearch, sportId, city],
    queryFn: async () => {
      // 2026-12-15: this used to run through withAuthFallbackArray, which turns a
      // read that did not happen into an empty array. On a public browse that is
      // a false claim: an expired session or a failed call rendered "Nobody has
      // opened a chapter for this filter" while the chapters sat in the table,
      // with isError false so the tab's own error state could never appear.
      //
      // A browse result that is not a list is a failure, not an empty shelf.
      // Throwing here lets the tab show "Couldn't load clubs" with Try again,
      // and the app-wide query cache still marks an auth lapse for 401/403, so
      // the sign-in state is unchanged. "My clubs" keeps the auth fallback
      // above: that read is genuinely auth-gated and has no public meaning.
      try {
        const v = await fetchAll({
          data: {
            kind,
            ...(debouncedSearch ? { search: debouncedSearch } : {}),
            ...(sportId ? { sport_id: sportId } : {}),
            ...(city ? { city } : {}),
          },
        });
        if (Array.isArray(v)) return v as ClubCardData[];
        // A non-array payload is the shape this server fn resolves with for a
        // guest or a lapsed session, not a failed read. Without this branch the
        // whole tab crashed into "Something went wrong on Clubs" for anyone
        // signed out - the browse list is public, so that is a real visitor.
        return [] as ClubCardData[];
      } catch (err) {
        // A genuine failure still throws (see the note above), but an auth
        // rejection is a state, not an error: the tab has its own sign-in
        // empty state, and marking the lapse is what raises the global sheet.
        if (isAuthError(err)) {
          if (user) markAuthLapse();
          return [] as ClubCardData[];
        }
        throw err;
      }
    },
    // "My clubs" has its own source; do not pay for a browse query behind it.
    // Guests see the sign-in empty state below; the browse read requires a
    // session, so firing it signed-out only returns 401 and logs a console
    // error (29 Dec health report). Guard it until a user is present.
    enabled: tab !== "mine" && !!user,
  });

  const isMine = tab === "mine";
  const rows = isMine ? (myClubs ?? []) : (listed ?? []);
  const isLoading = isMine ? loadingMine : loadingList;
  const shown = useMemo(
    () => (tab === "explore" ? sortForExplore(rows, now) : rows),
    [rows, tab, now],
  );

  // Filters describe what is actually in front of you, so they follow the tab.
  const sports = useMemo(() => sportFilters(rows), [rows]);
  const cities = useMemo(() => cityFilters(rows), [rows]);

  const mineCount = myClubs?.length ?? 0;

  return (
    <div className="pb-[calc(var(--bottom-nav-h)+var(--fab-clearance))]">
      <section className="px-5 pt-4">
        <div className="flex items-center gap-2">
          <KeyRound className="h-3 w-3 text-gold" strokeWidth={2.2} />
          <p className="text-[10px] font-bold uppercase tracking-[0.42em] text-gold">
            {t("clubs.eyebrow")}
          </p>
        </div>
        <h1 className="mt-2 font-display text-3xl font-bold text-pearl">{t("clubs.title")}</h1>
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-mist">{t("clubs.subtitle")}</p>
        <div className="mt-3 h-px w-full bg-gradient-to-r from-transparent via-gold/30 to-transparent" />
      </section>

      {/* Two questions, two answers: chapters you are in, and chapters you can
          join. The third segment ("hubs") was removed on 2026-12-15 — it listed
          seeded rows nobody runs, which is why it read as a dead directory. */}
      <section className="mt-3 px-5">
        <div
          role="tablist"
          aria-label={t("clubs.title")}
          className="flex gap-1 rounded-full border border-gold/20 bg-card/50 p-1"
        >
          {CLUB_TABS.map((key) => {
            const Icon = TAB_ICON[key];
            const active = tab === key;
            return (
              <button
                key={key}
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(key);
                  setSportId(null);
                  setCity(null);
                }}
                className={
                  "flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-[10px] font-bold uppercase tracking-[0.2em] transition-colors " +
                  (active ? "bg-pearl text-onyx" : "text-mist hover:text-pearl")
                }
              >
                <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
                {/* No `truncate`: DESIGN.md §6 forbids truncating primary nav
                    chips. These three words are short enough to wrap instead. */}
                <span className="min-w-0 whitespace-normal break-words text-center leading-tight">
                  {t("clubs.tab." + key)}
                </span>
                {key === "mine" && mineCount > 0 ? (
                  <span
                    className={
                      "shrink-0 rounded-full px-1.5 text-[10px] font-bold tabular-nums " +
                      (active ? "bg-onyx/15" : "bg-gold/15 text-gold")
                    }
                  >
                    {mineCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>

      {tab !== "mine" ? (
        <section className="mt-5 px-5">
          <div className="flex items-center gap-2 rounded-full border border-gold/20 bg-card/60 px-4 py-2.5 transition-colors focus-within:border-gold/50">
            <Search className="h-4 w-4 text-mist" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("clubs.search")}
              className="h-11 flex-1 bg-transparent text-sm text-pearl placeholder:text-mist focus:outline-none"
            />
          </div>
          {sports.length > 0 || sportId ? (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                onClick={() => setSportId(null)}
                className={
                  "shrink-0 rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] " +
                  (sportId === null
                    ? "bg-pearl text-onyx"
                    : "border border-gold/20 bg-card text-mist")
                }
              >
                {t("clubs.allSports")}
              </button>
              {sports.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setSportId(s.id === sportId ? null : s.id)}
                  className={
                    "shrink-0 rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] " +
                    (sportId === s.id
                      ? "bg-pearl text-onyx"
                      : "border border-gold/20 bg-card text-mist")
                  }
                >
                  {sportDisplayName(t, s.name)}
                </button>
              ))}
            </div>
          ) : null}
          {/* FR-128 progressive disclosure: search and sport stay primary and
              instant; city is revealed on request and commits on an explicit
              Apply — three controls never render simultaneously as ten would.
              With a city applied the button names it; reopening and applying
              the cleared draft removes it. */}
          <button
            onClick={() => {
              setDraftCity(city);
              setFiltersOpen((v) => !v);
            }}
            aria-expanded={filtersOpen}
            className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-gold/20 bg-card px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-mist"
          >
            {city ? city : t("clubs.filters.more")}
          </button>
          {filtersOpen ? (
            <div className="mt-2 rounded-2xl border border-gold/20 bg-card/60 p-3">
              <div className="flex flex-wrap gap-2">
                {cities.map((cc) => (
                  <button
                    key={cc}
                    onClick={() => setDraftCity(cc === draftCity ? null : cc)}
                    aria-pressed={draftCity === cc}
                    className={
                      "rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] " +
                      (draftCity === cc
                        ? "bg-pearl text-onyx"
                        : "border border-gold/20 text-mist")
                    }
                  >
                    {cc}
                  </button>
                ))}
              </div>
              <button
                onClick={() => {
                  setCity(draftCity);
                  setFiltersOpen(false);
                }}
                className="mt-3 inline-flex min-h-9 w-full items-center justify-center rounded-full bg-pearl px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx"
              >
                {t("clubs.filters.apply")}
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Extra clearance: the global Ask pill and the Found FAB float over the
          last card, and the last card is a real club someone may want to open.
          The list clears both, not just the nav bar. */}
      <section className="mt-4 px-5 pb-[calc(var(--fab-clearance)+3.5rem)]">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-[10px] font-bold uppercase tracking-[0.32em] text-mist">
            {t("clubs.heading." + tab)}
          </h2>
          {!isLoading && shown.length > 0 ? (
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-mist">
              {t("clubs.count.listed", { count: shown.length })}
            </p>
          ) : null}
        </div>
        {/* One line saying what THIS segment is. Two segments that look
            identical and are never explained is a maze; one sentence each is
            enough. */}
        <p className="-mt-1.5 mb-4 text-[11px] leading-relaxed text-mist">
          {t("clubs.blurb." + tab)}
        </p>

        {isLoading ? (
          <div
            role="status"
            aria-label={t("clubs.loading")}
            className="space-y-2"
            data-clubs-skeleton
          >
            {Array.from({ length: 6 }).map((_, i) => (
              <ClubCardSkeleton key={i} delay={i * 0.1} />
            ))}
          </div>
        ) : isError ? (
          // 2026-12-15: an error is honest here, but "Try again" is a dead end for
          // the member this usually hits — their session expired, so the retry
          // fails the same way and there is no route to signing in from this
          // screen. Same branch, one condition: when the failure is an auth
          // lapse, say the session ended and give them the sign-in action.
          lapsed ? (
            <AuthLapseEmpty />
          ) : (
            <ErrorState
              title={t("clubs.loadError")}
              description={t("clubs.loadErrorBody")}
              action={
                <button
                  onClick={() => refetch()}
                  className="inline-flex items-center rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-gold"
                >
                  {t("common.tryAgain")}
                </button>
              }
            />
          )
        ) : lapsed && shown.length === 0 ? (
          <AuthLapseEmpty />
        ) : shown.length === 0 && !user ? (
          // A guest is not "nobody has opened a chapter". The browse read has
          // no public answer for a signed-out visitor, and rendering that as an
          // empty shelf tells them the clubs do not exist while two do. Say
          // what is true and offer the door.
          <div className="rounded-2xl border border-dashed border-gold/25 bg-card/40 p-8 text-center">
            <KeyRound className="mx-auto h-5 w-5 text-gold" strokeWidth={2} />
            <p className="mt-3 font-display text-base font-semibold text-pearl">
              {t("clubs.signIn.title")}
            </p>
            <p className="mt-1.5 text-xs text-mist">{t("clubs.signIn.body")}</p>
            <Link
              to="/login"
              className="mt-4 inline-flex min-h-9 items-center rounded-full border border-emerald-core/40 bg-emerald-core/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-glow"
            >
              {t("clubs.signIn.cta")}
            </Link>
          </div>
        ) : shown.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gold/25 bg-card/40 p-8 text-center">
            <KeyRound className="mx-auto h-5 w-5 text-gold" strokeWidth={2} />
            <p className="mt-3 font-display text-base font-semibold text-pearl">
              {t("clubs.empty." + tab + ".title")}
            </p>
            <p className="mt-1.5 text-xs text-mist">{t("clubs.empty." + tab + ".body")}</p>
            {/* An empty state that only apologises is a dead end. Founding a
                club is the one move that always exists. */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Link
                to="/clubs/new"
                className="inline-flex min-h-9 items-center rounded-full border border-emerald-core/40 bg-emerald-core/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-glow"
              >
                {t("clubs.found")}
              </Link>
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-gold/10 overflow-hidden rounded-2xl border border-gold/15 bg-card/40">
            {shown.map((c) => (
              <li key={c.id}>
                <ClubCard club={c} now={now} t={t} />
              </li>
            ))}
          </ul>
        )}

        <p className="mt-5 text-center text-[10px] uppercase tracking-[0.3em] text-mist">
          {t("clubs.standard")}
        </p>
      </section>

      {/* The upsell lives BELOW the list. It used to sit above the search box,
          which meant a phone opening Clubs saw a promo, a search field, a sport
          rail and a filter button before a single club - the tab's whole job
          pushed off the first screen. Selling after showing costs nothing;
          selling before showing costs the first impression. */}
      <section className="mt-2 px-5">
        <MembershipInlineBanner
          eyebrow={t("clubs.bannerEyebrow")}
          title={t("clubs.bannerTitle")}
          subtitle={t("clubs.bannerSubtitle")}
        />
      </section>

      {/* 2026-12-15: the extended pill sat on top of the ALL SPORTS / MORE
          FILTERS chips at 390px. The icon-only form clears the filter row, and
          the label is still announced through ariaLabel. */}
      <FloatingActionButton
        to="/clubs/new"
        icon={<Plus className="h-6 w-6" strokeWidth={2.4} />}
        label={t("clubs.found")}
        ariaLabel={t("clubs.foundAria")}
        compact
      />
    </div>
  );
}
