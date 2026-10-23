import { defineTool } from "@lovable.dev/mcp-js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { guardStaffError, requireStaff, STAFF_ROLES } from "./_staff";
import { requestMatchesStaffContext } from "./_admin-pulse";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
} from "./_confirm-token";
import * as staffSurfaces from "@/lib/staff-surfaces.functions";
import { updateClubListingKind } from "@/lib/admin.functions";

const TOOL_NAME = "staff_club_action";

export default defineTool({
  name: TOOL_NAME,
  title: "ILWIR Staff: club action (preview & confirm)",
  description:
    "Two-step preview and confirm staff moderation on clubs: feature, suspend, or listing_kind. Requires staff role, an audit reason (>=8 chars), and a confirm_token on execution.",
  inputSchema: {
    action: z
      .enum(["feature", "suspend", "listing_kind"])
      .describe("Club moderation action to execute."),
    club_id: z.string().uuid().describe("Target clubs UUID."),
    featured: z
      .boolean()
      .optional()
      .describe("Required when action is 'feature': whether the club is featured."),
    suspended: z
      .boolean()
      .optional()
      .describe("Required when action is 'suspend': whether the club is suspended."),
    listing_kind: z
      .enum(["community", "directory"])
      .optional()
      .describe("Required when action is 'listing_kind': 'community' or 'directory', the values updateClubListingKind accepts."),
    reason: z
      .string()
      .trim()
      .min(8)
      .max(500)
      .describe("Audit reason for this club moderation action (8-500 chars)."),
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
    const guard = await requireStaff(ctx, STAFF_ROLES);
    if ("error" in guard) return guardStaffError(guard);

    if (input.action === "feature" && typeof input.featured !== "boolean") {
      return errorResult("featured (boolean) is required when action is 'feature'.", "invalid_input");
    }
    if (input.action === "suspend" && typeof input.suspended !== "boolean") {
      return errorResult("suspended (boolean) is required when action is 'suspend'.", "invalid_input");
    }
    if (input.action === "listing_kind" && !input.listing_kind) {
      return errorResult(
        "listing_kind ('community' | 'directory') is required when action is 'listing_kind'.",
        "invalid_input",
      );
    }

    const previewState = {
      action: input.action,
      club_id: input.club_id,
      featured: input.action === "feature" ? input.featured! : null,
      suspended: input.action === "suspend" ? input.suspended! : null,
      listing_kind: input.action === "listing_kind" ? input.listing_kind! : null,
      reason: input.reason,
    };
    const fingerprint = fingerprintConfirmState(previewState);

    if (!input.confirm_token) {
      const confirm_token = issueConfirmToken({
        actorId: guard.userId,
        tool: TOOL_NAME,
        target: input.club_id,
        fingerprint,
      });
      return jsonResult({
        mode: "preview",
        ...previewState,
        confirm_token,
        next_action:
          "Re-call staff_club_action with the identical parameters and confirm_token to execute this club action.",
      });
    }

    const sb = supabaseServiceRole();
    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries: [{ token: input.confirm_token, target: input.club_id, fingerprint }],
    });
    if (!redeemed.ok) {
      return errorResult(
        `Club action refused (${redeemed.code}). Request a fresh preview before confirming.`,
        redeemed.code,
      );
    }

    const traceId = randomUUID();
    try {
      let result: unknown;
      if (input.action === "feature") {
        result = await staffSurfaces.featureStaffClub({
          data: {
            clubId: input.club_id,
            featured: input.featured!,
          },
        });
      } else if (input.action === "suspend") {
        result = await staffSurfaces.suspendStaffClub({
          data: {
            clubId: input.club_id,
            suspended: input.suspended!,
            reason: input.reason,
          },
        });
      } else {
        let setListingKindFn:
          | ((args: { data: Record<string, unknown> }) => Promise<unknown>)
          | undefined;
        try {
          const candidate = (staffSurfaces as Record<string, unknown>).setStaffClubListingKind;
          if (typeof candidate === "function") {
            setListingKindFn = candidate as (args: { data: Record<string, unknown> }) => Promise<unknown>;
          }
        } catch {
          setListingKindFn = undefined;
        }

        if (typeof setListingKindFn === "function") {
          result = await setListingKindFn({
            data: {
              clubId: input.club_id,
              listingKind: input.listing_kind!,
              reason: input.reason,
            },
          });
        } else {
          result = await updateClubListingKind({
            data: {
              clubId: input.club_id,
              listingKind: input.listing_kind as any,
            },
          });
        }
      }

      // The write has succeeded from here on; an audit failure must not be reported as failure.
      let auditFailed = false;
      try {
        await logAdminMutation(sb, guard.userId, `club.${input.action}`, {
          tool: TOOL_NAME,
          traceId,
        table: "clubs",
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
      const msg = err?.message || "Could not complete club moderation action.";
      if (/not found/i.test(msg)) {
        return errorResult(msg, "not_found");
      }
      return errorResult(msg, "invalid_input");
    }
  },
});
