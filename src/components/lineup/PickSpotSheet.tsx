/**
 * Spec 023 T14 (FR-013): the pick-a-spot bottom sheet.
 *
 * Steps: pick a team (tabs), pick a free slot on that team's pitch, then Confirm.
 *
 * - Free session, join mode: joinAndClaimLineupSpot (one RPC, the join is rolled back if the claim fails).
 * - Paid session, join mode: onJoinPaid runs the page's EXISTING paid-join path (the payment stage
 *   opens there). Only after that succeeds is the spot claimed with claimLineupSpot.
 * - Full session: the player can continue through the page's canonical join path, without selecting
 *   a lineup spot. A waitlisted result is not treated as a joined player or a successful spot claim.
 * - Claim mode (already joined, no spot): claimLineupSpot.
 *
 * SLOT_TAKEN keeps the sheet open, shows "Just taken — pick another" and asks the page to refresh the
 * lineup, so the pitch shows the current spots. NO_FREE_SPOT offers an explicit waitlist action after
 * the atomic join rolls back.
 */
import { useEffect, useRef, useState } from "react";
import { PremiumButton, PremiumSheet } from "@/components/ui/ilwir";
import { LineupPitch } from "@/components/lineup/LineupPitch";
import { LineupTeamTabs } from "@/components/lineup/LineupTeamTabs";
import type { LineupView } from "@/components/lineup/types";
import { useI18n } from "@/lib/i18n";
import { lineupSlotLabel } from "@/lib/lineup/formations";
import { SplitHalvesPlayerPicker } from "@/components/sessions/SplitHalvesPlayerPicker";
import type { SplitHalvesConfig } from "@/lib/sessions/split-halves";

export type PickSpot = { teamIndex: number; slot: string };

export type PickSpotDone = PickSpot & { mode: "join" | "claim"; free: boolean };
export type JoinProfileRequirement = "phone" | "category";
export type PaidJoinOutcome = boolean | "waitlist" | "phone_required" | "category_required";

