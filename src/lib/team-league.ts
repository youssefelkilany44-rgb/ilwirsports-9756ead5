/**
 * LANE B — Team League domain (pure, no I/O).
 *
 * Covers the team journey: create/register → captain → club relation →
 * identity → roster → invites → eligibility → duplicate-player protection →
 * min/max roster → capacity → fee → confirmed → fixtures → match sheets →
 * results → standings → disputes → forfeits → playoffs → champion → archive.
 *
 * Admin ops (edit, pause/reopen registration where safe, close, cancel,
 * archive, safe-delete, team approvals, captain management, roster
 * corrections, fixtures, standings, disputes, designed refunds) are modelled
 * as guarded transitions: each declares whether it is reversible and which
 * confirmation it needs. Safe-delete refuses when paid entries exist.
 */
import type { IrreversibleOp } from "@/lib/competition-wizard";

export interface RosterPlayer {
  user_id: string;
  display_name: string;
  /** Verified eligibility (age band, gender band, club membership…). */
  eligible: boolean;
}

export interface RosterCheck {
  ok: boolean;
  errors: string[];
}

export function checkRoster(
  players: RosterPlayer[],
  opts: { min: number; max: number },
): RosterCheck {
  const errors: string[] = [];
  if (players.length < opts.min) {
    errors.push(`Roster needs at least ${opts.min} players (has ${players.length}).`);
  }
  if (players.length > opts.max) {
    errors.push(`Roster allows at most ${opts.max} players (has ${players.length}).`);
  }
  // Duplicate-player protection: one user_id, one team, one season.
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const p of players) {
    const id = p.user_id.trim().toLowerCase();
    if (seen.has(id)) dupes.add(p.display_name);
    seen.add(id);
  }
  if (dupes.size > 0) {
    errors.push(`Duplicate players: ${[...dupes].join(", ")}. One player, one team.`);
  }
  const ineligible = players.filter((p) => !p.eligible);
  if (ineligible.length > 0) {
    errors.push(`Ineligible: ${ineligible.map((p) => p.display_name).join(", ")}.`);
  }
  return { ok: errors.length === 0, errors };
}

export type TeamStage =
  | "draft"
  | "pending_approval"
  | "approved"
  | "rejected"
  | "payment_pending"
  | "confirmed"
  | "fixtures"
  | "in_play"
  | "playoffs"
  | "champion"
  | "archived"
  | "cancelled";

export type TeamEvent =
  | "submit_for_approval"
  | "approve"
  | "reject"
  | "resubmit"
  | "fee_accepted"
  | "fee_free"
  | "payment_confirmed"
  | "payment_failed"
  | "payment_expired"
  | "fixtures_released"
  | "season_started"
  | "match_sheet_submitted"
  | "result_confirmed"
  | "dispute_raised"
  | "dispute_resolved"
  | "forfeit_recorded"
  | "playoffs_ready"
  | "champion_decided"
  | "archive"
  | "cancel";

const T: { from: TeamStage; on: TeamEvent; to: TeamStage }[] = [
  { from: "draft", on: "submit_for_approval", to: "pending_approval" },
  { from: "pending_approval", on: "approve", to: "approved" },
  { from: "pending_approval", on: "reject", to: "rejected" },
  { from: "rejected", on: "resubmit", to: "pending_approval" },
  { from: "approved", on: "fee_accepted", to: "payment_pending" },
  { from: "approved", on: "fee_free", to: "confirmed" },
  { from: "payment_pending", on: "payment_confirmed", to: "confirmed" },
  { from: "payment_pending", on: "payment_failed", to: "approved" },
  { from: "payment_pending", on: "payment_expired", to: "approved" },
  { from: "confirmed", on: "fixtures_released", to: "fixtures" },
  { from: "fixtures", on: "season_started", to: "in_play" },
  { from: "in_play", on: "match_sheet_submitted", to: "in_play" },
  { from: "in_play", on: "result_confirmed", to: "in_play" },
  { from: "in_play", on: "dispute_raised", to: "in_play" },
  { from: "in_play", on: "dispute_resolved", to: "in_play" },
  { from: "in_play", on: "forfeit_recorded", to: "in_play" },
  { from: "in_play", on: "playoffs_ready", to: "playoffs" },
  { from: "playoffs", on: "champion_decided", to: "champion" },
  { from: "champion", on: "archive", to: "archived" },
  { from: "in_play", on: "archive", to: "archived" },
  { from: "draft", on: "cancel", to: "cancelled" },
  { from: "pending_approval", on: "cancel", to: "cancelled" },
  { from: "approved", on: "cancel", to: "cancelled" },
];

