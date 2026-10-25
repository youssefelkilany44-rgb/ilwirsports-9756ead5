import { errorResult, jsonResult, supabaseServiceRole } from "@/lib/mcp/tools/_admin";
import { logAdminMutation } from "@/lib/mcp/tools/_admin-audit";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "@/lib/mcp/tools/_confirm-token";

const TOOL_NAME = "competition_staff_action";
const PAGE_SIZE = 500;

export type CompetitionPlayerStaffActionInput = {
  action: "message_player" | "message_season" | "remove_player" | "remove_team" | "report_player";
  season_id?: string;
  reason?: string;
  message?: string;
  target_user_id?: string;
  team_id?: string;
  details?: string;
  refund_owed?: boolean;
  confirm_token?: string;
  trace_id?: string | null;
};
async function readAllRows<T>(queryFactory: () => any, description: string): Promise<T[]> {
  const rows: T[] = [];
  let expectedCount: number | null = null;
  for (let from = 0; expectedCount === null || from < expectedCount; from += PAGE_SIZE) {
    const { data, error, count } = await queryFactory().range(from, from + PAGE_SIZE - 1);
    if (error || typeof count !== "number") throw new Error(`Could not read a complete ${description} list.`);
    if (count > 50_000) throw new Error(`The ${description} list exceeds the 50,000 row safety limit.`);
    if (expectedCount !== null && count !== expectedCount) {
      throw new Error(`The ${description} list changed while it was being read. Request a fresh preview.`);
    }
    expectedCount = count;
    const page = (data ?? []) as T[];
    const expectedPageLength = Math.min(PAGE_SIZE, Math.max(0, expectedCount - from));
    if (page.length !== expectedPageLength) throw new Error(`The ${description} list was incomplete. Request a fresh preview.`);
    rows.push(...page);
  }
  return rows;
}

async function loadEntryBindings(
  sb: ReturnType<typeof supabaseServiceRole>,
  kind: "flex_entry" | "league_entry",
  targetId: string,
  userId: string,
) {
  return readAllRows<{ id: string; order_id: string; state: "pending" | "fulfilled"; amount_cents: number }>(
    () => sb
      .from("order_entitlements")
      .select("id, order_id, state, amount_cents", { count: "exact" })
      .eq("kind", kind)
      .eq("target_id", targetId)
      .eq("user_id", userId)
      .order("id", { ascending: true }),
    "payment binding",
  );
}

async function auditStaffAction(
  sb: ReturnType<typeof supabaseServiceRole>,
  actorId: string,
  action: string,
  table: string,
  targetId: string,
  traceId: string,
  extra: Record<string, unknown>,
): Promise<boolean> {
  try {
    await logAdminMutation(sb, actorId, action, {
      tool: TOOL_NAME,
      table,
      traceId,
      rowCount: 1,
      extra: { target_id: targetId, ...extra },
    });
    return true;
  } catch {
    return false;
  }
}