export type PickSpotSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessionId: string;
  view: LineupView;
  mode: "join" | "claim";
  isFree: boolean;
  isSessionFull: boolean;
  /** Optional, only for newly-created Football/Futsal matches explicitly opted in. */
  splitHalvesConfig?: SplitHalvesConfig | null;
  /** Preselected spot (for example, a "+" tapped on the pitch). */
  initial?: PickSpot | null;
  /** Team tab to reopen on, so a pick made before the sheet closed comes back on the same tab. */
  initialTeamIndex?: number | null;
  /** Reports every pick and tab change so the page can hold the selection across close/reopen. */
  onSelectionChange?: (selection: { pick: PickSpot | null; teamIndex: number }) => void;
  /** Paid join: the page runs the existing join path. A waitlisted player is not ready to claim or pay. */
  onJoinPaid: (halvesSelected?: number) => Promise<PaidJoinOutcome>;
  /** The current confirm must continue in an inline profile sheet without losing the chosen slot. */
  onProfileRequired: (requirement: JoinProfileRequirement, spot: PickSpot, halvesSelected?: number) => void;
  /** The player explicitly chooses to continue through the page's authenticated join path. */
  onJoinWaitlist: (halvesSelected?: number) => Promise<void>;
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
  isSessionFull,
  splitHalvesConfig = null,
  initial = null,
  initialTeamIndex = null,
  onSelectionChange,
  onJoinPaid,
  onProfileRequired,
  onJoinWaitlist,
  onDone,
  onRefresh,
}: PickSpotSheetProps) {
  const [activeTeam, setActiveTeam] = useState<number>(0);
  const [pick, setPick] = useState<PickSpot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waitlistRecovery, setWaitlistRecovery] = useState<string | null>(null);
  const recoverySessionIdRef = useRef(sessionId);
  // Set once a paid join has succeeded, so a retry only claims and never joins twice.
  const [joinedPaid, setJoinedPaid] = useState(false);
  const [halvesChoice, setHalvesChoice] = useState<number | null>(null);
  const { t } = useI18n();

  useEffect(() => {
    if (recoverySessionIdRef.current === sessionId) return;
    recoverySessionIdRef.current = sessionId;
    setWaitlistRecovery(null);
  }, [sessionId]);

  // Each time the sheet opens, resume the pick the page is holding: the same spot
  // and the same team tab, so closing the sheet never costs the player the pick.
  useEffect(() => {
    if (!open) return;
    setActiveTeam(initial?.teamIndex ?? initialTeamIndex ?? leastFilledTeam(view));
    setPick(initial ?? null);
    setError(null);
    setJoinedPaid(false);
    setHalvesChoice(null);
    // The view is read when the sheet opens; later refreshes must not reset a pick in progress.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const teamName = (index: number) =>
    view.teams.find((team) => team.index === index)?.name ??
    t("sessions.lineup.teamFallback", { n: index + 1 });

  async function confirm() {
    if (!pick || busy) return;
    if (mode === "join" && splitHalvesConfig && halvesChoice == null) {
      setError(t("sessions.lineup.spot.halvesBeforeConfirm"));
      return;
    }
    setBusy(true);
    setError(null);
    const input = {
      session_id: sessionId,
      team_index: pick.teamIndex,
      slot: pick.slot,
    };
    try {
      // Loaded on demand, like the other server-function calls on this page.
      const { claimLineupSpot, joinAndClaimLineupSpot, joinAndClaimSplitLineupSpot } =
        await import("@/lib/lineup/lineup.functions");
      if (mode === "join" && !joinedPaid && isSessionFull) {
        setPick(null);
        setWaitlistRecovery(t("sessions.lineup.spot.sessionFull"));
        onRefresh();
        return;
      }
      const claimOnly = mode === "claim" || joinedPaid;
      if (claimOnly) {
        const r = await claimLineupSpot({ data: input });
        handleOutcome(r, false);
        return;
      }
      if (isFree) {
        const r = splitHalvesConfig
          ? await joinAndClaimSplitLineupSpot({ data: { ...input, halves_selected: halvesChoice! } })
          : await joinAndClaimLineupSpot({ data: input });
        handleOutcome(r, true);
        return;
      }
      // Paid: the existing payment flow owns the join. The claim comes only after it succeeds.
      const joined = await onJoinPaid(halvesChoice ?? undefined);
      if (joined === "waitlist") {
        onOpenChange(false);
        return;
      }
      if (joined === "phone_required" || joined === "category_required") {
        onOpenChange(false);
        onProfileRequired(joined === "phone_required" ? "phone" : "category", pick, halvesChoice ?? undefined);
        return;
      }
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
    outcome: { ok: true; status?: string } | { ok: false; code?: string; message?: string },
    free: boolean,
  ) {
    if (outcome.ok) {
      if (mode === "join" && outcome.status === "waitlist") {
        setPick(null);
        setWaitlistRecovery(
          t("sessions.lineup.spot.filledWhileChoosing"),
        );
        onRefresh();
        return;
      }
      if (!pick) return;
      onDone({ ...pick, mode: mode === "claim" || joinedPaid ? "claim" : "join", free });
      return;
    }
    if (mode === "join" && free && outcome.code === "NO_FREE_SPOT") {
      setError(null);
      setPick(null);
      setWaitlistRecovery(
        t("sessions.lineup.spot.filledWhileChoosing"),
      );
      onRefresh();
      return;
    }
    // Profile refusals belong to the owning page's sheets. Preserve the
    // *confirmed* position; calling plain doJoin here would discard the spot.
    if (free && (outcome.code === "PHONE_REQUIRED" || outcome.code === "CATEGORY_RESTRICTED")) {
      if (!pick) return;
      onOpenChange(false);
      onProfileRequired(outcome.code === "PHONE_REQUIRED" ? "phone" : "category", pick, halvesChoice ?? undefined);
      return;
    }
    if (outcome.code === "SLOT_TAKEN") {
      setError(t("sessions.lineup.spot.justTaken"));
      setPick(null);
      onRefresh();
      return;
    }
    if (outcome.code === "SLOT_UNKNOWN") {
      setError(t("sessions.lineup.spot.slotUnknown"));
      return;
    }
    // Never surface a raw server message: every other refusal reads as a
    // generic, localised "nothing changed" so non-English locales never see English.
    setError(t("sessions.lineup.spot.generic"));
  }

  const pickedSlotLabel = pick
    ? lineupSlotLabel(view.sport, view.format, view.formation, pick.slot)
    : null;
  const selectedLabel = pick && pickedSlotLabel
    ? t("sessions.lineup.spot.selected", { team: teamName(pick.teamIndex), slot: pickedSlotLabel })
    : t("sessions.lineup.spot.pickFirst");

  async function continueToJoin() {
    if (busy) return;
    if (splitHalvesConfig && halvesChoice == null) {
      setError(t("sessions.lineup.spot.halvesBeforeWaitlist"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onJoinWaitlist(halvesChoice ?? undefined);
      onOpenChange(false);
    } catch {
      setWaitlistRecovery(
        t("sessions.lineup.spot.waitlistUnconfirmed"),
      );
      onRefresh();
    } finally {
      setBusy(false);
    }
  }

  // The commit controls live in the sheet's pinned footer: the pitch is tall
  // enough to push them past the fold on a phone, and a pick with no reachable
  // Confirm reads as "there is no way to commit this".
  const waitlistBranch = mode === "join" && !joinedPaid && (isSessionFull || waitlistRecovery);
  const footer = waitlistBranch ? null : (
    <div className="grid gap-2">
      {/* A disabled Confirm with no reason reads as a broken button: users tap it,
          nothing happens, and they report the join as dead. Say why instead. */}
      {!pick && !busy ? (
        <p className="text-center text-xs text-mist" data-testid="pick-spot-hint">
          {t("sessions.lineup.spot.pickFirstHint")}
        </p>
      ) : null}
      <PremiumButton
        variant="primary"
        size="lg"
        loading={busy}
        disabled={!pick || busy || (!!splitHalvesConfig && mode === "join" && halvesChoice == null)}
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
  );

  return (
    <PremiumSheet
      open={open}
      onClose={() => onOpenChange(false)}
      eyebrow={t("sessions.lineup.heading")}
      title={t("sessions.lineup.pickYourSpot")}
      tone="emerald"
      footer={footer}
    >
      <div className="space-y-4">
        {waitlistBranch ? (
          <div className="space-y-3">
            {splitHalvesConfig && (
              <SplitHalvesPlayerPicker config={splitHalvesConfig} value={halvesChoice} onChange={setHalvesChoice} disabled={busy} />
            )}
            <p role="alert" className="text-sm leading-relaxed text-gold">
              {waitlistRecovery ?? t("sessions.lineup.spot.sessionFull")}
            </p>
            <div className="grid gap-2">
              <PremiumButton
                variant="primary"
                size="lg"
                loading={busy}
                disabled={busy || (!!splitHalvesConfig && halvesChoice == null)}
                onClick={() => void continueToJoin()}
                className="w-full uppercase tracking-[0.22em]"
              >
                {busy ? t("sessions.lineup.spot.joining") : t("sessions.lineup.spot.joinWaitlist")}
              </PremiumButton>
              <button
                type="button"
                disabled={busy}
                onClick={() => onOpenChange(false)}
                className="min-h-11 w-full rounded-full text-sm font-semibold text-mist transition-colors hover:text-pearl disabled:opacity-50"
              >
                {t("sessions.lineup.spot.close")}
              </button>
            </div>
          </div>
        ) : (
          <>
            <LineupTeamTabs
              teams={view.teams}
              active={activeTeam}
              onChange={(teamIndex) => {
                setActiveTeam(teamIndex);
                const nextPick = pick && pick.teamIndex !== teamIndex ? null : pick;
                if (nextPick !== pick) setPick(nextPick);
                onSelectionChange?.({ pick: nextPick, teamIndex });
              }}
            />

            <LineupPitch
              view={view}
              teamIndex={activeTeam}
              mode="pick"
              canPick
              sport={view.sport}
              format={view.format}
              selected={pick}
              onPick={(teamIndex, slot) => {
                const nextPick = { teamIndex, slot };
                setPick(nextPick);
                setError(null);
                onSelectionChange?.({ pick: nextPick, teamIndex });
              }}
            />

            <div aria-live="polite" className="space-y-1">
              <p className="font-display text-base text-pearl">
                {pick && pickedSlotLabel
                  ? t("sessions.lineup.spot.takeQuestion", { slot: pickedSlotLabel })
                  : selectedLabel}
              </p>
              {pick && <p className="text-xs text-mist">{selectedLabel}</p>}
            </div>

            {mode === "join" && splitHalvesConfig && (
              <SplitHalvesPlayerPicker config={splitHalvesConfig} value={halvesChoice} onChange={setHalvesChoice} disabled={busy} />
            )}

            {error && (
              <p role="alert" className="text-sm text-gold">
                {error}
              </p>
            )}

          </>
        )}
      </div>
    </PremiumSheet>
  );
}
