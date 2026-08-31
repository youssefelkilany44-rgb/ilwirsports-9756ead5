/**
 * FlexActivityFeed — Step 19v2 4b: premium activity feed for a flex season.
 *
 * Reads confirmed `flex_match_results` joined with `flex_matches` + profiles +
 * `flex_rating_history` to render entries like:
 *   "Yusuf def. Imran 6-4 6-2 · +18 rating"
 *
 * Reactions are persisted in the `flex_feed_reactions` table (RLS-protected,
 * one row per user/match/emoji). A Supabase realtime subscription keeps
 * counts in sync across devices so two users see each other's reactions live.
 *
 * Share-to-story renders the entry into an offscreen canvas → PNG and routes
 * through `shareImageWithCaption` (save-first, then native/Web Share Sheet
 * with the IG Stories deep-link path).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { goBackOr } from "@/lib/safe-back";
import { RefreshCw, Share2, TrendingUp, Wifi } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { shareImageWithCaption } from "@/lib/native-share";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { useUserId } from "@/hooks/use-user-id";

const REACTIONS = ["🔥", "👏", "💪", "🏆"] as const;
type Emoji = (typeof REACTIONS)[number];

type FeedEntry = {
  matchId: string;
  resultId: string;
  confirmedAt: string;
  winnerId: string;
  loserId: string;
  setsLabel: string;
  winnerDelta: number | null;
  winner: { display_name: string | null; avatar_url: string | null; display_tier: string | null };
  loser: { display_name: string | null; avatar_url: string | null; display_tier: string | null };
};

type ReactionRow = { match_id: string; user_id: string; emoji: string };

export function FlexActivityFeed({
  seasonId,
  divisionId,
  leagueName,
}: {
  seasonId: string | null;
  divisionId: string | null;
  leagueName: string;
}) {
  const [tick, setTick] = useState(0);
  const navigate = useNavigate();

  const {
    data: entries = [],
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["flex-feed", seasonId, divisionId, tick],
    enabled: !!seasonId,
    retry: 1,
    queryFn: async (): Promise<FeedEntry[]> => {
      if (!seasonId) return [];
      let mq = supabase
        .from("flex_matches")
        .select("id, side_a_player_id, side_b_player_id, division_id")
        .eq("season_id", seasonId);
      if (divisionId) mq = mq.eq("division_id", divisionId);
      const { data: matches, error: matchErr } = await mq;
      if (matchErr) throw matchErr;
      const matchIds = (matches ?? []).map((m: any) => m.id);
      if (!matchIds.length) return [];

      const { data: results, error: resErr } = await supabase
        .from("flex_match_results")
        .select("id, match_id, winner_side, sets, confirmed_at, status")
        .in("match_id", matchIds)
        // Both settled states. A result the 48-hour runner auto-confirmed is
        // already in the standings and already moved both players' ratings —
        // filtering it out here meant the feed silently skipped every match
        // whose opponent never answered, which is exactly the match a player
        // goes looking for.
        .in("status", ["confirmed", "auto_confirmed"])
        .not("confirmed_at", "is", null)
        .order("confirmed_at", { ascending: false })
        .limit(50);
      if (resErr) throw resErr;
      if (!results?.length) return [];

      const userIds = Array.from(
        new Set(
          (matches ?? [])
            .flatMap((m: any) => [m.side_a_player_id, m.side_b_player_id])
            .filter(Boolean),
        ),
      );
      const [profRes, histRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, display_name, avatar_url, display_tier")
          .in("id", userIds),
        supabase
          .from("flex_rating_history")
          .select("user_id, match_id, rating_before, rating_after")
          .in("match_id", matchIds),
      ]);
      if (profRes.error) throw profRes.error;
      if (histRes.error) throw histRes.error;
      const profs = profRes.data;
      const history = histRes.data;
      const profMap: Record<string, any> = {};
      (profs ?? []).forEach((p: any) => {
        profMap[p.id] = p;
      });
      const histMap: Record<string, { before: number; after: number }> = {};
      (history ?? []).forEach((h: any) => {
        histMap[`${h.match_id}:${h.user_id}`] = {
          before: Number(h.rating_before),
          after: Number(h.rating_after),
        };
      });
      const matchMap: Record<string, any> = {};
      (matches ?? []).forEach((m: any) => {
        matchMap[m.id] = m;
      });

      return results
        .map((r: any): FeedEntry | null => {
          const m = matchMap[r.match_id];
          if (!m) return null;
          const winnerId = r.winner_side === "a" ? m.side_a_player_id : m.side_b_player_id;
          const loserId = r.winner_side === "a" ? m.side_b_player_id : m.side_a_player_id;
          if (!winnerId || !loserId) return null;
          const setsArr: Array<{ a: number; b: number }> = Array.isArray(r.sets) ? r.sets : [];
          const setsLabel = setsArr
            .map((s) => (r.winner_side === "a" ? `${s.a}-${s.b}` : `${s.b}-${s.a}`))
            .join(" ");
          const h = histMap[`${r.match_id}:${winnerId}`];
          const delta = h ? Math.round(h.after - h.before) : null;
          return {
            matchId: m.id,
            resultId: r.id,
            confirmedAt: r.confirmed_at,
            winnerId,
            loserId,
            setsLabel,
            winnerDelta: delta,
            winner: profMap[winnerId] ?? {},
            loser: profMap[loserId] ?? {},
          };
        })
        .filter(Boolean) as FeedEntry[];
    },
  });

  useEffect(() => {
    if (!seasonId) return;
    return createSafeChannel(`flex-feed-${seasonId}`, (ch) =>
      ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "flex_match_results" },
        () => {
          setTick((t) => t + 1);
          refetch();
        },
      ),
    );
  }, [seasonId, refetch]);

  const myId = useUserId();
  const queryClient = useQueryClient();
  const matchIds = useMemo(() => entries.map((e) => e.matchId), [entries]);
  const matchIdsKey = matchIds.join(",");

  const { data: reactions = [] } = useQuery({
    queryKey: ["flex-feed-reactions", matchIdsKey],
    enabled: matchIds.length > 0,
    queryFn: async (): Promise<ReactionRow[]> => {
      if (!matchIds.length) return [];
      const { data } = await supabase
        .from("flex_feed_reactions")
        .select("match_id, user_id, emoji")
        .in("match_id", matchIds);
      return (data ?? []) as ReactionRow[];
    },
  });

  // Aggregate counts + my-set per match
  const byMatch = useMemo(() => {
    const counts: Record<string, Record<Emoji, number>> = {};
    const mine: Record<string, Set<Emoji>> = {};
    for (const r of reactions) {
      const em = r.emoji as Emoji;
      if (!REACTIONS.includes(em)) continue;
      counts[r.match_id] ??= { "🔥": 0, "👏": 0, "💪": 0, "🏆": 0 };
      counts[r.match_id][em] = (counts[r.match_id][em] ?? 0) + 1;
      if (myId && r.user_id === myId) {
        mine[r.match_id] ??= new Set();
        mine[r.match_id].add(em);
      }
    }
    return { counts, mine };
  }, [reactions, myId]);

  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firstSyncRef = useRef(true);

  useEffect(() => {
    if (!matchIds.length) return;
    return createSafeChannel(`flex-feed-rx-${seasonId ?? "all"}`, (ch) =>
      ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "flex_feed_reactions" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["flex-feed-reactions", matchIdsKey] });
          if (firstSyncRef.current) {
            firstSyncRef.current = false;
            return;
          }
          setSyncedAt(Date.now());
          if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
          syncTimerRef.current = setTimeout(() => setSyncedAt(null), 2000);
        },
      ),
    );
  }, [matchIdsKey, seasonId, queryClient, matchIds.length]);

  if (!seasonId) {
    return (
      <div className="px-4 mt-6 text-sm text-muted-foreground">
        Activity will appear here once a season is open.
      </div>
    );
  }
  if (isLoading) return <FeedLoadingSkeleton />;
  if (isError) {
    const msg = error instanceof Error ? error.message : "Couldn't load activity";
    return (
      <div className="px-4 mt-5" role="alert" aria-live="assertive">
        <div className="rounded-2xl border border-destructive/40 bg-destructive/5 p-6 text-center">
          <div className="text-sm font-semibold text-destructive">Couldn't load activity</div>
          <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed max-w-sm mx-auto">
            {msg}
          </p>
          <div className="mt-4 flex items-center justify-center">
            <button
              onClick={() => refetch()}
              disabled={isFetching}
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-glow/40 bg-emerald-glow/10 px-3 py-1.5 text-xs font-semibold text-emerald-glow disabled:opacity-60"
              aria-label="Retry loading activity feed"
            >
              <RefreshCw className={`size-3.5 ${isFetching ? "animate-spin" : ""}`} aria-hidden />
              {isFetching ? "Retrying…" : "Retry"}
            </button>
          </div>
        </div>
      </div>
    );
  }
  if (!entries.length) {
    return (
      <div className="px-4 mt-5">
        <div
          role="status"
          aria-label="No confirmed match results yet"
          className="rounded-2xl border border-dashed border-border bg-card/30 p-6 text-center"
        >
          <div className="text-sm font-semibold">No confirmed results yet</div>
          <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed max-w-sm mx-auto">
            Every confirmed match shows up here with rating changes, reactions, and a one-tap share
            to your story.
          </p>
          <div className="mt-4 flex items-center justify-center gap-2">
            <button
              onClick={() => refetch()}
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-glow/40 bg-emerald-glow/10 px-3 py-1.5 text-xs font-semibold text-emerald-glow"
              aria-label="Refresh activity feed"
            >
              <RefreshCw className="size-3.5" aria-hidden /> Refresh
            </button>
            <button
              onClick={() => goBackOr(() => navigate({ to: "/leagues" }))}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-muted-foreground"
            >
              Go back
            </button>
          </div>
        </div>
      </div>
    );
  }

  const toggleReaction = async (matchId: string, em: Emoji) => {
    if (!myId) return;
    const hasMine = byMatch.mine[matchId]?.has(em) ?? false;
    if (hasMine) {
      await supabase
        .from("flex_feed_reactions")
        .delete()
        .eq("match_id", matchId)
        .eq("user_id", myId)
        .eq("emoji", em);
    } else {
      await supabase
        .from("flex_feed_reactions")
        .insert({ match_id: matchId, user_id: myId, emoji: em });
    }
    queryClient.invalidateQueries({ queryKey: ["flex-feed-reactions", matchIdsKey] });
  };

  return (
    <div className="px-4 mt-5 space-y-3">
      <div
        aria-live="polite"
        aria-atomic="true"
        className={`flex items-center justify-end transition-opacity ${syncedAt ? "opacity-100" : "opacity-0 pointer-events-none h-0"}`}
      >
        {syncedAt && (
          <span
            data-testid="flex-feed-synced"
            role="status"
            title={`Reactions synced ${new Date(syncedAt).toLocaleTimeString()}`}
            aria-label={`Reactions updated at ${new Date(syncedAt).toLocaleTimeString()}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-glow/40 bg-emerald-glow/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-glow animate-pulse"
          >
            <Wifi className="size-3" aria-hidden /> Reactions updated
            <span className="sr-only"> at {new Date(syncedAt).toLocaleTimeString()}</span>
          </span>
        )}
      </div>
      {entries.map((e) => (
        <FeedCard
          key={e.resultId}
          entry={e}
          leagueName={leagueName}
          counts={byMatch.counts[e.matchId] ?? { "🔥": 0, "👏": 0, "💪": 0, "🏆": 0 }}
          mine={byMatch.mine[e.matchId] ?? new Set()}
          canReact={!!myId}
          onToggle={(em) => toggleReaction(e.matchId, em)}
        />
      ))}
    </div>
  );
}

function FeedLoadingSkeleton() {
  return (
    <div
      className="px-4 mt-5 space-y-3"
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label="Loading activity feed"
    >
      <span className="sr-only">Loading match results, profiles, and rating history…</span>
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} aria-hidden="true" className="rounded-2xl border border-border bg-card/40 p-3">
          <div className="flex items-start gap-3">
            <div className="size-9 rounded-full bg-muted/40 animate-pulse" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-3.5 w-3/4 rounded bg-muted/40 animate-pulse" />
              <div className="h-3 w-1/2 rounded bg-muted/30 animate-pulse" />
            </div>
            <div className="size-7 rounded-full bg-muted/40 animate-pulse" />
          </div>
          <div className="mt-3 flex items-center justify-between">
            <div className="flex gap-1.5">
              {Array.from({ length: 4 }).map((_, j) => (
                <div key={j} className="h-6 w-10 rounded-full bg-muted/30 animate-pulse" />
              ))}
            </div>
            <div className="h-6 w-16 rounded-full bg-muted/30 animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  );
}

function FeedCard({
  entry,
  leagueName,
  counts,
  mine,
  canReact,
  onToggle,
}: {
  entry: FeedEntry;
  leagueName: string;
  counts: Record<Emoji, number>;
  mine: Set<Emoji>;
  canReact: boolean;
  onToggle: (em: Emoji) => void;
}) {
  const [sharing, setSharing] = useState(false);
  const rx = counts;
  const toggle = (em: Emoji) => onToggle(em);

  const winnerTier = asDisplayTier(entry.winner.display_tier ?? "free");
  const loserTier = asDisplayTier(entry.loser.display_tier ?? "free");
  const winnerName = entry.winner.display_name ?? "Player";
  const loserName = entry.loser.display_name ?? "Player";

  const runShare = async () => {
    setSharing(true);
    try {
      const blob = await renderFeedCardPNG({
        winnerName,
        loserName,
        sets: entry.setsLabel,
        delta: entry.winnerDelta,
        league: leagueName,
      });
      await shareImageWithCaption({
        blob,
        filename: `ilwir-flex-${entry.resultId}.png`,
        caption: `${winnerName} def. ${loserName} ${entry.setsLabel} — ${leagueName} on ILWIR`,
        target: "instagram_story",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Share failed";
      const caption = `${winnerName} def. ${loserName} ${entry.setsLabel} — ${leagueName} on ILWIR`;
      toast.error("Couldn't share to story", {
        description: msg,
        duration: 8000,
        action: {
          label: "Try again",
          onClick: () => {
            void runShare();
          },
        },
        cancel: {
          label: "Copy caption",
          onClick: () => {
            navigator.clipboard?.writeText(caption).then(
              () => toast.success("Caption copied"),
              () => toast.error("Copy failed"),
            );
          },
        },
      });
    } finally {
      setSharing(false);
    }
  };
  const onShare = runShare;

  return (
    <div
      data-testid={`flex-feed-row-${entry.matchId}`}
      className="rounded-2xl border border-border bg-card/60 p-3"
    >
      <div className="flex items-start gap-3">
        <AvatarTier
          userId={entry.winnerId}
          avatarUrl={entry.winner.avatar_url ?? null}
          displayName={winnerName}
          tier={winnerTier}
          size={36}
        />
        <div className="min-w-0 flex-1">
          <div className="text-sm leading-snug">
            <span className="font-semibold">{winnerName}</span>
            <span className="text-muted-foreground"> def. </span>
            <span className="font-medium">{loserName}</span>
          </div>
          <div className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            {entry.setsLabel}
            {entry.winnerDelta != null && (
              <span className="ml-2 inline-flex items-center gap-0.5 text-emerald-glow">
                <TrendingUp className="size-3" />+{entry.winnerDelta}
              </span>
            )}
          </div>
        </div>
        <AvatarTier
          userId={entry.loserId}
          avatarUrl={entry.loser.avatar_url ?? null}
          displayName={loserName}
          tier={loserTier}
          size={28}
        />
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {REACTIONS.map((em) => {
            const isMine = mine.has(em);
            const count = rx[em] ?? 0;
            return (
              <button
                key={em}
                onClick={() => toggle(em)}
                disabled={!canReact}
                data-testid={`flex-feed-reaction-${entry.matchId}-${em}`}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs border transition-colors disabled:opacity-50 ${
                  isMine
                    ? "border-emerald-glow/60 bg-emerald-glow/10 text-emerald-glow"
                    : "border-border text-muted-foreground"
                }`}
                aria-pressed={isMine}
                aria-label={`React with ${em}`}
              >
                <span aria-hidden>{em}</span>
                {count > 0 && <span className="tabular-nums">{count}</span>}
              </button>
            );
          })}
        </div>
        <button
          onClick={onShare}
          disabled={sharing}
          className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gradient-to-r from-gold/15 to-gold/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-gold disabled:opacity-60"
          aria-label="Share to story"
        >
          <Share2 className="size-3.5" />
          {sharing ? "Saving…" : "Share"}
        </button>
      </div>
    </div>
  );
}

/* ── PNG render for share-to-story ────────────────────────────────────── */

