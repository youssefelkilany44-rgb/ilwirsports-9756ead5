/**
 * Step 19 — League server functions.
 *
 * Free → confirmed instantly. Paid → pending_payment (captain submits,
 * organizer approves). Tier perks stack: Elite 25% > Pro 10% off entry.
 * Fixtures are double round-robin. Results are organizer-only; standings
 * recompute via DB trigger using each league's sport_config.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { seasonFinalsPath } from "@/lib/flex-links";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { createBellNotification } from "@/lib/bell-notification.server";
import { hasPerk, type MembershipTier } from "@/lib/membership-perks";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";
import { applyLeagueMemberDiscount, leagueMemberDiscount } from "@/lib/competition-pricing";
import { notifyClubCompetitionPublished } from "./tournaments.functions";
import { loadCanOrganize } from "@/lib/organizer-capability";
import {
  assertMayCreateLeague,
  assertMayCreateSeason,
  createLeagueWithLifecycleAudit,
  createSeasonWithLifecycleAudit,
  defaultTeamLeaguePlayFormat,
  defaultTeamLeagueSportConfig,
} from "@/lib/leagues/lifecycle-create.server";
import { startEntryCheckout, entryTag, ENTRY_TAG_LEAGUE } from "@/lib/entry-checkout.server";
import {
  compareStandings,
  buildHeadToHeadIndex,
  orderStandings,
  ORDERING_VERSION,
  ORDERING_VERSION_V2,
} from "@/lib/leagues/standings-order";
import {
  LEAGUE_SEASON_CLOSE_DISABLED_MESSAGE,
  evaluateSeasonCloseGate,
  seasonCloseOverrideSchema,
  type SeasonCloseOverride,
} from "@/lib/leagues/season-close-gate";
import { readSeasonPlayoffTopN } from "@/lib/leagues/playoff-size";
import { assertSeasonCloseOverrideStaff, writeSeasonCloseOverrideAudit } from "@/lib/leagues/season-close-override.server";
import { computeSeasonCloseReadiness } from "@/lib/season-close-readiness.functions";
import { validateRosterSize } from "@/lib/roster-rules";
import {
  conductHashMatches,
  conductRequiredMessage,
  expectedConductHash,
} from "@/lib/league-conduct";

/**
 * Why the manual receipt rail is closed on competition entry.
 *
 * `duitnow_receipt` asks the payer for a transaction reference and an organizer
 * to approve it. That works for a session, where the host uploads a DuitNow QR
 * and `session-payment-rules.ts` refuses to let a paid session exist without
 * one. Seasons and tournaments have no equivalent destination column, so the
 * screen asked for proof of a payment it never told anyone how to make.
 *
 * Exported so the tournament path throws the identical message — two doors,
 * one rule.
 */
export const MANUAL_RAIL_CLOSED_MESSAGE =
  "Pay by card or FPX — the manual DuitNow receipt option is closed for competition entry.";

// ─── Helpers ────────────────────────────────────────────────────────────────
function slugify(s: string) {
  return s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}

async function organizerOfSeason(supabase: any, seasonId: string) {
  const { data } = await supabase
    .from("league_seasons")
    .select("league_id, leagues(organizer_id)")
    .eq("id", seasonId)
    .single();
  return {
    leagueId: data?.league_id as string | undefined,
    organizerId: (data?.leagues as any)?.organizer_id as string | undefined,
  };
}

/**
 * 024-E: league staff may act on the one stage they hold, for THIS league. The check is the database's
 * own is_league_staff(league, stage), called with the CALLER's client, so revoked, expired and other-league
 * grants fail exactly as they do in SQL. `admin` is not a stage and never grants anything. Any error fails
 * closed. This is additive: the organizer and admin checks at each call site are unchanged.
 */
async function holdsLeagueStage(
  supabase: any,
  leagueId: string | undefined,
  stage: string,
): Promise<boolean> {
  if (!leagueId || stage === "admin") return false;
  const { data, error } = await (supabase as any).rpc("is_league_staff", {
    p_league_id: leagueId,
    p_stage: stage,
  });
  if (error) return false;
  return data === true;
}

// ─── createLeague ───────────────────────────────────────────────────────────
export const createLeague = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        name: z.string().min(2).max(80),
        sport: z.string().min(2),
        city: z.string().optional().nullable(),
        region: z.string().optional().nullable(),
        description: z.string().optional().nullable(),
        club_id: z.string().uuid().optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // FR-029/FR-030: staff create approved leagues; a club creates only while the switch is ON, and then the
    // grant makes the shared engine save the league pending_review. No caller may skip this.
    const grant = await assertMayCreateLeague(supabase, userId);
    // A league attached to a club must belong to a club the caller runs. club_id
    // went into the lifecycle RPC unchecked, so any organiser could create a
    // league under a club they have nothing to do with and have it appear there.
    // Platform staff may still attach a league to any club.
    if (data.club_id && !grant.isStaff) {
      const { data: runsClub, error: clubErr } = await (supabase as any).rpc("is_club_admin", {
        _club_id: data.club_id,
        _user_id: userId,
      });
      if (clubErr) throw new Error("club_authority_check_failed");
      if (runsClub !== true) throw new Error("club_authority_required");
    }
    const slug = slugify(data.name) + "-" + Math.random().toString(36).slice(2, 6);
    const row = await createLeagueWithLifecycleAudit({
      name: data.name,
      slug,
      sport: data.sport,
      format: "team",
      city: data.city,
      region: data.region,
      description: data.description,
      clubId: data.club_id,
      actorId: userId,
      sportConfig: defaultTeamLeagueSportConfig(data.sport),
      playFormat: defaultTeamLeaguePlayFormat(data.sport),
      grant,
    });
    // No club fanout here. A league is created as a draft, and the leagues
    // SELECT policy is `review_status = 'approved' AND status <> 'draft'` —
    // announcing it now sends every club member to a page RLS hides from them.
    // publishLeague() sends the announcement, at the moment it becomes true.
    return row;
  });

// ─── publishLeague ──────────────────────────────────────────────────────────
/**
 * Draft → open, and back.
 *
 * Every league is born `draft`, and the SELECT policy on `leagues` is
 * `review_status = 'approved' AND status <> 'draft'`. Until this runs, the
 * league is readable by its organizer and by admins, and by nobody else — the
 * organizer had no control anywhere outside the admin screen, so a league
 * someone created stayed invisible forever with nothing telling them why.
 *
 * Publishing is also what the DB has always been waiting for:
 * `trg_leagues_publish_notify` fires the club fanout on draft → open.
 */
