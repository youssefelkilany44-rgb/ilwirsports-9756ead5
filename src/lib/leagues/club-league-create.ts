/**
 * Spec 024 US7 (T046-T048, FR-028..FR-030): who may create a league, and what a club-created league is saved as.
 *
 * Pure on purpose. Every database touch arrives through ClubCreateDeps, so the gate is tested without a database,
 * and club-league-create.functions.ts wires the real clients.
 *
 * Why the explicit pending step: the create RPC leaves leagues.review_status at its column default, which is
 * 'approved' (migration 20260620224824). A club league that skipped this step would be approved the moment it was
 * created. Staff approve a submitted league in admin.competitions-queue (decideCompetitionReview).
 */

export const CLUB_CREATE_FLAG_KEY = "clubs_may_create_leagues";

/** The message a non-staff caller sees while the switch is OFF. Also the page heading. */
export const CLUB_CREATE_REFUSED_MESSAGE = "Leagues are created by ILWIR";

export type ClubCreateDecision =
  | { allowed: true; reviewStatus: "approved" | "pending_review"; via: "staff" | "club" }
  | { allowed: false; reason: "clubs_may_not_create" };

/** Staff create approved leagues. A non-staff caller creates a pending league only when the switch is ON. */
export function decideClubLeagueCreate(input: {
  isStaff: boolean;
  flagOn: boolean;
}): ClubCreateDecision {
  if (input.isStaff) return { allowed: true, reviewStatus: "approved", via: "staff" };
  if (input.flagOn) return { allowed: true, reviewStatus: "pending_review", via: "club" };
  return { allowed: false, reason: "clubs_may_not_create" };
}

/** The one query readClubCreateFlag makes. supabaseAdmin satisfies it. */
export interface FlagReadClient {
  from(table: "feature_flags"): {
    select(columns: "enabled"): {
      eq(
        column: "key",
        value: string,
      ): {
        maybeSingle(): PromiseLike<{ data: unknown; error: unknown }>;
      };
    };
  };
}

/**
 * Reads the switch. Fail closed: a missing row, a read error, a thrown read, or any value other than the
 * boolean true all mean OFF.
 */
export async function readClubCreateFlag(client: FlagReadClient): Promise<boolean> {
  try {
    const { data, error } = await client
      .from("feature_flags")
      .select("enabled")
      .eq("key", CLUB_CREATE_FLAG_KEY)
      .maybeSingle();
    if (error || !data || typeof data !== "object") return false;
    return (data as { enabled?: unknown }).enabled === true;
  } catch {
    return false;
  }
}

export interface ClubLeagueInput {
  name: string;
  sport: string;
  city: string | null;
  description: string | null;
  clubId: string | null;
}

/** Every side effect the gate needs, injected. The server function passes the real ones. */
export interface ClubCreateDeps {
  /** Competition staff (admin, super_admin, tournament_manager). */
  isStaff(): Promise<boolean>;
  /** The feature_flags row for clubs_may_create_leagues, read fail-closed. */
  flagOn(): Promise<boolean>;
  /** Resolves when the caller may create leagues at all; throws otherwise. */
  mayOrganize(): Promise<void>;
  /** The existing create engine: writes a draft league and its audit row, returns its id. */
  createDraft(input: ClubLeagueInput): Promise<{ id: string }>;
  /** Sets review_status to pending_review on a draft this caller just created. Throws on failure. */
  markPendingReview(leagueId: string): Promise<void>;
  /** Removes a draft this caller just created, after a failed pending step. */
  discardDraft(leagueId: string): Promise<void>;
}

/**
 * Creates a league for the caller, or refuses with no write.
 * Refusal order: the switch and the caller's role are decided before any write, so a refused call writes nothing.
 */
export async function createClubLeagueForCaller(
  deps: ClubCreateDeps,
  input: ClubLeagueInput,
): Promise<{ id: string; reviewStatus: "approved" | "pending_review" }> {
  const isStaff = await deps.isStaff();
  const flagOn = isStaff ? false : await deps.flagOn();
  const decision = decideClubLeagueCreate({ isStaff, flagOn });
  if (!decision.allowed) throw new Error(CLUB_CREATE_REFUSED_MESSAGE);

  await deps.mayOrganize();
  const row = await deps.createDraft(input);

  if (decision.reviewStatus === "approved") return { id: row.id, reviewStatus: "approved" };

  try {
    await deps.markPendingReview(row.id);
  } catch {
    await deps.discardDraft(row.id).catch(() => undefined);
    throw new Error("Could not send the league for review. Nothing was saved.");
  }
  return { id: row.id, reviewStatus: "pending_review" };
}

export type ClubCreatePolicy =
  { canCreate: true; reason: null } | { canCreate: false; reason: "flag_off" | "not_eligible" };

/** What the create page shows. The server answers; the page never decides eligibility itself. */
export async function getClubCreatePolicy(
  deps: Pick<ClubCreateDeps, "isStaff" | "flagOn" | "mayOrganize">,
): Promise<ClubCreatePolicy> {
  if (await deps.isStaff()) return { canCreate: true, reason: null };
  if (!(await deps.flagOn())) return { canCreate: false, reason: "flag_off" };
  try {
    await deps.mayOrganize();
  } catch {
    return { canCreate: false, reason: "not_eligible" };
  }
  return { canCreate: true, reason: null };
}
