import { createFileRoute, Link } from "@tanstack/react-router";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Search, Users, Crown, KeyRound, ChevronRight } from "lucide-react";
import { FloatingActionButton } from "@/components/layout/FloatingActionButton";
import { listClubs, listMyClubs } from "@/lib/clubs.functions";
import { withAuthFallbackArray } from "@/lib/query-client";
import { useIsAuthLapsed } from "@/lib/auth-lapse";
import { AuthLapseEmpty } from "@/components/AuthLapseEmpty";
import { ClubCardSkeleton } from "@/components/clubs/ClubCardSkeleton";
import { useDebounce } from "@/hooks/use-debounce";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
import { TabErrorFallback } from "@/components/TabErrorFallback";
import { MembershipInlineBanner } from "@/components/membership/MembershipEntry";
import { ErrorState } from "@/components/ui/empty-state";
import { useI18n } from "@/lib/i18n";

type ClubListItem = {
  id: string;
  name: string;
  slug?: string | null;
  logo_url?: string | null;
  banner_url?: string | null;
  region?: string | null;
  city?: string | null;
  member_count?: number | null;
  role?: string | null;
  current_division?: string | null;
  reliability_pct?: number | null;
  sport?: { id?: string | null; name?: string | null } | null;
};

export const Route = createFileRoute("/_tabs/clubs")({
  head: () => ({
    meta: [
      { title: "Clubs — ILWIR" },
      {
        name: "description",
        content:
          "Join private ILWIR club chapters — brotherhood-driven sports communities with shared sessions, rankings, and members-only events.",
      },
      { property: "og:title", content: "Clubs — ILWIR" },
      {
        property: "og:description",
        content:
          "Private sports club chapters on ILWIR — brotherhood, members-only sessions, club rankings and events.",
      },
      { property: "og:url", content: "https://ilwirsports.app/clubs" },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/clubs" }],
  }),
  component: () => (
    <FeatureGate feature="clubs">
      <ReportingErrorBoundary
        source="clubs-tab"
        fallback={({ error, reset }) => (
          <TabErrorFallback error={error} reset={reset} label="Clubs" />
        )}
      >
        <ClubsPage />
      </ReportingErrorBoundary>
    </FeatureGate>
  ),
});

function ClubsPage() {
  const { t } = useI18n();
  const [search, setSearch] = useState("");
  const [sportId, setSportId] = useState<string | null>(null);
  const [city, setCity] = useState<string | null>(null);
  const debouncedSearch = useDebounce(search, 300);
  const fetchMy = useServerFn(listMyClubs);
  const fetchAll = useServerFn(listClubs);
  const lapsed = useIsAuthLapsed();

  const { data: myClubs, isLoading: loadingMine } = useQuery({
    queryKey: ["my-clubs"],
    queryFn: withAuthFallbackArray<ClubListItem>(() => fetchMy() as Promise<ClubListItem[]>),
  });
  const {
    data: all,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["clubs", debouncedSearch, sportId, city],
    queryFn: withAuthFallbackArray<ClubListItem>(
      () =>
        fetchAll({
          data: {
            ...(debouncedSearch ? { search: debouncedSearch } : {}),
            ...(sportId ? { sport_id: sportId } : {}),
            ...(city ? { city } : {}),
          },
        }) as Promise<ClubListItem[]>,
    ),
  });

  const sports = Array.from(
    new Map(
      (all ?? []).flatMap((c) => {
        const id = c.sport?.id;
        const name = c.sport?.name;
        return id && name ? [[id, { id, name }] as const] : [];
      }),
    ).values(),
  ).slice(0, 8);
  const cities = Array.from(
    new Set(
      (all ?? []).map((c) => c.city).filter((r): r is string => !!r && typeof r === "string"),
    ),
  ).slice(0, 8);

  return (
    <div className="pb-[calc(var(--bottom-nav-h)+var(--fab-clearance))]">
      <section className="px-5 pt-6">
        <div className="flex items-center gap-2">
          <KeyRound className="h-3 w-3 text-gold" strokeWidth={2.2} />
          <p className="text-[10px] font-bold uppercase tracking-[0.42em] text-gold">
            {t("clubs.eyebrow")}
          </p>
        </div>
        <h1 className="mt-3 font-display text-3xl font-bold text-pearl">{t("clubs.title")}</h1>
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-mist">{t("clubs.subtitle")}</p>
        <div className="mt-5 h-px w-full bg-gradient-to-r from-transparent via-gold/30 to-transparent" />
      </section>

      <section className="mt-4 px-5">
        <MembershipInlineBanner
          eyebrow={t("clubs.bannerEyebrow")}
          title={t("clubs.bannerTitle")}
          subtitle={t("clubs.bannerSubtitle")}
        />
      </section>

      {!loadingMine && (myClubs?.length ?? 0) > 0 && (
        <section className="mt-6 px-5">
          <h2 className="mb-3 text-[10px] font-bold uppercase tracking-[0.32em] text-mist">
            {t("clubs.yourChapters")}
          </h2>
          <div className="flex gap-3 overflow-x-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {myClubs!.map((c) => (
              <Link
                key={c.id}
                to="/clubs/$clubId"
                params={{ clubId: c.id }}
                className="group relative w-64 shrink-0 overflow-hidden rounded-2xl border border-gold/30 bg-gradient-to-b from-card to-card/70 shadow-gold-soft"
              >
                {/* gold corner notch */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute right-0 top-0 h-8 w-8"
                  style={{
                    background:
                      "linear-gradient(225deg, oklch(0.78 0.15 92 / 0.55) 0 1px, transparent 1px 7px, oklch(0.78 0.15 92 / 0.4) 7px 8px, transparent 8px)",
                  }}
                />
                <div
                  className="h-20 w-full bg-cover bg-center opacity-90"
                  style={
                    c.banner_url
                      ? { backgroundImage: `url(${c.banner_url})` }
                      : { background: "linear-gradient(135deg,#0e3a2c,#1c5b46)" }
                  }
                />
                <div className="-mt-8 flex items-end gap-3 px-4 pb-4">
                  <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-gold/40 bg-onyx shadow-depth-2">
                    {c.logo_url ? (
                      <img src={c.logo_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <Crown className="h-5 w-5 text-gold" />
                    )}
                  </div>
                  <div className="flex-1 pt-2">
                    <p className="text-[9px] font-bold uppercase tracking-[0.38em] text-gold">
                      {c.role}
                    </p>
                    <p className="truncate font-display text-base font-bold text-pearl">{c.name}</p>
                    <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.18em] text-mist">
                      {t("clubs.count.members", { count: c.member_count ?? 0 })}
                      {c.region ? ` · ${c.region}` : ""}
                    </p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="mt-7 px-5">
        <div className="flex items-center gap-2 rounded-full border border-gold/20 bg-card/60 px-4 py-2.5 transition-colors focus-within:border-gold/50">
          <Search className="h-4 w-4 text-mist" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("clubs.search")}
            className="flex-1 bg-transparent text-sm text-pearl placeholder:text-mist focus:outline-none"
          />
        </div>
        {(sports.length > 0 || sportId) && (
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              onClick={() => setSportId(null)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] ${
                sportId === null ? "bg-pearl text-onyx" : "border border-gold/20 bg-card text-mist"
              }`}
            >
              {t("clubs.allSports")}
            </button>
            {sports.map((s) => (
              <button
                key={s.id}
                onClick={() => setSportId(s.id === sportId ? null : s.id)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] ${
                  sportId === s.id
                    ? "bg-pearl text-onyx"
                    : "border border-gold/20 bg-card text-mist"
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
        )}
        {(cities.length > 0 || city) && (
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              onClick={() => setCity(null)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] ${
                city === null ? "bg-pearl text-onyx" : "border border-gold/20 bg-card text-mist"
              }`}
            >
              {t("clubs.allCities")}
            </button>
            {cities.map((cc) => (
              <button
                key={cc}
                onClick={() => setCity(cc === city ? null : cc)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] ${
                  city === cc ? "bg-pearl text-onyx" : "border border-gold/20 bg-card text-mist"
                }`}
              >
                {cc}
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="mt-6 px-5 pb-[var(--fab-clearance)]">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-[10px] font-bold uppercase tracking-[0.32em] text-mist">
            {t("clubs.directory")}
          </h2>
          {!isLoading && (all?.length ?? 0) > 0 && (
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-mist/70">
              {t("clubs.count.listed", { count: all!.length })}
            </p>
          )}
        </div>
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
        ) : lapsed && (all?.length ?? 0) === 0 ? (
          <AuthLapseEmpty />
        ) : (all?.length ?? 0) === 0 ? (
          <div className="rounded-2xl border border-dashed border-gold/25 bg-card/40 p-8 text-center">
            <KeyRound className="mx-auto h-5 w-5 text-gold" strokeWidth={2} />
            <p className="mt-3 font-display text-base font-semibold text-pearl">
              {t("clubs.emptyTitle")}
            </p>
            <p className="mt-1.5 text-xs text-mist">{t("clubs.emptyBody")}</p>
          </div>
        ) : (
          <ul className="divide-y divide-gold/10 overflow-hidden rounded-2xl border border-gold/15 bg-card/40">
            {all!.map((c) => (
              <li key={c.id}>
                <Link
                  to="/clubs/$clubId"
                  params={{ clubId: c.id }}
                  className="group flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-card/80"
                >
                  <div className="relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl border border-gold/25 bg-onyx">
                    {c.logo_url ? (
                      <img src={c.logo_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <Users className="h-4 w-4 text-mist" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-[15px] font-semibold text-pearl">
                      {c.name}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {c.sport?.name && (
                        <span className="rounded-full border border-gold/25 bg-gold/5 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-gold">
                          {c.sport.name}
                        </span>
                      )}
                      {c.current_division ? (
                        <span className="rounded-full border border-emerald-glow/35 bg-emerald-glow/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
                          {c.current_division}
                        </span>
                      ) : null}
                      {typeof c.reliability_pct === "number" ? (
                        <span className="rounded-full border border-mist/25 bg-card px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-mist">
                          {t("clubs.reliability", { percent: c.reliability_pct })}
                        </span>
                      ) : (
                        <span className="rounded-full border border-mist/25 bg-card px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-mist">
                          {t("clubs.newClub")}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate font-mono text-[10px] uppercase tracking-[0.2em] text-mist">
                      <span className="text-gold/80">
                        {t("clubs.count.members", { count: c.member_count ?? 0 })}
                      </span>
                      {c.city ? (
                        <>
                          <span className="mx-1.5 text-mist/40">·</span>
                          {c.city}
                        </>
                      ) : c.region ? (
                        <>
                          <span className="mx-1.5 text-mist/40">·</span>
                          {c.region}
                        </>
                      ) : null}
                    </p>
                  </div>
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-mist/50 transition-colors group-hover:text-gold"
                    strokeWidth={2}
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-5 text-center text-[10px] uppercase tracking-[0.3em] text-mist/60">
          {t("clubs.standard")}
        </p>
      </section>

      <FloatingActionButton
        to="/clubs/new"
        icon={<Plus className="h-6 w-6" strokeWidth={2.4} />}
        label={t("clubs.found")}
        ariaLabel={t("clubs.foundAria")}
      />
    </div>
  );
}
