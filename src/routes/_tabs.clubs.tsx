import { createFileRoute, Link } from "@tanstack/react-router";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Search, Users, Crown } from "lucide-react";
import { FloatingActionButton } from "@/components/layout/FloatingActionButton";
import { listClubs, listMyClubs } from "@/lib/clubs.functions";
import { withAuthFallbackArray } from "@/lib/query-client";
import { useIsAuthLapsed } from "@/lib/auth-lapse";
import { AuthLapseEmpty } from "@/components/AuthLapseEmpty";
import { ClubCardSkeleton } from "@/components/clubs/ClubCardSkeleton";
import { useDebounce } from "@/hooks/use-debounce";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
import { TabErrorFallback } from "@/components/TabErrorFallback";

export const Route = createFileRoute("/_tabs/clubs")({
  head: () => ({ meta: [{ title: "Clubs — ILWIR" }] }),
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
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);
  const fetchMy = useServerFn(listMyClubs);
  const fetchAll = useServerFn(listClubs);
  const lapsed = useIsAuthLapsed();

  const { data: myClubs, isLoading: loadingMine } = useQuery({
    queryKey: ["my-clubs"],
    queryFn: withAuthFallbackArray<any>(() => fetchMy() as any),
  });
  const { data: all, isLoading } = useQuery({
    queryKey: ["clubs", debouncedSearch],
    queryFn: withAuthFallbackArray<any>(() => fetchAll({ data: debouncedSearch ? { search: debouncedSearch } : {} }) as any),
  });

  return (
    <div className="pb-[calc(var(--bottom-nav-h)+var(--fab-clearance))]">
      <section className="px-5 pt-5">
        <h1 className="font-display text-3xl font-bold text-pearl">Clubs</h1>
        <p className="mt-1 text-sm text-mist">
          Build your brotherhood. Lead from the front.
        </p>
      </section>

      {!loadingMine && (myClubs?.length ?? 0) > 0 && (
        <section className="mt-5 px-5">
          <h2 className="mb-3 text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
            My clubs
          </h2>
          <div className="flex gap-3 overflow-x-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {myClubs!.map((c: any) => (
              <Link
                key={c.id}
                to="/clubs/$clubId"
                params={{ clubId: c.id }}
                className="relative w-64 shrink-0 overflow-hidden rounded-3xl border border-gold/25 bg-card shadow-gold-soft"
              >
                <div
                  className="h-24 w-full bg-cover bg-center"
                  style={
                    c.banner_url
                      ? { backgroundImage: `url(${c.banner_url})` }
                      : { background: "linear-gradient(135deg,#0e3a2c,#1c5b46)" }
                  }
                />
                <div className="-mt-8 flex items-end gap-3 px-4 pb-4">
                  <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-2xl border-2 border-onyx bg-graphite">
                    {c.logo_url ? (
                      <img src={c.logo_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <Crown className="h-5 w-5 text-gold" />
                    )}
                  </div>
                  <div className="flex-1 pt-2">
                    <p className="text-[9px] font-bold uppercase tracking-[0.3em] text-gold">
                      {c.role}
                    </p>
                    <p className="truncate font-display text-base font-bold text-pearl">
                      {c.name}
                    </p>
                    <p className="text-[10px] text-mist">
                      {c.member_count} members{c.region ? ` · ${c.region}` : ""}
                    </p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="mt-6 px-5">
        <div className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5">
          <Search className="h-4 w-4 text-mist" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search clubs"
            className="flex-1 bg-transparent text-sm text-pearl placeholder:text-mist focus:outline-none"
          />
        </div>
      </section>

      <section className="mt-5 px-5 pb-[var(--fab-clearance)]">
        <h2 className="mb-3 text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
          Discover
        </h2>
        {isLoading ? (
          <div
            role="status"
            aria-label="Loading clubs"
            className="grid grid-cols-2 gap-3"
            data-clubs-skeleton
          >
            {Array.from({ length: 6 }).map((_, i) => (
              <ClubCardSkeleton key={i} delay={i * 0.1} />
            ))}
          </div>
        ) : lapsed && (all?.length ?? 0) === 0 ? (
          <AuthLapseEmpty />
        ) : (all?.length ?? 0) === 0 ? (
          <p className="rounded-2xl border border-dashed border-border bg-card/50 p-6 text-center text-sm text-mist">
            No clubs yet. Be the first to start one.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {all!.map((c: any) => (
              <Link
                key={c.id}
                to="/clubs/$clubId"
                params={{ clubId: c.id }}
                className="group overflow-hidden rounded-2xl border border-border bg-card transition hover:border-emerald-core/60"
              >
                <div
                  className="h-20 w-full bg-cover bg-center"
                  style={
                    c.banner_url
                      ? { backgroundImage: `url(${c.banner_url})` }
                      : { background: "linear-gradient(135deg,#0e3a2c,#1c5b46)" }
                  }
                />
                <div className="-mt-7 flex items-end gap-2 px-3">
                  <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl border-2 border-card bg-graphite">
                    {c.logo_url ? (
                      <img src={c.logo_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <Users className="h-4 w-4 text-mist" />
                    )}
                  </div>
                </div>
                <div className="px-3 pb-3 pt-2">
                  <p className="truncate font-display text-sm font-bold text-pearl">
                    {c.name}
                  </p>
                  <p className="mt-0.5 text-[10px] uppercase tracking-[0.18em] text-mist">
                    {c.member_count} members
                    {c.region ? ` · ${c.region}` : ""}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <FloatingActionButton
        to="/clubs/new"
        icon={<Plus className="h-6 w-6" strokeWidth={2.4} />}
        label="Club"
        ariaLabel="Create club"
      />
    </div>
  );
}
