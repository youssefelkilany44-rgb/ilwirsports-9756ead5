import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { STAFF_ROLES, guardStaffError, requireStaff } from "./_staff";
import { supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";

export default defineTool({
  name: "admin_staff_recovery",
  description:
    "Staff recovery paths for exceptional operational incidents: disputed match score/status override, recovering corrupted or orphaned drafts, unblocking stalled seasons, or manual payment reconciliation. Fully audited. Restricted to staff.",
  annotations: {
    title: "Staff Operations: Incident Recovery",
    destructiveHint: true,
  },
  parameters: z.object({
    action: z.enum([
      "override_match_result",
      "recover_user_draft",
      "unstick_season_status",
      "reconcile_entry_payment",
    ]).describe("Recovery action to execute"),
    target_id: z.string().uuid().describe("Target entity UUID (match_id, user_id, season_id, or payment_id)"),
    reason: z.string().min(5).max(500).describe("Mandatory incident reason for audit trail"),
    payload: z.record(z.any()).optional().describe("Action-specific parameters (e.g. scores, status)"),
  }),
  handler: async (args, ctx) => {
    const g = await requireStaff(ctx, STAFF_ROLES);
    if (!g.ok) return guardStaffError(g);

    const sb = supabaseServiceRole();
    let beforeState: any = null;
    let afterState: any = null;
    let tableName = "";

    if (args.action === "override_match_result") {
      tableName = "league_matches";
      const { data: match, error: mErr } = await sb
        .from("league_matches")
        .select("id, season_id, status, home_score, away_score")
        .eq("id", args.target_id)
        .maybeSingle();

      if (mErr || !match) {
        return {
          content: [{ type: "text", text: `[not_found] Match ${args.target_id} not found.` }],
          isError: true,
        };
      }
      beforeState = match;

      const homeScore = args.payload?.home_score ?? match.home_score ?? 0;
      const awayScore = args.payload?.away_score ?? match.away_score ?? 0;
      const newStatus = args.payload?.status ?? "completed";

      const { error: uErr } = await sb
        .from("league_matches")
        .update({
          home_score: homeScore,
          away_score: awayScore,
          status: newStatus,
        })
        .eq("id", args.target_id);

      if (uErr) {
        return {
          content: [{ type: "text", text: `[update_failed] ${uErr.message}` }],
          isError: true,
        };
      }
      afterState = { id: match.id, status: newStatus, home_score: homeScore, away_score: awayScore };
    } else if (args.action === "recover_user_draft") {
      tableName = "wizard_drafts";
      const { data: draft, error: dErr } = await sb
        .from("wizard_drafts")
        .select("id, user_id, wizard_key, step_index, data, updated_at")
        .eq("id", args.target_id)
        .maybeSingle();

      if (dErr || !draft) {
        return {
          content: [{ type: "text", text: `[not_found] Draft ${args.target_id} not found.` }],
          isError: true,
        };
      }
      beforeState = draft;
      afterState = { ...draft, recovered_at: new Date().toISOString() };
    } else if (args.action === "unstick_season_status") {
      tableName = "league_seasons";
      const { data: season, error: sErr } = await sb
        .from("league_seasons")
        .select("id, status, name")
        .eq("id", args.target_id)
        .maybeSingle();

      if (sErr || !season) {
        return {
          content: [{ type: "text", text: `[not_found] Season ${args.target_id} not found.` }],
          isError: true,
        };
      }
      beforeState = season;
      const newStatus = args.payload?.status ?? "active";
      const { error: uErr } = await sb
        .from("league_seasons")
        .update({ status: newStatus })
        .eq("id", args.target_id);

      if (uErr) {
        return {
          content: [{ type: "text", text: `[update_failed] ${uErr.message}` }],
          isError: true,
        };
      }
      afterState = { id: season.id, status: newStatus };
    } else if (args.action === "reconcile_entry_payment") {
      tableName = "participant_payments";
      const { data: pay, error: pErr } = await sb
        .from("participant_payments")
        .select("id, status, amount_cents, session_id, user_id")
        .eq("id", args.target_id)
        .maybeSingle();

      if (pErr || !pay) {
        return {
          content: [{ type: "text", text: `[not_found] Payment ${args.target_id} not found.` }],
          isError: true,
        };
      }
      beforeState = pay;
      const newStatus = args.payload?.status ?? "approved";
      const { error: uErr } = await sb
        .from("participant_payments")
        .update({ status: newStatus })
        .eq("id", args.target_id);

      if (uErr) {
        return {
          content: [{ type: "text", text: `[update_failed] ${uErr.message}` }],
          isError: true,
        };
      }
      afterState = { id: pay.id, status: newStatus };
    }

    await logAdminMutation(sb, g.userId, args.action, {
      tool: "admin_staff_recovery",
      table: tableName,
      rowCount: 1,
      extra: {
        target_id: args.target_id,
        reason: args.reason,
        before: beforeState,
        after: afterState,
      },
    });

    const response = {
      ok: true,
      action: args.action,
      target_id: args.target_id,
      reason: args.reason,
      before: beforeState,
      after: afterState,
    };

    return {
      content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
      structuredContent: response,
    };
  },
});
