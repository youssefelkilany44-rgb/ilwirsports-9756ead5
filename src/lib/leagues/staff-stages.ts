/**
 * Per-league staff stages (spec 024 FR-024, FR-025, FR-027).
 *
 * A league staff grant lets one user act on a set of league stages for one
 * league only. This module is the pure vocabulary and the check: the stage
 * keys, their bit order, and `canAct`. It does no I/O. The database enforces
 * the same rule through `is_league_staff` (migration M1); this file keeps the
 * UI and server functions from inventing a stage or a scope of their own.
 *
 * `admin` is deliberately not a stage. Platform admins act through the admin
 * routes, not through a league grant.
 */

/** Stage keys in the order they appear in the staff console. */
export const STAFF_STAGE_KEYS = [
  "setup",
  "teams",
  "fixtures",
  "results",
  "disputes",
  "media",
  "close",
] as const;

export type StaffStage = (typeof STAFF_STAGE_KEYS)[number];

/** Bit for each stage, in key order: setup = 1, teams = 2, fixtures = 4, ... */
export const STAFF_STAGE_BIT: Record<StaffStage, number> = Object.freeze(
  Object.fromEntries(STAFF_STAGE_KEYS.map((k, i) => [k, 1 << i])),
) as Record<StaffStage, number>;

/** A grant as stored: `stages` mirrors the `league_staff_grants.stages text[]` column. */
export interface LeagueStaffGrant {
  league_id: string;
  stages: readonly string[];
  expires_at: string | null;
  revoked_at: string | null;
}

export function isStaffStage(value: unknown): value is StaffStage {
  return typeof value === "string" && (STAFF_STAGE_KEYS as readonly string[]).includes(value);
}

/** Bitmask for a list of stage keys. Unknown keys contribute nothing. */
export function staffStagesToMask(stages: readonly string[]): number {
  let mask = 0;
  for (const s of stages) {
    if (isStaffStage(s)) mask |= STAFF_STAGE_BIT[s];
  }
  return mask;
}

/**
 * Whether `grant` lets its holder act on `stage` for `leagueId` right now.
 *
 * False when: no grant; the grant is for another league; the grant is revoked;
 * the grant has expired (an expiry equal to `now` counts as expired); the expiry
 * cannot be parsed (fail closed); the stage is unknown; or the stage is not in
 * the grant's list.
 */
export function canAct(
  stage: StaffStage,
  grant: LeagueStaffGrant | null | undefined,
  leagueId: string,
  now: Date = new Date(),
): boolean {
  if (!grant) return false;
  if (!isStaffStage(stage)) return false;
  if (grant.league_id !== leagueId) return false;
  if (grant.revoked_at !== null && grant.revoked_at !== undefined) return false;

  if (grant.expires_at !== null && grant.expires_at !== undefined) {
    const expiry = Date.parse(grant.expires_at);
    if (Number.isNaN(expiry)) return false;
    if (expiry <= now.getTime()) return false;
  }

  return (grant.stages as readonly string[]).includes(stage);
}
