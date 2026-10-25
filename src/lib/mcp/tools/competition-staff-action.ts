import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, COMPETITION_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
// Shared two-step token helper: actor- and tool-bound, single-use confirm tokens.
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
} from "./_confirm-token";

const TOOL_NAME = "competition_staff_action";

const ACTION = z.enum([
  "void_fixture",
  "auto_confirm_stale_sheets",
  "notify_captains",
  "message_player",
  "message_season",
  "remove_player",
  "remove_team",
  "report_player",
]);

const PAGE_SIZE = 500;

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
): Promise<{ leagueId: string; userIds: string[] }> {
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
    readAllRows<{ id: string; captain_user_id: string | null }>(
      () => sb.from("league_teams").select("id, captain_user_id", { count: "exact" })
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
  return { leagueId: (season as { league_id: string }).league_id, userIds };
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

async function notifyCaptains(
  sb: ReturnType<typeof supabaseServiceRole>,
  userIds: (string | null)[],
  title: string,
  body: string,
  url: string,
  event: string,
  dedupeKey: string,
) {
  const ids = Array.from(new Set(userIds.filter(Boolean) as string[]));
  if (!ids.length) return;
  const { notifyUsers } = await import("@/lib/notify.server");
  await notifyUsers({
    userIds: ids,
    category: "sessions",
    title,
    body,
    url,
    event,
    dedupeKey,
    source: "competition-staff-action",
  });
}

export default defineTool({
  name: "competition_staff_action",
  title: "Competition staff action (two-step)",
  description:
    "Staff only (admin/super_admin/tournament_manager). Void a fixture, auto-confirm stale score sheets, notify season captains, message current season players, remove a Flex player or eligible team entry, or report a current player. Player-facing messages include the staff reason. Paid entry removal requires an explicit refund-owed answer; it never moves money. First call returns a preview plus a 15-minute confirm token; the action runs ONLY on a second call echoing that token against unchanged state. Every execution is audited. Never invent scores, teams, or recipients.",
  inputSchema: {
    action: ACTION,
    season_id: z.string().uuid().optional(),
    fixture_id: z.string().uuid().optional(),
    reason: z.string().trim().min(2).max(500).optional(),
    message: z.string().trim().min(2).max(500).optional(),
    target_user_id: z.string().uuid().optional(),
    team_id: z.string().uuid().optional(),
    details: z.string().trim().max(500).optional(),
    refund_owed: z.boolean().optional(),
    older_than_hours: z.number().int().min(1).max(720).default(48),
    confirm_token: z.string().max(512).optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, [...COMPETITION_ROLES]);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole();
    const audit = async (action: string, targetTable: string, targetId: string, after: unknown) => {
      await logAdminMutation(sb, guard.userId, action, {
        tool: "competition_staff_action",
        table: targetTable,
        traceId: input.trace_id ?? null,
        rowCount: 1,
        extra: { target_id: targetId, after },
      });
    };

    if (input.action === "void_fixture") {
      if (!input.fixture_id) return errorResult("fixture_id is required.", "invalid_input");
      const { data: fx, error: fxError } = await sb
        .from("league_fixtures")
        .select(
          "id, status, season_id, home_team_id, away_team_id, home:home_team_id(name, captain_user_id), away:away_team_id(name, captain_user_id)",
        )
        .eq("id", input.fixture_id)
        .maybeSingle();
      if (fxError) return errorResult(fxError.message, "read_failed");
      if (!fx) return errorResult("Fixture not found.", "not_found");
      const preview = {
        action: input.action,
        fixture_id: input.fixture_id,
        status: (fx as any).status,
        home: (fx as any).home?.name ?? null,
        away: (fx as any).away?.name ?? null,
        will_happen: ["Set status void, clear both scores", "Notify both captains with the reason"],
      };
      const voidTarget = `void_fixture:${input.fixture_id}`;
      if (!input.confirm_token)
        return jsonResult(
          { ...preview, confirm_token: issueConfirmToken({ actorId: guard.userId, tool: TOOL_NAME, target: voidTarget, fingerprint: fingerprintConfirmState(preview) }), next_action: "Show this preview to the admin. Run only after they explicitly approve, by calling again with confirm_token and reason." },
          "competition_staff_preview",
        );
      if (!input.reason) return errorResult("A reason is required (shown to both captains).", "invalid_input");
      const redeemed = await redeemConfirmTokens(sb, {
        actorId: guard.userId,
        tool: TOOL_NAME,
        entries: [{ token: input.confirm_token, target: voidTarget, fingerprint: fingerprintConfirmState(preview) }],
      });
      if (!redeemed.ok) return errorResult(`Refused (${redeemed.code}). Request a fresh preview.`, redeemed.code);
      const { error } = await (sb as any)
        .from("league_fixtures")
        .update({ status: "void", void_reason: input.reason, home_score: null, away_score: null })
        .eq("id", input.fixture_id);
      if (error) return errorResult(error.message, "void_failed");
      await notifyCaptains(
        sb,
        [(fx as any).home?.captain_user_id, (fx as any).away?.captain_user_id],
        "Fixture voided",
        input.reason,
        "/leagues",
        "league_fixture_voided",
        `league_fixture_voided:${input.fixture_id}`,
      );
      await audit("league.fixture_voided", "league_fixtures", input.fixture_id, { status: "void" });
      return jsonResult({ fixture_id: input.fixture_id, voided: true }, "competition_staff_result");
    }

    if (input.action === "auto_confirm_stale_sheets") {
      if (!input.season_id) return errorResult("season_id is required.", "invalid_input");
      const cutoff = new Date(Date.now() - input.older_than_hours * 3600_000).toISOString();
      const { data: stale, error } = await sb
        .from("league_fixtures")
        .select("id")
        .eq("season_id", input.season_id)
        .eq("sheet_status", "pending_confirm")
        .lt("sheet_submitted_at", cutoff);
      if (error) return errorResult(error.message, "read_failed");
      const ids = ((stale ?? []) as any[]).map((r) => r.id);
      const preview = {
        action: input.action,
        season_id: input.season_id,
        older_than_hours: input.older_than_hours,
        will_confirm: ids,
        will_happen: [`Confirm ${ids.length} stale sheet(s) as-is (disputed sheets untouched)`],
      };
      const sheetsTarget = `auto_confirm_stale_sheets:${input.season_id}`;
      if (!input.confirm_token)
        return jsonResult(
          { ...preview, confirm_token: issueConfirmToken({ actorId: guard.userId, tool: TOOL_NAME, target: sheetsTarget, fingerprint: fingerprintConfirmState(preview) }), next_action: "Show this preview to the admin. Run only after they explicitly approve, by calling again with confirm_token." },
          "competition_staff_preview",
        );
      const redeemed = await redeemConfirmTokens(sb, {
        actorId: guard.userId,
        tool: TOOL_NAME,
        entries: [{ token: input.confirm_token, target: sheetsTarget, fingerprint: fingerprintConfirmState(preview) }],
      });
      if (!redeemed.ok) return errorResult(`Refused (${redeemed.code}). Request a fresh preview.`, redeemed.code);
      // Recompute the stale set at confirm time — fixtures confirmed since the
      // preview are not re-touched.
      const { data: fresh } = await sb
        .from("league_fixtures")
        .select("id")
        .eq("season_id", input.season_id)
        .eq("sheet_status", "pending_confirm")
        .lt("sheet_submitted_at", cutoff);
      const freshIds = ((fresh ?? []) as any[]).map((r) => r.id).filter((id: string) => ids.includes(id));
      for (const id of freshIds) {
        await (sb as any)
          .from("league_fixtures")
          .update({ sheet_status: "confirmed" })
          .eq("id", id)
          .eq("sheet_status", "pending_confirm");
      }
      await audit("league.sheets_auto_confirmed", "league_fixtures", input.season_id, { flipped: freshIds });
      return jsonResult({ season_id: input.season_id, flipped: freshIds }, "competition_staff_result");
    }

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
            confirm_token: issueConfirmToken({ actorId: guard.userId, tool: TOOL_NAME, target, fingerprint }),
            next_action: "Show the exact message, reason, and recipient count. Send only after explicit staff approval by repeating these inputs with confirm_token.",
          },
          "competition_staff_preview",
        );
      }

      const redeemed = await redeemConfirmTokens(sb, {
        actorId: guard.userId,
        tool: TOOL_NAME,
        entries: [{ token: input.confirm_token, target, fingerprint }],
      });
      if (!redeemed.ok) return errorResult("Refused (" + redeemed.code + "). Request a fresh preview.", redeemed.code);

      const traceId = input.trace_id ?? crypto.randomUUID();
      try {
        await logAdminMutation(sb, guard.userId, "league." + input.action, {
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
          confirm_token: issueConfirmToken({ actorId: guard.userId, tool: TOOL_NAME, target, fingerprint }),
          next_action: "Review the exact player, reason, refund answer, and matches. Execute only after staff approval using confirm_token.",
        }, "competition_staff_preview");
      }

      const redeemed = await redeemConfirmTokens(sb, {
        actorId: guard.userId,
        tool: TOOL_NAME,
        entries: [{ token: input.confirm_token, target, fingerprint }],
      });
      if (!redeemed.ok) return errorResult(`Refused (${redeemed.code}). Request a fresh preview.`, redeemed.code);

      const traceId = input.trace_id ?? crypto.randomUUID();
      const audited = await auditStaffAction(sb, guard.userId, "league.flex_player_removed", "flex_players", state.playerId, traceId, {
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
          confirm_token: issueConfirmToken({ actorId: guard.userId, tool: TOOL_NAME, target, fingerprint }),
          next_action: "Review the exact team, reason, and refund answer. Execute only after staff approval using confirm_token.",
        }, "competition_staff_preview");
      }

      const redeemed = await redeemConfirmTokens(sb, {
        actorId: guard.userId,
        tool: TOOL_NAME,
        entries: [{ token: input.confirm_token, target, fingerprint }],
      });
      if (!redeemed.ok) return errorResult(`Refused (${redeemed.code}). Request a fresh preview.`, redeemed.code);

      const traceId = input.trace_id ?? crypto.randomUUID();
      const audited = await auditStaffAction(sb, guard.userId, "league.team_entry_removed", "league_teams", state.teamId, traceId, {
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
          confirm_token: issueConfirmToken({ actorId: guard.userId, tool: TOOL_NAME, target, fingerprint }),
          next_action: "Review the report details and execute only after staff approval using confirm_token.",
        }, "competition_staff_preview");
      }
      const redeemed = await redeemConfirmTokens(sb, {
        actorId: guard.userId,
        tool: TOOL_NAME,
        entries: [{ token: input.confirm_token, target, fingerprint }],
      });
      if (!redeemed.ok) return errorResult(`Refused (${redeemed.code}). Request a fresh preview.`, redeemed.code);

      const traceId = input.trace_id ?? crypto.randomUUID();
      const audited = await auditStaffAction(sb, guard.userId, "league.player_report_filed", "reports", input.target_user_id, traceId, {
        season_id: input.season_id,
        target_user_id: input.target_user_id,
        reason: input.reason.trim(),
        details: input.details?.trim() || null,
        target_type: "user",
      });
      if (!audited) return errorResult(`Report not filed because the audit write failed. Trace ID: ${traceId}`, "audit_failed");

      const { data: report, error: reportError } = await (sb as any).from("reports")
        .insert({
          reporter_id: guard.userId,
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

    if (input.action !== "notify_captains") {
      return errorResult("Unsupported competition staff action.", "invalid_input");
    }
    // notify_captains
    if (!input.season_id) return errorResult("season_id is required.", "invalid_input");
    const { data: teams, error: teamError } = await sb
      .from("league_teams")
      .select("captain_user_id")
      .eq("season_id", input.season_id)
      .eq("status", "confirmed");
    if (teamError) return errorResult(teamError.message, "read_failed");
    const captains = Array.from(
      new Set(((teams ?? []) as any[]).map((t) => t.captain_user_id).filter(Boolean)),
    ) as string[];
    const preview = {
      action: input.action,
      season_id: input.season_id,
      recipients: captains.length,
      will_happen: [`Send a notice to ${captains.length} confirmed squad captain(s)`],
    };
    const notifyTarget = `notify_captains:${input.season_id}`;
    if (!input.confirm_token)
      return jsonResult(
        { ...preview, confirm_token: issueConfirmToken({ actorId: guard.userId, tool: TOOL_NAME, target: notifyTarget, fingerprint: fingerprintConfirmState(preview) }), next_action: "Show this preview to the admin. Run only after they explicitly approve, by calling again with confirm_token and message." },
        "competition_staff_preview",
      );
    if (!input.message) return errorResult("A message is required.", "invalid_input");
    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries: [{ token: input.confirm_token, target: notifyTarget, fingerprint: fingerprintConfirmState(preview) }],
    });
    if (!redeemed.ok) return errorResult(`Refused (${redeemed.code}). Request a fresh preview.`, redeemed.code);
    await notifyCaptains(sb, captains, "League notice", input.message, "/leagues", "league_staff_notice", `league_staff_notice:${input.season_id}:${Date.now()}`);
    await audit("league.season_notified", "league_seasons", input.season_id, { recipients: captains.length });
    return jsonResult({ season_id: input.season_id, recipients: captains.length }, "competition_staff_result");
  },
});
