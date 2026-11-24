import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { jsonResult, errorResult, supabaseServiceRole } from "./_admin";
import { safeStoreToolError } from "./_safe-store-error";
import { encodeAuditPageCursor, decodeAuditPageCursor, auditPageFilter } from "./_audit-page-cursor";

/**
 * Narrowly scoped read of the authoritative, persisted product audit ledger.
 * Avoid returning raw before/after JSON (may contain PII, internal metadata).
 * Each request is restricted to the signed-in merchant actor and one product.
 */
const safeProductState = (value: unknown) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const keys = [
    "id", "version_id", "title", "slug", "status", "is_active",
    "catalog_visible", "price_cents", "currency", "updated_at", "publish_at",
  ] as const;
  return Object.fromEntries(
    keys.filter((key) => key in source).map((key) => [key, source[key] ?? null]),
  );
};

export default defineTool({
  name: "store_remote_product_receipts",
  title: "Read verified product audit receipts for your own merchant actions",
  description:
    "Merchant staff read-only. List persisted product audit receipts for a specific product, restricted to actions by the currently authenticated actor. Returns receipt ID, timestamp, action and an allowlisted before/after product-state summary. Never returns raw audit JSON, customer data, tokens or service-role credentials. Supports bounded pagination. A missing receipt is NOT proof a mutation did not happen; inspect the product itself before retrying a write.",
  inputSchema: {
    product_id: z.string().uuid(),
    limit: z.number().int().min(1).max(25).default(10),
    // Opaque v1 (timestamp, UUID) page cursor; ISO-only legacy cursors are refused rather than silently skipping ties.
    before: z.string().min(12).max(256).optional(),
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id, limit, before }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const cursor = before ? decodeAuditPageCursor(before) : null;
    if (before && !cursor) return errorResult("Invalid audit pagination cursor.", "invalid_cursor");
    try {
      const sb = supabaseServiceRole();
      let query = sb.from("store_audit_log")
        .select("id,actor,action,entity,entity_id,before,after,created_at,idempotency_key")
        .eq("entity", "products")
        .eq("entity_id", product_id)
        .eq("actor", guard.userId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit((limit ?? 10) + 1);
      if (cursor) query = query.or(auditPageFilter(cursor));
      const { data, error } = await query;
      if (error) return safeStoreToolError("store_remote_product_receipts", "read product audit receipts", error, "read_failed");
      const rows = data ?? [];
      const page = rows.slice(0, limit ?? 10);
      return jsonResult({
        schema_version: "1.0",
        product_id,
        receipts: page.map((row) => ({
          receipt_id: row.id,
          actor_user_id: guard.userId,
          product_id: row.entity_id,
          action: row.action,
          occurred_at: row.created_at,
          before: safeProductState(row.before),
          after: safeProductState(row.after),
          has_idempotency_key: Boolean(row.idempotency_key),
        })),
        returned: page.length,
        has_more: rows.length > (limit ?? 10),
        next_before: rows.length > (limit ?? 10) && page.length ? encodeAuditPageCursor(page[page.length - 1]) : null,
        note: "Own-actor product receipts only; this does not replace a fresh product read-back.",
      }, "product_receipts");
    } catch {
      return safeStoreToolError("store_remote_product_receipts", "read product audit receipts", {}, "read_failed");
    }
  },
});
