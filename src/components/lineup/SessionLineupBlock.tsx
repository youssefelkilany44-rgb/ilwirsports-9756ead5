/**
 * Spec 023 T14 (FR-007 item 4, FR-016): the lineup block on the session page.
 *
 * `useSessionLineupQuery` is the one query for the lineup. The page calls it to decide whether the
 * lineup is on (then this block replaces Participants) and this block reads the same cached data
 * (same key, so one request). Members get the full view; guests get the public view, which shows names
 * only for a public session and team counts only for a private one.
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { PremiumButton, PremiumSheet } from "@/components/ui/ilwir";
import { LineupPitch } from "@/components/lineup/LineupPitch";
import { LineupTeamTabs } from "@/components/lineup/LineupTeamTabs";
import { HostMoveSheet, type HostMovePlayer } from "@/components/lineup/HostMoveSheet";
import type { LineupView } from "@/components/lineup/types";
import type { PublicLineupView } from "@/lib/lineup/lineup-types";
import { formationsFor } from "@/lib/lineup/formations";
import {
  buildWhatsAppListText,
  type WhatsAppSlot,
  type WhatsAppTeam,
} from "@/lib/lineup/whatsapp-list";
import { useI18n } from "@/lib/i18n";
import { useSessionSplitHalvesBadges } from "@/hooks/use-session-split-halves-badges";

export type SessionLineupQueryData =
  { kind: "member"; view: LineupView | null } | { kind: "guest"; view: PublicLineupView | null };

export function lineupQueryKey(sessionId: string, viewerId: string | null) {
  return ["session-lineup", sessionId, viewerId ?? null] as const;
}

/**
 * The lineup for this viewer. Signed-in viewers use the member read; everyone else the public read.
 * The queryFn always resolves to an object or null, never undefined.
 */
export function useSessionLineupQuery(sessionId: string, viewerId: string | null) {
  return useQuery<SessionLineupQueryData>({
    queryKey: lineupQueryKey(sessionId, viewerId),
    queryFn: async (): Promise<SessionLineupQueryData> => {
      // Loaded on demand, so the server-function module is not on the page's first render path.
      const mod = await import("@/lib/lineup/lineup.functions");
      if (viewerId) {
        const r = await mod.getSessionLineup({ data: { session_id: sessionId } });
        return { kind: "member", view: (r?.lineup ?? null) as LineupView | null };
      }
      const r = await mod.getPublicSessionLineup({ data: { session_id: sessionId } });
      return { kind: "guest", view: (r?.lineup ?? null) as PublicLineupView | null };
    },
    retry: 1,
    staleTime: 0,
    // Guest/member approval views share one server-owned status projection.
    // Reconcile while visible even if a payment table cannot broadcast to spectators.
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
}

/** Public pitch projection: no IDs or payer records, only safe commitment markers. */
function guestAsView(v: PublicLineupView): LineupView {
  return {
    sessionId: v.sessionId,
    enabled: v.enabled,
    sport: null,
    format: null,
    teamCount: v.teamCount,
    formation: v.formation,
    capacity: null,
    teams: v.teams,
    positionLimits: v.positionLimits,
    spots: (v.spots ?? []).map((spot) => ({
      teamIndex: spot.teamIndex,
      slot: spot.slot,
      userId: "",
      displayName: spot.displayName,
      tick: spot.tick,
    })),
    mySpot: null,
    canEdit: false,
  };
}

function mytLabels(startAt: string | null): { dayLabel: string; timeLabel: string } {
  const date = startAt ? new Date(startAt) : null;
  if (!date || Number.isNaN(date.getTime())) return { dayLabel: "", timeLabel: "" };
  const zone = "Asia/Kuala_Lumpur";
  return {
    dayLabel: new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      weekday: "short",
      day: "numeric",
      month: "short",
    }).format(date),
    timeLabel: new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "numeric",
      minute: "2-digit",
    }).format(date),
  };
}

/**
 * The plain-text lineup for WhatsApp. Built from the same view as the pitch, so the list and the
 * pitch never disagree. Only display names and tick labels are included.
 */
