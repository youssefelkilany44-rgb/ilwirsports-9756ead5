import { createFileRoute, Link } from "@tanstack/react-router";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { useQuery } from "@tanstack/react-query";
import { Trophy, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { OrganizerCta, useOrganizerCapability } from "@/components/compete/OrganizerCta";
import { tournamentFormatLabel } from "@/lib/competition-format";
import { CompeteGuide } from "@/components/compete/CompeteGuide";
import { Shimmer } from "@/components/ui/Shimmer";
import { ClubAffiliationBadge } from "@/components/clubs/ClubAffiliationBadge";

export const Route = createFileRoute("/tournaments/")({
  loader: async () => {
    // The crawler must be shown the same thing a person is. The paused state
    // is the `tournaments` feature flag, so the server reads the same row the
    // client reads and emits the robots tag from it: one flag, one behaviour,
    // nothing to keep in sync by hand. A failed read keeps the flag default
    // (on), which is what flagDefaultEnabled says a module switch does.
    const { data } = await supabase
      .from("feature_flags")
      .select("enabled")
      .eq("key", "tournaments")
      .maybeSingle();
    return { tournamentsEnabled: (data as { enabled?: boolean } | null)?.enabled !== false };
  },
  head: ({ loaderData }) => ({
    meta: [
      ...(loaderData?.tournamentsEnabled === false
        ? [{ name: "robots", content: "noindex, follow" }]
        : []),
      { title: "Tournaments â ILWIR" },
      {
        name: "description",
        content:
          "Browse open sports tournaments across Malaysia â futsal, badminton, padel and more. Register your team on ILWIR.",
      },
      { property: "og:title", content: "Tournaments â ILWIR" },
      {
        property: "og:description",
        content: "Open tournaments across Malaysia. Brackets, standings and live updates on ILWIR.",
      },
      { property: "og:url", content: "https://ilwirsports.app/tournaments" },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/tournaments" }],
  }),
  component: () => (
    <FeatureGate feature="tournaments">
      <TournamentsIndex />
    </FeatureGate>
  ),
});

function TournamentsIndex() {
  const { canOrganize } = useOrganizerCapability();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["tournaments-list"],
    queryFn: async () => {
      // T074 â open/upcoming only (drafts are organizer previews, completed
      // are history), soonest kick-off first.
      const { data, error } = await supabase
        .from("tournaments")
        .select("id, name, status, format, starts_at, banner_url, max_teams, club:clubs(id, name, logo_url, listing_kind)")
        .in("status", ["open", "live"])
        .order("starts_at", { ascending: true, nullsFirst: false })
        .limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <div className="min-h-screen pb-24">
      <div className="px-4 pt-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Tournaments</h1>
          <p className="text-sm text-muted-foreground">Compete. Lead. Lift the cup.</p>
        </div>
        {canOrganize ? (
          <Link
            to="/tournaments/new"
            search={{ clubId: undefined, clubIdInvalid: false }}
            className="inline-flex items-center gap-2 rounded-full bg-primary text-primary-foreground px-4 py-2 text-sm font-medium"
          >
            <Plus className="size-4" /> Create
          </Link>
        ) : null}
      </div>

      {!canOrganize ? (
        <div className="mt-5 px-4">
          {/* Answers the question the page never answered: these are run by
              approved organizers and club owners, and here is how to become
              one. Previously a "Create" button implied anyone could. */}
          <CompeteGuide canOrganize={false} />
        </div>
      ) : null}

      <div className="px-4 mt-6 space-y-3">
        {isLoading && (
          <>
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="relative overflow-hidden rounded-2xl border border-border bg-card/40 p-4 h-[78px]"
              >
                <Shimmer delay={i * 0.08} />
              </div>
            ))}
          </>
        )}
        {isError && !isLoading && (
          <ErrorState
            title="Couldn't load tournaments"
            description="Check your connection and try again."
            action={
              <button
                onClick={() => refetch()}
                className="inline-flex items-center rounded-full bg-gradient-to-r from-[var(--emerald-core)] to-[var(--emerald-glow)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-onyx"
              >
                Try again
              </button>
            }
          />
        )}
        {!isLoading && !isError && data?.length === 0 && (
          <EmptyState
            icon={Trophy}
            title="No tournaments yet"
            description="Be the first host to launch one in your city."
            action={
              <OrganizerCta>
                <Link
                  to="/tournaments/new"
                  search={{ clubId: undefined, clubIdInvalid: false }}
                  className="inline-flex items-center gap-2 rounded-full bg-primary text-primary-foreground px-4 py-2 text-sm font-medium"
                >
                  <Plus className="size-4" /> Create tournament
                </Link>
              </OrganizerCta>
            }
          />
        )}
        {data?.map((t) => (
          <Link
            key={t.id}
            to="/tournaments/$tournamentId"
            params={{ tournamentId: t.id }}
            className="block rounded-2xl border border-border bg-card/60 p-4 hover:border-primary/40 transition"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="font-semibold truncate">{t.name}</div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {tournamentFormatLabel(t.format)} Â· max {t.max_teams}
                </div>
                {/* `starts_at` was in the select all along and rendered
                    nowhere, so the public tournament list said what format a
                    cup is and how many teams it holds but never WHEN it is â
                    the one fact that decides whether a player can enter. */}
                <div className="text-xs text-muted-foreground mt-0.5">
                  {t.starts_at
                    ? new Date(t.starts_at).toLocaleDateString("en-MY", {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                        timeZone: "Asia/Kuala_Lumpur",
                      })
                    : "Date to be announced"}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                <span className="text-[10px] uppercase tracking-wider px-2 py-1 rounded-full border border-border text-muted-foreground">
                  {t.status}
                </span>
                <ClubAffiliationBadge
                  clubId={(t as any).club?.id ?? null}
                  clubName={(t as any).club?.name ?? null}
                  logoUrl={(t as any).club?.logo_url ?? null}
                  size="xs"
                />
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

