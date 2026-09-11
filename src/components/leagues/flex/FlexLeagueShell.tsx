/**
 * FlexLeagueShell — public flex (individual ladder) league experience.
 * Step 19v2 Batch 3a-i: tabs + division sub-tabs + teaching empty states +
 * full Standings table with AvatarTier rings, ▲▼, rating chip, FEATURED
 * Elite chip, and a "How scoring works" sheet (Honours weighting).
 *
 * Propose Match / My Matches / Players bodies are intentionally minimal
 * teaching shells in this sub-batch — wired in 3a-ii/iii.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  ChevronUp,
  ChevronDown,
  Info,
  Crown,
  X,
  Trophy,
  Users,
  Swords,
  ListChecks,
  Check,
  Activity,
  GitBranch,
  ChevronRight,
  Lock,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AvatarTier, asDisplayTier, type DisplayTier } from "@/components/identity/AvatarTier";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { ProposeMatchTab } from "./ProposeMatchTab";
import { FlexJoinSheet } from "./FlexJoinSheet";
import { FlexActivityFeed } from "./FlexActivityFeed";
import { FlexPlayoffs } from "./FlexPlayoffs";
import { PremiumCard } from "@/components/competitive/PremiumSurfaceKit";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { deriveProTelemetry, type ProTelemetry } from "@/lib/flex-pro-insights";
import { getPublicFlexPlayers } from "@/lib/public-flex-players";

type FlexTab = "overview" | "standings" | "feed" | "playoffs" | "matches" | "propose" | "players";

const TABS: Array<{
  k: FlexTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { k: "overview", label: "Overview", icon: DiamondIcon },
  { k: "standings", label: "Standings", icon: Trophy },
  { k: "feed", label: "Activity", icon: Activity },
  { k: "playoffs", label: "Playoffs", icon: GitBranch },
  { k: "matches", label: "My Matches", icon: ListChecks },
  { k: "propose", label: "Propose Match", icon: Swords },
  { k: "players", label: "Players", icon: Users },
];

export function FlexLeagueShell({
  league,
  leagueId,
  uid,
  myTier,
}: {
  league: {
    id: string;
    name: string;
    sport: string;
    format: string;
    city: string | null;
    description: string | null;
    sport_config: any;
    club_id?: string | null;
  };
  leagueId: string;
  uid: string | null;
  myTier: DisplayTier | null;
}) {
  const fetchPublicFlexPlayers = useServerFn(getPublicFlexPlayers);
  const [tab, setTab] = useState<FlexTab>("overview");
  const [seasonId, setSeasonId] = useState<string | null>(null);
  const [divisionId, setDivisionId] = useState<string | null>(null);
  const [scoringOpen, setScoringOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);

  const isDoubles = league.format === "flex_doubles";

  const { data: seasons = [] } = useQuery({
    queryKey: ["flex-seasons", leagueId],
    queryFn: async () => {
      const { data } = await supabase
        .from("league_seasons")
        .select("id, name, status, entry_fee_cents, currency, starts_at")
        .eq("league_id", leagueId)
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });
  const activeSeasonId = seasonId ?? seasons[0]?.id ?? null;

  const { data: divisions = [] } = useQuery({
    queryKey: ["flex-divisions", leagueId],
    queryFn: async () => {
      const { data } = await supabase
        .from("league_divisions")
        .select("id, code, name, sort, min_rating, max_rating")
        .eq("league_id", leagueId)
        .order("sort", { ascending: true });
      return data ?? [];
    },
  });
  const activeDivisionId = divisionId ?? divisions[0]?.id ?? null;

  const activeSeason = seasons.find((s: any) => s.id === activeSeasonId) ?? null;
  const { data: meInSeason } = useQuery({
    queryKey: ["flex-me-in-season", activeSeasonId, uid],
    enabled: !!activeSeasonId && !!uid,
    queryFn: async () => {
      const { data } = await supabase
        .from("flex_players")
        .select("id, division_id, status")
        .eq("season_id", activeSeasonId as string)
        .eq("user_id", uid as string)
        .maybeSingle();
      return data ?? null;
    },
  });
  const canJoin =
    !!uid && !!activeSeason && !meInSeason && (activeSeason as any).status !== "completed";

  return (
    <div className="min-h-dvh pb-[calc(var(--bottom-nav-h)+1.25rem)]">
      {/* Header */}
      <div className="px-4 pt-6">
        <div className="flex items-center gap-2">
          <p className="text-[10px] uppercase tracking-[0.3em] text-emerald-glow">
            {isDoubles ? "Flex Doubles League" : "Flex Singles League"}
          </p>
          <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full border border-emerald-glow/30 bg-emerald-glow/5 text-emerald-glow">
            Ranked
          </span>
        </div>
        <h1 className="text-2xl font-bold">{league.name}</h1>
        <div className="text-xs text-muted-foreground mt-1">
          {league.sport}
          {league.city ? ` · ${league.city}` : ""}
        </div>
        {league.description && (
          <p className="mt-3 text-sm text-muted-foreground">{league.description}</p>
        )}
        {canJoin && (
          <button
            onClick={() => setJoinOpen(true)}
            className="mt-4 inline-flex items-center gap-2 rounded-full bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold"
          >
            <Trophy className="size-4" /> Join this league
          </button>
        )}
        {!!meInSeason && (
          <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-emerald-glow/40 bg-emerald-glow/[0.06] px-3 py-1 text-[11px] text-emerald-glow">
            <Check className="size-3" /> You're in this season
          </div>
        )}
      </div>

      {/* Tabs — horizontally snap-scroll on mobile with edge fades + scroll hint */}
      <TabRail tabs={TABS} active={tab} onChange={setTab} />

      {/* Season picker */}
      {seasons.length > 1 && tab !== "overview" && (
        <div className="px-4 mt-4 flex flex-wrap gap-2">
          {seasons.map((s) => (
            <button
              key={s.id}
              onClick={() => setSeasonId(s.id)}
              className={`rounded-full px-3 py-1 text-[11px] border ${
                activeSeasonId === s.id
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted-foreground"
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}

      {/* Division sub-tabs */}
      {divisions.length > 0 && tab !== "overview" && (
        <div className="px-4 mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Divisions">
          {divisions.map((d: any) => (
            <button
              key={d.id}
              role="tab"
              aria-selected={activeDivisionId === d.id}
              onClick={() => setDivisionId(d.id)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider border ${
                activeDivisionId === d.id
                  ? "border-emerald-glow/60 bg-emerald-glow/10 text-emerald-glow"
                  : "border-border text-muted-foreground"
              }`}
              title={d.name}
            >
              {d.code}
            </button>
          ))}
        </div>
      )}

      {/* Body */}
      {tab === "overview" && (
        <OverviewBody
          seasons={seasons}
          divisions={divisions}
          isDoubles={isDoubles}
          sport={league.sport}
          myTier={myTier}
          uid={uid}
          seasonId={activeSeasonId}
          meDivisionId={(meInSeason as any)?.division_id ?? null}
        />
      )}

      {tab === "standings" && (
        <StandingsBody
          seasonId={activeSeasonId}
          divisionId={activeDivisionId}
          uid={uid}
          onScoring={() => setScoringOpen(true)}
        />
      )}
      {tab === "feed" && (
        <FlexActivityFeed
          seasonId={activeSeasonId}
          divisionId={activeDivisionId}
          leagueName={league.name}
        />
      )}
      {tab === "playoffs" && (
        <FlexPlayoffs
          seasonId={activeSeasonId}
          seasonStatus={(activeSeason as any)?.status ?? null}
          divisionId={activeDivisionId}
        />
      )}
      {tab === "matches" && (
        <TeachingEmpty
          intro="Your matches in this league live here — proposals, scheduled, awaiting confirm, and history."
          title="No matches yet"
          body="You haven't proposed a match yet — tap Propose to challenge someone in your division."
          cta={{ label: "Propose a match", onClick: () => setTab("propose") }}
        />
      )}
      {tab === "propose" && (
        <ProposeMatchTab
          seasonId={activeSeasonId}
          divisionId={activeDivisionId}
          leagueId={leagueId}
          isDoubles={isDoubles}
        />
      )}
      {tab === "players" && (
        <TeachingEmpty
          intro="Every player in this season, grouped by division. Tap a player to see their flex profile."
          title="No players in this division yet"
          body="Players appear here as soon as they join. Be the first to register and seed the ladder."
        />
      )}

      {scoringOpen && (
        <ScoringSheet
          cfg={(league.sport_config ?? {}) as Record<string, any>}
          isDoubles={isDoubles}
          onClose={() => setScoringOpen(false)}
        />
      )}

      {joinOpen && activeSeason && (
        <FlexJoinSheet
          season={activeSeason as any}
          divisions={divisions as any}
          leagueName={league.name}
          isPlatformLeague={!league.club_id}
          commissionRateBps={(league as any).commission_rate_bps ?? null}
          onClose={() => setJoinOpen(false)}
        />
      )}
    </div>
  );
}

