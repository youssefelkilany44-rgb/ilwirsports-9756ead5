import { defineTool } from "@lovable.dev/mcp-js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { COMPETITION_ROLES, guardStaffError, requireStaff } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";
import {
  PLAYOFF_TOP_N_MAX,
  PLAYOFF_TOP_N_MIN,
  readSeasonPlayoffTopN,
} from "@/lib/leagues/playoff-size";

const TOOL_NAME = "staff_set_season_playoff_size";

/**
 * C3-E: the season's playoff size is the qualifier rule every close engine reads. This is the one
 * staff write path for it. Preview binds the current and proposed sizes into the confirm token, so
 * a size that changed in between refuses the stale token. A closed season's playoff already exists,
 * so its size cannot change. The write is audited; an audit failure is surfaced, never hidden.
 */
export default defineTool({
  name: TOOL_NAME,
  title: "Competition Staff: set a season's playoff size (preview & confirm)",
  description:
    "Set how many top finishers qualify for a league season's playoff (2 to 64; the default is 8). Two steps: the preview shows the current and proposed size and returns a confirm_token bound to both; the confirm writes the size and the audit row. A closed season's playoff already exists, so its size cannot change. Restricted to competition staff.",
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  inputSchema: {
    season_id: z.string().uuid().describe("League season UUID (league_seasons) whose playoff size to set."),
    top_n: z
      .number()
      .int()
      .min(PLAYOFF_TOP_N_MIN)
      .max(PLAYOFF_TOP_N_MAX)
      .describe("How many top finishers qualify for the playoff (2-64)."),
    reason: z.string().trim().min(8).max(500).describe("Audit reason for the change (8-500 chars)."),
    confirm_token: z
      .string()
      .max(512)
      .optional()
      .describe("Token from the preview for the exact same season, top_n and reason. Omit it for the preview."),
  },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, COMPETITION_ROLES);
    if (!g.ok) return guardStaffError(g);

    const sb = supabaseServiceRole();
    const { data: season, error: sErr } = await sb
      .from("league_seasons")
      .select("id, name, status")
      .eq("id", input.season_id)
      .maybeSingle();
    if (sErr) return errorResult(`Could not read the season: ${sErr.message}`, "query_failed");
    if (!season) return errorResult(`Season ${input.season_id} not found.`, "not_found");
    if ((season as { status?: string }).status === "completed") {
      return errorResult(
        "This season is closed. Its playoff already exists, so the playoff size cannot change.",
        "season_closed",
      );
    }

    let currentTopN: number;
    try {
      currentTopN = await readSeasonPlayoffTopN(sb, input.season_id);
    } catch (err: any) {
      return errorResult(err?.message || "Could not read the season's playoff size.", "unavailable");
    }

    const previewState = {
      action: "set_season_playoff_size" as const,
      season_id: input.season_id,
      current_top_n: currentTopN,
      top_n: input.top_n,
      reason: input.reason,
    };
    const fingerprint = fingerprintConfirmState(previewState);

    if (!input.confirm_token) {
      const confirm_token = issueConfirmToken({
        actorId: g.userId,
        tool: TOOL_NAME,
        target: input.season_id,
        fingerprint,
      });
      return jsonResult({
        mode: "preview",
        season_id: input.season_id,
        season_name: (season as { name?: string }).name ?? null,
        current_top_n: currentTopN,
        proposed_top_n: input.top_n,
        changes: currentTopN !== input.top_n,
        confirm_token,
        next_action:
          currentTopN === input.top_n
            ? "The season already uses this playoff size. Nothing to confirm."
            : "Re-call staff_set_season_playoff_size with the same season_id, top_n, reason and confirm_token to save the size.",
      });
    }

    const redeemed = await redeemConfirmTokens(sb, {
      actorId: g.userId,
      tool: TOOL_NAME,
      entries: [{ token: input.confirm_token, target: input.season_id, fingerprint }],
    });
    if (!redeemed.ok) {
      return errorResult(
        `Playoff size change refused (${redeemed.code}). Request a fresh preview before confirming.`,
        redeemed.code,
      );
    }

    const { error: wErr } = await sb
      .from("qualifier_rules")
      .upsert(
        {
          season_id: input.season_id,
          top_n: input.top_n,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "season_id" },
      );
    if (wErr) return errorResult("Could not save the playoff size. Nothing changed.", "write_failed");

    const traceId = randomUUID();
    let auditFailed = false;
    try {
      await logAdminMutation(sb, g.userId, "season_playoff_size.set", {
        tool: TOOL_NAME,
        traceId,
        table: "qualifier_rules",
        rowCount: 1,
        extra: {
          season_id: input.season_id,
          from_top_n: currentTopN,
          to_top_n: input.top_n,
          reason: input.reason,
        },
      });
    } catch {
      // The size is saved. The failure is reported, not hidden (the C2-06 audit policy).
      auditFailed = true;
    }

    return jsonResult({
      ok: true,
      mode: "confirmed",
      trace_id: traceId,
      audit_failed: auditFailed,
      season_id: input.season_id,
      from_top_n: currentTopN,
      top_n: input.top_n,
    });
  },
});