export function buildLineupShareText(input: {
  view: LineupView;
  title: string;
  startAt: string | null;
  venue?: string | null;
  /** Host display name — the message says who is running the session. */
  hostName?: string | null;
  joinPath: string;
  origin?: string;
  /** Localised label for bench spots ("Sub 1"). Defaults to English. */
  subLabel?: string;
  /** Only badges returned through the private membership-scoped RPC. */
  halvesBadges?: Record<string, string>;
}): string {
  const { view } = input;
  const subLabel = input.subLabel ?? "Sub";
  const formation =
    formationsFor(view.sport, view.format).find((f) => f.name === view.formation) ?? null;
  const defs = formation?.slots ?? [];
  const benchCap = view.positionLimits.SUB ?? 0;

  const teams: WhatsAppTeam[] = view.teams.map((team) => {
    const spots = view.spots.filter((s) => s.teamIndex === team.index);
    const outfield = spots.filter((s) => s.slot !== "SUB");
    const bySlot = new Map(outfield.map((s) => [s.slot, s]));
    const slots: WhatsAppSlot[] = defs.map((def) => {
      const spot = bySlot.get(def.key);
      return {
        label: def.label,
        displayName: spot?.displayName ?? null,
        tick: spot?.tick ?? null,
        packageLabel:
          spot?.userId && /^(?:FULL|[1-4]H)$/.test(input.halvesBadges?.[spot.userId] ?? "")
            ? (input.halvesBadges?.[spot.userId] as "FULL" | `${number}H`)
            : null,
      };
    });
    if (defs.length === 0) {
      for (const spot of outfield) {
        slots.push({
          label: spot.slot,
          displayName: spot.displayName,
          tick: spot.tick,
          packageLabel: /^(?:FULL|[1-4]H)$/.test(input.halvesBadges?.[spot.userId] ?? "")
            ? (input.halvesBadges?.[spot.userId] as "FULL" | `${number}H`)
            : null,
        });
      }
    }
    const bench = spots.filter((s) => s.slot === "SUB");
    bench.forEach((spot, i) => {
      slots.push({
        label: `${subLabel} ${i + 1}`,
        displayName: spot.displayName,
        tick: spot.tick,
        packageLabel: /^(?:FULL|[1-4]H)$/.test(input.halvesBadges?.[spot.userId] ?? "")
          ? (input.halvesBadges?.[spot.userId] as "FULL" | `${number}H`)
          : null,
      });
    });
    const openBench = Math.max(0, benchCap - bench.length);
    for (let i = 0; i < openBench; i += 1) {
      slots.push({
        label: `${subLabel} ${bench.length + i + 1}`,
        displayName: null,
        tick: null,
      });
    }
    return { name: team.name, slots };
  });

  const { dayLabel, timeLabel } = mytLabels(input.startAt);
  return buildWhatsAppListText({
    title: input.title,
    dayLabel,
    timeLabel,
    venue: input.venue ?? null,
    hostName: input.hostName ?? null,
    teams,
    joinPath: input.joinPath,
    origin: input.origin,
  });
}

export type SessionLineupBlockProps = {
  sessionId: string;
  viewerId: string | null;
  /** True only for a joined player with no spot yet. Guests and hosts are never picking here. */
  canPick: boolean;
  /** True only for a signed-in, non-host player who may join and pick. */
  canJoinAndPick?: boolean;
  /** A102: optional session segment count; only authorized members see per-player badges. */
  splitHalvesCount?: number | null;
  /** A "+" was tapped on the pitch. */
  onPick?: (teamIndex: number, slot: string) => void;
  /** The "Pick your spot" button was tapped. */
  onPickYourSpot?: () => void;
};