async function loadSeasonPlayerAudience(
  sb: ReturnType<typeof supabaseServiceRole>,
  seasonId: string,
) {
  const { data: season, error: seasonError } = await sb
    .from("league_seasons")
    .select("id, league_id")
    .eq("id", seasonId)
    .maybeSingle();
  if (seasonError || !season) throw new Error("Could not read that league season.");

  const [flexPlayers, teamRows] = await Promise.all([
    readAllRows<{ id: string; user_id: string | null }>(
      () => sb.from("flex_players").select("id, user_id", { count: "exact" })
        .eq("season_id", seasonId).eq("status", "active").order("id", { ascending: true }),
      "current Flex player",
    ),
    readAllRows<{ id: string; captain_user_id: string | null; name?: string | null }>(
      () => sb.from("league_teams").select("id, captain_user_id, name", { count: "exact" })
        .eq("season_id", seasonId).eq("status", "confirmed").order("id", { ascending: true }),
      "current team",
    ),
  ]);
  const teamIds = teamRows.map((team) => team.id);
  let teamPlayers: Array<{ user_id: string | null }> = [];
  for (let index = 0; index < teamIds.length; index += 200) {
    const teamBatch = teamIds.slice(index, index + 200);
    const rows = await readAllRows<{ team_id: string; user_id: string | null }>(
      () => sb.from("league_team_players").select("team_id, user_id", { count: "exact" })
        .in("team_id", teamBatch).order("team_id", { ascending: true }).order("user_id", { ascending: true }),
      "current team roster",
    );
    teamPlayers.push(...rows);
  }

  const userIds = Array.from(
    new Set(
      [
        ...flexPlayers.map((row) => row.user_id),
        ...teamRows.map((team) => team.captain_user_id),
        ...teamPlayers.map((row) => row.user_id),
      ].filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  );
  return { leagueId: (season as { league_id: string }).league_id, userIds, flexPlayers, teamRows };
}

async function loadFlexPlayerRemovalState(
  sb: ReturnType<typeof supabaseServiceRole>,
  seasonId: string,
  userId: string,
) {
  const [{ data: season, error: seasonError }, { data: player, error: playerError }] = await Promise.all([
    sb.from("league_seasons").select("id, league_id, status, entry_fee_cents").eq("id", seasonId).maybeSingle(),
    sb.from("flex_players").select("id, user_id, status").eq("season_id", seasonId).eq("user_id", userId).maybeSingle(),
  ]);
  if (seasonError || !season) throw new Error("Could not read that league season.");
  if (playerError || !player) throw new Error("That user is not a current Flex player in this season.");
  if ((season as any).status === "completed" || (season as any).status === "archived") {
    throw new Error("Closed or archived seasons cannot remove players.");
  }
  if ((player as any).status !== "active") throw new Error("That Flex entry is no longer active.");

  const bindings = await loadEntryBindings(sb, "flex_entry", seasonId, userId);
  if (bindings.some((binding) => binding.state === "pending")) {
    throw new Error("A pending Flex payment binding must be resolved before removing this player.");
  }
  const paid = bindings.some((binding) => binding.state === "fulfilled");
  if (Number((season as any).entry_fee_cents ?? 0) > 0 && !paid) {
    throw new Error("Payment status for this active Flex entry could not be verified; no change was made.");
  }

  const openMatches = await readAllRows<{ id: string; status: string }>(
    () => sb.from("flex_matches").select("id, status", { count: "exact" })
      .eq("season_id", seasonId).in("status", ["proposed", "accepted"])
      .or(`side_a_player_id.eq.${(player as any).id},side_b_player_id.eq.${(player as any).id}`)
      .order("id", { ascending: true }),
    "open Flex match",
  );
  return {
    seasonId,
    leagueId: (season as any).league_id as string,
    playerId: (player as any).id as string,
    userId,
    status: (player as any).status as string,
    paid,
    bindingIds: bindings.filter((binding) => binding.state === "fulfilled").map((binding) => binding.id),
    openMatchIds: openMatches.map((match) => match.id),
  };
}

async function loadTeamRemovalState(
  sb: ReturnType<typeof supabaseServiceRole>,
  teamId: string,
) {
  const { data: team, error: teamError } = await sb.from("league_teams")
    .select("id, season_id, captain_user_id, status, amount_cents, name")
    .eq("id", teamId).maybeSingle();
  if (teamError || !team) throw new Error("Could not read that team entry.");
  if ((team as any).status === "withdrawn") throw new Error("That team entry is already withdrawn.");
  if ((team as any).status !== "confirmed") {
    throw new Error("Pending team registrations must use the existing reject_registration action.");
  }

  const { data: season, error: seasonError } = await sb.from("league_seasons")
    .select("id, league_id, status")
    .eq("id", (team as any).season_id).maybeSingle();
  if (seasonError || !season) throw new Error("Could not read that league season.");
  if ((season as any).status === "completed" || (season as any).status === "archived") {
    throw new Error("Closed or archived seasons cannot remove team entries.");
  }

  const roster = await readAllRows<{ team_id: string; user_id: string | null }>(
    () => sb.from("league_team_players").select("team_id, user_id", { count: "exact" })
      .eq("team_id", teamId).order("team_id", { ascending: true }).order("user_id", { ascending: true }),
    "team roster",
  );
  const recipientIds = Array.from(new Set([
    (team as any).captain_user_id as string | null,
    ...roster.map((row) => row.user_id),
  ].filter((id): id is string => typeof id === "string" && id.length > 0))).sort();
  if (!recipientIds.length) throw new Error("The team has no verifiable members to notify; no change was made.");

  const fixtures = await readAllRows<{ id: string; status: string }>(
    () => sb.from("league_fixtures").select("id, status", { count: "exact" })
      .eq("season_id", (team as any).season_id)
      .or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`)
      .order("id", { ascending: true }),
    "team fixture",
  );
  const liveOrHistoricalFixtures = fixtures.filter((fixture) => fixture.status !== "void");
  if (liveOrHistoricalFixtures.length) {
    throw new Error("This team has scheduled or played fixtures. Resolve those fixtures before removing the team.");
  }

  const amountCents = Number((team as any).amount_cents ?? 0);
  const bindings = amountCents > 0
    ? await loadEntryBindings(sb, "league_entry", teamId, (team as any).captain_user_id)
    : [];
  if (amountCents > 0 && bindings.some((binding) => binding.state === "pending")) {
    throw new Error("A pending league payment binding must be resolved before removing this team.");
  }
  const paid = amountCents > 0 && bindings.some((binding) => binding.state === "fulfilled");
  if (amountCents > 0 && !paid) {
    throw new Error("Payment status for this confirmed team could not be verified; no change was made.");
  }

  return {
    teamId,
    seasonId: (team as any).season_id as string,
    leagueId: (season as any).league_id as string,
    captainUserId: (team as any).captain_user_id as string,
    teamName: (team as any).name as string,
    status: (team as any).status as string,
    amountCents,
    paid,
    bindingIds: bindings.filter((binding) => binding.state === "fulfilled").map((binding) => binding.id),
    recipientIds,
    fixtureIds: fixtures.map((fixture) => fixture.id),
  };
}


/** Call only after a server-side competition-staff check; returns current rows and public display names. */
export async function listCompetitionSeasonActionTargets(seasonId: string) {
  const sb = supabaseServiceRole();
  const audience = await loadSeasonPlayerAudience(sb, seasonId);
  let profiles: Array<{ id: string; display_name: string | null }> = [];
  for (let offset = 0; offset < audience.userIds.length; offset += 200) {
    const userBatch = audience.userIds.slice(offset, offset + 200);
    const { data, error } = await sb.from("profiles").select("id, display_name").in("id", userBatch);
    if (error) throw new Error("Could not load current season player names.");
    profiles.push(...((data ?? []) as Array<{ id: string; display_name: string | null }>));
  }
  const names = new Map(profiles.map((profile) => [profile.id, profile.display_name?.trim() || ""]));
  return {
    players: audience.userIds.map((userId) => ({ userId, displayName: names.get(userId) ?? "" })),
    flexPlayers: audience.flexPlayers
      .filter((row) => typeof row.user_id === "string" && row.user_id.length > 0)
      .map((row) => ({ entryId: row.id, userId: row.user_id as string, displayName: names.get(row.user_id as string) ?? "" })),
    teams: audience.teamRows.map((team) => ({ teamId: team.id, name: team.name ?? "" })),
  };
}

/** Resolve only seasons where this profile is on a current Flex or confirmed team roster. */
export async function listPlayerCompetitionActionSeasons(userId: string) {
  const sb = supabaseServiceRole();
  const [flexRows, rosterRows, captainRows] = await Promise.all([
    readAllRows<{ season_id: string }>(
      () => sb.from("flex_players").select("season_id", { count: "exact" })
        .eq("user_id", userId).eq("status", "active").order("season_id", { ascending: true }),
      "active Flex season",
    ),
    readAllRows<{ team_id: string }>(
      () => sb.from("league_team_players").select("team_id", { count: "exact" })
        .eq("user_id", userId).order("team_id", { ascending: true }),
      "team roster membership",
    ),
    readAllRows<{ id: string; season_id: string; name: string | null }>(
      () => sb.from("league_teams").select("id, season_id, name", { count: "exact" })
        .eq("captain_user_id", userId).eq("status", "confirmed").order("id", { ascending: true }),
      "confirmed team captain entry",
    ),
  ]);

  const rosterTeamIds = Array.from(new Set(rosterRows.map((row) => row.team_id).filter(Boolean))).sort();
  const rosterTeams: Array<{ id: string; season_id: string; name: string | null }> = [];
  for (let offset = 0; offset < rosterTeamIds.length; offset += 200) {
    const batch = rosterTeamIds.slice(offset, offset + 200);
    rosterTeams.push(...await readAllRows<{ id: string; season_id: string; name: string | null }>(
      () => sb.from("league_teams").select("id, season_id, name", { count: "exact" })
        .in("id", batch).eq("status", "confirmed").order("id", { ascending: true }),
      "confirmed team roster entry",
    ));
  }

  const flexSeasonIds = new Set(flexRows.map((row) => row.season_id));
  const teamRows = new Map([...captainRows, ...rosterTeams].map((team) => [team.id, team]));
  const seasonIds = Array.from(new Set([
    ...flexSeasonIds,
    ...Array.from(teamRows.values(), (team) => team.season_id),
  ])).sort();
  if (!seasonIds.length) return [];

  const seasons = await readAllRows<{ id: string; name: string; league_id: string }>(
    () => sb.from("league_seasons").select("id, name, league_id", { count: "exact" })
      .in("id", seasonIds).order("id", { ascending: true }),
    "player competition season",
  );
  if (!seasons.length) return [];
  const leagueIds = Array.from(new Set(seasons.map((season) => season.league_id))).sort();
  const leagues = await readAllRows<{ id: string; name: string | null }>(
    () => sb.from("leagues").select("id, name", { count: "exact" })
      .in("id", leagueIds).order("id", { ascending: true }),
    "player competition league",
  );
  const leagueNames = new Map(leagues.map((league) => [league.id, league.name?.trim() || ""]));
  return seasons.map((season) => ({
    seasonId: season.id,
    seasonName: season.name,
    leagueName: leagueNames.get(season.league_id) ?? "",
    hasFlexEntry: flexSeasonIds.has(season.id),
  }));
}

/** Shared write path; both the MCP handler and authenticated web server function guard before calling. */
export async function handleCompetitionPlayerStaffAction(
  input: CompetitionPlayerStaffActionInput,
  actorId: string,
) {
  const sb = supabaseServiceRole();
  if (input.action === "message_player" || input.action === "message_season") {
    if (!input.season_id) return errorResult("season_id is required.", "invalid_input");
    if (input.action === "message_player" && !input.target_user_id) {
      return errorResult("target_user_id is required when messaging one player.", "invalid_input");
    }
    if (!input.message || input.message.trim().length < 2) {
      return errorResult("A message of at least two characters is required.", "invalid_input");
    }
    if (!input.reason || input.reason.trim().length < 8) {
      return errorResult("A reason of at least eight characters is required and will be shown to players.", "invalid_input");
    }

    let audience: Awaited<ReturnType<typeof loadSeasonPlayerAudience>>;
    try {
      audience = await loadSeasonPlayerAudience(sb, input.season_id);
    } catch (error) {
      return errorResult(error instanceof Error ? error.message : "Could not read current season players.", "read_failed");
    }

    const recipientIds =
      input.action === "message_player"
        ? audience.userIds.includes(input.target_user_id!)
          ? [input.target_user_id!]
          : []
        : audience.userIds;
    if (input.action === "message_player" && recipientIds.length === 0) {
      return errorResult("That user is not a current player in this season.", "not_a_season_player");
    }
    if (recipientIds.length === 0) {
      return errorResult("There are no current players to message in this season.", "no_recipients");
    }

    const messageState = {
      action: input.action,
      season_id: input.season_id,
      league_id: audience.leagueId,
      target_user_id: input.action === "message_player" ? input.target_user_id : null,
      recipient_ids: recipientIds,
      message: input.message.trim(),
      reason: input.reason.trim(),
    };
    const fingerprint = fingerprintConfirmState(messageState);
    const target = [
      input.action,
      input.season_id,
      input.target_user_id ?? "all",
    ].join(":");
    const preview = {
      action: input.action,
      season_id: input.season_id,
      ...(input.action === "message_player" ? { target_user_id: input.target_user_id } : {}),
      recipients: recipientIds.length,
      message: input.message.trim(),
      reason: input.reason.trim(),
      will_happen:
        input.action === "message_player"
          ? ["Send this message and its reason to the named current season player"]
          : ["Send this message and its reason to " + recipientIds.length + " current season player(s)"],
    };

    if (!input.confirm_token) {
      return jsonResult(
        {
          ...preview,
          confirm_token: issueConfirmToken({ actorId: actorId, tool: TOOL_NAME, target, fingerprint }),
          next_action: "Show the exact message, reason, and recipient count. Send only after explicit staff approval by repeating these inputs with confirm_token.",
        },
        "competition_staff_preview",
      );
    }

    const redeemed = await redeemConfirmTokens(sb, {
      actorId: actorId,
      tool: TOOL_NAME,
      entries: [{ token: input.confirm_token, target, fingerprint }],
    });
    if (!redeemed.ok) return errorResult("Refused (" + redeemed.code + "). Request a fresh preview.", redeemed.code);

    const traceId = input.trace_id ?? crypto.randomUUID();
    try {
      await logAdminMutation(sb, actorId, "league." + input.action, {
        tool: TOOL_NAME,
        table: "league_seasons",
        traceId,
        rowCount: recipientIds.length,
        extra: {
          season_id: input.season_id,
          target_user_id: input.action === "message_player" ? input.target_user_id : null,
          recipients: recipientIds.length,
          message_fingerprint: fingerprint,
          reason: input.reason.trim(),
        },
      });
    } catch {
      return errorResult("Message not queued because the audit write failed. Trace ID: " + traceId, "audit_failed");
    }

    let delivery: any;
    try {
      const { notifyUsers: notifySeasonPlayers } = await import("@/lib/notify.server");
      delivery = await notifySeasonPlayers({
        userIds: recipientIds,
        category: "messages",
        title: input.action === "message_player" ? "Message from league staff" : "League season message",
        body: input.message.trim() + "\n\nReason: " + input.reason.trim(),
        url: "/leagues/" + audience.leagueId,
        event: input.action === "message_player" ? "league_staff_player_message" : "league_staff_season_message",
        dedupeKey: [
          input.action,
          input.season_id,
          input.target_user_id ?? "all",
          traceId,
        ].join(":"),
        source: "competition-staff-action",
      });
    } catch {
      return jsonResult({
        message_queued: false,
        delivery_unknown: true,
        next_action: "Inspect notification history before retrying this audited message.",
        trace_id: traceId,
      }, "competition_staff_result");
    }
    return jsonResult(
      {
        season_id: input.season_id,
        recipients: recipientIds.length,
        delivery: {
          attempted: delivery.attempted,
          history: delivery.history,
          pushed: delivery.pushed,
          emailed: delivery.emailed,
          skipped: delivery.skipped,
          failed: delivery.failed,
        },
        trace_id: traceId,
        audit_failed: false,
      },
      "competition_staff_result",
    );
  }

  if (input.action === "remove_player") {
    if (!input.season_id || !input.target_user_id) {
      return errorResult("season_id and target_user_id are required to remove a Flex player.", "invalid_input");
    }
    if (!input.reason || input.reason.trim().length < 8) {
      return errorResult("A reason of at least eight characters is required and will be shown to the player.", "invalid_input");
    }

    let state: Awaited<ReturnType<typeof loadFlexPlayerRemovalState>>;
    try {
      state = await loadFlexPlayerRemovalState(sb, input.season_id, input.target_user_id);
    } catch (error) {
      return errorResult(error instanceof Error ? error.message : "Could not verify this Flex entry.", "remove_player_refused");
    }
    if (state.paid && input.refund_owed === undefined) {
      return jsonResult({
        action: input.action,
        season_id: state.seasonId,
        target_user_id: state.userId,
        paid: true,
        question: "This entry has a verified paid binding. Is a refund owed? Reply with refund_owed=true or refund_owed=false. No payment will be moved.",
        no_change: true,
      }, "competition_staff_preview");
    }
    if (!state.paid && input.refund_owed !== undefined) {
      return errorResult("refund_owed applies only to a verified paid entry.", "invalid_input");
    }

    const previewState = {
      action: input.action,
      season_id: state.seasonId,
      target_user_id: state.userId,
      player_entry_id: state.playerId,
      status: state.status,
      paid: state.paid,
      payment_binding_ids: state.bindingIds,
      open_match_ids: state.openMatchIds,
      reason: input.reason.trim(),
      refund_owed: state.paid ? input.refund_owed : null,
    };
    const target = `remove_player:${state.seasonId}:${state.userId}`;
    const fingerprint = fingerprintConfirmState(previewState);
    const preview = {
      ...previewState,
      refund: state.paid
        ? { owed: input.refund_owed, money_moved: false, recorded_in: "admin audit" }
        : null,
      will_happen: [
        "Mark this active Flex entry withdrawn",
        `Void ${state.openMatchIds.length} proposed/accepted Flex match(es); completed and disputed history stays unchanged`,
        "Notify the player with the reason",
      ],
    };
    if (!input.confirm_token) {
      return jsonResult({
        ...preview,
        confirm_token: issueConfirmToken({ actorId: actorId, tool: TOOL_NAME, target, fingerprint }),
        next_action: "Review the exact player, reason, refund answer, and matches. Execute only after staff approval using confirm_token.",
      }, "competition_staff_preview");
    }

    const redeemed = await redeemConfirmTokens(sb, {
      actorId: actorId,
      tool: TOOL_NAME,
      entries: [{ token: input.confirm_token, target, fingerprint }],
    });
    if (!redeemed.ok) return errorResult(`Refused (${redeemed.code}). Request a fresh preview.`, redeemed.code);

    const traceId = input.trace_id ?? crypto.randomUUID();
    const audited = await auditStaffAction(sb, actorId, "league.flex_player_removed", "flex_players", state.playerId, traceId, {
      season_id: state.seasonId,
      player_user_id: state.userId,
      reason: input.reason.trim(),
      previous_status: state.status,
      new_status: "withdrawn",
      payment_binding_ids: state.bindingIds,
      refund_owed: state.paid ? input.refund_owed : null,
      money_moved: false,
      open_match_ids: state.openMatchIds,
    });
    if (!audited) return errorResult(`Player not removed because the audit write failed. Trace ID: ${traceId}`, "audit_failed");

    const { data: flipped, error: updateError } = await (sb as any).from("flex_players")
      .update({ status: "withdrawn" })
      .eq("id", state.playerId)
      .eq("status", "active")
      .select("id")
      .maybeSingle();
    if (updateError) return errorResult(`Could not remove this player. Trace ID: ${traceId}`, "update_failed");
    if (!flipped) return errorResult("The Flex entry changed after preview. Request a fresh preview.", "state_changed");

    let matchesVoided = state.openMatchIds.length === 0;
    if (state.openMatchIds.length) {
      const { error: matchError, count: voidedCount } = await (sb as any).from("flex_matches")
        .update({ status: "void" })
        .eq("season_id", state.seasonId)
        .in("id", state.openMatchIds)
        .in("status", ["proposed", "accepted"])
        .select("id", { count: "exact" });
      matchesVoided = !matchError && voidedCount === state.openMatchIds.length;
    }

    let delivery: any;
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      delivery = await notifyUsers({
        userIds: [state.userId],
        category: "messages",
        title: "League entry update",
        body: `Your Flex entry was withdrawn. Reason: ${input.reason.trim()}`,
        url: `/leagues/${state.leagueId}`,
        event: "league_staff_player_removed",
        dedupeKey: `league_staff_player_removed:${state.seasonId}:${state.userId}:${traceId}`,
        source: "competition-staff-action",
      });
    } catch {
      return jsonResult({
        removed: true,
        matches_voided: matchesVoided,
        notification_failed: true,
        partial_failure: !matchesVoided ? "One or more open matches also need staff review." : undefined,
        trace_id: traceId,
        money_moved: false,
      }, "competition_staff_result");
    }
    return jsonResult({
      removed: true,
      matches_voided: matchesVoided,
      voided_matches: matchesVoided ? state.openMatchIds.length : null,
      partial_failure: !matchesVoided ? "The player was withdrawn, but one or more open matches need staff review." : undefined,
      refund: state.paid ? { owed: input.refund_owed, money_moved: false, recorded_in: "admin audit" } : null,
      delivery: { attempted: delivery.attempted, pushed: delivery.pushed, skipped: delivery.skipped, failed: delivery.failed },
      trace_id: traceId,
      audit_failed: false,
      money_moved: false,
    }, "competition_staff_result");
  }

  if (input.action === "remove_team") {
    if (!input.team_id) return errorResult("team_id is required to remove a team entry.", "invalid_input");
    if (!input.reason || input.reason.trim().length < 8) {
      return errorResult("A reason of at least eight characters is required and will be shown to the team.", "invalid_input");
    }

    let state: Awaited<ReturnType<typeof loadTeamRemovalState>>;
    try {
      state = await loadTeamRemovalState(sb, input.team_id);
    } catch (error) {
      return errorResult(error instanceof Error ? error.message : "Could not verify this team entry.", "remove_team_refused");
    }
    if (state.paid && input.refund_owed === undefined) {
      return jsonResult({
        action: input.action,
        team_id: state.teamId,
        season_id: state.seasonId,
        team_name: state.teamName,
        paid: true,
        question: "This team has a verified paid binding. Is a refund owed? Reply with refund_owed=true or refund_owed=false. No payment will be moved.",
        no_change: true,
      }, "competition_staff_preview");
    }
    if (!state.paid && input.refund_owed !== undefined) {
      return errorResult("refund_owed applies only to a verified paid team entry.", "invalid_input");
    }

    const previewState = {
      action: input.action,
      team_id: state.teamId,
      season_id: state.seasonId,
      team_name: state.teamName,
      status: state.status,
      amount_cents: state.amountCents,
      payment_binding_ids: state.bindingIds,
      fixture_ids: state.fixtureIds,
      recipient_ids: state.recipientIds,
      paid: state.paid,
      reason: input.reason.trim(),
      refund_owed: state.paid ? input.refund_owed : null,
    };
    const fingerprint = fingerprintConfirmState(previewState);
    const target = `remove_team:${state.seasonId}:${state.teamId}`;
    const preview = {
      ...previewState,
      refund: state.paid
        ? { owed: input.refund_owed, money_moved: false, recorded_in: "admin audit" }
        : null,
      will_happen: ["Mark the eligible team entry withdrawn", "Notify the team roster and captain with the reason"],
    };
    if (!input.confirm_token) {
      return jsonResult({
        ...preview,
        confirm_token: issueConfirmToken({ actorId: actorId, tool: TOOL_NAME, target, fingerprint }),
        next_action: "Review the exact team, reason, and refund answer. Execute only after staff approval using confirm_token.",
      }, "competition_staff_preview");
    }

    const redeemed = await redeemConfirmTokens(sb, {
      actorId: actorId,
      tool: TOOL_NAME,
      entries: [{ token: input.confirm_token, target, fingerprint }],
    });
    if (!redeemed.ok) return errorResult(`Refused (${redeemed.code}). Request a fresh preview.`, redeemed.code);

    const traceId = input.trace_id ?? crypto.randomUUID();
    const audited = await auditStaffAction(sb, actorId, "league.team_entry_removed", "league_teams", state.teamId, traceId, {
      season_id: state.seasonId,
      team_name: state.teamName,
      reason: input.reason.trim(),
      previous_status: state.status,
      new_status: "withdrawn",
      payment_binding_ids: state.bindingIds,
      refund_owed: state.paid ? input.refund_owed : null,
      money_moved: false,
    });
    if (!audited) return errorResult(`Team not removed because the audit write failed. Trace ID: ${traceId}`, "audit_failed");

    const { data: withdrawn, error: withdrawError } = await (sb as any).from("league_teams")
      .update({ status: "withdrawn" })
      .eq("id", state.teamId)
      .eq("status", "confirmed")
      .select("id")
      .maybeSingle();
    if (withdrawError) return errorResult(`Could not remove this team. Trace ID: ${traceId}`, "update_failed");
    if (!withdrawn) return errorResult("The team entry changed after preview. Request a fresh preview.", "state_changed");

    let delivery: any;
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      delivery = await notifyUsers({
        userIds: state.recipientIds,
        category: "messages",
        title: "League team entry update",
        body: `Your team entry was withdrawn. Reason: ${input.reason.trim()}`,
        url: `/leagues/${state.leagueId}`,
        event: "league_staff_team_removed",
        dedupeKey: `league_staff_team_removed:${state.seasonId}:${state.teamId}:${traceId}`,
        source: "competition-staff-action",
      });
    } catch {
      return jsonResult({ removed: true, notification_failed: true, trace_id: traceId, money_moved: false }, "competition_staff_result");
    }
    return jsonResult({
      removed: true,
      team_id: state.teamId,
      recipients: state.recipientIds.length,
      refund: state.paid ? { owed: input.refund_owed, money_moved: false, recorded_in: "admin audit" } : null,
      delivery: { attempted: delivery.attempted, pushed: delivery.pushed, skipped: delivery.skipped, failed: delivery.failed },
      trace_id: traceId,
      audit_failed: false,
      money_moved: false,
    }, "competition_staff_result");
  }

  if (input.action === "report_player") {
    if (!input.season_id || !input.target_user_id) {
      return errorResult("season_id and target_user_id are required to report a player.", "invalid_input");
    }
    if (!input.reason || input.reason.trim().length < 8) {
      return errorResult("A report reason of at least eight characters is required.", "invalid_input");
    }
    let audience: Awaited<ReturnType<typeof loadSeasonPlayerAudience>>;
    try {
      audience = await loadSeasonPlayerAudience(sb, input.season_id);
    } catch (error) {
      return errorResult(error instanceof Error ? error.message : "Could not verify current season players.", "read_failed");
    }
    if (!audience.userIds.includes(input.target_user_id)) {
      return errorResult("That user is not a current player in this season.", "not_a_season_player");
    }

    const reportState = {
      action: input.action,
      season_id: input.season_id,
      target_user_id: input.target_user_id,
      reason: input.reason.trim(),
      details: input.details?.trim() || null,
    };
    const target = `report_player:${input.season_id}:${input.target_user_id}`;
    const fingerprint = fingerprintConfirmState(reportState);
    if (!input.confirm_token) {
      return jsonResult({
        ...reportState,
        will_happen: ["File a user report for this current season participant"],
        confirm_token: issueConfirmToken({ actorId: actorId, tool: TOOL_NAME, target, fingerprint }),
        next_action: "Review the report details and execute only after staff approval using confirm_token.",
      }, "competition_staff_preview");
    }
    const redeemed = await redeemConfirmTokens(sb, {
      actorId: actorId,
      tool: TOOL_NAME,
      entries: [{ token: input.confirm_token, target, fingerprint }],
    });
    if (!redeemed.ok) return errorResult(`Refused (${redeemed.code}). Request a fresh preview.`, redeemed.code);

    const traceId = input.trace_id ?? crypto.randomUUID();
    const audited = await auditStaffAction(sb, actorId, "league.player_report_filed", "reports", input.target_user_id, traceId, {
      season_id: input.season_id,
      target_user_id: input.target_user_id,
      reason: input.reason.trim(),
      details: input.details?.trim() || null,
      target_type: "user",
    });
    if (!audited) return errorResult(`Report not filed because the audit write failed. Trace ID: ${traceId}`, "audit_failed");

    const { data: report, error: reportError } = await (sb as any).from("reports")
      .insert({
        reporter_id: actorId,
        target_type: "user",
        target_id: input.target_user_id,
        reason: input.reason.trim(),
        details: [`League season ${input.season_id}`, input.details?.trim()].filter(Boolean).join(" — "),
      })
      .select("id")
      .maybeSingle();
    if (reportError || !report) return errorResult(`Could not file this report. Trace ID: ${traceId}`, "report_failed");
    return jsonResult({ report_id: report.id, filed: true, trace_id: traceId, audit_failed: false }, "competition_staff_result");
  }

  return errorResult("Unsupported competition player action.", "invalid_input");
}