/* ── Overview ─────────────────────────────────────────────────────────── */

function OverviewBody({
  seasons,
  divisions,
  isDoubles,
  sport,
  myTier,
  uid,
  seasonId,
  meDivisionId,
}: {
  seasons: any[];
  divisions: any[];
  isDoubles: boolean;
  sport: string;
  myTier: DisplayTier | null;
  uid: string | null;
  seasonId: string | null;
  meDivisionId: string | null;
}) {
  const openSeason = seasons.find((s) => s.status === "open") ?? seasons[0] ?? null;
  return (
    <div className="px-4 mt-6 space-y-4">
      <PremiumCard className="p-4">
        <div className="text-[10px] uppercase tracking-[0.25em] text-emerald-glow">
          How this league works
        </div>
        <p className="mt-2 text-sm leading-relaxed text-pearl/90">
          This is a{" "}
          <span className="font-semibold text-pearl">
            flex {isDoubles ? "doubles" : "singles"} ladder
          </span>{" "}
          for {sport}. You pick a division, propose matches with other players, agree a time +
          venue, play, and report the result. Standings update automatically using ILWIR Honours
          scoring, and your rating moves with every confirmed match.
        </p>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px]">
          <Stat label="Divisions" value={String(divisions.length || "—")} />
          <Stat label="Seasons" value={String(seasons.length || "—")} />
          <Stat label="Format" value={isDoubles ? "Doubles" : "Singles"} />
        </div>
      </PremiumCard>

      {openSeason ? (
        <PremiumCard className="p-4">
          <div className="text-xs uppercase tracking-wider text-mist">Current season</div>
          <div className="mt-1 font-semibold text-pearl">{openSeason.name}</div>
          <div className="text-xs text-mist mt-0.5 capitalize">{openSeason.status}</div>
        </PremiumCard>
      ) : (
        <PremiumCard className="p-6 text-center text-sm text-mist">
          No seasons opened yet — check back soon.
        </PremiumCard>
      )}

      <ProInsightsCard
        locked={myTier !== "pro" && myTier !== "elite"}
        uid={uid}
        seasonId={seasonId}
        divisionId={meDivisionId}
      />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.03] py-2">
      <div className="text-base font-semibold tabular-nums text-pearl">{value}</div>
      <div className="text-[10px] uppercase tracking-wider text-mist">{label}</div>
    </div>
  );
}