export function SessionLineupBlock({
  sessionId,
  viewerId,
  canPick,
  canJoinAndPick = false,
  splitHalvesCount = null,
  onPick,
  onPickYourSpot,
}: SessionLineupBlockProps) {
  const query = useSessionLineupQuery(sessionId, viewerId);
  const queryClient = useQueryClient();
  const badges = useSessionSplitHalvesBadges(sessionId, viewerId, splitHalvesCount);
  useEffect(() => {
    if (!sessionId) return;
    const reconcile = () => {
      void queryClient.invalidateQueries({ queryKey: ["session-lineup", sessionId] });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") reconcile();
    };
    document.addEventListener("visibilitychange", onVisible);
    // Realtime updates are an acceleration, never a dependency: non-host and
    // guest roles cannot subscribe to raw private participant/payment events.
    const unsubscribe = viewerId
      ? createSafeChannel(
          `session-lineup-status-${sessionId}-${viewerId}`,
          (channel) => {
            for (const table of [
              "session_lineup_spots",
              "session_participants",
              "session_lineup_settings",
            ]) {
              channel.on(
                "postgres_changes",
                {
                  event: "*",
                  schema: "public",
                  table,
                  filter: `session_id=eq.${sessionId}`,
                },
                reconcile,
              );
            }
          },
          (status) => {
            if (status === "SUBSCRIBED") reconcile();
          },
        )
      : undefined;
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      unsubscribe?.();
    };
  }, [sessionId, viewerId, queryClient]);
  const [chosenTeam, setChosenTeam] = useState<number | null>(null);
  // LINEUP-PREMIUM: tapping my own spot opens release / move. Only the viewer's own row is touched.
  const [mineOpen, setMineOpen] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [movingBench, setMovingBench] = useState(false);
  const [releaseError, setReleaseError] = useState<string | null>(null);
  // SB-23: the host (or admin, per the server's canEdit) moves a player from a token on the pitch.
  const [hostPlayer, setHostPlayer] = useState<HostMovePlayer | null>(null);
  const data = query.data ?? null;
  const { t } = useI18n();

  async function moveMineToBench(teamIndex: number) {
    if (movingBench || releasing) return;
    setMovingBench(true);
    setReleaseError(null);
    try {
      const { claimLineupSpot } = await import("@/lib/lineup/lineup.functions");
      const r = await claimLineupSpot({
        data: { session_id: sessionId, team_index: teamIndex, slot: "SUB" },
      });
      if (r.ok) {
        setMineOpen(false);
        await query.refetch();
        return;
      }
      setReleaseError(r.message ?? t("sessions.lineup.mine.releaseFailed"));
    } catch {
      setReleaseError(t("sessions.lineup.mine.releaseFailed"));
    } finally {
      setMovingBench(false);
    }
  }

  async function releaseMine() {
    if (releasing) return;
    setReleasing(true);
    setReleaseError(null);
    try {
      // Loaded on demand, like the other server-function calls on this page.
      const { releaseMyLineupSpot } = await import("@/lib/lineup/lineup.functions");
      const r = await releaseMyLineupSpot({ data: { session_id: sessionId } });
      if (r.ok) {
        setMineOpen(false);
        // Refetch the same query: the spot is gone, and the player is still joined.
        await query.refetch();
        return;
      }
      setReleaseError(r.message ?? t("sessions.lineup.mine.releaseFailed"));
    } catch {
      setReleaseError(t("sessions.lineup.mine.releaseFailed"));
    } finally {
      setReleasing(false);
    }
  }

  if (query.isLoading && !data) {
    return (
      <div
        role="status"
        aria-label={t("sessions.lineup.loading")}
        className="mx-auto aspect-[3/4] w-full max-w-sm animate-pulse rounded-3xl bg-card/60 motion-reduce:animate-none"
      />
    );
  }

  if (query.isError && !data) {
    return (
      <div role="alert" className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <p className="text-sm text-pearl">{t("sessions.lineup.error")}</p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="min-h-11 rounded-full border border-border px-4 text-sm font-semibold text-pearl"
        >
          {t("sessions.lineup.retry")}
        </button>
      </div>
    );
  }

  const member = data?.kind === "member" ? data.view : null;
  const guest = data?.kind === "guest" ? data.view : null;
  if (!member && !guest) return null;

  if (guest && !guest.isPublic) {
    // Private session: names and slots stay hidden from guests. Team counts only.
    return (
      <section aria-labelledby="lineup-heading" data-session-lineup="counts" className="space-y-3">
        <h2 id="lineup-heading" className="font-display text-lg text-pearl">
          {t("sessions.lineup.heading")}
        </h2>
        <p className="text-sm text-mist">{t("sessions.lineup.countsTitle")}</p>
        <ul className="grid gap-2">
          {guest.teams.map((team, i) => (
            <li
              key={team.index}
              className="flex items-center justify-between rounded-2xl border border-border bg-card px-4 py-3 text-sm text-pearl"
            >
              <span>{team.name}</span>
              <span className="text-mist">
                {t("sessions.lineup.joined", { count: guest.filledByTeam[i] ?? 0 })}
              </span>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const view = member ?? guestAsView(guest as PublicLineupView);
  const pickable = (canPick || canJoinAndPick) && !!member && !member.mySpot;
  const active = chosenTeam ?? view.teams[0]?.index ?? 0;
  const mine = member?.mySpot ?? null;
  const mineBenchCount = mine
    ? view.spots.filter((s) => s.teamIndex === mine.teamIndex && s.slot === "SUB").length
    : 0;
  const mineBenchCap = view.positionLimits.SUB ?? null;
  const mineBenchFull = mineBenchCap !== null && mineBenchCount >= mineBenchCap;
  const mineTeamName = mine
    ? (view.teams.find((team) => team.index === mine.teamIndex)?.name ??
      t("sessions.lineup.teamFallback", { n: mine.teamIndex + 1 }))
    : "";
  const mineSlotLabel = mine
    ? mine.slot === "SUB"
      ? t("sessions.lineup.bench")
      : (formationsFor(view.sport, view.format)
          .find((f) => f.name === view.formation)
          ?.slots.find((slot) => slot.key === mine.slot)?.label ?? mine.slot)
    : "";

  // What the pitch is about to draw, counted per team. This reads view.spots, the same array
  // LineupPitch filters by teamIndex, so a tab can never claim a player the field does not show -
  // and a host can see that a team they are not looking at has somebody on it. No new query.
  const spotsByTeam: Record<number, number> = {};
  const awaitingByTeam: Record<number, number> = {};
  for (const spot of view.spots) {
    spotsByTeam[spot.teamIndex] = (spotsByTeam[spot.teamIndex] ?? 0) + 1;
    const tick = spot.tick;
    const awaiting =
      !!tick && (tick.symbol === "\u23f3" || /pending|awaiting|needed/i.test(tick.label ?? ""));
    if (awaiting) {
      awaitingByTeam[spot.teamIndex] = (awaitingByTeam[spot.teamIndex] ?? 0) + 1;
    }
  }

  return (
    <section aria-labelledby="lineup-heading" data-session-lineup="pitch" className="space-y-4">
      <h2 id="lineup-heading" className="font-display text-lg text-pearl">
        {t("sessions.lineup.heading")}
      </h2>
      <LineupTeamTabs
        teams={view.teams}
        active={active}
        onChange={setChosenTeam}
        counts={spotsByTeam}
        awaitingPayment={awaitingByTeam}
      />
      {member?.canEdit && (
        <p
          role="note"
          className="rounded-xl border border-emerald-core/30 bg-emerald-core/10 px-3 py-2 text-xs font-medium text-pearl"
        >
          Host controls: tap a player's profile photo to move them. Review the destination before
          confirming.
        </p>
      )}
      <LineupPitch
        view={view}
        teamIndex={active}
        mode={pickable ? "pick" : "view"}
        canPick={pickable}
        sport={view.sport}
        format={view.format}
        halvesBadges={member ? badges.data : undefined}
        onPick={(teamIndex, slot) => onPick?.(teamIndex, slot)}
        onMineTap={member && mine ? () => setMineOpen(true) : undefined}
        onHostTap={
          member?.canEdit
            ? (teamIndex, slot, userId) => {
                const who = member.spots.find((s) => s.userId === userId);
                setHostPlayer({
                  userId,
                  displayName: who?.displayName ?? "",
                  teamIndex,
                  slot,
                });
              }
            : undefined
        }
      />
      {member?.canEdit && member.spots.some((spot) => spot.teamIndex === active) && (
        <details className="rounded-2xl border border-emerald-core/30 bg-card/80 p-3">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between text-sm font-bold text-emerald-glow focus-visible:ring-2 focus-visible:ring-emerald-glow">
            Manage player positions
            <span className="text-xs font-medium text-mist">
              Tap a profile photo above or choose a player below
            </span>
          </summary>
          <div className="mt-2 flex gap-2 overflow-x-auto pb-2">
            {member.spots
              .filter((spot) => spot.teamIndex === active)
              .map((spot) => (
                <button
                  type="button"
                  key={spot.userId + ":" + spot.slot}
                  onClick={() =>
                    setHostPlayer({
                      userId: spot.userId,
                      displayName: spot.displayName,
                      teamIndex: spot.teamIndex,
                      slot: spot.slot,
                    })
                  }
                  aria-label={"Move " + spot.displayName}
                  className="flex min-h-11 min-w-[148px] shrink-0 items-center justify-between gap-2 rounded-xl border border-white/20 bg-onyx px-3 text-left text-xs font-bold text-pearl hover:border-emerald-glow focus-visible:ring-2 focus-visible:ring-emerald-glow"
                >
                  <span className="min-w-0 truncate">{spot.displayName}</span>
                  <span className="shrink-0 text-emerald-glow">MOVE</span>
                </button>
              ))}
          </div>
        </details>
      )}
      {member?.canEdit && (member.unplacedPlayers?.length ?? 0) > 0 && (
        <div className="rounded-2xl border border-emerald-core/30 bg-card/80 p-3">
          <p className="text-sm font-bold text-emerald-glow">Unplaced players</p>
          <p className="text-xs font-medium text-mist">
            Joined but no spot yet — tap a player, then choose a team and an open slot.
          </p>
          <div className="mt-2 flex gap-2 overflow-x-auto pb-2">
            {(member.unplacedPlayers ?? []).map((player) => (
              <button
                type="button"
                key={player.userId}
                onClick={() =>
                  setHostPlayer({
                    userId: player.userId,
                    displayName: player.displayName,
                    teamIndex: null,
                    slot: null,
                  })
                }
                aria-label={"Place " + player.displayName}
                className="flex min-h-11 min-w-[148px] shrink-0 items-center justify-between gap-2 rounded-xl border border-white/20 bg-onyx px-3 text-left text-xs font-bold text-pearl hover:border-emerald-glow focus-visible:ring-2 focus-visible:ring-emerald-glow"
              >
                <span className="min-w-0 truncate">{player.displayName}</span>
                <span className="shrink-0 text-emerald-glow">PLACE</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {member?.canEdit && (
        <HostMoveSheet
          open={hostPlayer !== null}
          onOpenChange={(open) => {
            if (!open) setHostPlayer(null);
          }}
          sessionId={sessionId}
          view={member}
          player={hostPlayer}
          onMoved={() => {
            setHostPlayer(null);
            void query.refetch();
          }}
          onRefresh={() => void query.refetch()}
        />
      )}
      {member && mine && (
        <PremiumSheet
          open={mineOpen}
          onClose={() => {
            setMineOpen(false);
            setReleaseError(null);
          }}
          eyebrow={t("sessions.lineup.heading")}
          title={t("sessions.lineup.mine.title")}
          tone="emerald"
        >
          <div className="space-y-4">
            <p className="text-base font-semibold text-pearl">
              {t("sessions.lineup.mine.detail", { slot: mineSlotLabel, team: mineTeamName })}
            </p>
            <p className="text-sm text-mist">{t("sessions.lineup.mine.hint")}</p>
            {releaseError && (
              <p role="alert" className="text-sm text-gold">
                {releaseError}
              </p>
            )}
            <div className="grid gap-2">
              {mine.slot !== "SUB" && (
                <PremiumButton
                  variant="outline"
                  size="lg"
                  loading={movingBench}
                  disabled={releasing || movingBench || mineBenchFull}
                  onClick={() => void moveMineToBench(mine.teamIndex)}
                  className="w-full"
                >
                  {mineBenchFull
                    ? `Bench full (${mineBenchCount}/${mineBenchCap})`
                    : movingBench
                      ? "Moving to bench…"
                      : "Move to bench"}
                </PremiumButton>
              )}
              <PremiumButton
                variant="outline"
                size="lg"
                loading={releasing}
                disabled={releasing || movingBench}
                onClick={() => void releaseMine()}
                className="w-full"
              >
                {releasing
                  ? t("sessions.lineup.mine.releasing")
                  : t("sessions.lineup.mine.release")}
              </PremiumButton>
              <PremiumButton
                variant="primary"
                size="lg"
                disabled={releasing || movingBench}
                onClick={() => {
                  setMineOpen(false);
                  onPickYourSpot?.();
                }}
                className="w-full"
              >
                {mine.slot === "SUB" ? "Bring on" : t("sessions.lineup.mine.move")}
              </PremiumButton>
              <button
                type="button"
                onClick={() => setMineOpen(false)}
                className="min-h-11 w-full rounded-full text-sm font-semibold text-mist transition-colors hover:text-pearl"
              >
                {t("sessions.lineup.spot.close")}
              </button>
            </div>
          </div>
        </PremiumSheet>
      )}
      {canPick && !!member && !member.mySpot && (
        <button
          type="button"
          onClick={() => onPickYourSpot?.()}
          className="min-h-11 w-full rounded-xl border border-emerald-core bg-emerald-core/15 px-4 text-sm font-semibold text-emerald-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
        >
          {t("sessions.lineup.pickYourSpot")}
        </button>
      )}
    </section>
  );
}