export const publishLeague = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        league_id: z.string().uuid(),
        publish: z.boolean().default(true),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: league, error: readErr } = await supabaseAdmin
      .from("leagues")
      .select("id, name, status, review_status, club_id, organizer_id, organizer_user_id")
      .eq("id", data.league_id)
      .maybeSingle();
    if (readErr || !league) throw new Error("League not found");

    const row = league as any;
    const gate = await loadCanOrganize(supabase, supabaseAdmin, userId);
    const isOwner = row.organizer_id === userId || row.organizer_user_id === userId;
    if (!isOwner && !gate.isAdmin) throw new Error("Forbidden");

    // A pending league that published itself would defeat the review queue.
    if (data.publish && row.review_status !== "approved" && !gate.isAdmin) {
      throw new Error(
        "This league is still under review. You can publish it once ILWIR approves it.",
      );
    }

    if (data.publish) {
      // Only a draft is publishable. `active` and `completed` are past this.
      if (row.status !== "draft") {
        return { ok: true, status: row.status as string, changed: false };
      }
    } else if (row.status !== "open") {
      // Unpublishing a league that has already kicked off would strand its
      // teams on a page they can no longer read.
      throw new Error(
        row.status === "draft"
          ? "This league is already a draft."
          : "This league has already started — it can no longer be unpublished.",
      );
    }

    const nextStatus = data.publish ? "open" : "draft";
    const { error } = await supabaseAdmin
      .from("leagues")
      .update({ status: nextStatus })
      .eq("id", data.league_id);
    if (error) throw new Error(error.message);

    // The club hears about it now — when the page it links to actually opens.
    if (data.publish && row.club_id) {
      await notifyClubCompetitionPublished(supabase, {
        clubId: row.club_id as string,
        organizerId: userId,
        compName: row.name as string,
        compKind: "league",
        link: `/leagues/${data.league_id}`,
      });
    }

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: data.publish ? "league.published" : "league.unpublished",
        targetTable: "leagues",
        targetId: data.league_id,
        before: { status: row.status },
        after: { status: nextStatus },
      });
    } catch {
      /* audit is best-effort; never block the publish */
    }

    return { ok: true, status: nextStatus, changed: true };
  });

// ─── createSeason ───────────────────────────────────────────────────────────
export const createSeason = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        league_id: z.string().uuid(),
        name: z.string().min(2).max(80),
        starts_at: z.string().optional().nullable(),
        ends_at: z.string().optional().nullable(),
        entry_fee_cents: z.number().int().min(0).default(0),
        currency: z.string().default("MYR"),
        max_teams: z.number().int().min(2).max(64).default(8),
        code_of_conduct_md: z.string().optional().nullable(),
        status: z.enum(["draft", "open", "active", "completed"]).default("open"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertMayCreateSeason(supabase, userId, data.league_id);
    const row = await createSeasonWithLifecycleAudit({
      leagueId: data.league_id,
      name: data.name,
      startsAt: data.starts_at,
      endsAt: data.ends_at,
      entryFeeCents: data.entry_fee_cents,
      currency: data.currency,
      maxTeams: data.max_teams,
      codeOfConductMd: data.code_of_conduct_md,
      status: data.status,
      actorId: userId,
    });
    return { id: row.id };
  });

/**
 * Of `ids`, the players the captain is connected to: accepted friends, or
 * members of a club the captain belongs to. A captain may roster only these;
 * the database trigger `league_team_players_require_connection` is the
 * authority and this mirrors it for search results and a readable error.
 * Fails closed: an unreadable relationship is treated as "not connected".
 */
async function connectedPlayerIds(supabase: any, userId: string, ids: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (ids.length === 0) return out;
  const [sent, received, mine] = await Promise.all([
    supabase.from("friendships").select("addressee_id").eq("requester_id", userId).eq("status", "accepted").in("addressee_id", ids),
    supabase.from("friendships").select("requester_id").eq("addressee_id", userId).eq("status", "accepted").in("requester_id", ids),
    supabase.from("club_members").select("club_id").eq("user_id", userId),
  ]);
  for (const r of (sent.data ?? []) as Array<{ addressee_id: string }>) out.add(r.addressee_id);
  for (const r of (received.data ?? []) as Array<{ requester_id: string }>) out.add(r.requester_id);
  const clubIds = ((mine.data ?? []) as Array<{ club_id: string }>).map((r) => r.club_id);
  if (clubIds.length > 0) {
    const { data: mates } = await supabase.from("club_members").select("user_id").in("club_id", clubIds).in("user_id", ids);
    for (const r of (mates ?? []) as Array<{ user_id: string }>) out.add(r.user_id);
  }
  return out;
}

// ─── searchTeamRegistrationCandidates ─────────────────────────────────────
/**
 * Search public player identities before a team exists. Projects only the
 * profile columns granted to authenticated users; the registration API still
 * validates UUIDs and writes the authoritative roster server-side.
 */
export const searchTeamRegistrationCandidates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ q: z.string().trim().max(60) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const raw = data.q.trim();
    if (raw.length < 2) return { players: [] };
    const { likeContains } = await import("@/lib/postgrest-like");
    const like = likeContains(raw);
    const handleLike = likeContains(raw.replace(/^@/, ""));
    const { data: found, error } = await supabase
      .from("profiles")
      .select("id, display_name, username, avatar_url")
      .or(`display_name.ilike.${like},username.ilike.${handleLike}`)
      .neq("id", userId)
      .limit(60);
    if (error) throw new Error(error.message);
    // Only friends and clubmates can be rostered, so only they are offered.
    const connected = await connectedPlayerIds(supabase, userId, (found ?? []).map((p: any) => p.id as string));
    return {
      players: (found ?? []).filter((p: any) => connected.has(p.id)).slice(0, 12).map((p: any) => ({
        id: p.id as string,
        display_name: (p.display_name ?? null) as string | null,
        username: (p.username ?? null) as string | null,
        avatar_url: (p.avatar_url ?? null) as string | null,
      })),
    };
  });

