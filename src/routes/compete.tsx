/**
 * /compete — Public Flex League hub.
 *
 * Lists active flex_singles / flex_doubles leagues and currently-running
 * seasons so players can find a ladder to join. Public route → uses the
 * browser supabase client (RLS lets signed-in users read leagues).
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Trophy, Users, ArrowRight, Sparkles, Plus, Swords } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getMyOrganizerCapability } from "@/lib/organizer.functions";
import { getMyCompeteSnapshot } from "@/lib/flex-leagues.functions";
import { CreateCompetitionDialog } from "@/components/organizer/CreateCompetitionDialog";
import { CommunityComingSoonCard } from "@/components/organizer/CommunityComingSoonCard";
import { isThirdPartyCompsVisible } from "@/lib/visibility.functions";
import { BackButton } from "@/components/navigation/BackButton";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/compete")({
  head: () => ({
    meta: [
      { title: "Compete · Flex Leagues — ILWIR" },
      { name: "description", content: "Join an ILWIR Flex League — play on your schedule, climb the ladder, earn ranking points." },
      { property: "og:title", content: "ILWIR Compete · Flex Leagues" },
      { property: "og:description", content: "Pick-up ladders for tennis, padel & badminton. Rated matches, anti-grind caps, real ranking." },
    ],
  }),
  errorComponent: ({ error }) => (
    <div className="p-6 text-center text-sm text-muted-foreground">
      Couldn't load Compete — {(error as Error).message}
    </div>
  ),
  notFoundComponent: () => <div className="p-6 text-sm text-muted-foreground">Not found.</div>,
  component: CompetePage,
});

type Row = {
  league_id: string;
  league_name: string;
  league_format: string;
  sport: string | null;
  organizer_user_id: string | null;
  season_id: string;
  season_name: string;
  status: string;
  entry_fee_cents: number | null;
  currency: string | null;
  starts_at: string | null;
  ends_at: string | null;
  player_count: number;
};

function CompetePage() {
  const { data, isLoading } = useQuery({
    queryKey: ["compete-flex-hub"],
    queryFn: async (): Promise<Row[]> => {
      const { data: seasons, error } = await supabase
        .from("league_seasons")
        .select(`
          id, name, status, entry_fee_cents, currency, starts_at, ends_at,
          league:leagues!inner(id, name, format, sport, organizer_user_id)
        `)
        .in("status", ["open", "active"])
        .order("starts_at", { ascending: true });
      if (error) throw error;

      const flexSeasons = (seasons ?? []).filter((s: any) =>
        ["flex_singles", "flex_doubles"].includes(s.league?.format),
      );

      // Player counts
      const ids = flexSeasons.map((s: any) => s.id);
      const counts = new Map<string, number>();
      if (ids.length) {
        const { data: players } = await supabase
          .from("flex_players")
          .select("season_id")
          .in("season_id", ids);
        for (const p of (players ?? []) as Array<{ season_id: string }>) {
          counts.set(p.season_id, (counts.get(p.season_id) ?? 0) + 1);
        }
      }

      return flexSeasons.map((s: any) => ({
        league_id: s.league.id,
        league_name: s.league.name,
        league_format: s.league.format,
        sport: s.league.sport ?? null,
        organizer_user_id: s.league.organizer_user_id ?? null,
        season_id: s.id,
        season_name: s.name,
        status: s.status,
        entry_fee_cents: s.entry_fee_cents,
        currency: s.currency,
        starts_at: s.starts_at,
        ends_at: s.ends_at,
        player_count: counts.get(s.id) ?? 0,
      }));
    },
  });

  const { data: thirdPartyVisible = true } = useQuery({
    queryKey: ["third-party-comps-visible"],
    queryFn: () => isThirdPartyCompsVisible(),
    staleTime: 60_000,
  });

  // When the third-party visibility kill-switch is OFF, hide community/club
  // comps (organizer_user_id != null) from public browse paths. ILWIR-organized
  // comps (organizer_user_id IS NULL) always show.
  const allRows = data ?? [];
  const ilwirRows = allRows.filter((r) => !r.organizer_user_id);
  const communityRows = thirdPartyVisible
    ? allRows.filter((r) => !!r.organizer_user_id)
    : [];
  const showComingSoon = !thirdPartyVisible || communityRows.length === 0;
  const live = ilwirRows.filter((r) => r.status === "active");
  const open = ilwirRows.filter((r) => r.status !== "active");
  const communityLive = communityRows.filter((r) => r.status === "active");
  const communityOpen = communityRows.filter((r) => r.status !== "active");

  const capFn = useServerFn(getMyOrganizerCapability);
  const { data: cap } = useQuery({
    queryKey: ["my-organizer-capability"],
    queryFn: () => capFn({ data: {} as any }).catch(() => ({ canOrganize: false, isAdmin: false, reason: "anon" })),
    staleTime: 60_000,
  });
  const canOrganize = !!(cap as any)?.canOrganize;
  const [createKind, setCreateKind] = useState<"league" | "tournament" | null>(null);

  return (
    <main className="mx-auto max-w-3xl pb-6">
      <div className="sticky top-0 z-20 flex items-center gap-2 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md">
        <BackButton fallbackTo="/" />
        <h1 className="font-display text-sm font-bold text-pearl">Compete</h1>
      </div>
      <div className="px-4 pt-4">
      <header className="mb-6">
        <p className="text-[10px] uppercase tracking-[0.28em] text-emerald-glow">ILWIR Compete</p>
        <h1 className="font-display text-2xl font-bold text-pearl mt-1">Flex Leagues</h1>
        <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
          Play on your schedule. Propose matches to opponents in your division, attend, and the Honours-weighted ladder updates instantly. No fixed weeknights.
        </p>
        {canOrganize && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCreateKind("league")}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 hover:bg-primary/25 text-primary px-3 py-1.5 text-[12px] font-semibold transition-colors"
            >
              <Plus className="size-3.5" /> Create league
            </button>
            <button
              type="button"
              onClick={() => setCreateKind("tournament")}
              className="inline-flex items-center gap-1.5 rounded-full bg-gold/15 hover:bg-gold/25 text-gold px-3 py-1.5 text-[12px] font-semibold transition-colors"
            >
              <Swords className="size-3.5" /> Create tournament
            </button>
            <Link to="/me/organizing" className="text-[11px] text-muted-foreground hover:text-pearl underline-offset-2 hover:underline ml-1">
              My organizing
            </Link>
          </div>
        )}
      </header>

      <Section title="ILWIR Premier · Live now" icon={<Sparkles className="size-4 text-emerald-glow" />} empty="No live ILWIR Premier seasons right now.">
        {!isLoading && live.map((r) => <LeagueCard key={r.season_id} r={r} />)}
      </Section>

      <Section title="ILWIR Premier · Open to join" icon={<Trophy className="size-4 text-gold" />} empty="No upcoming ILWIR Premier seasons listed.">
        {!isLoading && open.map((r) => <LeagueCard key={r.season_id} r={r} />)}
      </Section>

      <section className="mb-7">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-pearl mb-2">
          <Trophy className="size-4 text-emerald-glow" /> Club competitions
        </h2>
        {!isLoading && (communityLive.length > 0 || communityOpen.length > 0) && (
          <div className="grid gap-2.5 mb-3">
            {communityLive.map((r) => <LeagueCard key={r.season_id} r={r} />)}
            {communityOpen.map((r) => <LeagueCard key={r.season_id} r={r} />)}
          </div>
        )}
        {showComingSoon && <CommunityComingSoonCard />}
      </section>

      {isLoading && (
        <div className="grid gap-3 mt-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 rounded-2xl border border-border bg-card/60" />
          ))}
        </div>
      )}

      <CreateCompetitionDialog
        open={!!createKind}
        onOpenChange={(v) => { if (!v) setCreateKind(null); }}
        kind={createKind ?? "league"}
      />
      </div>
    </main>
  );
}

function Section({ title, icon, empty, children }: { title: string; icon: React.ReactNode; empty: string; children: React.ReactNode }) {
  const arr = Array.isArray(children) ? children.filter(Boolean) : children ? [children] : [];
  return (
    <section className="mb-7">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-pearl mb-2">{icon}{title}</h2>
      {arr.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border/70 bg-card/40 p-5 text-[12px] text-muted-foreground text-center">
          {empty}
        </div>
      ) : (
        <div className="grid gap-2.5">{arr}</div>
      )}
    </section>
  );
}

function LeagueCard({ r }: { r: Row }) {
  const fee = r.entry_fee_cents
    ? new Intl.NumberFormat("en-MY", { style: "currency", currency: (r.currency ?? "MYR").toUpperCase(), maximumFractionDigits: 0 }).format(r.entry_fee_cents / 100)
    : "Free";
  return (
    <Link
      to="/leagues/$leagueId"
      params={{ leagueId: r.league_id }}
      className="block rounded-2xl border border-border bg-card/70 p-3.5 hover:border-primary/40 transition-colors"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
            <span>{r.sport ?? "Sport"}</span>
            <span>·</span>
            <span>{r.league_format === "flex_doubles" ? "Doubles" : "Singles"}</span>
            {r.status === "active" && <span className="ml-1 rounded-full bg-emerald-glow/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-glow">LIVE</span>}
          </div>
          <h3 className="font-display text-base font-bold text-pearl mt-0.5 truncate">{r.league_name}</h3>
          <p className="text-[11px] text-muted-foreground mt-0.5 truncate">Season · {r.season_name}</p>
          <div className="mt-2 flex items-center gap-3 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1"><Users className="size-3" />{r.player_count} player{r.player_count === 1 ? "" : "s"}</span>
            <span>·</span>
            <span className={r.entry_fee_cents ? "text-amber-300" : "text-emerald-glow"}>{fee}</span>
          </div>
        </div>
        <ArrowRight className="size-4 shrink-0 text-muted-foreground mt-1" />
      </div>
    </Link>
  );
}
