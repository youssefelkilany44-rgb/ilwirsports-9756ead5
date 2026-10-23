import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { guardStaffError, requireStaff, STAFF_ROLES } from "./_staff";
import {
  fingerprintPublishState,
  issuePublishConfirmToken,
  verifyPublishConfirmToken,
} from "./_store-publish-confirm";
import * as staffSurfaces from "@/lib/staff-surfaces.functions";
import { updateClubListingKind } from "@/lib/admin.functions";

export default defineTool({
  name: "staff_club_action",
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
      .enum(["community", "venue_info", "verified_partner"])
      .optional()
      .describe("Required when action is 'listing_kind': new listing classification."),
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
        "listing_kind ('community' | 'venue_info' | 'verified_partner') is required when action is 'listing_kind'.",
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
    const fingerprint = fingerprintPublishState(previewState);

    if (!input.confirm_token) {
      const confirm_token = issuePublishConfirmToken({
        productId: input.club_id,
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

    const verified = verifyPublishConfirmToken({
      token: input.confirm_token,
      productId: input.club_id,
      fingerprint,
    });
    if (!verified.ok) {
      return errorResult(
        `Club action refused (${verified.code}). Request a fresh preview before confirming.`,
        verified.code,
      );
    }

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

      const sb = supabaseServiceRole();
      await logAdminMutation(sb, guard.userId, `club.${input.action}`, {
        tool: "staff_club_action",
        table: "clubs",
        rowCount: 1,
        extra: {
          ...previewState,
        },
      });

      return jsonResult({
        ok: true,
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