// ─── registerForLeagueSeason ────────────────────────────────────────────────
export const registerForLeagueSeason = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        season_id: z.string().uuid(),
        team_name: z.string().min(2).max(60),
        club_id: z.string().uuid().nullable().optional(),
        player_ids: z.array(z.string().uuid()).optional(),
        roster_size: z.number().int().positive().optional(),
        sport_slug: z.string().optional(),
        payment_method: z.enum(["free", "hitpay", "duitnow_receipt"]).optional(),
        payment_ref: z.string().max(200).optional().nullable(),
        // FR-040 (T031): sha256 of the conduct text the captain actually read.
        // Optional in the schema so a missing hash reaches the handler and gets
        // `[conduct_required]` instead of a raw zod parse error.
        conduct_version_hash: z.string().trim().max(128).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: season, error: sErr } = await supabase
      .from("league_seasons")
      .select(
        "id, league_id, status, registration_open, entry_fee_cents, max_teams, code_of_conduct_md, leagues:leagues(sport)",
      )
      .eq("id", data.season_id)
      .single();
    if (sErr || !season) throw new Error("Season not found");
    if (season.status !== "open" || season.registration_open !== true) throw new Error("Registration closed");

    // FR-040 conduct gate (T031) — BEFORE anything is written, priced or paid.
    // The server decides which text is in force; the captain only sends a hash.
    const conductHash = await expectedConductHash(season.code_of_conduct_md);
    if (!(await conductHashMatches(data.conduct_version_hash, season.code_of_conduct_md))) {
      throw new Error(conductRequiredMessage());
    }
    const { error: conductErr } = await (supabase as any).rpc("accept_league_conduct", {
      p_season_id: data.season_id,
      p_version_hash: conductHash,
    });
    if (conductErr) throw new Error(conductErr.message);

    // Capacity is checked under the season lock by the registration RPC;
    // captain-scoped RLS cannot count the other teams accurately here.

    // Enforce FR-050 per-sport roster limits server-side (T130 / T208)
    let sportSlug = (season.leagues as any)?.sport ?? data.sport_slug ?? null;
    if (!sportSlug && season.league_id) {
      const { data: l } = await supabase
        .from("leagues")
        .select("sport")
        .eq("id", season.league_id)
        .maybeSingle();
      sportSlug = l?.sport ?? null;
    }

    // Team registration is a roster transaction, not a team-name reservation.
    // The UI and every direct caller must submit the intended players; otherwise
    // the optional fields become a bypass around FR-050 minimums.
    if (!data.player_ids) {
      throw new Error("roster_required: add the season-minimum roster before registering");
    }
    const uniquePlayerIds = Array.from(new Set(data.player_ids.filter((id) => id !== userId)));
    const rosterCount = data.roster_size ?? uniquePlayerIds.length + 1; // +1 captain
    if (data.roster_size !== undefined && data.roster_size !== uniquePlayerIds.length + 1) {
      throw new Error("roster_size_mismatch");
    }
    const rosterErr = validateRosterSize(sportSlug, rosterCount);
    if (rosterErr) throw new Error(rosterErr);
    // A captain cannot put an arbitrary account on a team sheet.
    const connectedPlayers = await connectedPlayerIds(supabase, userId, uniquePlayerIds);
    if (uniquePlayerIds.some((id) => !connectedPlayers.has(id))) {
      throw new Error("roster_player_not_connected: you can only add your friends or clubmates to a team.");
    }

    // The manual DuitNow rail asked a captain to type a receipt reference while
    // showing no payment destination at all — no QR, no account number, nothing
    // to pay to. It is closed until a season can carry a destination the way a
    // session carries payment_qr_url. HitPay renders its own DuitNow QR, so the
    // rail it replaces is still available to the payer.
    if (data.payment_method === "duitnow_receipt") {
      throw new Error(MANUAL_RAIL_CLOSED_MESSAGE);
    }

    let discount_pct = 0;
    let discount_source_tier: "pro" | "elite" | null = null;
    let amount = season.entry_fee_cents ?? 0;
    const tierResult = await resolveActiveMembershipTier(supabase as any, userId);
    if (!tierResult.ok) {
      throw new Error(
        `MEMBERSHIP_RESOLUTION_FAILED: league entry pricing refused until membership is verified (${tierResult.reason})`,
      );
    }
    const tier: MembershipTier = tierResult.tier;
    // Shared league perk table (Pro 10 / Elite 25) — also used by Flex entry
    // and every fee display, so displayed == charged (MEM-04 / MEM-07).
    ({ pct: discount_pct, sourceTier: discount_source_tier } = leagueMemberDiscount(tier));
    amount = applyLeagueMemberDiscount(amount, discount_pct);

    // SERVER-SIDE PERK GATE — entry.prioritySlot / fees.prioritySlot (Elite).
    // Fail-closed: only holders auto-confirm and skip the organizer approval queue.
    const priority = hasPerk(tier, "entry.prioritySlot") && hasPerk(tier, "fees.prioritySlot");
    // Priority is queue placement, never a payment waiver. A paid entry stays
    // pending until the verified HitPay webhook confirms it.

    // Validate club_id if specified: captain must belong to community club
    let verifiedClubId: string | null = null;
    if (data.club_id) {
      const { data: mem, error: memErr } = await supabase
        .from("club_members")
        .select("club_id, clubs:clubs(id, listing_kind)")
        .eq("user_id", userId)
        .eq("club_id", data.club_id)
        .maybeSingle();

      if (
        !memErr &&
        mem?.clubs &&
        ((mem.clubs as any).listing_kind ?? "directory") === "community"
      ) {
        verifiedClubId = data.club_id;
      } else {
        throw new Error("You can only represent a community club you belong to");
      }
    }

    // SERVER-SIDE PERK GATE — team.featuredBadge (Elite). Fail-closed: only
    // captains who hold the perk at registration time get the Featured flag.
    const featured = hasPerk(tier, "team.featuredBadge");

    const { data: team, error: tErr } = await (supabaseAdmin as any).rpc("register_league_team", {
      _team: {
        season_id: data.season_id,
        name: data.team_name,
        club_id: verifiedClubId,
        captain_user_id: userId,
        discount_pct,
        discount_source_tier,
        amount_cents: amount,
        featured,
      },
      _players: [userId, ...uniquePlayerIds],
    });
    if (tErr || !team) {
      // UNIQUE(season_id, captain_user_id): one captain, one team per season.
      // The pre-check above cannot win a race, so the constraint is the
      // backstop — map its raw violation to the sentence the captain needs.
      if (/duplicate key/i.test(tErr?.message ?? "")) {
        throw new Error("already_registered: you already entered a team in this season");
      }
      if (/roster_player_not_connected/.test(tErr?.message ?? "")) {
        throw new Error("roster_player_not_connected: you can only add your friends or clubmates to a team.");
      }
      throw new Error(tErr?.message ?? "Registration failed");
    }

    return {
      team_id: team.id,
      status: team.status,
      amount_cents: amount,
      discount_pct,
      priority_slot: priority,
      featured: team.featured ?? featured,
    };
  });

