import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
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

export const Route = createFileRoute("/leagues/")({
  head: () => ({ meta: [{ title: "Leagues — ILWIR" }] }),
  component: LeaguesIndex,
});

function LeaguesIndex() {
  const { t } = useI18n();
  const { canOrganize } = useOrganizerCapability();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["leagues-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("leagues")
        .select("id, slug, name, sport, city, status, logo_url")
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
        {data?.map((l) => {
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
                  <div className="truncate font-display text-base font-bold text-pearl">
                    {l.name}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-mist">
                    {l.sport}
                    {l.city ? ` · ${l.city}` : ""}
                    <span className="ml-1 text-mist/60">· {t("leagues.platform")}</span>
                  </div>
                </div>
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
