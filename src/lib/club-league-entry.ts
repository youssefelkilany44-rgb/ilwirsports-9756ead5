import { z } from "zod";
import { isCommunityClub } from "@/lib/club-directory";

/**
 * 008 T007 + T021 + T023 — club as hub of named teams.
 *
 * Decided model (owner via coordinator, 2026-09-04): the FIRST entry
 * auto-creates exactly one team named after the club and asks NOTHING
 * (`EnterClubInput` has no team field — a `team_name` is stripped, never
 * used). Further teams are added explicitly and only after the club has
 * entered once. Captain/vice-captain only — this is the strict reading:
 * `owner`/`admin` are refused with a message that says who can act, so the
 * exclusion is reviewable rather than silent (flagged in the lane report).
 *
 * No migration: builds on `league_teams.club_id` + the
 * `UNIQUE (season_id, captain_user_id)` invariant (one team per captain per
 * season — the database itself refuses a second team from the same captain).
 * Reversal is `status -> 'withdrawn'` (enum exists), never a delete, and
 * only while the season is `open`.
 *
 * Test transport-injected like `order-status-side-effects.ts`: the caller
 * supplies a db-like; tests supply a fake. Server fns in
 * `leagues.functions.ts` are thin authorized wrappers.
 */

export const EnterClubInput = z.object({
  season_id: z.string().uuid(),
  club_id: z.string().uuid(),
});

export const AddClubTeamInput = EnterClubInput.extend({
  team_name: z.string().trim().min(2).max(60),
});

export const WithdrawClubTeamInput = z.object({
  team_id: z.string().uuid(),
});

const ENTRY_ROLES = ["captain", "vice_captain"] as const;

export interface ClubEntryDb {
  from: (table: string) => any;
}

async function readOne(db: ClubEntryDb, table: string, conds: Array<[string, string]>) {
  let q = db.from(table).select("*");
  for (const [c, v] of conds) q = q.eq(c, v);
  const { data, error } = await q.maybeSingle();
  if (error) throw new Error(error.message ?? "lookup failed");
  return (data ?? null) as Record<string, any> | null;
}

/** Captain or vice-captain of THIS club, or a refusal naming who can act. */
export async function assertClubEntryRole(
  db: ClubEntryDb,
  clubId: string,
  userId: string,
): Promise<(typeof ENTRY_ROLES)[number]> {
  const mem = await readOne(db, "club_members", [
    ["club_id", clubId],
    ["user_id", userId],
  ]);
  const role = mem?.role as string | undefined;
  if (role === "captain" || role === "vice_captain") return role;
  throw new Error("Only the club captain or vice-captain can enter the club in a league.");
}

/** The auto-name for a first entry: the club's own name, within the 60-char team limit. */
export function decideFirstEntry(clubName: string): { teamName: string } {
  const name = (clubName ?? "").trim().slice(0, 60);
  if (!name) throw new Error("Club has no name to enter under.");
  return { teamName: name };
}

async function readSeason(db: ClubEntryDb, seasonId: string) {
  const season = await readOne(db, "league_seasons", [["id", seasonId]]);
  if (!season) throw new Error("Season not found");
  if (season.status !== "open") throw new Error("Registration closed");
  return season;
}

async function readCommunityClub(db: ClubEntryDb, clubId: string) {
  const club = await readOne(db, "clubs", [["id", clubId]]);
  if (!club) throw new Error("Club not found");
  if (!isCommunityClub(club)) {
    throw new Error("You can only enter a community club you lead.");
  }
  return club;
}

async function audit(action: string, actorId: string, resourceId: string | null, metadata: Record<string, unknown>) {
  try {
    const { recordAdminAudit } = await import("@/lib/admin-audit.server");
    await recordAdminAudit({
      actorId,
      action,
      resourceType: "league_teams",
      resourceId,
      metadata,
    });
  } catch (e) {
    console.warn("[club-entry] audit failed", e);
  }
}

async function notifyCaptain(userId: string, title: string, body: string, url: string, dedupeKey: string) {
  try {
    const { notifyUsers } = await import("@/lib/notify.server");
    await notifyUsers({
      userIds: [userId],
      category: "general",
      title,
      body,
      url,
      source: "leagues.enterClub",
      dedupeKey,
    });
  } catch (e) {
    console.warn("[club-entry] notify failed", (e as Error).message);
  }
}

export interface ClubEntryResult {
  team_id: string;
  team_name: string;
  status: string;
  amount_cents: number;
}

function paymentShape(entryFee: number): { status: "confirmed" | "pending_payment"; payment_method: string } {
  const free = (entryFee ?? 0) <= 0;
  return free
    ? { status: "confirmed", payment_method: "free" }
    : { status: "pending_payment", payment_method: "hitpay" };
}

/**
 * T007 + T021: first entry. Creates exactly one team named after the club.
 * Refuses when the club already fields a team (use addClubTeam) or the
 * caller already fields any team this season (UNIQUE backstop).
 */