async function renderFeedCardPNG(p: {
  winnerName: string;
  loserName: string;
  sets: string;
  delta: number | null;
  league: string;
}): Promise<Blob> {
  const W = 1080,
    H = 1920;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  // Bg gradient
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#0a1a14");
  g.addColorStop(1, "#021008");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Accent ring
  ctx.strokeStyle = "rgba(48,222,156,0.35)";
  ctx.lineWidth = 6;
  ctx.strokeRect(40, 40, W - 80, H - 80);

  ctx.fillStyle = "#30de9c";
  ctx.font = "700 44px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("ILWIR · FLEX LEAGUE", W / 2, 180);

  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.font = "500 36px system-ui, sans-serif";
  ctx.fillText(p.league, W / 2, 240);

  ctx.fillStyle = "#fff";
  ctx.font = "800 90px system-ui, sans-serif";
  wrapText(ctx, p.winnerName, W / 2, H / 2 - 160, W - 200, 100);

  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = "500 44px system-ui, sans-serif";
  ctx.fillText("def.", W / 2, H / 2 - 40);

  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.font = "700 64px system-ui, sans-serif";
  wrapText(ctx, p.loserName, W / 2, H / 2 + 40, W - 200, 80);

  ctx.fillStyle = "#fff";
  ctx.font = "800 112px ui-monospace, monospace";
  ctx.fillText(p.sets || "—", W / 2, H / 2 + 240);

  if (p.delta != null) {
    ctx.fillStyle = "#30de9c";
    ctx.font = "700 56px system-ui, sans-serif";
    ctx.fillText(`+${p.delta} rating`, W / 2, H / 2 + 340);
  }

  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = "500 32px system-ui, sans-serif";
  ctx.fillText("ilwirsports.app", W / 2, H - 120);

  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png"),
  );
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
) {
  const words = text.split(/\s+/);
  let line = "";
  let yy = y;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, yy);
      line = words[i];
      yy += lineHeight;
    } else {
      line = test;
    }
  }
  ctx.fillText(line, x, yy);
}
