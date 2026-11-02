import { defineTool } from "@lovable.dev/mcp-js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { errorResult, jsonResult, supabaseForUser, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { COMPETITION_ROLES, guardStaffError, requireStaff } from "./_staff";
import { requestMatchesStaffContext } from "./_admin-pulse";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
} from "./_confirm-token";
import {
  approveRegistration,
  enterResult,
  generateFixtures,
  rejectRegistration,
} from "@/lib/leagues.functions";
import { reopenMatchSheet } from "@/lib/league-sheet-confirm.functions";
import { LINKED_FIXTURE_DATA_ERROR } from "@/lib/league-fixture-safety";

const TOOL_NAME = "staff_team_league_action";

const FIXTURE_PREVIEW_LIMIT = 200;
const FIXTURE_VERSION = z.string().regex(/^[0-9a-f]{32}$/);

class FixtureScopeDeniedError extends Error {}
class FixtureSeasonNotFoundError extends Error {}

async function loadFixtureVersion(sb: ReturnType<typeof supabaseForUser>, seasonId: string): Promise<string> {
  const { data, error } = await (sb as any).rpc("league_staff_fixture_inputs", {
    p_season_id: seasonId,
  });
  if (error?.code === "42501") throw new FixtureScopeDeniedError();
  if (error?.code === "P0002") throw new FixtureSeasonNotFoundError();
  if (error) throw new Error("Could not read the authorized fixture snapshot.");
  const version = FIXTURE_VERSION.safeParse((data as Record<string, unknown> | null)?.fixture_version);
  if (!version.success) throw new Error("Could not verify the fixture snapshot.");
  return version.data;
}

/** Regenerating fixtures deletes every fixture in the season; list them so the preview shows what goes. */
async function loadFixturesToReplace(sb: ReturnType<typeof supabaseForUser>, seasonId: string) {
  const { data, error, count } = await sb
    .from("league_fixtures")
    .select("id, round, status, home_team_id, away_team_id, home_score, away_score", { count: "exact" })
    .eq("season_id", seasonId)
    .order("round", { ascending: true })
    .order("id", { ascending: true })
    .limit(FIXTURE_PREVIEW_LIMIT);
  if (error) throw new Error("Could not load the fixtures that would be replaced.");
  if (count == null) throw new Error("Could not verify the full fixture list to be replaced. Retry the preview.");
  const fixtures = (data ?? []) as Array<Record<string, unknown>>;
  return { total: count, listed: fixtures.length, fixtures };
}

