/**
 * Spec 024 US6 (T041): what a League Admin stage shows and whether it accepts writes.
 *
 * A stage is editable only when two things hold: the holder's grant lists the stage for this
 * league (FR-025), and the stage's write path is league-scoped on the server (WIRED_STAGES).
 * Until a stage's server actions check its own stage bit, a grant alone never opens a write.
 */
import {
  STAFF_STAGE_KEYS,
  canAct,
  type LeagueStaffGrant,
  type StaffStage,
} from "@/lib/leagues/staff-stages";

/** The seven stages in the order the panel shows them (FR-027). */
export const STAGE_ORDER: readonly StaffStage[] = STAFF_STAGE_KEYS;

/**
 * Stages whose server write path checks is_league_staff(league, stage). Empty today:
 * the existing approve, generate, enter-result and close functions accept only the organizer
 * (src/lib/leagues.functions.ts). Add a stage here only after its server action is wired and tested.
 */
export const WIRED_STAGES: readonly StaffStage[] = [];

export type StageReason = "no_grant_for_stage" | "wiring_pending";

export type StageAccess = { access: "editable" } | { access: "read_only"; reason: StageReason };

export function stageAccess(
  stage: StaffStage,
  grants: readonly LeagueStaffGrant[],
  leagueId: string,
  now: Date = new Date(),
  wired: readonly StaffStage[] = WIRED_STAGES,
): StageAccess {
  const granted = grants.some((grant) => canAct(stage, grant, leagueId, now));
  if (!granted) return { access: "read_only", reason: "no_grant_for_stage" };
  if (!wired.includes(stage)) return { access: "read_only", reason: "wiring_pending" };
  return { access: "editable" };
}