// ─── Club as competitor (008 T007 + T021 + T023) ────────────────────────────
// Decided model: club as hub of named teams. The FIRST entry auto-creates
// exactly one team named after the club and asks NOTHING (EnterClubInput has
// no team field); further teams are added explicitly and only after the club
// has entered once. Captain/vice-captain only, audited, reversible while the
// season is open. Logic lives in `@/lib/club-league-entry.ts` (unit-proven);
// these are thin authorized wrappers using the service client because the
// reads span other captains' rows (base table SELECT is captain-reads-own).
export const enterClubInLeagueSeason = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(async (d) => {
    const { EnterClubInput } = await import("@/lib/club-league-entry");
    return EnterClubInput.parse(d);
  })
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { enterClubFirstTeam } = await import("@/lib/club-league-entry");
    return enterClubFirstTeam(supabaseAdmin as never, {
      seasonId: data.season_id,
      clubId: data.club_id,
      userId,
    });
  });

export const addClubTeamToLeagueSeason = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(async (d) => {
    const { AddClubTeamInput } = await import("@/lib/club-league-entry");
    return AddClubTeamInput.parse(d);
  })
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { addClubTeam } = await import("@/lib/club-league-entry");
    return addClubTeam(supabaseAdmin as never, {
      seasonId: data.season_id,
      clubId: data.club_id,
      teamName: data.team_name,
      userId,
    });
  });

export const withdrawClubTeamFromLeagueSeason = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(async (d) => {
    const { WithdrawClubTeamInput } = await import("@/lib/club-league-entry");
    return WithdrawClubTeamInput.parse(d);
  })
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { withdrawClubTeam } = await import("@/lib/club-league-entry");
    return withdrawClubTeam(supabaseAdmin as never, { teamId: data.team_id, userId });
  });

// ─── listRegistrations (organizer) ──────────────────────────────────────────
export const listRegistrations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ season_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { organizerId } = await organizerOfSeason(supabase, data.season_id);
    if (organizerId !== userId) throw new Error("Forbidden");
    const { data: rows, error } = await supabase
      .from("league_teams")
      .select(
        "id, name, status, amount_cents, discount_pct, discount_source_tier, captain_user_id, created_at",
      )
      .eq("season_id", data.season_id)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

// ─── approveRegistration ────────────────────────────────────────────────────
export const approveRegistration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ team_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: team } = await supabase
      .from("league_teams")
      .select("id, season_id, captain_user_id, status, amount_cents")
      .eq("id", data.team_id)
      .single();
    if (!team) throw new Error("Team not found");
    const { leagueId, organizerId } = await organizerOfSeason(supabase, team.season_id);
    if (organizerId !== userId && !(await holdsLeagueStage(supabase, leagueId, "teams"))) {
      throw new Error("Forbidden");
    }

    if (team.status === "confirmed") return { ok: true, already: true };
    const { data: season, error: seasonErr } = await supabase
      .from("league_seasons")
      .select("entry_fee_cents")
      .eq("id", team.season_id)
      .maybeSingle();
    if (seasonErr || !season) throw new Error("Season not found");
    if (team.status !== "pending_payment" || season.entry_fee_cents > 0 || team.amount_cents > 0) {
      throw new Error("Paid team registration requires verified payment; it cannot be confirmed by manual approval");
    }

    const { data: updated, error } = await supabase
      .from("league_teams")
      .update({ status: "confirmed", approved_by: userId, approved_at: new Date().toISOString() })
      .eq("id", data.team_id)
      .eq("status", "pending_payment")
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) throw new Error("Team registration changed; refresh before approving");

    // Best-effort notification.
    await createBellNotification({
      userId: team.captain_user_id,
      type: "league_team_confirmed",
      title: "Your team is confirmed",
      body: "Your league registration has been approved.",
      link: `/leagues/${leagueId}`,
      logTag: "approveRegistration.captain",
    });
    return { ok: true };
  });

// ─── rejectRegistration ─────────────────────────────────────────────────────
export const rejectRegistration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ team_id: z.string().uuid(), reason: z.string().trim().min(3).max(300) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: team } = await supabase
      .from("league_teams")
      .select("id, season_id, captain_user_id, status")
      .eq("id", data.team_id)
      .single();
    if (!team) throw new Error("Team not found");
    const { leagueId, organizerId } = await organizerOfSeason(supabase, team.season_id);
    if (organizerId !== userId) throw new Error("Forbidden");
    if (team.status === "confirmed") throw new Error("A confirmed team must be withdrawn through the refund process.");

    const { error, count } = await supabase
      .from("league_teams")
      .update({ status: "withdrawn" }, { count: "exact" })
      .eq("id", data.team_id)
      .eq("status", "pending_payment");
    if (error) throw new Error(error.message);
    if (count !== 1) throw new Error("This registration is no longer awaiting a decision.");

    await createBellNotification({
      userId: team.captain_user_id,
      type: "league_team_rejected",
      title: "Team registration not accepted",
      body: data.reason,
      link: `/leagues/${leagueId}`,
      logTag: "rejectRegistration.captain",
    });
    return { ok: true };
  });

