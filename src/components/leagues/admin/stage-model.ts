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
 * Stages whose server write path checks is_league_staff(league, stage). Media: the staff_add and
 * staff_remove_league_fixture_media RPCs (M3, 20261026140200) check is_league_staff(league, 'media').
 * Results and disputes: league_staff_decide_sheet (M2, 20261026140100) checks is_league_staff(league,
 * 'results') or 'disputes' and ILWIR competition staff. Not listed yet: the panels mount only when the admin
 * route passes leagueId to LeagueAdminShell, and that route is outside spec 024 lane D. Add both stages here
 * in the same change that adds the prop. M2 needs the owner-gated apply (T055) before it works live.
 * The existing approve, generate, enter-result and close functions accept only the organizer
 * (src/lib/leagues.functions.ts), so they stay out until they are wired. Add a stage only after its server action is wired and tested.
 */
export const WIRED_STAGES: readonly StaffStage[] = ["media"];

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
