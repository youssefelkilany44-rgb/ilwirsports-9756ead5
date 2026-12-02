import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { maskContactInText } from "./admin-reviews-moderate";
import { guardStaffError, requireStaff } from "./_staff";

const STORE_REVIEW_ROLES = ["admin", "super_admin", "store_manager", "moderator"] as const;

export default defineTool({
  name: "store_moderate_product_reviews",
  title: "Store: product review moderation & replies",
  description:
    "Staff/Store Manager tool to list store product reviews, hide or restore a review (with reason >= 8 chars), or post an official ILWIR Store reply. Contact details in review text are masked and all writes are audited in store_audit_log.",
  inputSchema: {
    action: z.enum(["list", "hide", "restore", "reply"]),
    product_id: z.string().uuid().optional(),
    review_id: z.string().uuid().optional(),
    status: z.enum(["all", "visible", "pending", "hidden"]).default("all"),
    reason: z.string().trim().max(500).optional(),
    reply_text: z.string().trim().max(1000).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ action, product_id, review_id, status, reason, reply_text, limit }, ctx) => {
    const guard = await requireStaff(ctx, STORE_REVIEW_ROLES);
    if (!guard.ok) return guardStaffError(guard);

    const sb = supabaseServiceRole();

    if (action === "list") {
      let query = sb
        .from("reviews")
        .select(
          "id, product_id, user_id, rating, body, photo_url, verified_kind, status, admin_reply, replied_at, helpful_count, moderation_reason, created_at, products:product_id(title, slug)",
        )
        .order("created_at", { ascending: false })
        .limit(limit);
      if (product_id) query = query.eq("product_id", product_id);
      if (status !== "all") query = query.eq("status", status);

      const { data, error } = await query;
      if (error) return errorResult("Could not load product reviews.", "product_reviews_read_failed");

      const reviews = (data ?? []).map((row: any) => ({
        id: row.id,
        product_id: row.product_id,
        product_title: row.products?.title ?? null,
        product_slug: row.products?.slug ?? null,
        rating: row.rating,
        body: maskContactInText(typeof row.body === "string" ? row.body : null),
        photo_url: row.photo_url ?? null,
        verified_kind: row.verified_kind ?? "paid",
        status: row.status ?? "visible",
        admin_reply: row.admin_reply ?? null,
        replied_at: row.replied_at ?? null,
        helpful_count: Number(row.helpful_count) || 0,
        moderation_reason: row.moderation_reason ?? null,
        created_at: row.created_at,
      }));
      return jsonResult({ reviews, count: reviews.length });
    }

    if (!review_id) return errorResult("Provide a review_id.", "invalid_input");

    const now = new Date().toISOString();
    let patch: Record<string, unknown>;
    if (action === "reply") {
      const reply = (reply_text ?? "").trim();
      if (reply.length < 2) return errorResult("Provide reply_text (>= 2 chars).", "invalid_input");
      patch = {
        admin_reply: reply,
        admin_reply_by: guard.userId,
        replied_at: now,
        updated_at: now,
      };
    } else {
      const modReason = (reason ?? "").trim();
      if (modReason.length < 8) {
        return errorResult("A reason of at least 8 characters is required.", "reason_required");
      }
      patch = {
        status: action === "hide" ? "hidden" : "visible",
        moderation_reason: modReason,
        moderated_at: now,
        updated_at: now,
      };
    }

    const { error } = await sb.from("reviews").update(patch).eq("id", review_id);
    if (error) return errorResult("Product review update failed.", "product_review_update_failed");

    try {
      await sb.from("store_audit_log").insert({
        entity: "product_review",
        entity_id: review_id,
        action: `mcp_product_review_${action}`,
        actor: guard.userId,
        after: patch,
      });
    } catch (auditErr) {
      console.warn("[store_moderate_product_reviews] audit log failed", (auditErr as Error).message);
    }

    return jsonResult({ ok: true, review_id, action, patch });
  },
});