// ─── generateFixtures (double round-robin) ──────────────────────────────────
export const generateFixtures = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        season_id: z.string().uuid(),
        // Regenerating deletes the whole schedule. Once results exist that is
        // destroying the season, so it takes a second, deliberate answer.
        replace_played: z.boolean().default(false),
        expected_fixture_version: z.string().regex(/^[0-9a-f]{32}$/),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    // This projection is stage-scoped and contains no registration finances or captain details.
    // The SQL write repeats authorization and checks because the inputs can change before the write.
    const db = context.supabase as unknown as {
      rpc: (
        name: string,
        params: Record<string, unknown>,
      ) => PromiseLike<{
        data: unknown;
        error: { code?: string; message: string } | null;
      }>;
    };
    const { data: rawInputs, error: inputError } = await db.rpc("league_staff_fixture_inputs", {
      p_season_id: data.season_id,
    });
    if (inputError) throw new Error(inputError.message);
    const inputs = z
      .object({
        sport: z.string().nullable(),
        played_count: z.number().int().nonnegative(),
        fixture_version: z.string().regex(/^[0-9a-f]{32}$/),
        teams: z.array(
          z.object({ id: z.string().uuid(), roster_count: z.number().int().nonnegative() }),
        ),
      })
      .safeParse(rawInputs);
    if (!inputs.success) throw new Error("Could not read fixture inputs. Refresh and try again.");
    if (inputs.data.fixture_version !== data.expected_fixture_version) {
      throw new Error("Schedule changed. Refresh and confirm again");
    }
    const played = inputs.data.played_count;
    if (played > 0 && !data.replace_played) {
      throw new Error(
        `${played} result${played === 1 ? " has" : "s have"} already been recorded in this season. ` +
          "Regenerating the schedule would erase them and reset the table.",
      );
    }

    // The projection orders by registration time and id for a stable draw.
    const ids = inputs.data.teams.map((team) => team.id);
    if (ids.length < 2) throw new Error("Need at least 2 confirmed teams");

    // A team can lose players after registration. Do not generate a season
    // that includes a side which can no longer field the sport's minimum.
    for (const team of inputs.data.teams) {
      const rosterErrorMessage = validateRosterSize(inputs.data.sport, team.roster_count);
      if (rosterErrorMessage) throw new Error(`Team ${team.id}: ${rosterErrorMessage}`);
    }

    // Circle method. Append a BYE for odd counts.
    const arr = [...ids];
    if (arr.length % 2 === 1) arr.push("__BYE__");
    const n = arr.length;
    const rounds = n - 1;
    const rows: Array<{
      season_id: string;
      round: number;
      home_team_id: string;
      away_team_id: string;
      status: "scheduled";
    }> = [];

    // First leg
    let order = [...arr];
    for (let r = 0; r < rounds; r++) {
      for (let i = 0; i < n / 2; i++) {
        const a = order[i],
          b = order[n - 1 - i];
        if (a !== "__BYE__" && b !== "__BYE__") {
          rows.push({
            season_id: data.season_id,
            round: r + 1,
            home_team_id: a,
            away_team_id: b,
            status: "scheduled",
          });
        }
      }
      // rotate (keep first fixed)
      order = [order[0], ...order.slice(-1), ...order.slice(1, -1)];
    }
    // Second leg (reverse home/away)
    const first = [...rows];
    for (const f of first) {
      rows.push({
        season_id: data.season_id,
        round: f.round + rounds,
        home_team_id: f.away_team_id,
        away_team_id: f.home_team_id,
        status: "scheduled",
      });
    }

    // The database validates eligibility and atomically replaces the schedule.
    const { data: rawWritten, error } = await db.rpc("league_staff_write_fixtures", {
      p_season_id: data.season_id,
      p_fixtures: rows,
      p_replace_played: data.replace_played,
      p_expected_fixture_version: data.expected_fixture_version,
    });
    if (error?.code === "40001") {
      throw new Error("Schedule changed. Refresh and confirm again");
    }
    if (error && !error.code) {
      throw new Error("Could not confirm whether the schedule was saved. Refresh before retrying.");
    }
    if (error) throw new Error(error.message);
    const written = z
      .object({
        ok: z.literal(true),
        count: z.number().int().nonnegative(),
        replaced_results: z.number().int().nonnegative(),
      })
      .safeParse(rawWritten);
    if (!written.success) {
      throw new Error("Could not confirm whether the schedule was saved. Refresh before retrying.");
    }
    // Standings need no touch here: the `league_fixtures_recompute` trigger
    // (20260618005400) fires recompute_league_standings on every insert,
    // update and delete of a fixture.
    return { count: written.data.count, replacedResults: written.data.replaced_results };
  });

// ─── enterResult ────────────────────────────────────────────────────────────
export const enterResult = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        fixture_id: z.string().uuid(),
        home_score: z.number().int().min(0),
        away_score: z.number().int().min(0),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: f } = await supabase
      .from("league_fixtures")
      .select("id, season_id")
      .eq("id", data.fixture_id)
      .single();
    if (!f) throw new Error("Fixture not found");
    const { leagueId, organizerId } = await organizerOfSeason(supabase, f.season_id);
    if (organizerId !== userId && !(await holdsLeagueStage(supabase, leagueId, "results"))) {
      throw new Error("Forbidden");
    }

    const { data: updated, error } = await supabase
      .from("league_fixtures")
      .update({
        home_score: data.home_score,
        away_score: data.away_score,
        status: "played",
        // A captain's signature applies to one exact score sheet. Any score
        // edit returns the sheet to draft and clears all prior consent.
        sheet_status: "draft",
        sheet_submitted_at: null,
        sheet_submitted_by: null,
        home_sheet_confirmed_at: null,
        home_sheet_confirmed_by: null,
        away_sheet_confirmed_at: null,
        away_sheet_confirmed_by: null,
        sheet_dispute_note: null,
        sheet_disputed_by: null,
        sheet_disputed_at: null,
      } as any)
      .eq("id", data.fixture_id)
      .select("id");
    if (error) throw new Error(error.message);
    // 024-E: a row-level-security refusal on UPDATE is zero rows, not an error. Say so, instead of
    // reporting a score as saved when nothing was written.
    if (!updated || updated.length !== 1) {
      throw new Error("The score was not saved. Refresh and try again, or ask the organizer.");
    }
    return { ok: true };
  });

// ─── scheduleFixtureAsSession ───────────────────────────────────────────────
export const scheduleFixtureAsSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        fixture_id: z.string().uuid(),
        starts_at: z.string(),
        venue_id: z.string().uuid().optional().nullable(),
        duration_min: z.number().int().min(15).max(360).default(60),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: f } = await supabase
      .from("league_fixtures")
      .select(
        "id, season_id, home_team_id, away_team_id, league_seasons(league_id, leagues(sport, organizer_id, name))",
      )
      .eq("id", data.fixture_id)
      .single();
    if (!f) throw new Error("Fixture not found");
    const league = (f.league_seasons as any)?.leagues;
    if (league?.organizer_id !== userId) throw new Error("Forbidden");

    // Resolve sport_id by name (sessions.sport_id is a uuid FK).
    const { data: sportRow } = await supabase
      .from("sports")
      .select("id")
      .ilike("name", league.sport)
      .maybeSingle();

    const { data: session, error: sErr } = await supabase
      .from("sessions")
      .insert({
        host_id: userId,
        sport_id: sportRow?.id ?? null,
        title: `${league.name} — Fixture`,
        start_at: data.starts_at,
        end_at: new Date(
          new Date(data.starts_at).getTime() + data.duration_min * 60_000,
        ).toISOString(),
        venue_id: data.venue_id ?? null,
        venue_type: data.venue_id ? "saved" : "manual",
        capacity: 32,
        fee_cents: 0,
        currency: "MYR",
        visibility: "public",
        access: "open",
        status: "scheduled",
      })
      .select("id")
      .single();
    if (sErr || !session) throw new Error(sErr?.message ?? "Session create failed");

    const { error: uErr } = await supabase
      .from("league_fixtures")
      .update({ session_id: session.id, scheduled_at: data.starts_at })
      .eq("id", data.fixture_id);
    if (uErr) throw new Error(uErr.message);
    return { session_id: session.id };
  });

