/**
 * Spec 023 T14 (FR-013): the pick-a-spot bottom sheet.
 *
 * Steps: pick a team (tabs), pick a free slot on that team's pitch, then Confirm.
 *
 * - Free session, join mode: joinAndClaimLineupSpot (one RPC, the join is rolled back if the claim fails).
 * - Paid session, join mode: onJoinPaid runs the page's EXISTING paid-join path (the payment stage
 *   opens there). Only after that succeeds is the spot claimed with claimLineupSpot.
 * - Claim mode (already joined, no spot): claimLineupSpot.
 *
 * SLOT_TAKEN keeps the sheet open, shows "Just taken — pick another" and asks the page to refresh the
 * lineup, so the pitch shows the current spots.
 */
import { useEffect, useState } from "react";
import { isJoinRefusalCode } from "@/lib/sessions/join-refusal";
import { PremiumButton, PremiumSheet } from "@/components/ui/ilwir";
import { LineupPitch } from "@/components/lineup/LineupPitch";
import { LineupTeamTabs } from "@/components/lineup/LineupTeamTabs";
import type { LineupView } from "@/components/lineup/types";
import { useI18n } from "@/lib/i18n";

export type PickSpot = { teamIndex: number; slot: string };

export type PickSpotDone = PickSpot & { mode: "join" | "claim"; free: boolean };

export type PickSpotSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessionId: string;
  view: LineupView;
  mode: "join" | "claim";
  isFree: boolean;
  /** Preselected spot (for example, a "+" tapped on the pitch). */
  initial?: PickSpot | null;
  /** Paid join: the page runs the existing paid-join path and resolves true when the join succeeded. */
  onJoinPaid: () => Promise<boolean>;
  /** Called once the spot is held (or, for paid join, once the join succeeded). */
  onDone: (result: PickSpotDone) => void;
  /** Called after SLOT_TAKEN so the page refetches the lineup. */
  onRefresh: () => void;
};

/** The team with the fewest taken spots, so a new player lands where the pitch is emptiest. */
function leastFilledTeam(view: LineupView): number {
  let best = view.teams[0]?.index ?? 0;
  let bestCount = Number.POSITIVE_INFINITY;
  for (const team of view.teams) {
    const taken = view.spots.filter((s) => s.teamIndex === team.index).length;
    if (taken < bestCount) {
      best = team.index;
      bestCount = taken;
    }
  }
  return best;
}

export function PickSpotSheet({
  open,
  onOpenChange,
  sessionId,
  view,
  mode,
  isFree,
  initial = null,
  onJoinPaid,
  onDone,
  onRefresh,
}: PickSpotSheetProps) {
  const [activeTeam, setActiveTeam] = useState<number>(0);
  const [pick, setPick] = useState<PickSpot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set once a paid join has succeeded, so a retry only claims and never joins twice.
  const [joinedPaid, setJoinedPaid] = useState(false);
  const { t } = useI18n();

  // Each time the sheet opens, start from the preselected spot (or the first team).
  useEffect(() => {
    if (!open) return;
    setActiveTeam(initial?.teamIndex ?? leastFilledTeam(view));
    setPick(initial ?? null);
    setError(null);
    setJoinedPaid(false);
    // The view is read when the sheet opens; later refreshes must not reset a pick in progress.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const teamName = (index: number) =>
    view.teams.find((team) => team.index === index)?.name ??
    t("sessions.lineup.teamFallback", { n: index + 1 });

  async function confirm() {
    if (!pick || busy) return;
    setBusy(true);
    setError(null);
    const input = {
      session_id: sessionId,
      team_index: pick.teamIndex,
      slot: pick.slot,
    };
    try {
      // Loaded on demand, like the other server-function calls on this page.
      const { claimLineupSpot, joinAndClaimLineupSpot } =
        await import("@/lib/lineup/lineup.functions");
      const claimOnly = mode === "claim" || joinedPaid;
      if (claimOnly) {
        const r = await claimLineupSpot({ data: input });
        handleOutcome(r, false);
        return;
      }
      if (isFree) {
        const r = await joinAndClaimLineupSpot({ data: input });
        handleOutcome(r, true);
        return;
      }
      // Paid: the existing payment flow owns the join. The claim comes only after it succeeds.
      const joined = await onJoinPaid();
      if (!joined) {
        setError(t("sessions.lineup.spot.joinFailed"));
        return;
      }
      setJoinedPaid(true);
      const r = await claimLineupSpot({ data: input });
      handleOutcome(r, false);
    } catch {
      setError(t("sessions.lineup.spot.generic"));
    } finally {
      setBusy(false);
    }
  }

  function handleOutcome(
    outcome: { ok: true } | { ok: false; code?: string; message?: string },
    free: boolean,
  ) {
    if (outcome.ok) {
      if (!pick) return;
      onDone({ ...pick, mode: mode === "claim" || joinedPaid ? "claim" : "join", free });
      return;
    }
    // A join refusal (missing phone number, player category, closed or locked
    // session) belongs to the page's existing join flow, which has its own
    // sheets for these. Hand over instead of showing a dead-end message.
    if (free && isJoinRefusalCode(outcome.code)) {
      onOpenChange(false);
      void onJoinPaid();
      return;
    }
    if (outcome.code === "SLOT_TAKEN") {
      setError(t("sessions.lineup.spot.justTaken"));
      setPick(null);
      onRefresh();
      return;
    }
    setError(outcome.message ?? t("sessions.lineup.spot.generic"));
  }

  const selectedLabel = pick
    ? t("sessions.lineup.spot.selected", { team: teamName(pick.teamIndex), slot: pick.slot })
    : t("sessions.lineup.spot.pickFirst");

  return (
    <PremiumSheet
      open={open}
      onClose={() => onOpenChange(false)}
      eyebrow={t("sessions.lineup.heading")}
      title={t("sessions.lineup.pickYourSpot")}
      tone="emerald"
    >
      <div className="space-y-4">
        <LineupTeamTabs
          teams={view.teams}
          active={activeTeam}
          onChange={(teamIndex) => {
            setActiveTeam(teamIndex);
            if (pick && pick.teamIndex !== teamIndex) setPick(null);
          }}
        />

        <LineupPitch
          view={view}
          teamIndex={activeTeam}
          mode="pick"
          canPick
          sport={view.sport}
          format={view.format}
          onPick={(teamIndex, slot) => {
            setPick({ teamIndex, slot });
            setError(null);
          }}
        />

        <div aria-live="polite" className="space-y-1">
          <p className="font-display text-base text-pearl">
            {pick ? t("sessions.lineup.spot.takeQuestion", { slot: pick.slot }) : selectedLabel}
          </p>
          {pick && <p className="text-xs text-mist">{selectedLabel}</p>}
        </div>

        {error && (
          <p role="alert" className="text-sm text-gold">
            {error}
          </p>
        )}

        <div className="grid gap-2">
          <PremiumButton
            variant="primary"
            size="lg"
            loading={busy}
            disabled={!pick || busy}
            onClick={() => void confirm()}
            className="w-full uppercase tracking-[0.22em]"
          >
            {busy ? t("sessions.lineup.spot.confirming") : t("sessions.lineup.spot.confirm")}
          </PremiumButton>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="min-h-11 w-full rounded-full text-sm font-semibold text-mist transition-colors hover:text-pearl"
          >
            {t("sessions.lineup.spot.close")}
          </button>
        </div>
      </div>
    </PremiumSheet>
  );
}