export default defineTool({
  name: TOOL_NAME,
  title: "ILWIR Staff: team league action (preview & confirm)",
  description:
    "Two-step preview and confirm staff action on team leagues: generate_fixtures, approve_registration, reject_registration, enter_result, or reopen_sheet. Fixture generation requires a successful organizer/admin/fixtures-stage scope check and binds confirmation to the full current fixture snapshot. Fixtures with linked squad, media, match event or MVP records cannot be replaced until those records are reviewed and removed. replace_played=true regenerates every fixture in the season, so its preview lists the fixtures that will be replaced. Other actions retain their competition staff role guard. All actions require a matching authenticated MCP request, an audit reason (>=8 chars), and a confirm_token on execution.",
  inputSchema: {
    action: z
      .enum([
        "generate_fixtures",
        "approve_registration",
        "reject_registration",
        "enter_result",
        "reopen_sheet",
      ])
      .describe("Team league staff action to perform."),
    season_id: z
      .string()
      .uuid()
      .optional()
      .describe("Required for 'generate_fixtures': league_seasons UUID."),
    replace_played: z
      .boolean()
      .optional()
      .describe("Optional for 'generate_fixtures': whether to replace played fixtures (default false)."),
    team_id: z
      .string()
      .uuid()
      .optional()
      .describe("Required for 'approve_registration' and 'reject_registration': league_teams UUID."),
    fixture_id: z
      .string()
      .uuid()
      .optional()
      .describe("Required for 'enter_result' and 'reopen_sheet': league_fixtures UUID."),
    home_score: z
      .number()
      .int()
      .min(0)
      .max(99)
      .optional()
      .describe("Required for 'enter_result': home team score (0-99)."),
    away_score: z
      .number()
      .int()
      .min(0)
      .max(99)
      .optional()
      .describe("Required for 'enter_result': away team score (0-99)."),
    reason: z
      .string()
      .trim()
      .min(8)
      .max(500)
      .describe("Audit reason for this team league action (8-500 chars)."),
    confirm_token: z
      .string()
      .max(512)
      .optional()
      .describe("Confirmation token returned by a prior preview call for the exact same parameters."),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    if (!requestMatchesStaffContext(ctx)) {
      return errorResult(
        "The authenticated MCP identity does not match the active request.",
        "auth_context_mismatch",
      );
    }
    let guard: { ok: true; userId: string; role: string };
    if (input.action === "generate_fixtures") {
      const userId = ctx.getUserId();
      if (!ctx.isAuthenticated() || !ctx.getToken() || !userId) {
        return errorResult("Sign in again to generate fixtures.", "unauthenticated");
      }
      // The later user-scoped projection proves organizer/admin/active fixtures-stage authority.
      guard = { ok: true, userId, role: "fixture_scope" };
    } else {
      const staffGuard = await requireStaff(ctx, COMPETITION_ROLES);
      if ("error" in staffGuard) return guardStaffError(staffGuard);
      guard = staffGuard;
    }

    let targetId: string | undefined;
    let targetTable = "league_seasons";

    if (input.action === "generate_fixtures") {
      if (!input.season_id) {
        return errorResult("season_id is required when action is 'generate_fixtures'.", "invalid_input");
      }
      targetId = input.season_id;
      targetTable = "league_fixtures";
    } else if (input.action === "approve_registration" || input.action === "reject_registration") {
      if (!input.team_id) {
        return errorResult(`team_id is required when action is '${input.action}'.`, "invalid_input");
      }
      targetId = input.team_id;
      targetTable = "league_teams";
    } else if (input.action === "enter_result") {
      if (!input.fixture_id || typeof input.home_score !== "number" || typeof input.away_score !== "number") {
        return errorResult(
          "fixture_id, home_score, and away_score are required when action is 'enter_result'.",
          "invalid_input",
        );
      }
      targetId = input.fixture_id;
      targetTable = "league_fixtures";
    } else if (input.action === "reopen_sheet") {
      if (!input.fixture_id) {
        return errorResult("fixture_id is required when action is 'reopen_sheet'.", "invalid_input");
      }
      targetId = input.fixture_id;
      targetTable = "league_fixtures";
    }

    if (!targetId) {
      return errorResult("Missing target identifier for team league action.", "invalid_input");
    }

    let fixturesToReplace: Awaited<ReturnType<typeof loadFixturesToReplace>> | null = null;
    let fixtureVersion: string | null = null;
    if (input.action === "generate_fixtures") {
      try {
        fixtureVersion = await loadFixtureVersion(supabaseForUser(ctx), input.season_id!);
      } catch (err: any) {
        if (err instanceof FixtureScopeDeniedError) {
          return errorResult("You do not have active fixtures-stage access to this league.", "forbidden");
        }
        if (err instanceof FixtureSeasonNotFoundError) {
          return errorResult("Season not found.", "not_found");
        }
        return errorResult("The fixture snapshot could not be verified. Retry before requesting confirmation.", "fixture_snapshot_unavailable");
      }
    }
    if (input.action === "generate_fixtures" && input.replace_played === true) {
      try {
        fixturesToReplace = await loadFixturesToReplace(supabaseForUser(ctx), input.season_id!);
      } catch (err: any) {
        return errorResult(err?.message || "Could not load the fixtures that would be replaced.", "fixtures_read_failed");
      }
    }

    // Bind confirmation to the full ordered fixture version (and the disclosed list, when present).
    const previewState = {
      action: input.action,
      season_id: input.season_id ?? null,
      replace_played: input.replace_played ?? false,
      fixture_version: fixtureVersion,
      fixtures_to_replace: fixturesToReplace,
      team_id: input.team_id ?? null,
      fixture_id: input.fixture_id ?? null,
      home_score: input.home_score ?? null,
      away_score: input.away_score ?? null,
      reason: input.reason,
    };
    const fingerprint = fingerprintConfirmState(previewState);

    if (!input.confirm_token) {
      const confirm_token = issueConfirmToken({
        actorId: guard.userId,
        tool: TOOL_NAME,
        target: targetId,
        fingerprint,
      });
      return jsonResult({
        mode: "preview",
        ...previewState,
        confirm_token,
        next_action:
          input.action === "generate_fixtures"
            ? "Fixtures with linked squad, media, match event or MVP records cannot be replaced until those records are reviewed and removed. Re-call staff_team_league_action with the identical parameters and confirm_token to execute this action."
            : "Re-call staff_team_league_action with the identical parameters and confirm_token to execute this action.",
      });
    }

    const sb = supabaseServiceRole();
    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries: [{ token: input.confirm_token, target: targetId, fingerprint }],
    });
    if (!redeemed.ok) {
      return errorResult(
        `Team league action refused (${redeemed.code}). Request a fresh preview before confirming.`,
        redeemed.code,
      );
    }

    const traceId = randomUUID();
    try {
      let result: unknown;
      if (input.action === "generate_fixtures") {
        result = await generateFixtures({
          data: {
            season_id: input.season_id!,
            replace_played: input.replace_played ?? false,
            expected_fixture_version: fixtureVersion!,
          },
        });
      } else if (input.action === "approve_registration") {
        result = await approveRegistration({
          data: {
            team_id: input.team_id!,
          },
        });
      } else if (input.action === "reject_registration") {
        result = await rejectRegistration({
          data: {
            team_id: input.team_id!,
            reason: input.reason,
          },
        });
      } else if (input.action === "enter_result") {
        result = await enterResult({
          data: {
            fixture_id: input.fixture_id!,
            home_score: input.home_score!,
            away_score: input.away_score!,
          },
        });
      } else {
        result = await reopenMatchSheet({
          data: {
            fixture_id: input.fixture_id!,
          },
        });
      }

      // The write has succeeded from here on; an audit failure must not be reported as failure.
      let auditFailed = false;
      try {
        await logAdminMutation(sb, guard.userId, `team_league.${input.action}`, {
          tool: TOOL_NAME,
          traceId,
        table: targetTable,
        rowCount: 1,
        extra: {
          ...previewState,
        },
        });
      } catch {
        auditFailed = true;
      }

      return jsonResult({
        ok: true,
        trace_id: traceId,
        audit_failed: auditFailed,
        mode: "confirmed",
        ...previewState,
        result,
      });
    } catch (err: any) {
      const msg = err?.message || "Could not complete team league action.";
      if (input.action === "generate_fixtures") {
        if (msg === LINKED_FIXTURE_DATA_ERROR) {
          return errorResult(LINKED_FIXTURE_DATA_ERROR, "fixture_linked_data");
        }
        if (/schedule changed|fixture snapshot|stale/i.test(msg)) {
          return errorResult(
            "The fixture snapshot changed after preview. Request a fresh preview before confirming again.",
            "confirm_token_stale",
          );
        }
        return errorResult(
          "Fixture generation failed or its result could not be confirmed. Refresh the season and request a fresh preview before retrying.",
          "operation_uncertain",
        );
      }
      if (/not found/i.test(msg)) {
        return errorResult(msg, "not_found");
      }
      return errorResult(msg, "invalid_input");
    }
  },
});