// ─── getHomeCompeteCounts ─────────────────────────────────────────
/**
 * Signed-in-only Home aggregate for HomeCompeteCard. Returns only integer
 * counts — no row data leaks. Wrapping the query in a bearer-authenticated
 * server fn eliminates the raw `/rest/v1/league_seasons` request from the
 * client and guarantees the signed-out fallback path never touches the table.
 * Guests never call this.
 *
 * It used to count flex seasons ONLY, while the card it feeds advertises three
 * products in its own footer — "Flex League · Team Leagues · Tournaments" —
 * under the title "Flex League · Team League · Tournaments". So a member opening Home
 * during a live Team League season, with a tournament open for registration,
 * read "New ladders dropping soon": the card's zero-state fires on
 * `total === 0`, and two thirds of what it names could never reach that total.
 *
 * Counted now: every league season regardless of `leagues.format`, plus every
 * tournament. The two tables use different words for the same idea, so both
 * are mapped onto one pair of numbers — a season is `active` where a
 * tournament is `live`, and both call registration `open`.
 */
export const getHomeCompeteCounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context as any;
    const [seasonsRes, tournamentsRes] = await Promise.all([
      supabase.from("league_seasons").select("id, status").in("status", ["open", "active"]),
      supabase.from("tournaments").select("id, status").in("status", ["open", "live"]),
    ]);
    const seasons = (seasonsRes?.data ?? []) as Array<{ status: string }>;
    const tournaments = (tournamentsRes?.data ?? []) as Array<{ status: string }>;

    const liveCount =
      seasons.filter((s) => s.status === "active").length +
      tournaments.filter((t) => t.status === "live").length;
    const openCount =
      seasons.filter((s) => s.status === "open").length +
      tournaments.filter((t) => t.status === "open").length;

    return { liveCount, openCount, total: liveCount + openCount };
  });

// ─── startLeagueTeamCheckout ────────────────────────────────────────────────
/**
 * Start the HitPay payment for a team that registered on the paid rail.
 *
 * `registerForLeagueSeason` writes the team as `pending_payment` and stops —
 * it deliberately does not talk to a payment provider, so a failed HitPay call
 * can never lose a registration. The captain then pays through here, and the
 * webhook flips the team to `confirmed`.
 *
 * Only the captain may start it, and only for a team that still owes money.
 * Re-running is safe: it creates a fresh order, which is the same thing that
 * happens when a payer abandons a HitPay page and tries again.
 */
export const startLeagueTeamCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ team_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId, claims } = context;

    const { data: team } = await (supabase.from("league_teams") as any)
      .select("id, name, season_id, captain_user_id, amount_cents, currency, status")
      .eq("id", data.team_id)
      .maybeSingle();
    if (!team) throw new Error("Team not found");
    if (team.captain_user_id !== userId) throw new Error("Forbidden");
    if (team.status === "confirmed") throw new Error("already_paid");
    if (team.status !== "pending_payment") throw new Error("entry_not_payable");

    const amount = Number(team.amount_cents ?? 0);
    if (amount <= 0) throw new Error("entry_is_free");
    let currency = (team as any).currency;
    if (currency == null) {
      const repaired = await (supabaseAdmin as any).rpc("bind_legacy_team_currency", { _team_id: team.id });
      if (repaired.error) throw new Error("entry_price_snapshot_requires_review");
      currency = repaired.data;
    }
    if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) {
      throw new Error("entry_price_snapshot_requires_review");
    }

    const { data: season } = await supabase
      .from("league_seasons")
      .select("id, league_id, currency, leagues:league_id(name)")
      .eq("id", team.season_id)
      .maybeSingle();
    if (!season) throw new Error("Season not found");

    const customerEmail =
      (claims?.email as string | undefined) ??
      (await supabaseAdmin.auth.admin.getUserById(userId)).data.user?.email ??
      "";

    const leagueName = (season.leagues as any)?.name ?? "League";
    return await startEntryCheckout(supabaseAdmin, {
      userId,
      customerEmail,
      amountCents: amount,
      currency,
      notesTag: entryTag(ENTRY_TAG_LEAGUE, team.id),
      name: `League Entry · ${leagueName} · ${team.name}`,
      redirectPath: `/leagues/${season.league_id}?entry_paid=${team.id}`,
      auditAction: "league_entry_checkout_started",
    });
  });

const LeagueTeamManualPaymentSchema = z
  .object({
    team_id: z.string().uuid(),
    rail: z.enum(["duitnow", "whatsapp"]),
  })
  .strict();

/**
 * Spec 028 T113 (Amendment A2 · FR-028-110, D14):
 * Starts a manual DuitNow QR+OCR or WhatsApp payment for a `pending_payment` Team League registration.
 * Holds the spot 24 h; `league_teams.status` becomes `'confirmed'` ONLY on admin paid-CAS approval.
 */
export const startLeagueTeamManualPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => {
    const parsed = LeagueTeamManualPaymentSchema.safeParse(d);
    if (!parsed.success) {
      throw new Error(
        `[invalid_input] ${parsed.error.issues[0]?.message ?? "Invalid team league manual payment input"} — pass { team_id, rail }`,
      );
    }
    return parsed.data;
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: team } = await (supabase.from("league_teams") as any)
      .select("id, name, season_id, captain_user_id, amount_cents, currency, status")
      .eq("id", data.team_id)
      .maybeSingle();
    if (!team) throw new Error("[team_not_found] Team registration was not found — refresh the league page");
    if (team.captain_user_id !== userId) throw new Error("[forbidden] Only the team captain may pay for this registration");
    if (team.status === "confirmed") throw new Error("[already_paid] This team entry is already confirmed");
    if (team.status !== "pending_payment") throw new Error("[entry_not_payable] This team registration is not awaiting payment");

    const amount = Number(team.amount_cents ?? 0);
    if (amount <= 0) throw new Error("[entry_is_free] Team entry fee is free — no payment required");
    let currency = (team as any).currency;
    if (currency == null) {
      const repaired = await (supabaseAdmin as any).rpc("bind_legacy_team_currency", { _team_id: team.id });
      if (repaired.error) throw new Error("[entry_price_snapshot_requires_review] Team currency snapshot requires staff review");
      currency = repaired.data;
    }
    if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) {
      throw new Error("[entry_price_snapshot_requires_review] Team currency code is invalid — contact staff");
    }

    const { data: season } = await supabase
      .from("league_seasons")
      .select("id, league_id, currency, leagues:league_id(name)")
      .eq("id", team.season_id)
      .maybeSingle();
    if (!season) throw new Error("[season_not_found] Season not found");

    const leagueName = (season.leagues as any)?.name ?? "League";
    const { startManualEntryCheckout } = await import("@/lib/entry-checkout.server");
    return startManualEntryCheckout(supabaseAdmin, {
      userId,
      domain: "team_league",
      rail: data.rail,
      amountCents: amount,
      currency,
      kind: "league_entry",
      targetId: team.id,
      notesTag: entryTag(ENTRY_TAG_LEAGUE, team.id),
      name: `League Entry · ${leagueName} · ${team.name}`,
      auditAction: "league_entry_manual_started",
    });
  });

