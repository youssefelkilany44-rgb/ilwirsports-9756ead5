/**
 * /compete — Public Flex League hub.
 *
 * Lists active flex_singles / flex_doubles leagues and currently-running
 * seasons so players can find a ladder to join. Public route → uses the
 * browser supabase client (RLS lets signed-in users read leagues).
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { motion } from "framer-motion";
import { useOnceAction } from "@/hooks/use-once-action";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Trophy, Users, ArrowRight, Plus, RefreshCw, Shield, Swords } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getMyOrganizerCapability } from "@/lib/organizer.functions";
import { getPublicFlexPlayers } from "@/lib/public-flex-players";
import { getMyCompeteSnapshot, withdrawFlexEntry } from "@/lib/flex-leagues.functions";
import { CreateCompetitionDialog } from "@/components/organizer/CreateCompetitionDialog";
import { CompeteGuide } from "@/components/compete/CompeteGuide";
import { CommunityComingSoonCard } from "@/components/organizer/CommunityComingSoonCard";
import { isThirdPartyCompsVisible } from "@/lib/visibility.functions";
import { BackButton } from "@/components/navigation/BackButton";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { toast } from "sonner";
import { reportClientError } from "@/lib/error-reporter";
import { FivePillarsFooter } from "@/components/competitive/PremiumSurfaceKit";
import { LeagueSeasonExplainer } from "@/components/compete/LeagueSeasonExplainer";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { leagueTier, leagueFormatShort } from "@/lib/competition-format";
import { qualifiesAsMyClub } from "@/lib/club-directory";
import { sportIcon } from "@/lib/sport-icons";

export const Route = createFileRoute("/compete")({
  head: () => ({
    meta: [
      { title: "Compete · Flex Leagues — ILWIR" },
      {
        name: "description",
        content:
          "Join an ILWIR Flex League — play on your schedule, climb the ladder, earn ranking points.",
      },
      { property: "og:title", content: "ILWIR Compete · Flex Leagues" },
      {
        property: "og:description",
        content:
          "Pick-up ladders for tennis, padel & badminton. Rated matches, anti-grind caps, real ranking.",
      },
      { property: "og:url", content: "https://ilwirsports.app/compete" },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/compete" }],
  }),
    errorComponent: ({ error }) => (
      <div className="p-6 text-center text-sm text-muted-foreground">
        Couldn&apos;t load Compete — please try again.
        {/* RT-03: raw loader messages can carry backend internals; DEV only. */}
        {import.meta.env?.DEV && (
          <pre className="mx-auto mt-2 max-w-full overflow-hidden text-[10px]">
            {(error as Error).message}
          </pre>
        )}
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
  /** Players for a Flex ladder, TEAMS for a Team League season. The two
   *  products count different things, so the card says which. */
  entrant_count: number;
};

