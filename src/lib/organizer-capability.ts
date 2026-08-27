/**
 * Who is allowed to create a competition on ILWIR.
 *
 * The app has an Organizer program: you apply, an admin approves, and only then
 * do you get to publish a league or a tournament. `createOrganizerLeague` and
 * `createOrganizerTournament` enforce that, and put a non-admin's competition
 * into `review_status: "pending_review"` with a locked commission rate and an
 * admin-audit row.
 *
 * There were two other doors into the same tables. `/leagues/new` and
 * `/tournaments/new` call `createLeague` / `createTournament`, which carried
 * only `requireSupabaseAuth` — any signed-in account could reach the URL and
 * publish. The tournament path was the worse of the two: it inserts
 * `status: "open"`, so the competition went live on the public index straight
 * away, with no review, no commission rate and no audit trail. The "Create"
 * button on /tournaments was rendered for everyone.
 *
 * This module is the single definition of the rule so the two paths cannot
 * drift again. It is deliberately the SAME rule the organizer path already
 * enforced — nobody who could legitimately create a competition before loses
 * the ability; only the bypass closes.
 */

export type OrganizerReason = "admin" | "organizer" | "club_owner" | "none";

export type OrganizerCapability = {
  canOrganize: boolean;
  isAdmin: boolean;
  reason: OrganizerReason;
};

/** Shown to a user who is not yet an organizer, on the server and in the UI. */
export const ORGANIZER_REQUIRED_MESSAGE =
  "Forbidden: you need to be an approved ILWIR Organizer to create a competition.";

async function loadIsAdmin(supabase: any, userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  return !error && data === true;
}

/**
 * Resolve the caller's organizing capability.
 *
 * Three ways in, checked cheapest-first:
 *   admin       — full platform rights
 *   organizer   — `profiles.can_organize`, set when an application is approved
 *   club_owner  — you already run a club, so you may run its competitions
 *
 * Reads through `supabaseAdmin` for the profile and club lookups because a user
 * may not be granted those columns on their own client; the admin check itself
 * goes through the CALLER's client so it reflects the caller, never the service
 * role.
 */
export async function loadCanOrganize(
  supabase: any,
  supabaseAdmin: any,
  userId: string,
): Promise<OrganizerCapability> {
  const isAdmin = await loadIsAdmin(supabase, userId);
  if (isAdmin) return { canOrganize: true, isAdmin: true, reason: "admin" };

  const { data: prof } = await supabaseAdmin
    .from("profiles")
    .select("can_organize")
    .eq("id", userId)
    .maybeSingle();
  if ((prof as any)?.can_organize) {
    return { canOrganize: true, isAdmin: false, reason: "organizer" };
  }

  const { count } = await supabaseAdmin
    .from("clubs")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", userId);
  if ((count ?? 0) > 0) return { canOrganize: true, isAdmin: false, reason: "club_owner" };

  return { canOrganize: false, isAdmin: false, reason: "none" };
}

/**
 * Gate a competition-creating handler. Throws the same message the organizer
 * path throws, so the two doors fail identically.
 */
export async function assertCanOrganize(
  supabase: any,
  supabaseAdmin: any,
  userId: string,
): Promise<OrganizerCapability> {
  const gate = await loadCanOrganize(supabase, supabaseAdmin, userId);
  if (!gate.canOrganize) throw new Error(ORGANIZER_REQUIRED_MESSAGE);
  return gate;
}
