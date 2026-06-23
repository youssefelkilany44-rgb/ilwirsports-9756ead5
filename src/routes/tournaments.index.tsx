import { createFileRoute, Link } from "@tanstack/react-router";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { useQuery } from "@tanstack/react-query";
import { Trophy, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/tournaments/")({
  head: () => ({ meta: [{ title: "Tournaments — ILWIR" }] }),
  component: () => (<FeatureGate feature="tournaments"><TournamentsIndex /></FeatureGate>),
});

function TournamentsIndex() {
  const { data, isLoading } = useQuery({
    queryKey: ["tournaments-list"],
    queryFn: async () => {
      const { data } = await supabase
        .from("tournaments")
        .select("id, name, status, format, starts_at, banner_url, max_teams")
        .order("created_at", { ascending: false })
        .limit(50);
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
        <Link
          to="/tournaments/new"
          search={{ clubId: undefined, clubIdInvalid: false }}
          className="inline-flex items-center gap-2 rounded-full bg-primary text-primary-foreground px-4 py-2 text-sm font-medium"
        >
          <Plus className="size-4" /> Create
        </Link>
      </div>

      <div className="px-4 mt-6 space-y-3">
        {isLoading && <div className="text-muted-foreground text-sm">Loading…</div>}
        {data?.length === 0 && (
          <div className="rounded-2xl border border-border bg-card/40 p-6 text-center">
            <Trophy className="mx-auto mb-3 size-8 text-primary" />
            <p className="text-sm text-muted-foreground">No tournaments yet. Be the first host.</p>
          </div>
        )}
        {data?.map((t) => (
          <Link
            key={t.id}
            to="/tournaments/$tournamentId"
            params={{ tournamentId: t.id }}
            className="block rounded-2xl border border-border bg-card/60 p-4 hover:border-primary/40 transition"
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="font-semibold">{t.name}</div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {t.format === "single_elim" ? "Single Elimination" : "Round Robin"} · max{" "}
                  {t.max_teams}
                </div>
              </div>
              <span className="text-[10px] uppercase tracking-wider px-2 py-1 rounded-full border border-border text-muted-foreground">
                {t.status}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