/* ── Standings ────────────────────────────────────────────────────────── */

/* ── TabRail (a11y + scroll hint + edge fades) ────────────────────────── */

function TabRail<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: ReadonlyArray<{ k: T; label: string; icon: React.ComponentType<{ className?: string }> }>;
  active: T;
  onChange: (k: T) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [edges, setEdges] = useState({ left: false, right: false });

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      setEdges({
        left: el.scrollLeft > 4,
        right: max > 4 && el.scrollLeft < max - 4,
      });
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, [tabs.length]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = tabs.findIndex((t) => t.k === active);
    if (idx < 0) return;
    let next = idx;
    if (e.key === "ArrowRight") next = (idx + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    else return;
    e.preventDefault();
    onChange(tabs[next].k);
    requestAnimationFrame(() => {
      tabRefs.current[next]?.focus();
      tabRefs.current[next]?.scrollIntoView({
        block: "nearest",
        inline: "center",
        behavior: "smooth",
      });
    });
  };

  return (
    <div className="relative mt-5">
      {/* Edge fades */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute left-0 top-0 bottom-0 z-10 w-8 bg-gradient-to-r from-background to-transparent transition-opacity ${edges.left ? "opacity-100" : "opacity-0"}`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute right-0 top-0 bottom-0 z-10 w-10 bg-gradient-to-l from-background to-transparent transition-opacity ${edges.right ? "opacity-100" : "opacity-0"}`}
      />
      {/* Scroll hint chevron on the right edge when more is available */}
      {edges.right && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-1 top-1/2 z-20 -translate-y-1/2 motion-safe:animate-pulse motion-reduce:animate-none"
        >
          <ChevronRight className="size-4 text-pearl/60" />
        </div>
      )}

      <div
        ref={scrollerRef}
        role="tablist"
        aria-label="Flex league sections"
        aria-orientation="horizontal"
        onKeyDown={onKeyDown}
        className="px-4 flex gap-2 overflow-x-auto no-scrollbar snap-x snap-mandatory scroll-px-4"
      >
        {tabs.map(({ k, label, icon: Icon }, i) => {
          const selected = active === k;
          return (
            <button
              key={k}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              role="tab"
              id={`flex-tab-${k}`}
              aria-selected={selected}
              aria-label={label}
              tabIndex={selected ? 0 : -1}
              onClick={() => {
                onChange(k);
                requestAnimationFrame(() => {
                  tabRefs.current[i]?.scrollIntoView({
                    block: "nearest",
                    inline: "center",
                    behavior: "smooth",
                  });
                });
              }}
              onFocus={() => {
                tabRefs.current[i]?.scrollIntoView({ block: "nearest", inline: "center" });
              }}
              style={{ scrollMarginInline: "1rem" }}
              className={`snap-start shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs border whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                selected
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="size-3.5" aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ── Shared sub-tab skeleton ──────────────────────────────────────────── */

export function SubTabSkeleton({ rows = 4, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="px-4 mt-6 space-y-3">
      <div className="h-5 w-1/3 rounded-full bg-white/[0.06] motion-safe:animate-pulse motion-reduce:animate-none" />
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-12 rounded-xl border border-white/8 bg-gradient-to-br from-white/[0.04] to-white/[0.02] motion-safe:animate-pulse motion-reduce:animate-none"
        />
      ))}
      <span className="sr-only">{label}…</span>
    </div>
  );
}

/* ── ProInsightsCard ──────────────────────────────────────────────────── */

function ProInsightsCard({
  locked,
  uid,
  seasonId,
  divisionId,
}: {
  locked: boolean;
  uid?: string | null;
  seasonId?: string | null;
  divisionId?: string | null;
}) {
  const sharedSurface =
    "relative block w-full overflow-hidden rounded-2xl border p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background";

  // Real telemetry for Pro members — only fetched when unlocked and identified.
  const { data: telem, isLoading: telemLoading } = useQuery({
    queryKey: ["flex-pro-insights", seasonId, divisionId, uid],
    enabled: !locked && !!uid && !!seasonId,
    queryFn: async (): Promise<ProTelemetry | null> => {
      if (!uid || !seasonId) return null;
      const [{ data: mine }, { data: player }] = await Promise.all([
        supabase
          .from("flex_standings")
          .select("division_id, played, won, lost, league_points, sets_for, sets_against")
          .eq("season_id", seasonId)
          .eq("user_id", uid)
          .maybeSingle(),
        supabase
          .from("flex_players")
          .select("rating, rating_deviation, division_id")
          .eq("season_id", seasonId)
          .eq("user_id", uid)
          .maybeSingle(),
      ]);
      const div = (mine as any)?.division_id ?? (player as any)?.division_id ?? divisionId ?? null;
      let field: Array<{ user_id: string; league_points?: number | null }> = [];
      if (mine && div) {
        const { data: f } = await supabase
          .from("flex_standings")
          .select("user_id, league_points")
          .eq("season_id", seasonId)
          .eq("division_id", div);
        field = (f ?? []) as any;
      }
      return deriveProTelemetry({
        uid,
        divisionId: divisionId ?? null,
        mine: mine as any,
        player: player as any,
        field,
      });
    },
  });

  if (locked) {
    return (
      <button
        type="button"
        aria-label="Pro insights — locked. Upgrade to Pro to unlock."
        onClick={() =>
          toast("Pro insights is a Pro perk", {
            description:
              "Upgrade to Pro to unlock division win-rate trends, opponent strength curves, and Honours velocity.",
          })
        }
        className={`${sharedSurface} border-white/10 bg-white/[0.03] hover:bg-white/[0.05]`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -right-10 h-32 w-32 rounded-full bg-[oklch(0.7_0.22_320_/_0.12)] blur-3xl"
        />
        <div className="relative flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.28em] text-pearl/50">
              <Lock className="size-3" aria-hidden="true" /> Pro insights
            </p>
            <h3 className="mt-1 font-display text-base font-bold text-pearl/80">
              Locked — Pro only
            </h3>
            <p className="mt-1 text-[12px] leading-relaxed text-mist">
              Tap to learn how Pro unlocks division win-rate trends, opponent strength curves, and
              Honours velocity.
            </p>
          </div>
          <span className="shrink-0 rounded-full border border-white/15 bg-white/[0.04] px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-pearl/60">
            Pro
          </span>
        </div>
      </button>
    );
  }

  // Unlocked (Pro) — real, data-backed telemetry. Obsidian/emerald surface.
  const proSurface =
    "relative block w-full overflow-hidden rounded-2xl border border-[oklch(0.78_0.18_310_/_0.4)] bg-gradient-to-br from-[oklch(0.18_0.08_280)] via-[oklch(0.14_0.06_300)] to-[oklch(0.16_0.10_320)] p-4 text-left shadow-[0_4px_24px_oklch(0.6_0.22_310_/_0.18),inset_0_1px_0_oklch(0.85_0.15_310_/_0.18)]";
  const proHeader = (
    <div className="relative flex items-center justify-between gap-3">
      <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-[oklch(0.85_0.18_310)]">
        ⚡ Pro insights
      </p>
      <span className="shrink-0 inline-flex items-center gap-1 rounded-full border border-[oklch(0.85_0.18_310_/_0.5)] bg-[oklch(0.7_0.22_320_/_0.15)] px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-[oklch(0.9_0.12_310)]">
        Pro
      </span>
    </div>
  );
  const proGlow = (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -top-12 -right-10 h-32 w-32 rounded-full bg-[oklch(0.7_0.22_320_/_0.35)] blur-3xl"
    />
  );

  // No identity / no season, or still loading → keep the surface but explain honestly.
  if (!uid || !seasonId || telemLoading) {
    return (
      <div className={proSurface} data-testid="pro-insights">
        {proGlow}
        {proHeader}
        <h3 className="relative mt-1 font-display text-base font-bold text-pearl">
          {telemLoading ? "Loading your telemetry…" : "Your league telemetry"}
        </h3>
        <p className="relative mt-1 text-[12px] leading-relaxed text-pearl/70">
          {telemLoading
            ? "Reading your rating and record for this season."
            : "Join a season to unlock your live rating, record, and Honours standing here."}
        </p>
      </div>
    );
  }

  // Pro, in a season, but no matches yet → honest first-match state (not "coming soon").
  if (!telem || telem.played === 0) {
    return (
      <div className={proSurface} data-testid="pro-insights">
        {proGlow}
        {proHeader}
        <h3 className="relative mt-1 font-display text-base font-bold text-pearl">
          Rating {telem ? telem.rating : 1500}
          <span className="ml-1.5 text-[11px] font-medium text-pearl/60">
            ± {telem ? telem.rd : 350} RD
          </span>
        </h3>
        <p className="relative mt-1 text-[12px] leading-relaxed text-pearl/70">
          Play your first confirmed match to start moving your rating and fill in your win-rate and
          Honours velocity.
        </p>
      </div>
    );
  }

  const winPct = telem.played > 0 ? Math.round((telem.won / telem.played) * 100) : 0;
  return (
    <Link
      to="/pro-insights"
      aria-label="Open Pro insights"
      className={`${proSurface} transition-all hover:brightness-110`}
      data-testid="pro-insights"
    >
      {proGlow}
      {proHeader}
      <div className="relative mt-2 flex items-end justify-between gap-3">
        <div>
          <div className="font-display text-2xl font-bold tabular-nums text-pearl">
            {telem.rating}
            <span className="ml-1.5 text-[11px] font-medium text-pearl/60">± {telem.rd} RD</span>
          </div>
          <div className="mt-0.5 text-[11px] uppercase tracking-wider text-pearl/60">
            Glicko rating · confidence band
          </div>
        </div>
        {telem.rank != null && (
          <div className="text-right">
            <div className="font-display text-xl font-bold tabular-nums text-[oklch(0.9_0.12_310)]">
              #{telem.rank}
            </div>
            <div className="text-[10px] uppercase tracking-wider text-pearl/60">
              of {telem.fieldSize} in division
            </div>
          </div>
        )}
      </div>
      <div className="relative mt-3 grid grid-cols-3 gap-2 text-center">
        <ProStat label="Record" value={`${telem.won}–${telem.lost}`} />
        <ProStat label="Win rate" value={`${winPct}%`} />
        <ProStat label="Honours" value={String(telem.honours)} />
      </div>
      <div className="relative mt-3 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[oklch(0.9_0.12_310)]">
        Full analytics <ChevronRight className="size-3" aria-hidden="true" />
      </div>
    </Link>
  );
}

function ProStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[oklch(0.85_0.18_310_/_0.2)] bg-[oklch(0.7_0.22_320_/_0.08)] py-2">
      <div className="font-display text-base font-bold tabular-nums text-pearl">{value}</div>
      <div className="text-[9px] uppercase tracking-wider text-pearl/60">{label}</div>
    </div>
  );
}

type FlexStandingRow = {
  user_id: string;
  played: number;
  won: number;
  lost: number;
  league_points: number;
  sets_for: number;
  sets_against: number;
  rank: number;
  prevRank: number | null;
  rating: number;
  rd: number;
  profile?: { display_name: string | null; avatar_url: string | null; display_tier: string | null };
  /** The club this player represents this season. Null reads as Independent. */
  club?: { id: string; name: string } | null;
};

function StandingsBody({
  seasonId,
  divisionId,
  uid,
  onScoring,
}: {
  seasonId: string | null;
  divisionId: string | null;
  uid: string | null;
  onScoring: () => void;
}) {
  const fetchPublicFlexPlayers = useServerFn(getPublicFlexPlayers);
  const prevRanksRef = useRef<Record<string, number>>({});
  const [tick, setTick] = useState(0);

  const {
    data: rows,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["flex-standings", seasonId, divisionId, tick],
    enabled: !!seasonId,
    queryFn: async (): Promise<FlexStandingRow[]> => {
      if (!seasonId) return [];
      let q = supabase
        .from("flex_standings")
        .select("user_id, played, won, lost, league_points, sets_for, sets_against, division_id")
        .eq("season_id", seasonId);
      if (divisionId) q = q.eq("division_id", divisionId);
      const { data: st } = await q;
      const ids = (st ?? []).map((r: any) => r.user_id);
      if (!ids.length) return [];

      const players = await fetchPublicFlexPlayers({ data: {
        seasonId,
        userIds: ids,
      } });
      const pmap: Record<string, any> = {};
      (players ?? []).forEach((p: any) => {
        pmap[p.user_id] = p;
      });
      const profMap: Record<string, any> = {};
      (players ?? []).forEach((p: any) => {
        profMap[p.user_id] = {
          id: p.user_id,
          display_name: p.display_name,
          avatar_url: p.avatar_url,
          display_tier: p.display_tier,
        };
      });

      const sorted = [...(st ?? [])].sort((a: any, b: any) => {
        if (b.league_points !== a.league_points) return b.league_points - a.league_points;
        const sdA = a.sets_for - a.sets_against;
        const sdB = b.sets_for - b.sets_against;
        if (sdB !== sdA) return sdB - sdA;
        return b.sets_for - a.sets_for;
      });

      return sorted.map((r: any, i: number) => {
        const prevRank = prevRanksRef.current[r.user_id] ?? null;
        return {
          ...r,
          rank: i + 1,
          prevRank,
          rating: pmap[r.user_id]?.rating ?? 1500,
          rd: pmap[r.user_id]?.rating_deviation ?? 350,
          club: pmap[r.user_id]?.club_id
            ? { id: pmap[r.user_id].club_id, name: pmap[r.user_id].club_name }
            : null,
          profile: profMap[r.user_id],
        } as FlexStandingRow;
      });
    },
  });

  useEffect(() => {
    if (!seasonId) return;
    return createSafeChannel(`flex-standings-${seasonId}`, (ch) =>
      ch.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "flex_standings",
          filter: `season_id=eq.${seasonId}`,
        },
        () => {
          setTick((t) => t + 1);
          refetch();
        },
      ),
    );
  }, [seasonId, refetch]);

  useEffect(() => {
    if (!rows) return;
    const next: Record<string, number> = {};
    rows.forEach((r) => {
      next[r.user_id] = r.rank;
    });
    prevRanksRef.current = next;
  }, [rows]);

  if (!seasonId) {
    return (
      <TeachingEmpty
        intro="Live ladder for this division — updates as confirmed results come in."
        title="No active season"
        body="Standings appear here once the organizer opens a season."
      />
    );
  }
  if (isLoading) return <SubTabSkeleton />;
  if (!rows?.length) {
    return (
      <div className="px-4 mt-5 space-y-2">
        <ScoringHeader onScoring={onScoring} />
        <TeachingEmpty
          intro="Live ladder for this division — sorted by Honours, then set difference."
          title="No matches played yet"
          body="Once players report and confirm results, the Honours Board fills up here."
        />
      </div>
    );
  }

  return (
    <div className="px-4 mt-5 space-y-2">
      <ScoringHeader onScoring={onScoring} />
      <PremiumCard className="overflow-hidden">
        <div className="grid grid-cols-[28px_1fr_auto] gap-2 px-3 py-2 text-[10px] uppercase tracking-wider text-muted-foreground border-b border-border">
          <div>#</div>
          <div>Player</div>
          <div className="grid grid-cols-5 gap-3 text-right tabular-nums">
            <span>P</span>
            <span>W</span>
            <span>L</span>
            <span>HON</span>
            <span>Rating</span>
          </div>
        </div>
        {rows.map((r) => {
          const tier = asDisplayTier(r.profile?.display_tier ?? "free");
          const moved = r.prevRank != null && r.prevRank !== r.rank;
          const up = moved && r.rank < (r.prevRank as number);
          const isMe = uid === r.user_id;
          return (
            <div
              key={r.user_id}
              className={`grid grid-cols-[28px_1fr_auto] gap-2 px-3 py-2.5 items-center border-b border-border/40 last:border-b-0 animate-fade-in motion-reduce:animate-none ${
                isMe ? "bg-emerald-glow/[0.05]" : ""
              }`}
            >
              <div className="text-sm font-semibold tabular-nums inline-flex items-center gap-0.5">
                {r.rank}
                {moved &&
                  (up ? (
                    <ChevronUp className="size-3 text-emerald-glow" />
                  ) : (
                    <ChevronDown className="size-3 text-red-400" />
                  ))}
              </div>
              <div className="flex items-center gap-2 min-w-0">
                <AvatarTier
                  userId={r.user_id}
                  avatarUrl={r.profile?.avatar_url ?? null}
                  displayName={r.profile?.display_name ?? "Player"}
                  tier={tier}
                  size={26}
                />
                <span className="min-w-0 truncate text-sm">
                  {r.profile?.display_name ?? "Player"}
                  {isMe && (
                    <span className="ml-1.5 text-[10px] uppercase tracking-wider text-emerald-glow">
                      You
                    </span>
                  )}
                  {/* Independent is the normal case on a ladder, so it is
                      stated rather than left blank — a missing line would
                      read as data that failed to load. */}
                  <span className="block truncate text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                    {r.club?.name ?? "Independent"}
                  </span>
                </span>
                {tier === "elite" && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-200">
                    <Crown className="size-3" /> Featured
                  </span>
                )}
              </div>
              <div className="grid grid-cols-5 gap-3 text-right text-xs tabular-nums text-muted-foreground items-center">
                <span>{r.played}</span>
                <span>{r.won}</span>
                <span>{r.lost}</span>
                <span className="text-pearl font-semibold">
                  <CountUp value={r.league_points} />
                </span>
                <span className="inline-flex items-center justify-end">
                  <span className="rounded-md border border-border/60 bg-background/60 px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
                    {Math.round(r.rating)}
                  </span>
                </span>
              </div>
            </div>
          );
        })}
      </PremiumCard>
    </div>
  );
}

function ScoringHeader({ onScoring }: { onScoring: () => void }) {
  return (
    <div className="flex items-center justify-between">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">Honours Board</div>
      <button
        onClick={onScoring}
        className="inline-flex items-center gap-1 text-[11px] text-primary"
      >
        <Info className="size-3" /> How scoring works
      </button>
    </div>
  );
}

/* ── Teaching empty state ─────────────────────────────────────────────── */

function TeachingEmpty({
  intro,
  title,
  body,
  cta,
}: {
  intro: string;
  title: string;
  body: string;
  cta?: { label: string; onClick: () => void };
}) {
  return (
    <div className="px-4 mt-5 space-y-3">
      <p className="text-xs text-muted-foreground leading-relaxed">{intro}</p>
      <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-6 text-center">
        <div className="text-sm font-semibold text-pearl">{title}</div>
        <p className="mt-1.5 text-xs text-mist leading-relaxed max-w-sm mx-auto">{body}</p>
        {cta && (
          <button
            onClick={cta.onClick}
            className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-600 to-emerald-500 text-white px-4 py-2 text-xs font-semibold shadow-[0_2px_12px_rgba(52,211,153,0.3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
          >
            <Swords className="size-3.5" /> {cta.label}
          </button>
        )}
      </div>
    </div>
  );
}

/* ── Scoring sheet ────────────────────────────────────────────────────── */

function ScoringSheet({
  cfg,
  isDoubles,
  onClose,
}: {
  cfg: Record<string, any>;
  isDoubles: boolean;
  onClose: () => void;
}) {
  const winPts = cfg.win_pts ?? 3;
  const lossPts = cfg.loss_pts ?? 0;
  const setBonus = cfg.set_bonus_pts ?? 1;
  const sweepBonus = cfg.sweep_bonus_pts ?? 1;
  const antiGrind = cfg.same_pair_cap ?? 2;
  return (
    <div
      className="fixed inset-0 z-[110] bg-black/70 grid place-items-end sm:place-items-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-border bg-card p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-semibold inline-flex items-center gap-2">
            <Info className="size-4 text-primary" /> How scoring works
          </h3>
          <button onClick={onClose} aria-label="Close" className="p-1 -mr-1 text-muted-foreground">
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-3 text-sm">
          <Row label="Win">
            {winPts} {winPts === 1 ? "Honour" : "Honours"}
          </Row>
          <Row label="Loss">
            {lossPts} {lossPts === 1 ? "Honour" : "Honours"}
          </Row>
          <Row label="Per set won">
            +{setBonus} {setBonus === 1 ? "Honour" : "Honours"}
          </Row>
          <Row label="Clean sweep">
            +{sweepBonus} {sweepBonus === 1 ? "Honour" : "Honours"}
          </Row>
          <Row label="Anti-grinding">
            Max {antiGrind} matches vs the same {isDoubles ? "pair" : "opponent"} per season window
          </Row>
        </div>

        <div className="rounded-xl border border-emerald-glow/30 bg-emerald-glow/[0.05] p-3 text-xs leading-relaxed text-muted-foreground">
          <span className="text-emerald-glow font-semibold">Tiebreakers:</span> Honours → set
          difference → sets won. Your rating uses Glicko-1 and updates after every confirmed match.
        </div>

        <button
          onClick={onClose}
          className="w-full rounded-full bg-primary text-primary-foreground py-2.5 text-sm font-medium"
        >
          Got it
        </button>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-border/40 pb-2 last:border-b-0 last:pb-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{children}</span>
    </div>
  );
}

/**
 * CountUp — one-shot count-up to an integer target. Reduced-motion gated:
 * snaps to the final value when the user prefers reduced motion. Only animates
 * on value change, so steady-state re-renders don't re-trigger the animation.
 */
function CountUp({ value, durationMs = 650 }: { value: number; durationMs?: number }) {
  const [display, setDisplay] = useState<number>(value);
  const fromRef = useRef<number>(value);
  useEffect(() => {
    if (typeof window === "undefined") {
      setDisplay(value);
      return;
    }
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce || value === fromRef.current) {
      setDisplay(value);
      fromRef.current = value;
      return;
    }
    const start = performance.now();
    const from = fromRef.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(from + (value - from) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
      else fromRef.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, durationMs]);
  return <>{display}</>;
}
