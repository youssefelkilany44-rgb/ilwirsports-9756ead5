import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Medal } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Shimmer } from "@/components/ui/Shimmer";

export const Route = createFileRoute("/leagues/")({
  head: () => ({ meta: [{ title: "Leagues — ILWIR" }] }),
  component: LeaguesIndex,
});

function LeaguesIndex() {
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
    <div className="min-h-screen pb-24">
      <div className="px-4 pt-6">
        <h1 className="text-2xl font-bold tracking-tight">Leagues</h1>
        <p className="text-sm text-muted-foreground">Seasons. Standings. Glory.</p>
      </div>

      <div className="px-4 mt-6 space-y-3">
        {isLoading && (
          <>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="relative overflow-hidden rounded-2xl border border-border bg-card/40 p-4 h-[78px]">
                <Shimmer delay={i * 0.08} />
              </div>
            ))}
          </>
        )}
        {isError && !isLoading && (
          <ErrorState
            title="Couldn't load leagues"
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
            icon={Medal}
            title="No leagues yet"
            description="Be the first to launch a season in your city."
          />
        )}
        {data?.map((l) => (
          <Link
            key={l.id}
            to="/leagues/$leagueId"
            params={{ leagueId: l.id }}
            className="block rounded-2xl border border-border bg-card/60 p-4 hover:border-primary/40 transition"
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="font-semibold">{l.name}</div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {l.sport}
                  {l.city ? ` · ${l.city}` : ""}
                </div>
              </div>
              <span className="text-[10px] uppercase tracking-wider px-2 py-1 rounded-full border border-border text-muted-foreground">
                {l.status}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