function CompetePage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const fetchPublicFlexPlayers = useServerFn(getPublicFlexPlayers);
  const { data, isLoading } = useQuery({
    queryKey: ["compete-hub-v2"],
    queryFn: async (): Promise<Row[]> => {
      const { data: seasons, error } = await supabase
        .from("league_seasons")
        .select(
          `
          id, name, status, entry_fee_cents, currency, starts_at, ends_at,
          league:leagues!inner(id, name, format, sport, organizer_user_id)
        `,
        )
        .in("status", ["open", "active"])
        .order("starts_at", { ascending: true });
      if (error) throw error;

      // Every season, not only the ladder. This filtered to
      // `flex_singles`/`flex_doubles` and dropped the rest on the floor, so an
      // ILWIR Team League season that was OPEN FOR REGISTRATION never appeared
      // under "Open to join" on the one page named /compete. The gateway tile
      // pointed at /leagues, but the hub's own listing behaved as though team
      // seasons did not exist.
      const rows = (seasons ?? []) as any[];

      // Entrants come from two different places. A flex season counts
      // flex_players; a team season counts registered teams. Counting only the
      // former would have rendered every team season as "0 players" — worse
      // than no number, because it reads as nobody signed up.
      const flexIds = rows.filter((s) => leagueTier(s.league?.format) === "flex").map((s) => s.id);
      const teamIds = rows.filter((s) => leagueTier(s.league?.format) === "team").map((s) => s.id);
      const teamSeasonIds = new Set(teamIds);
      const counts = new Map<string, number>();
      const tally = (list: Array<{ season_id: string }> | null) => {
        for (const r of list ?? []) counts.set(r.season_id, (counts.get(r.season_id) ?? 0) + 1);
      };
      await Promise.all([
        flexIds.length
          ? Promise.all(flexIds.map((seasonId) => fetchPublicFlexPlayers({ data: { seasonId } })))
              .then((groups) => tally(groups.flat()))
          : Promise.resolve(),
        // Deliberately not a direct read of the teams table. Since
        // 20260720170000 its only SELECT policy is
        // `captain_user_id = auth.uid()`, so a direct count would return the
        // viewer's OWN teams and nothing else — a 12-team season rendering
        // "0 teams" to everyone, and "1 team" to a captain. No unit test can
        // see that; only the policy can. `list_public_league_teams` is the
        // SECURITY DEFINER projection built for public surfaces.
        teamIds.length
          ? supabase
              .rpc("list_public_league_teams", {})
              .then(({ data }) =>
                tally(
                  ((data ?? []) as Array<{ season_id: string }>).filter((t) =>
                    teamSeasonIds.has(t.season_id),
                  ),
                ),
              )
          : Promise.resolve(),
      ]);

      return rows.map((s: any) => ({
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
        entrant_count: counts.get(s.id) ?? 0,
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
  const allRows = Array.from(new Map((data ?? []).map((row) => [row.season_id, row])).values());
  const ilwirRows = allRows.filter((r) => !r.organizer_user_id);
  const communityRows = thirdPartyVisible ? allRows.filter((r) => !!r.organizer_user_id) : [];
  const showComingSoon = !thirdPartyVisible || communityRows.length === 0;
  const live = ilwirRows.filter((r) => r.status === "active");
  const open = ilwirRows.filter((r) => r.status !== "active");
  const communityLive = communityRows.filter((r) => r.status === "active");
  const communityOpen = communityRows.filter((r) => r.status !== "active");

  const capFn = useServerFn(getMyOrganizerCapability);
  const { data: cap } = useQuery({
    queryKey: ["my-organizer-capability"],
    queryFn: () =>
      capFn({ data: {} as any }).catch(() => ({
        canOrganize: false,
        isAdmin: false,
        reason: "anon",
      })),
    enabled: !!user,
    staleTime: 60_000,
  });
  const canOrganize = !!(cap as any)?.canOrganize;
  const [createKind, setCreateKind] = useState<"league" | "tournament" | null>(null);

  // The club a player calls home, shown as one rail on the gateway. Read
  // straight from RLS ("club_members read" = authenticated), first membership
  // wins — a player with several clubs still has one card to tap.
  const { data: myClub } = useQuery({
    enabled: !!user,
    queryKey: ["my-club-brief", user?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("club_members")
        .select("role, club:clubs(id, name, logo_url, listing_kind)")
        .eq("user_id", user!.id);
      const eligible = (data ?? []).find((m: any) =>
        qualifiesAsMyClub({ role: m.role, club: m.club }),
      );
      return (
        (eligible?.club as { id: string; name: string; logo_url: string | null } | undefined) ?? null
      );
    },
    staleTime: 60_000,
  });
  const snapshotFn = useServerFn(getMyCompeteSnapshot);
  const {
    data: snapshot,
    isLoading: isSnapLoading,
    isFetching: isSnapFetching,
    refetch: refetchSnapshot,
    dataUpdatedAt: snapUpdatedAt,
  } = useQuery({
    queryKey: ["compete-snapshot", user?.id],
    queryFn: () => snapshotFn(),
    enabled: !!user,
    staleTime: 60_000,
  });
  const [snapStatus, setSnapStatus] = useState<string | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    },
    [],
  );
  const handleRefreshSnapshot = useOnceAction(async () => {
    if (isSnapFetching) return;
    if (statusTimerRef.current) {
      clearTimeout(statusTimerRef.current);
      statusTimerRef.current = null;
    }
    setSnapStatus("Updating…");
    const result = await refetchSnapshot();
    if (result.error) {
      const err = result.error as Error;
      const errMessage = err?.message ?? "Please try again in a moment.";
      setSnapStatus("Couldn't refresh");
      toast.error("Couldn't refresh your compete snapshot", {
        description: errMessage,
        id: "compete-snapshot-refresh-error",
        duration: 5000,
      });
      void reportClientError({
        source: "compete.refresh-snapshot",
        message: errMessage,
        stack: err?.stack ?? null,
        route: "/compete",
        context: {
          userId: user?.id ?? null,
          hasPriorSnapshot: !!snapshot,
          divisionCode: snapshot?.myPlayer?.divisionCode ?? null,
          online: typeof navigator !== "undefined" ? navigator.onLine : null,
          netType:
            typeof navigator !== "undefined"
              ? ((navigator as Navigator & { connection?: { effectiveType?: string } }).connection
                  ?.effectiveType ?? null)
              : null,
          ua: typeof navigator !== "undefined" ? navigator.userAgent : null,
          ts: new Date().toISOString(),
        },
      });
    } else {
      setSnapStatus("Updated just now");
    }
    statusTimerRef.current = setTimeout(() => setSnapStatus(null), 2500);
  }, 600);
  void snapUpdatedAt;

  return (
    <div className="mx-auto min-h-screen max-w-3xl overflow-x-hidden bg-background pb-[calc(var(--bottom-nav-h)+1.25rem)]">
      <div className="sticky top-0 z-20 flex items-center gap-2 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md">
        <BackButton fallbackTo="/" />
        <h1 className="font-display text-sm font-bold text-pearl">{t("home.compete.label")}</h1>
      </div>
      <div className="px-4 pt-4">
        {/* ── COMPETE HERO ── */}
        <div className="relative mb-6 overflow-hidden rounded-3xl border border-emerald-core/30 bg-gradient-to-br from-[oklch(0.13_0.04_158)] via-card to-[oklch(0.11_0.03_155)] p-6 shadow-[0_8px_40px_-12px_oklch(0.45_0.16_160_/_0.4)]">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full blur-3xl"
            style={{ background: "oklch(0.45 0.16 160 / 0.15)" }}
          />
          <p className="relative flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.32em] text-emerald-glow">
            <span aria-hidden>⚡</span> {t("home.compete.label")}
          </p>
          <h1 className="relative mt-1.5 font-display text-[26px] font-black leading-[1.05] text-pearl">
            {t("home.compete.title")}
          </h1>
          <p className="relative mt-1.5 text-[13px] text-mist/80 leading-relaxed">
            {t("home.compete.description")}
          </p>
          {canOrganize && (
            <div className="relative mt-3 flex flex-wrap items-center gap-2">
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
              <Link
                to="/me/organizing"
                className="text-[11px] text-muted-foreground hover:text-pearl underline-offset-2 hover:underline ml-1"
              >
                My organizing
              </Link>
            </div>
          )}
        </div>

        {/* Without the organizer capability the create controls simply vanish,
            with nothing to say who does make these. Renders only in that case —
            "how a season works" is already <LeagueSeasonExplainer /> below. */}
        <CompeteGuide canOrganize={canOrganize} />

        {/* ── PERSONAL CARDS ── */}
        {user && (isSnapLoading || (isSnapFetching && !snapshot)) && (
          <div
            className="mb-6 grid grid-cols-2 gap-3"
            aria-busy="true"
            aria-label="Loading your compete snapshot"
          >
            <div className="h-[108px] animate-pulse rounded-2xl border border-border bg-card/60" />
            <div className="h-[108px] animate-pulse rounded-2xl border border-emerald-core/20 bg-card/60" />
          </div>
        )}
        {/* `!snapshot?.myPlayer` alone was the gate here, and myPlayer only ever
            described a FLEX division. A captain who had registered a squad,
            paid the entry and had a fixture on Saturday opened /compete and
            read "You're not in a division yet — Join a Flex League season to
            get matched". They were competing; the hub simply had not looked at
            the roster table. */}
        {user && !isSnapLoading && !snapshot?.myPlayer && !snapshot?.myTeam && (
          <div className="mb-6 rounded-2xl border border-dashed border-emerald-core/30 bg-card/50 p-5 text-center">
            <p className="font-display text-sm font-bold text-pearl">
              {t("compete.notInDivision.title")}
            </p>
            <p className="mt-1 text-[12px] text-mist">
              {t("compete.notInDivision.subtitle")}
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <Link
                to="/leagues"
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-core/20 hover:bg-emerald-core/30 text-emerald-glow px-3 py-1.5 text-[12px] font-semibold transition-colors"
              >
                <Trophy className="size-3.5" /> Join a division
              </Link>
              {canOrganize && (
                <button
                  type="button"
                  onClick={() => setCreateKind("league")}
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 hover:bg-primary/25 text-primary px-3 py-1.5 text-[12px] font-semibold transition-colors"
                >
                  <Plus className="size-3.5" /> Start a league
                </button>
              )}
            </div>
          </div>
        )}
        {/* Current club rail — the gateway answers "who am I playing for?"
            before it answers "what can I join?". Renders only with a real
            membership; a player between clubs simply sees no rail. */}
        {user && myClub && (
          <motion.div
            whileTap={{ scale: 0.98 }}
            transition={{ type: "spring", duration: 0.3, bounce: 0 }}
            className="mb-3"
          >
            <Link
              to="/clubs/$clubId"
              params={{ clubId: myClub.id }}
              className="flex items-center gap-3 rounded-2xl border border-gold/25 bg-gradient-to-r from-gold/10 via-card/60 to-card/40 px-4 py-3"
            >
              {myClub.logo_url ? (
                <img
                  src={myClub.logo_url}
                  alt=""
                  className="size-9 shrink-0 rounded-xl object-cover outline outline-1 outline-white/10"
                />
              ) : (
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gold/15 font-display text-sm font-bold text-gold outline outline-1 outline-white/10">
                  {myClub.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-[9px] font-bold uppercase tracking-[0.28em] text-gold/70">
                  Your club
                </span>
                <span className="block truncate font-display text-sm font-bold text-pearl">
                  {myClub.name}
                </span>
              </span>
              <ArrowRight className="size-4 shrink-0 text-mist" />
            </Link>
          </motion.div>
        )}
        {/* Your team — the Team League counterpart of the division card
            below. It carries the next fixture with it, because a squad player's
            first question on this page is "who do we play, and when". */}
        {snapshot?.myTeam?.leagueId && (
          <motion.div
            whileTap={{ scale: 0.98 }}
            transition={{ type: "spring", duration: 0.3, bounce: 0 }}
            className="mb-6"
          >
            <Link
              to="/leagues/$leagueId/team/$teamId"
              params={{
                leagueId: snapshot.myTeam.leagueId,
                teamId: snapshot.myTeam.teamId,
              }}
              className="flex items-center gap-3.5 rounded-2xl border border-emerald-core/30 bg-gradient-to-r from-emerald-core/12 via-card/70 to-card/40 px-4 py-3.5"
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-core/15 outline outline-1 outline-emerald-core/25">
                <Shield className="size-5 text-emerald-glow" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[9px] font-bold uppercase tracking-[0.28em] text-emerald-glow/70">
                  Your team
                </span>
                <span className="block truncate font-display text-sm font-bold text-pearl">
                  {snapshot.myTeam.teamName}
                </span>
                <span className="block truncate text-[11px] text-mist">
                  {snapshot.nextFixture
                    ? `vs ${snapshot.nextFixture.opponent_name ?? "TBC"}${
                        snapshot.nextFixture.scheduled_at
                          ? ` · ${new Date(snapshot.nextFixture.scheduled_at).toLocaleDateString(
                              "en-MY",
                              {
                                weekday: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              },
                            )}`
                          : " · time TBC"
                      }`
                    : `${snapshot.myTeam.leagueName} · no fixture scheduled yet`}
                </span>
              </span>
              <ArrowRight className="size-4 shrink-0 text-emerald-glow/70" />
            </Link>
          </motion.div>
        )}
        {snapshot?.myPlayer && (
          <div className="mb-6 grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-border bg-card/70 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[9px] font-bold uppercase tracking-[0.28em] text-mist">
                  Your next match
                </p>
                <button
                  type="button"
                  onClick={handleRefreshSnapshot}
                  disabled={isSnapFetching}
                  aria-label="Refresh next match"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-full text-mist hover:text-pearl hover:bg-pearl/5 disabled:opacity-50 transition-colors"
                >
                  <RefreshCw className={`size-3 ${isSnapFetching ? "animate-spin" : ""}`} />
                </button>
              </div>
              {snapshot.nextMatch ? (
                <>
                  <p className="mt-1.5 font-display text-sm font-bold text-pearl line-clamp-1">
                    vs {snapshot.nextMatch.opponent_display_name ?? "Opponent"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-mist">
                    {snapshot.nextMatch.scheduled_at
                      ? new Date(snapshot.nextMatch.scheduled_at).toLocaleDateString("en-MY", {
                          weekday: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "TBD"}
                  </p>
                  {snapshot.nextMatch.venue_name && (
                    <p className="mt-0.5 text-[10px] text-mist truncate">
                      {snapshot.nextMatch.venue_name}
                    </p>
                  )}
                </>
              ) : (
                <>
                  <p className="mt-1.5 font-display text-sm font-bold text-pearl">
                    No upcoming matches
                  </p>
                  <p className="mt-0.5 text-[10px] text-mist">Propose one to a division rival</p>
                </>
              )}
              {snapStatus && (
                <p className="mt-1.5 text-[10px] text-emerald-glow/80" role="status">
                  {snapStatus}
                </p>
              )}
            </div>
            <div className="rounded-2xl border border-emerald-core/30 bg-gradient-to-br from-emerald-core/10 to-card/60 p-4">
              <p className="text-[9px] font-bold uppercase tracking-[0.28em] text-emerald-glow/70">
                Your division
              </p>
              <p className="mt-1.5 font-display text-2xl font-black text-pearl">
                {snapshot.myPlayer.divisionCode}
              </p>
              <div className="mt-0.5 flex items-baseline gap-1.5">
                {snapshot.myPlayer.rank && (
                  <span className="text-[13px] font-bold text-emerald-glow">
                    #{snapshot.myPlayer.rank}
                  </span>
                )}
                <span className="text-[11px] text-mist">Rating {snapshot.myPlayer.rating}</span>
              </div>
              <p className="mt-0.5 text-[10px] text-mist truncate">
                {snapshot.myPlayer.leagueName}
              </p>
              {/* T071: withdraw before the first played match. Played matches
                  are history — the button vanishes once one exists. */}
              {snapshot.myPlayer.seasonId && !snapshot.myPlayer.hasPlayedMatch && (
                <WithdrawFlexButton
                  seasonId={snapshot.myPlayer.seasonId}
                  onDone={() => void refetchSnapshot()}
                />
              )}
            </div>
          </div>
        )}

        {/* ── BENTO NAVIGATION HUB ── */}
        <div className="mb-6">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[10px] font-bold uppercase tracking-[0.26em] text-mist">
              The /compete hub
            </p>
            <span className="text-[10px] text-mist">→</span>
          </div>
          {/* grid-cols-1 + min-w-0 on every item, not just `grid`. A grid
              item's default `min-width: auto` refuses to shrink below its
              content's min-content width, and each card holds a nowrap
              `truncate` line ("Tennis · Padel · Badminton · Pickleball —
              singles & doubles"). The track grew to fit that string, so at
              375px the cards measured 414px and the chevron on every one of
              them was cut off the right edge. body has overflow-x:hidden, so
              it clipped silently instead of scrolling — which is exactly why
              this survived a visual pass. */}
          <div className="grid grid-cols-1 gap-2.5">
            {/* Three gateways, one verb each. Emerald for the individual
                grind, emerald-gold for the squad season, gold for the
                single weekend. Full-width rows: at 375px a three-up tile
                crushes "Football 11v11 · Futsal 5v5" into soup. */}
            <motion.div
              className="min-w-0"
              whileTap={{ scale: 0.98 }}
              transition={{ type: "spring", duration: 0.3, bounce: 0 }}
            >
              <a
                href="#ilwir-premier"
                className="group flex items-center gap-3.5 overflow-hidden relative rounded-2xl border border-emerald-core/30 bg-gradient-to-br from-emerald-core/12 via-card/70 to-card/40 p-4 transition-colors hover:border-emerald-core/60"
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute -right-8 -top-8 size-24 rounded-full bg-emerald-core/15 blur-2xl"
                />
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-core/15 outline outline-1 outline-emerald-core/25">
                  <span aria-hidden className="text-lg leading-none">{sportIcon("padel")}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-[14px] font-bold tracking-tight text-pearl">
                    {t("compete.gateway.flex.title")}
                  </span>
                  <span className="block truncate text-[11px] text-mist">
                    {t("compete.gateway.flex.subtitle")}
                  </span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-emerald-glow/70 transition-transform group-hover:translate-x-0.5" />
              </a>
            </motion.div>
            {/* Team Leagues used to be a locked tile that opened a panel saying
                the flow "is still being prepared". It was not: a season can be
                created, teams register and pay, fixtures generate, the DB
                trigger recomputes the division table, and closeLeagueSeason
                cuts the playoff. What was missing was a way to SEE them --
                /leagues did not project `format`, so a team season and a flex
                ladder rendered as the same anonymous row. That is fixed, so the
                lock has nothing left to protect. */}
            <motion.div
              className="min-w-0"
              whileTap={{ scale: 0.98 }}
              transition={{ type: "spring", duration: 0.3, bounce: 0 }}
            >
              <Link
                to="/leagues"
                className="group flex items-center gap-3.5 overflow-hidden relative rounded-2xl border border-emerald-core/30 bg-gradient-to-br from-emerald-core/12 via-gold/6 to-card/40 p-4 transition-colors hover:border-gold/50"
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute -right-8 -top-8 size-24 rounded-full bg-gold/10 blur-2xl"
                />
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gold/12 outline outline-1 outline-gold/25">
                  <span aria-hidden className="text-lg leading-none">{sportIcon("football")}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-[14px] font-bold tracking-tight text-pearl">
                    Team League
                  </span>
                  <span className="block truncate text-[11px] text-mist">
                    Football 11v11 · Futsal 5v5
                  </span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-gold/70 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </motion.div>
            <motion.div
              className="min-w-0"
              whileTap={{ scale: 0.98 }}
              transition={{ type: "spring", duration: 0.3, bounce: 0 }}
            >
              <Link
                to="/tournaments"
                className="group flex items-center gap-3.5 overflow-hidden relative rounded-2xl border border-gold/30 bg-gradient-to-br from-gold/12 via-card/70 to-card/40 p-4 transition-colors hover:border-gold/60"
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute -right-8 -top-8 size-24 rounded-full bg-gold/15 blur-2xl"
                />
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gold/15 outline outline-1 outline-gold/25">
                  <Trophy className="size-5 text-gold" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-[14px] font-bold tracking-tight text-pearl">
                    Tournaments
                  </span>
                  <span className="block truncate text-[11px] text-mist">
                    Elimination brackets · Live scores · MVP voting
                  </span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-gold/70 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </motion.div>
          </div>
          {/* One line that says what the three tiles above actually are. The
              hub previously explained itself only when you tapped the locked
              tile, so the single piece of orientation on the page was hidden
              behind the one control that went nowhere. */}
          <p className="mt-3 text-left text-[11px] leading-relaxed text-mist" dir="ltr">
            <span className="font-semibold text-pearl">Pick your format.</span> Flex is a rated
            ladder you climb match by match, on your own schedule. A Team League is a fixed season:
            you field a squad, play a fixture list, and the table decides the playoff. A Tournament
            is one weekend, one bracket, one winner.
          </p>
        </div>

        <LeagueSeasonExplainer />

        <div id="ilwir-premier" />

        <Section
          title="ILWIR Premier · Live now"
          icon={<DiamondIcon className="size-4 text-emerald-glow" />}
          empty="Nothing is live this moment. Flex Leagues are fed by your rated matches; team seasons open before they start."
          emptyCta={
            <Link
              to="/sessions"
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-core/15 px-4 py-2 text-[11px] font-semibold text-emerald-glow transition hover:bg-emerald-core/25"
            >
              Play a rated session →
            </Link>
          }
        >
          {!isLoading && live.map((r) => <LeagueCard key={r.season_id} r={r} />)}
        </Section>

        <Section
          title="ILWIR Premier · Open to join"
          icon={<Trophy className="size-4 text-gold" />}
          empty="No open season to join yet. New seasons drop here first — keep climbing your XP."
          emptyCta={
            <Link
              to="/leaderboards"
              className="inline-flex items-center gap-1.5 rounded-full bg-gold/15 px-4 py-2 text-[11px] font-semibold text-gold transition hover:bg-gold/25"
            >
              See the XP leaderboard →
            </Link>
          }
        >
          {!isLoading && open.map((r) => <LeagueCard key={r.season_id} r={r} />)}
        </Section>

        <section className="mb-7">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-pearl mb-2">
            <Trophy className="size-4 text-emerald-glow" /> Club competitions
          </h2>
          {!isLoading && (communityLive.length > 0 || communityOpen.length > 0) && (
            <div className="grid gap-2.5 mb-3">
              {communityLive.map((r) => (
                <LeagueCard key={r.season_id} r={r} />
              ))}
              {communityOpen.map((r) => (
                <LeagueCard key={r.season_id} r={r} />
              ))}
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
          onOpenChange={(v) => {
            if (!v) setCreateKind(null);
          }}
          kind={createKind ?? "league"}
        />
      </div>
      <FivePillarsFooter />
    </div>
  );
}

function Section({
  title,
  icon,
  empty,
  emptyCta,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  empty: string;
  /** Optional next-step rendered under the empty message so an empty section
   *  guides the player instead of dead-ending. */
  emptyCta?: React.ReactNode;
  children: React.ReactNode;
}) {
  const arr = Array.isArray(children) ? children.filter(Boolean) : children ? [children] : [];
  return (
    <section className="mb-7">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-pearl mb-2">
        {icon}
        {title}
      </h2>
      {arr.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border/70 bg-card/40 p-5 text-center">
          <p className="text-[12px] text-muted-foreground">{empty}</p>
          {emptyCta}
        </div>
      ) : (
        <div className="grid min-w-0 gap-2.5">{arr}</div>
      )}
    </section>
  );
}

/**
 * Spec 015 T071 / FR-H01 — self withdraw before the first played match.
 * Confirm-gated with the honest forfeit warning (paid entry fees are not
 * refunded — withdrawFlexEntry voids open matches and flips the row).
 */
function WithdrawFlexButton({ seasonId, onDone }: { seasonId: string; onDone: () => void }) {
  const fn = useServerFn(withdrawFlexEntry);
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        if (
          !window.confirm(
            "Withdraw from this season? Your open matches will be voided and any paid entry fee is forfeited. This cannot be undone.",
          )
        ) {
          return;
        }
        setBusy(true);
        try {
          await fn({ data: { season_id: seasonId } });
          toast.success("Withdrawn from the season");
          onDone();
        } catch (e) {
          toast.error("Couldn't withdraw", { description: (e as Error)?.message });
        } finally {
          setBusy(false);
        }
      }}
      className="mt-2 inline-flex min-h-[44px] items-center rounded-xl border border-border px-3 text-[11px] font-semibold text-mist hover:text-rose-200 disabled:opacity-50"
    >
      {busy ? "Withdrawing…" : "Withdraw from season"}
    </button>
  );
}

function LeagueCard({ r }: { r: Row }) {
  // `league_format` was projected all along and read by exactly one ternary:
  // `format === "flex_doubles" ? "Doubles" : "Singles"`. Every value that was
  // not flex_doubles rendered as "Singles", so the moment a team season
  // reached this card it would have announced itself as "Football · Singles".
  const tier = leagueTier(r.league_format);
  const entrantNoun = tier === "team" ? "team" : "player";
  const fee = r.entry_fee_cents
    ? new Intl.NumberFormat("en-MY", {
        style: "currency",
        currency: (r.currency ?? "MYR").toUpperCase(),
        maximumFractionDigits: 0,
      }).format(r.entry_fee_cents / 100)
    : "Free";
  return (
    <Link
      to="/leagues/$leagueId"
      params={{ leagueId: r.league_id }}
      className="block min-w-0 max-w-full rounded-2xl border border-border bg-card/70 p-3.5 transition-colors hover:border-primary/40"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
            <span>{r.sport ?? "Sport"}</span>
            <span>·</span>
            <span>{leagueFormatShort(r.league_format)}</span>
            {r.status === "active" && (
              <span className="ml-1 rounded-full bg-emerald-glow/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-glow">
                LIVE
              </span>
            )}
          </div>
          <h3 className="font-display text-base font-bold text-pearl mt-0.5 truncate">
            {r.league_name}
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
            Season · {r.season_name}
          </p>
          <div className="mt-2 flex items-center gap-3 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Users className="size-3" />
              <span>{r.entrant_count} {r.entrant_count === 1 ? entrantNoun : `${entrantNoun}s`}</span>
            </span>
            <span>·</span>
            <span className={r.entry_fee_cents ? "text-amber-300" : "text-emerald-glow"}>
              {fee}
            </span>
          </div>
        </div>
        <ArrowRight className="size-4 shrink-0 text-muted-foreground mt-1" />
      </div>
    </Link>
  );
}
