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

const LEAGUE_CREATE_GRANT = "league-create-grant" as const;

/**
 * Proof that the create gate ran for one caller, and what that caller may write.
 *
 * Every league create path must obtain one from the shared gate and hand it to the shared create engine. The
 * engine refuses a create without it, so a new path that forgets the gate fails loudly instead of silently
 * writing an approved league while the switch is OFF.
 */
export type LeagueCreateGrant = {
  readonly kind: typeof LEAGUE_CREATE_GRANT;
  readonly actorId: string;
  readonly isStaff: boolean;
  readonly reviewStatus: "approved" | "pending_review";
};

export function isLeagueCreateGrant(value: unknown): value is LeagueCreateGrant {
  const grant = value as LeagueCreateGrant | null | undefined;
  return (
    !!grant &&
    typeof grant === "object" &&
    grant.kind === LEAGUE_CREATE_GRANT &&
    typeof grant.actorId === "string" &&
    (grant.reviewStatus === "approved" || grant.reviewStatus === "pending_review")
  );
}

/** Thrown when a caller reaches the create engine without going through the gate. */
export class LeagueCreateGateMissingError extends Error {
  constructor() {
    super("League creation must go through the create gate: no create grant was supplied.");
    this.name = "LeagueCreateGateMissingError";
  }
}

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
  /** The shared create gate: refuses a non-staff caller while the switch is OFF, else returns the grant. */
  authorize(): Promise<LeagueCreateGrant>;
  /** The shared create engine. Applies pending_review for a club grant; discards the draft if that fails. */
  createLeague(
    input: ClubLeagueInput,
    grant: LeagueCreateGrant,
  ): Promise<{ id: string; reviewStatus: "approved" | "pending_review" }>;
}

/**
 * Creates a league for the caller, or refuses with no write.
 *
 * Both halves are the shared ones every other create path uses: `authorize` is the gate, `createLeague` is the
 * engine. This function exists so the page has one call site; it decides nothing itself.
 */
export async function createClubLeagueForCaller(
  deps: ClubCreateDeps,
  input: ClubLeagueInput,
): Promise<{ id: string; reviewStatus: "approved" | "pending_review" }> {
  const grant = await deps.authorize();
  return deps.createLeague(input, grant);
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
