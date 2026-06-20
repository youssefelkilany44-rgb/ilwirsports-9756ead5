/**
 * Admin-only server fn to seed the cross-account E2E test fixtures for the
 * flex feed reactions spec. Idempotent — safe to re-run.
 *
 * Provisions:
 *   - 2 auth users (e2e_alpha@ / e2e_beta@ ilwirsports.app), email-confirmed
 *   - profiles for both
 *   - a flex tennis-singles league + open season + division "A"
 *   - both users as active flex_players in that division
 *   - one flex_match between them + attendance rows
 *   - one confirmed flex_match_result (winner=alpha) so the activity feed
 *     renders exactly one card
 *
 * Returns the IDs needed for GitHub secrets:
 *   E2E_SEEDED_LEAGUE_SLUG, E2E_SEEDED_MATCH_ID, plus the user IDs.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const ALPHA_EMAIL = "e2e_alpha@ilwirsports.app";
const BETA_EMAIL  = "e2e_beta@ilwirsports.app";
const MOD_EMAIL   = "e2e_mod@ilwirsports.app";
const PLAIN_EMAIL = "e2e_user@ilwirsports.app";
const LEAGUE_SLUG = "e2e-flex-tennis-singles";

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error) throw new Error(`role_check_failed: ${error.message}`);
  if (!data) throw new Error("Forbidden: admin role required");
}

async function findUserIdByEmail(admin: any, email: string): Promise<string | null> {
  // Try profiles-by-username first (we sync username = email local-part on create).
  // This avoids auth.admin.listUsers entirely on the happy path, sidestepping the
  // GoTrue "Database error finding users" error when a trigger/index on auth.users
  // is misconfigured.
  const username = email.split("@")[0];
  const { data: prof } = await admin
    .from("profiles")
    .select("id")
    .eq("username", username)
    .maybeSingle();
  if (prof?.id) return prof.id as string;

  // Fallback: paged auth admin listUsers. Wrap so the raw GoTrue string
  // ("Database error finding users") is replaced with an actionable hint.
  for (let page = 1; page <= 10; page++) {
    // Retry up to 2 extra times on transient "Database error finding users"
    // (GoTrue ↔ Postgres pool blips). Bail out fast on any other error.
    let lastErr: any = null;
    let data: any = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await admin.auth.admin.listUsers({ page, perPage: 200 });
      if (!res.error) { data = res.data; lastErr = null; break; }
      lastErr = res.error;
      if (!/database error/i.test(res.error.message)) break;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
    if (lastErr) {
      const hint = /database error/i.test(lastErr.message)
        ? "GoTrue could not query auth.users after 3 attempts — usually a broken trigger on auth.users (e.g. handle_new_user) or a service-role key mismatch. Check recent migrations and SUPABASE_SERVICE_ROLE_KEY."
        : "Check SUPABASE_SERVICE_ROLE_KEY and recent auth-related migrations.";
      throw new Error(`auth.admin.listUsers failed: ${lastErr.message}. ${hint}`);
    }
    const hit = data?.users?.find((u: any) => (u.email ?? "").toLowerCase() === email.toLowerCase());
    if (hit) return hit.id;
    if (!data?.users?.length || data.users.length < 200) return null;
  }
  return null;
}

async function ensureUser(admin: any, email: string, password: string, displayName: string): Promise<string> {
  const existing = await findUserIdByEmail(admin, email);
  if (existing) return existing;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName },
  });
  if (error) {
    if (/already.*registered|already.*exists/i.test(error.message)) {
      throw new Error(
        `createUser(${email}) says the user already exists, but no matching profile was found for username "${email.split("@")[0]}". ` +
        `An orphan auth.users row likely exists — delete it or backfill the profile, then re-run.`,
      );
    }
    throw new Error(`createUser(${email}) failed: ${error.message}`);
  }
  return data.user!.id as string;
}


export const seedFlexE2EUsers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertAdmin(supabase, userId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const alphaPw = process.env.E2E_ALPHA_PASSWORD;
    const betaPw  = process.env.E2E_BETA_PASSWORD;
    const warnings: string[] = [];
    const fallback = () =>
      `E2E!${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
    let alphaPwResolved = alphaPw;
    let betaPwResolved = betaPw;
    if (!alphaPw) { alphaPwResolved = fallback(); warnings.push("E2E_ALPHA_PASSWORD missing — used random fallback"); }
    if (!betaPw)  { betaPwResolved  = fallback(); warnings.push("E2E_BETA_PASSWORD missing — used random fallback"); }
    const modPwResolved   = process.env.E2E_MOD_PASSWORD   ?? (warnings.push("E2E_MOD_PASSWORD missing — used random fallback"), fallback());
    const plainPwResolved = process.env.E2E_PLAIN_PASSWORD ?? (warnings.push("E2E_PLAIN_PASSWORD missing — used random fallback"), fallback());

    // 1) users
    const alphaUserId = await ensureUser(supabaseAdmin, ALPHA_EMAIL, alphaPwResolved!, "E2E Alpha");
    const betaUserId  = await ensureUser(supabaseAdmin, BETA_EMAIL,  betaPwResolved!,  "E2E Beta");
    const modUserId   = await ensureUser(supabaseAdmin, MOD_EMAIL,   modPwResolved,    "E2E Mod");
    const plainUserId = await ensureUser(supabaseAdmin, PLAIN_EMAIL, plainPwResolved,  "E2E User");

    // 2) profiles
    await supabaseAdmin.from("profiles").upsert(
      [
        { id: alphaUserId, username: "e2e_alpha", display_name: "E2E Alpha", onboarded: true },
        { id: betaUserId,  username: "e2e_beta",  display_name: "E2E Beta",  onboarded: true },
        { id: modUserId,   username: "e2e_mod",   display_name: "E2E Mod",   onboarded: true },
        { id: plainUserId, username: "e2e_user",  display_name: "E2E User",  onboarded: true },
      ],
      { onConflict: "id" },
    );

    // 2b) moderator role (idempotent)
    {
      const { error } = await supabaseAdmin
        .from("user_roles")
        .upsert({ user_id: modUserId, role: "moderator" }, { onConflict: "user_id,role" });
      if (error) throw new Error(`user_roles insert (moderator): ${error.message}`);
    }

    // 3) league
    const { data: existingLeague } = await supabaseAdmin
      .from("leagues")
      .select("id")
      .eq("slug", LEAGUE_SLUG)
      .maybeSingle();
    let leagueId: string = (existingLeague?.id as string) ?? "";
    if (!leagueId) {
      const { data, error } = await supabaseAdmin
        .from("leagues")
        .insert({
          name: "E2E Flex Tennis Singles",
          slug: LEAGUE_SLUG,
          sport: "tennis",
          format: "flex_singles",
          organizer_id: userId,
          status: "open",
        })
        .select("id")
        .single();
      if (error) throw new Error(`leagues insert: ${error.message}`);
      leagueId = data.id as string;
    }

    // 4) season
    const { data: existingSeason } = await supabaseAdmin
      .from("league_seasons")
      .select("id")
      .eq("league_id", leagueId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    let seasonId: string = (existingSeason?.id as string) ?? "";
    if (!seasonId) {
      const { data, error } = await supabaseAdmin
        .from("league_seasons")
        .insert({
          league_id: leagueId,
          name: "E2E Season 1",
          status: "open",
          entry_fee_cents: 0,
          currency: "USD",
          max_teams: 32,
        })
        .select("id")
        .single();
      if (error) throw new Error(`league_seasons insert: ${error.message}`);
      seasonId = data.id as string;
    }

    // 5) division
    const { data: existingDivision } = await supabaseAdmin
      .from("league_divisions")
      .select("id")
      .eq("league_id", leagueId)
      .eq("code", "A")
      .maybeSingle();
    let divisionId: string = (existingDivision?.id as string) ?? "";
    if (!divisionId) {
      const { data, error } = await supabaseAdmin
        .from("league_divisions")
        .insert({ league_id: leagueId, code: "A", name: "Division A" })
        .select("id")
        .single();
      if (error) throw new Error(`league_divisions insert: ${error.message}`);
      divisionId = data.id as string;
    }

    // 6) flex_players (capture player row IDs)
    const playerIdByUser: Record<string, string> = {};
    for (const uid of [alphaUserId, betaUserId, modUserId, plainUserId]) {
      const { data: existing } = await supabaseAdmin
        .from("flex_players")
        .select("id")
        .eq("season_id", seasonId)
        .eq("user_id", uid)
        .maybeSingle();
      if (existing?.id) {
        playerIdByUser[uid] = existing.id as string;
      } else {
        const { data, error } = await supabaseAdmin
          .from("flex_players")
          .insert({
            season_id: seasonId,
            user_id: uid,
            division_id: divisionId,
            status: "active",
          })
          .select("id")
          .single();
        if (error) throw new Error(`flex_players insert (${uid}): ${error.message}`);
        playerIdByUser[uid] = data.id as string;
      }
    }
    const alphaPlayerId = playerIdByUser[alphaUserId];
    const betaPlayerId  = playerIdByUser[betaUserId];

    // 7) flex_match
    const { data: existingMatch } = await supabaseAdmin
      .from("flex_matches")
      .select("id")
      .eq("season_id", seasonId)
      .eq("side_a_player_id", alphaPlayerId)
      .eq("side_b_player_id", betaPlayerId)
      .maybeSingle();
    let matchId: string = (existingMatch?.id as string) ?? "";
    if (!matchId) {
      const { data, error } = await supabaseAdmin
        .from("flex_matches")
        .insert({
          season_id: seasonId,
          division_id: divisionId,
          side_a_player_id: alphaPlayerId,
          side_b_player_id: betaPlayerId,
          status: "confirmed",
        })
        .select("id")
        .single();
      if (error) throw new Error(`flex_matches insert: ${error.message}`);
      matchId = data.id as string;
    }

    // 8) attendance
    await supabaseAdmin.from("flex_match_attendance").upsert(
      [
        { match_id: matchId, user_id: alphaUserId },
        { match_id: matchId, user_id: betaUserId },
      ],
      { onConflict: "match_id,user_id" },
    );

    // 9) confirmed result
    const { data: existingResult } = await supabaseAdmin
      .from("flex_match_results")
      .select("id, status")
      .eq("match_id", matchId)
      .maybeSingle();
    if (!existingResult) {
      const { error } = await supabaseAdmin.from("flex_match_results").insert({
        match_id: matchId,
        winner_side: "a",
        sets: [{ a: 6, b: 4 }, { a: 6, b: 2 }],
        reported_by: alphaUserId,
        confirmed_by: betaUserId,
        confirmed_at: new Date().toISOString(),
        status: "confirmed",
      });
      if (error) throw new Error(`flex_match_results insert: ${error.message}`);
    } else if (existingResult.status !== "confirmed") {
      await supabaseAdmin
        .from("flex_match_results")
        .update({
          status: "confirmed",
          confirmed_by: betaUserId,
          confirmed_at: new Date().toISOString(),
        })
        .eq("id", existingResult.id);
    }

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "system.e2e_seed",
        targetTable: "leagues",
        targetId: leagueId,
        before: null,
        after: null,
        metadata: { leagueSlug: LEAGUE_SLUG, leagueId, seasonId, divisionId, matchId, alphaUserId, betaUserId, modUserId, plainUserId, warnings },
      });
    } catch (e) { console.warn("[admin-e2e-seed.audit] failed", e); }

    return {
      leagueSlug: LEAGUE_SLUG,
      leagueId,
      seasonId,
      divisionId,
      matchId,
      alphaUserId,
      betaUserId,
      modUserId,
      plainUserId,
      alphaEmail: ALPHA_EMAIL,
      betaEmail: BETA_EMAIL,
      modEmail: MOD_EMAIL,
      plainEmail: PLAIN_EMAIL,
      warnings,
    };
  });