export function teamNext(stage: TeamStage, event: TeamEvent): TeamStage | null {
  return T.find((t) => t.from === stage && t.on === event)?.to ?? null;
}

export type TeamAdminOp =
  | "edit_details"
  | "pause_registration"
  | "reopen_registration"
  | "close_registration"
  | "approve_team"
  | "reject_team"
  | "replace_captain"
  | "correct_roster"
  | "regenerate_fixtures"
  | "resolve_dispute"
  | "record_forfeit"
  | "cancel_season"
  | "archive_season"
  | "safe_delete"
  | "designed_refund";

export interface AdminOpPolicy {
  reversible: boolean;
  /** Confirmation key from the wizard's irreversible-op table, if any. */
  confirm?: IrreversibleOp;
  /** Guard reason when the op is currently unsafe. */
  safeWhen: string;
}

export const TEAM_ADMIN_POLICY: Record<TeamAdminOp, AdminOpPolicy> = {
  edit_details: {
    reversible: true,
    safeWhen: "Always; fixtures already released keep scores intact.",
  },
  pause_registration: { reversible: true, safeWhen: "Safe while season has not started." },
  reopen_registration: {
    reversible: true,
    safeWhen: "Safe while capacity remains and season has not started.",
  },
  close_registration: {
    reversible: false,
    confirm: "close_registration",
    safeWhen: "Closed registration cannot reopen silently — confirm.",
  },
  approve_team: { reversible: true, safeWhen: "Safe while registration is open." },
  reject_team: { reversible: true, safeWhen: "Team may resubmit." },
  replace_captain: { reversible: true, safeWhen: "New captain must be on the roster." },
  correct_roster: { reversible: true, safeWhen: "Corrections must keep min/max and eligibility." },
  regenerate_fixtures: {
    reversible: false,
    safeWhen: "Only before first result; confirmed results are never regenerated away.",
  },
  resolve_dispute: { reversible: true, safeWhen: "Resolution is logged with reason." },
  record_forfeit: { reversible: true, safeWhen: "Forfeit awards the tie; logged with reason." },
  cancel_season: {
    reversible: false,
    confirm: "cancel",
    safeWhen: "Releases reservations; paid entries follow the refund policy.",
  },
  archive_season: {
    reversible: false,
    confirm: "archive",
    safeWhen: "Season is decided; archive is read-only honours.",
  },
  safe_delete: {
    reversible: false,
    confirm: "safe_delete",
    safeWhen: "Only when NO paid entries exist — otherwise refused.",
  },
  designed_refund: {
    reversible: false,
    confirm: "designed_refund",
    safeWhen: "Per refund policy; each refund is idempotent.",
  },
};

/** Safe-delete gate: refuses when paid entries exist. */
export function canSafeDelete(paidEntryCount: number): { ok: boolean; reason: string } {
  if (paidEntryCount > 0) {
    return {
      ok: false,
      reason: `Refused: ${paidEntryCount} paid entries exist. Cancel + refund first.`,
    };
  }
  return { ok: true, reason: "No paid entries — safe to delete." };
}

/** Pause/reopen guard: only before the season starts. */
export function canToggleRegistration(seasonStarted: boolean): { ok: boolean; reason: string } {
  if (seasonStarted) return { ok: false, reason: "Refused: season has started." };
  return { ok: true, reason: "Season not started — toggle allowed." };
}
