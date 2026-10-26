/**
 * Spec 024 US6 (T038): league staff grants. Pure rules plus thin RPC wrappers.
 *
 * FR-024: a grant covers exactly one league and can be revoked.
 * FR-025: league staff never receive `admin` or an ILWIR-only action.
 * FR-026: grant and revoke are audit-logged in the database (M4), not here.
 *
 * The database is the authority (M4 RPCs refuse non-admins and the admin stage). This module
 * makes the same refusals before a request leaves the browser, so the UI never offers a call
 * the server would refuse. It never widens what the server allows.
 */
import {
  STAFF_STAGE_KEYS,
  canAct,
  isStaffStage,
  type LeagueStaffGrant,
  type StaffStage,
} from "./staff-stages";

export const GRANT_REASON_MIN_LENGTH = 8;

/** Actions that only ILWIR staff perform. League staff are refused for each of them. */
export const ILWIR_ONLY_ACTIONS = [
  "create_competition",
  "change_flag",
  "grant_role",
  "grant_league_staff",
  "revoke_league_staff",
  "set_tiebreak_version",
] as const;
export type IlwirOnlyAction = (typeof ILWIR_ONLY_ACTIONS)[number];

export type LeagueAction =
  { kind: "stage"; stage: StaffStage } | { kind: "ilwir"; action: IlwirOnlyAction };

export type AuthorizeResult =
  { ok: true } | { ok: false; reason: "no_grant_for_stage" | "ilwir_only" };

/** Client mirror of the server rule. A stage needs a live grant on this league that lists it. */
export function authorizeLeagueAction(
  action: LeagueAction,
  grants: readonly LeagueStaffGrant[],
  leagueId: string,
  now: Date = new Date(),
): AuthorizeResult {
  if (action.kind === "ilwir") return { ok: false, reason: "ilwir_only" };
  const allowed = grants.some((grant) => canAct(action.stage, grant, leagueId, now));
  return allowed ? { ok: true } : { ok: false, reason: "no_grant_for_stage" };
}

/** The stages a grant may list: the seven league stages. `admin` is not among them. */
export function grantableStages(): StaffStage[] {
  return [...STAFF_STAGE_KEYS];
}

export type GrantInput = {
  leagueId: string;
  userId: string;
  stages: readonly string[];
  expiresAt?: string | null;
};

export type GrantValidation =
  | { ok: true; stages: StaffStage[]; expiresAt: string | null }
  | {
      ok: false;
      error:
        | "league_required"
        | "user_required"
        | "stage_required"
        | "expiry_invalid"
        | "expiry_not_in_future";
    }
  | { ok: false; error: "stage_not_grantable"; stage: string };

export function validateGrantInput(input: GrantInput, now: Date = new Date()): GrantValidation {
  if (!input.leagueId) return { ok: false, error: "league_required" };
  if (!input.userId) return { ok: false, error: "user_required" };
  if (!input.stages || input.stages.length === 0) return { ok: false, error: "stage_required" };

  for (const stage of input.stages) {
    if (!isStaffStage(stage)) return { ok: false, error: "stage_not_grantable", stage };
  }
  const stages = STAFF_STAGE_KEYS.filter((key) => input.stages.includes(key));

  let expiresAt: string | null = null;
  if (input.expiresAt) {
    const parsed = Date.parse(input.expiresAt);
    if (Number.isNaN(parsed)) return { ok: false, error: "expiry_invalid" };
    if (parsed <= now.getTime()) return { ok: false, error: "expiry_not_in_future" };
    expiresAt = new Date(parsed).toISOString();
  }

  return { ok: true, stages, expiresAt };
}

export type RevokeReasonResult =
  { ok: true; reason: string } | { ok: false; error: "reason_too_short" };

export function validateRevokeReason(reason: string): RevokeReasonResult {
  const trimmed = (reason ?? "").trim();
  if (trimmed.length < GRANT_REASON_MIN_LENGTH) return { ok: false, error: "reason_too_short" };
  return { ok: true, reason: trimmed };
}

/** One RPC call: the name and its named arguments. The app passes a bound Supabase call; tests pass a mock. */
export type StaffRpc = (
  name: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

export interface StaffRpcClient {
  rpc: StaffRpc;
}

export type GrantResult = { ok: true; grantId: string } | { ok: false; error: string };
export type RevokeResult = { ok: true } | { ok: false; error: string };

export interface LeagueStaffGrantRow {
  id: string;
  league_id: string;
  user_id: string;
  stages: string[];
  expires_at: string | null;
  revoked_at: string | null;
}

export async function grantLeagueStaff(
  rpc: StaffRpc,
  input: GrantInput,
  now: Date = new Date(),
): Promise<GrantResult> {
  const checked = validateGrantInput(input, now);
  if (!checked.ok) return { ok: false, error: checked.error };

  const { data, error } = await rpc("grant_league_staff", {
    p_league_id: input.leagueId,
    p_user_id: input.userId,
    p_stages: checked.stages,
    p_expires_at: checked.expiresAt,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, grantId: String(data) };
}

export async function revokeLeagueStaff(
  rpc: StaffRpc,
  grantId: string,
  reason: string,
): Promise<RevokeResult> {
  const checked = validateRevokeReason(reason);
  if (!checked.ok) return { ok: false, error: checked.error };

  const { error } = await rpc("revoke_league_staff", {
    p_grant_id: grantId,
    p_reason: checked.reason,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function listLeagueStaffGrants(
  rpc: StaffRpc,
  leagueId: string,
): Promise<{ ok: true; grants: LeagueStaffGrantRow[] } | { ok: false; error: string }> {
  const { data, error } = await rpc("list_league_staff_grants", { p_league_id: leagueId });
  if (error) return { ok: false, error: error.message };
  return { ok: true, grants: (Array.isArray(data) ? data : []) as LeagueStaffGrantRow[] };
}

export async function myLeagueStaffGrants(
  rpc: StaffRpc,
): Promise<{ ok: true; grants: LeagueStaffGrantRow[] } | { ok: false; error: string }> {
  const { data, error } = await rpc("my_league_staff_grants", {});
  if (error) return { ok: false, error: error.message };
  return { ok: true, grants: (Array.isArray(data) ? data : []) as LeagueStaffGrantRow[] };
}