export async function enterClubFirstTeam(
  db: ClubEntryDb,
  args: { seasonId: string; clubId: string; userId: string },
): Promise<ClubEntryResult> {
  const season = await readSeason(db, args.seasonId);
  const club = await readCommunityClub(db, args.clubId);
  await assertClubEntryRole(db, args.clubId, args.userId);

  const clubTeam = await readOne(db, "league_teams", [
    ["season_id", args.seasonId],
    ["club_id", args.clubId],
  ]);
  if (clubTeam) {
    throw new Error("This club has already entered this season — add another team instead.");
  }
  const ownTeam = await readOne(db, "league_teams", [
    ["season_id", args.seasonId],
    ["captain_user_id", args.userId],
  ]);
  if (ownTeam) {
    throw new Error("You already field a team in this season — one team per captain.");
  }

  const { teamName } = decideFirstEntry(club.name);
  const pay = paymentShape(season.entry_fee_cents);
  const { data: team, error } = await db.from("league_teams").insert({
    season_id: args.seasonId,
    name: teamName,
    club_id: args.clubId,
    captain_user_id: args.userId,
    amount_cents: season.entry_fee_cents ?? 0,
    status: pay.status,
    payment_method: pay.payment_method,
    ...(pay.status === "confirmed"
      ? { approved_by: args.userId, approved_at: new Date().toISOString() }
      : {}),
  });
  if (error || !team) {
    if ((error as any)?.code === "23505") {
      throw new Error("You already field a team in this season — one team per captain.");
    }
    throw new Error((error as any)?.message ?? "Club entry failed");
  }

  await audit("club.league_entered", args.userId, team.id, {
    seasonId: args.seasonId,
    clubId: args.clubId,
    teamName,
    status: team.status,
  });
  await notifyCaptain(
    args.userId,
    `${club.name} entered the league`,
    team.status === "confirmed"
      ? `${teamName} is confirmed. Your club can see it on the league page.`
      : `${teamName} is entered pending payment. Complete payment to confirm the spot.`,
    `/leagues/${season.league_id}`,
    `club_entry:${args.seasonId}:${args.clubId}`,
  );
  return { team_id: team.id, team_name: teamName, status: team.status, amount_cents: team.amount_cents ?? 0 };
}

/**
 * T023: add another team. Gated to (a) captain/vice-captain AND (b) clubs
 * that have already entered once. The new team is captained by the caller,
 * so the UNIQUE(season, captain) invariant holds without a migration.
 */
export async function addClubTeam(
  db: ClubEntryDb,
  args: { seasonId: string; clubId: string; teamName: string; userId: string },
): Promise<ClubEntryResult> {
  const season = await readSeason(db, args.seasonId);
  await readCommunityClub(db, args.clubId);
  await assertClubEntryRole(db, args.clubId, args.userId);

  const first = await readOne(db, "league_teams", [
    ["season_id", args.seasonId],
    ["club_id", args.clubId],
  ]);
  if (!first) {
    throw new Error("This club has not entered this season yet — enter first, then add teams.");
  }
  const ownTeam = await readOne(db, "league_teams", [
    ["season_id", args.seasonId],
    ["captain_user_id", args.userId],
  ]);
  if (ownTeam) {
    throw new Error("You already field a team in this season — one team per captain.");
  }

  const name = args.teamName.trim().slice(0, 60);
  if (name.length < 2) throw new Error("Team name must be at least 2 characters.");
  const pay = paymentShape(season.entry_fee_cents);
  const { data: team, error } = await db.from("league_teams").insert({
    season_id: args.seasonId,
    name,
    club_id: args.clubId,
    captain_user_id: args.userId,
    amount_cents: season.entry_fee_cents ?? 0,
    status: pay.status,
    payment_method: pay.payment_method,
    ...(pay.status === "confirmed"
      ? { approved_by: args.userId, approved_at: new Date().toISOString() }
      : {}),
  });
  if (error || !team) {
    if ((error as any)?.code === "23505") {
      throw new Error("You already field a team in this season — one team per captain.");
    }
    throw new Error((error as any)?.message ?? "Add team failed");
  }

  await audit("club.league_team_added", args.userId, team.id, {
    seasonId: args.seasonId,
    clubId: args.clubId,
    teamName: name,
    status: team.status,
  });
  return { team_id: team.id, team_name: name, status: team.status, amount_cents: team.amount_cents ?? 0 };
}

/** Reversal: status -> 'withdrawn' (row preserved), only while the season is open. */
export async function withdrawClubTeam(
  db: ClubEntryDb,
  args: { teamId: string; userId: string },
): Promise<{ team_id: string; status: "withdrawn" }> {
  const team = await readOne(db, "league_teams", [["id", args.teamId]]);
  if (!team) throw new Error("Team not found");
  const season = await readOne(db, "league_seasons", [["id", team.season_id]]);
  if (!season || season.status !== "open") {
    throw new Error("The season has started — entries can no longer be withdrawn.");
  }
  const isTeamCaptain = team.captain_user_id === args.userId;
  if (!isTeamCaptain && team.club_id) {
    await assertClubEntryRole(db, team.club_id, args.userId);
  } else if (!isTeamCaptain) {
    throw new Error("Only the club captain or vice-captain can withdraw this team.");
  }
  if (team.status === "confirmed" && Number(team.amount_cents ?? 0) > 0) {
    throw new Error("A paid team must use the refund and support process before withdrawal.");
  }

  const { error } = await db.from("league_teams").update({ status: "withdrawn" }).eq("id", args.teamId);
  if (error) throw new Error((error as any)?.message ?? "Withdraw failed");

  await audit("club.league_withdrawn", args.userId, args.teamId, {
    seasonId: team.season_id,
    clubId: team.club_id ?? null,
    teamName: team.name,
  });
  return { team_id: args.teamId, status: "withdrawn" };
}