// ─── closeLeagueSeason ──────────────────────────────────────────────────────
/**
 * End a team-league season and generate its playoff tournament.
 *
 * Flex seasons have done this since they shipped (`closeFlexSeason`): the top N
 * finishers become a seeded knockout draw. A team season simply ended — the
 * last fixture was played, the table stopped moving, and nothing happened.
 * There was no way for a league to produce a champion.
 *
 * Seeding follows the same order the standings table renders, so the bracket
 * matches what everyone has been looking at all season: points, then goal
 * difference, then goals scored. Only `confirmed` teams are eligible — a team
 * still sitting in `pending_payment` never took its place in the season and
 * must not take one in the final.
 *
 * Idempotent by design. Closing a season is the kind of button an organizer
 * double-taps, and generating a second parallel playoff for the same season
 * would be very hard to unpick, so an existing playoff is returned rather than
 * duplicated.
 */
export const closeLeagueSeason = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        season_id: z.string().uuid(),
        // C3-E: staff may close over disputed results with a reason. The engine checks the staff role.
        override: seasonCloseOverrideSchema.optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: season } = await supabase
      .from("league_seasons")
      .select("id, name, league_id, status, leagues!inner(name, club_id, organizer_id)")
      .eq("id", data.season_id)
      .maybeSingle();
    if (!season) throw new Error("Season not found");

    const leagueRow = (season as any).leagues;
    if (leagueRow.organizer_id !== userId) {
      const { data: isAdmin } = await supabase.rpc("has_role", {
        _user_id: userId,
        _role: "admin",
      });
      // 024-E: league staff holding the close stage for this league may close it too.
      if (!isAdmin && !(await holdsLeagueStage(supabase, (season as any).league_id, "close"))) {
        throw new Error("Forbidden");
      }
    }

    return runLeagueSeasonClose(supabase, data, userId);
  });

/**
 * The team-league close engine: seeds the playoff from the standings and closes the season.
 * Two callers, one engine: closeLeagueSeason (organizer/admin, checks the caller) and the
 * scheduled auto-close hook (season-close-scheduler, service client, userId null). A stranded
 * close (playoff exists while the season is still open) is resumed, not refused.
 */
