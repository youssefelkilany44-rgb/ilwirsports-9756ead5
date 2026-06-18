import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Medal } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/leagues/")({
  head: () => ({ meta: [{ title: "Leagues — ILWIR" }] }),
  component: LeaguesIndex,
});

function LeaguesIndex() {
  const { data, isLoading } = useQuery({
    queryKey: ["leagues-list"],
    queryFn: async () => {
      const { data } = await supabase
        .from("leagues")
        .select("id, slug, name, sport, city, status, logo_url")
        .order("created_at", { ascending: false })
        .limit(50);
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
        {isLoading && <div className="text-sm text-muted-foreground">Loading…</div>}
        {!isLoading && data?.length === 0 && (
          <div className="rounded-2xl border border-border bg-card/40 p-6 text-center">
            <Medal className="mx-auto mb-3 size-8 text-primary" />
            <p className="text-sm text-muted-foreground">No leagues yet.</p>
          </div>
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
