import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Medal, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import {
  CompetitiveHero,
  PremiumSkeleton,
  FivePillarsFooter,
} from "@/components/competitive/PremiumSurfaceKit";
import { useI18n } from "@/lib/i18n";
import { useOrganizerCapability } from "@/components/compete/OrganizerCta";
import { CompeteGuide } from "@/components/compete/CompeteGuide";
import { leagueTier, leagueFormatShort, tierLabel } from "@/lib/competition-format";
import { ClubAffiliationBadge } from "@/components/clubs/ClubAffiliationBadge";

/** All / Team / Flex. "all" first so the page opens showing everything. */
const LEAGUE_TIER_TABS = ["all", "team", "flex"] as const;

export const Route = createFileRoute("/leagues/")({
  head: () => ({ meta: [{ title: "Leagues — ILWIR" }] }),
  component: LeaguesIndex,
});

function LeaguesIndex() {
  const { t } = useI18n();
  const { canOrganize } = useOrganizerCapability();
  const [tier, setTier] = useState<(typeof LEAGUE_TIER_TABS)[number]>("all");
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["leagues-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("leagues")
        .select("id, slug, name, sport, city, status, logo_url, format, club:clubs(id, name, logo_url, listing_kind)")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <div className="min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+1.25rem)]">
      <CompetitiveHero
        eyebrow={`🏆 ${t("leagues.eyebrow")}`}
        title={t("leagues.title")}
        subtitle={t("leagues.subtitle")}
      />

      {/* The page listed leagues and said nothing about where they come from:
          no create control for a club owner who is allowed one, and no
          explanation for a member who is not. Both sides now get an answer. */}
      <div className="mt-5 px-4">
        {canOrganize ? (
          <Link
            to="/leagues/new"
            search={{ clubId: undefined, clubIdInvalid: false }}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
          >
            <Plus className="size-4" /> {t("leagues.create")}
          </Link>
        ) : (
          <CompeteGuide canOrganize={false} />
        )}
      </div>

      {/* Two products have always shared this list: a Team League season with
          fixtures and a division table, and a Flex ladder of 1v1/2v2 challenges.
          The query did not even PROJECT `format`, so nothing on screen said
          which row was which -- a captain hunting for a team season had to open
          them one at a time. That is the real reason Team Leagues read as "not
          open yet": they were listed all along, just not legible. */}
      {!isLoading && !isError && (data?.length ?? 0) > 0 && (
        <div className="mt-4 flex gap-2 px-4" role="tablist" aria-label="League type">
          {LEAGUE_TIER_TABS.map((tab) => {
            const count =
              tab === "all"
                ? (data?.length ?? 0)
                : (data ?? []).filter((l) => leagueTier(l.format) === tab).length;
            const active = tier === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTier(tab)}
                className={
                  "min-h-9 flex-1 rounded-full border px-3 text-[11px] font-bold uppercase tracking-[0.16em] transition " +
                  (active
                    ? "border-emerald-core/50 bg-emerald-core/15 text-emerald-glow"
                    : "border-white/10 bg-card/40 text-mist hover:border-emerald-core/30")
                }
              >
                {tab === "all" ? "All" : tierLabel(tab)}
                <span className="ml-1.5 font-mono text-[10px] opacity-60">{count}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-5 space-y-3 px-4">
        {isLoading && (
          <>
            {Array.from({ length: 4 }).map((_, i) => (
              <PremiumSkeleton key={i} className="h-[88px]" />
            ))}
          </>
        )}
        {isError && !isLoading && (
          <ErrorState
            title={t("leagues.loadError")}
            description={t("leagues.loadErrorBody")}
            action={
              <button
                onClick={() => refetch()}
                className="inline-flex items-center rounded-full bg-gradient-to-r from-[var(--emerald-core)] to-[var(--emerald-glow)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-onyx"
              >
                {t("common.tryAgain")}
              </button>
            }
          />
        )}
        {!isLoading && !isError && data?.length === 0 && (
          <EmptyState
            icon={Medal}
            title={t("leagues.emptyTitle")}
            description={t("leagues.emptyBody")}
          />
        )}
        {/* Filtering to a tier with nothing in it left the page blank under a
            live segment control, which reads as broken rather than as empty. */}
        {!isLoading &&
          !isError &&
          (data?.length ?? 0) > 0 &&
          (data ?? []).filter((l) => tier === "all" || leagueTier(l.format) === tier).length ===
            0 && (
            <EmptyState
              icon={Medal}
              title={`No ${tierLabel(tier as "team" | "flex")} is running yet`}
              description="Nothing is live in this format right now. Switch tabs to see what else is on."
            />
          )}
        {(data ?? [])
          .filter((l) => tier === "all" || leagueTier(l.format) === tier)
          .map((l) => {
          const status = (l.status ?? "").toLowerCase();
          const pillCls =
            status === "active"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : status === "upcoming" || status === "registration"
                ? "border-gold/30 bg-gold/10 text-gold"
                : "border-white/10 bg-white/[0.04] text-mist";
          return (
            <Link
              key={l.id}
              to="/leagues/$leagueId"
              params={{ leagueId: l.id }}
              aria-label={t("leagues.openAria", { name: l.name })}
              className="block rounded-2xl border border-white/10 bg-gradient-to-br from-card to-background p-4 shadow-[0_4px_22px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.03)] transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="line-clamp-2 font-display text-base font-bold text-pearl">
                    {l.name}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-mist">
                    {l.sport}
                    {l.city ? ` · ${l.city}` : ""}
                    <span className="ml-1 text-mist">· {t("leagues.platform")}</span>
                  </div>
                  <span className="mt-1.5 inline-flex rounded-full border border-gold/25 bg-gold/10 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.18em] text-gold">
                    {leagueFormatShort(l.format)}
                  </span>
                </div>
                <ClubAffiliationBadge
                  clubId={(l as any).club?.id ?? null}
                  clubName={(l as any).club?.name ?? null}
                  logoUrl={(l as any).club?.logo_url ?? null}
                  size="xs"
                />
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] ${pillCls}`}
                >
                  {l.status}
                </span>
              </div>
            </Link>
          );
        })}
      </div>

      <FivePillarsFooter />
    </div>
  );
}