export async function runLeagueSeasonClose(
  supabase: any,
  data: { season_id: string; override?: SeasonCloseOverride | null },
  userId: string | null,
) {
  // Explicit void return keeps TypeScript control flow reachable after this always-throwing pause.
  const throwTeamClosePaused = (): void => {
    throw new Error(LEAGUE_SEASON_CLOSE_DISABLED_MESSAGE);
  };

  const { data: season, error: seasonError } = await supabase
    .from("league_seasons")
    .select(
      "id, name, league_id, status, tiebreak_version, leagues!inner(name, club_id, organizer_id)",
    )
    .eq("id", data.season_id)
    .maybeSingle();
  if (seasonError) throw new Error("Could not verify the season before close. No changes were made.");
  if (!season) throw new Error("Season not found");
  const leagueRow = (season as any).leagues;

  // Already closed? Hand back the playoff that exists rather than making a
  // second one. A double-tap must not fork the season into two finals.
  const { data: existing, error: playoffError } = await supabase
    .from("tournaments")
    .select("id")
    .eq("league_season_id", data.season_id)
    .maybeSingle();
  if (playoffError)
    throw new Error("Could not verify whether the season playoff exists. No changes were made.");
  if (existing?.id && (season as any).status === "completed") {
    return { tournamentId: existing.id as string, seeded: 0, alreadyClosed: true };
  }
  // A playoff that exists while the season is still open is a stranded close: the season
  // completion failed after the insert. Resume it below rather than leaving the season open.
  const resumeTournamentId =
    existing?.id && (season as any).status !== "completed" ? (existing.id as string) : null;

  // C3-E: one close rule for every caller. The scheduler passes no override and closes only a ready season.
  // Preview retains the detailed readiness result; this close endpoint is paused regardless.
  const readiness = await computeSeasonCloseReadiness(data.season_id);
  const gate = evaluateSeasonCloseGate(readiness, data.override);
  if (!gate.ok) throw new Error(LEAGUE_SEASON_CLOSE_DISABLED_MESSAGE);

  // The playoff size is the season's qualifier rule (default top 8), read before any write.
  const topN = await readSeasonPlayoffTopN(supabase, data.season_id);
  const [{ data: standings, error: standingsError }, { data: fixtures, error: fixturesError }] =
    await Promise.all([
      supabase
        .from("league_standings")
        .select("team_id, points, goals_for, goals_against")
        .eq("season_id", data.season_id),
      supabase
        .from("league_fixtures")
        .select("home_team_id, away_team_id, home_score, away_score, status, sheet_status")
        .eq("season_id", data.season_id)
        .eq("status", "played"),
    ]);
  if (standingsError || !standings)
    throw new Error("Could not read the season standings. Try the close again.");
  if (fixturesError || !fixtures)
    throw new Error("Could not read the season fixtures. Try the close again.");
  if (!standings.length) throw new Error("No standings yet — play some fixtures first");
  const h2h = buildHeadToHeadIndex(fixtures);

  // Only teams that actually took part in the season.
  const { data: teams, error: teamsError } = await supabase
    .from("league_teams")
    .select("id, name, captain_user_id, status")
    .eq("season_id", data.season_id)
    .eq("status", "confirmed");
  if (teamsError || !teams)
    throw new Error("Could not read the season teams. Try the close again.");
  const teamById = new Map<string, any>(teams.map((t: any) => [t.id, t]));

  const candidates = (standings as any[])
    .filter((row) => teamById.has(row.team_id))
    .map((row) => ({ ...row, name: teamById.get(row.team_id)?.name ?? null }));

  if (
    new Set(candidates.map((row) => row.team_id)).size !== candidates.length ||
    candidates.some((row) =>
      [row.points, row.goals_for, row.goals_against].some(
        (value) => typeof value !== "number" || !Number.isFinite(value),
      ),
    )
  )
    throw new Error(
      "The season standings cannot be ranked safely. Review the standings before closing.",
    );

  const version = season.tiebreak_version;
  let ordered: typeof candidates;
  if (version === ORDERING_VERSION) {
    ordered = [...candidates].sort((a, b) => compareStandings(a, b, h2h));
    // Pairwise head-to-head can form A > B > C > A. A valid sorted result
    // must agree with every pair, not just the pairs Array.sort happened to compare.
    for (let i = 0; i < ordered.length; i++) {
      for (let j = i + 1; j < ordered.length; j++) {
        if (compareStandings(ordered[i], ordered[j], h2h) >= 0) {
          throw new Error(
            "The season tie-break does not give a consistent ranking. Resolve the tie before closing.",
          );
        }
      }
    }
  } else if (version === ORDERING_VERSION_V2) {
    // The public table uses only confirmed sheets. Avoid silently using a
    // different head-to-head record when an override leaves a dispute open.
    if (
      fixtures.some(
        (fixture: { sheet_status?: string | null }) => fixture.sheet_status !== "confirmed",
      )
    ) {
      throw new Error("Confirm the season fixtures before applying this tie-break to the playoff.");
    }
    const v2 = orderStandings(candidates, { h2h, tiebreak_version: ORDERING_VERSION_V2 });
    // This close path has no verified card totals or staff decisions. The v2
    // orderer flags equal mini-league points when its card inputs are absent.
    if (v2.some((row) => row.staff_decision_required)) {
      throw new Error(
        "The season tie-break needs fair-play information or a staff decision before closing.",
      );
    }
    ordered = v2;
  } else {
    throw new Error("Could not verify the season tie-break rule. Try the close again.");
  }
  const ranked = ordered.slice(0, topN);

  if (ranked.length < 2) throw new Error("Need at least 2 confirmed teams to run a playoff");

  // Keep readiness and the selected tie-break checks active, but stop before the first audit,
  // playoff, season-status, or seed write until these operations are atomic in the database.
  throwTeamClosePaused();

  if (gate.overriddenDisputes > 0 && data.override) {
    if (!userId) throw new Error("Only ILWIR staff can close a season over a disputed result.");
    await assertSeasonCloseOverrideStaff(userId);
    await writeSeasonCloseOverrideAudit({
      seasonId: data.season_id,
      actorId: userId,
      engine: "team",
      reason: data.override.reason.trim(),
      readiness,
      overriddenDisputes: gate.overriddenDisputes,
    });
  }

  // A resumed close reuses the playoff the earlier attempt already created.
  const { data: tournament, error: tErr } = resumeTournamentId
    ? { data: { id: resumeTournamentId }, error: null }
    : await supabase
        .from("tournaments")
        .insert({
          name: `${leagueRow.name} — ${(season as any).name} Playoffs`,
          club_id: leagueRow.club_id ?? null,
          created_by: userId ?? (leagueRow.organizer_id as string),
          format: "single_elim",
          // "open", not "draft". RLS on tournaments is
          //   USING (review_status = 'approved' AND status <> 'draft')
          // so a draft playoff is invisible to every captain who just qualified.
          // The confirm dialog on the console already promises this close
          // "publishes a draw everyone will see" -- now it does.
          status: "open",
          max_teams: Math.max(2, ranked.length),
          league_season_id: data.season_id,
          origin_type: "league_playoff",
          is_public: true,
        } as any)
        .select("id")
        .single();
  if (tErr || !tournament) throw new Error(tErr?.message ?? "tournament_create_failed");

  // Close the season only once the playoff exists, so a failure above leaves
  // the season open and re-runnable rather than closed with no final.
  await supabase.from("league_seasons").update({ status: "completed" }).eq("id", data.season_id);

  // A resumed close skips captains already seated in the existing playoff.
  const alreadySeeded = new Set<string>();
  if (resumeTournamentId) {
    const { data: existingTeams } = await supabase
      .from("tournament_teams")
      .select("captain_id")
      .eq("tournament_id", resumeTournamentId);
    for (const t of existingTeams ?? []) {
      if ((t as any).captain_id) alreadySeeded.add((t as any).captain_id as string);
    }
  }

  let seed = 1;
  for (const row of ranked) {
    const team = teamById.get(row.team_id);
    if (alreadySeeded.has(team.captain_user_id)) {
      seed += 1;
      continue;
    }
    const { data: tTeam } = await supabase
      .from("tournament_teams")
      .insert({
        tournament_id: tournament.id,
        captain_id: team.captain_user_id,
        name: team.name,
        seed,
      })
      .select("id")
      .single();
    if (tTeam?.id) {
      await supabase.from("tournament_registrations").insert({
        tournament_id: tournament.id,
        team_id: tTeam.id,
        user_id: team.captain_user_id,
        status: "confirmed",
        amount_cents: 0,
      });
    }
    seed += 1;
  }

  // Tell the captains their team is in the playoff. Closing a season sent
  // nothing to anyone -- the organizer saw the draw and every qualifying
  // captain was left to find it by chance.
  const captainIds = Array.from(
    new Set(
      ranked
        .map((row) => teamById.get(row.team_id)?.captain_user_id)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  if (captainIds.length) {
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      await notifyUsers({
        userIds: captainIds,
        category: "sessions",
        title: "Season over — you're in the playoff 🏆",
        body: `${leagueRow.name} · ${(season as any).name} is complete. The draw is up.`,
        url: seasonFinalsPath(tournament.id as string),
        event: "league_season_closed",
        dedupeKey: `league_season_closed:${data.season_id}`,
      });
    } catch {
      /* never block the close on a notification */
    }
  }

  return {
    tournamentId: tournament.id as string,
    seeded: ranked.length,
    alreadyClosed: false,
  };
}

/* --- getMyLeagueRegistration ------------------------------------------ */
/**
 * Spec 015 T074 — the captain's own team row for a season (any status).
 * Powers the resume-payment card: a pending_payment row younger than the
 * 60-minute sweep window can still pay; anything else explains itself.
 * Captain-reads-own via the caller's client; nothing leaks across captains.
 */
export const getMyLeagueRegistration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ season_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: team, error } = await (supabase.from("league_teams") as any)
      .select("id, name, status, created_at, amount_cents")
      .eq("season_id", data.season_id)
      .eq("captain_user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!team) return { registration: null };
    return {
      registration: {
        team_id: team.id as string,
        team_name: (team.name ?? "") as string,
        status: team.status as string,
        created_at: team.created_at as string,
        amount_cents: Number(team.amount_cents ?? 0),
      },
    };
  });

