import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { classifyToolError } from "../_telemetry";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
  verifyConfirmToken,
} from "./_confirm-token";

const TOOL = "store_manage_collections";

const Updates = z
  .object({
    title: z.string().trim().min(2).max(120).optional(),
    subtitle: z.string().trim().max(240).nullable().optional(),
    hero_url: z.string().url().max(2048).nullable().optional(),
    sort: z.number().int().min(0).max(9999).optional(),
  })
  .strict();

const MAX_PRODUCTS = 50;

function visibleCollection(row: Record<string, unknown>) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle ?? null,
    hero_url: row.hero_url ?? null,
    sort: row.sort ?? 0,
    status: row.status,
    publish_at: row.publish_at ?? null,
    updated_at: row.updated_at ?? null,
  };
}

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint =
    mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(`store_manage_collections: ${mapped.message} — ${hint}`, mapped.code);
}

/**
 * Store future-proof Phase 2 (PR E): collection update + product assignment
 * as an MCP tool. Creation stays with store_collection_drafts; publication
 * stays with the separately authorized catalog release workflow — this tool
 * never changes a collection's status or publish_at, and it proves that by
 * reading the row back after an update. Product assignment goes through the
 * product authority (updateProductDraft), so every product write is audited
 * (store.product_draft_update) and visibility flags are never touched.
 *
 * Every write is two-step: preview_* returns an actor/target/content-bound
 * 15-minute confirm_token; the write action requires it and the token is
 * single-use.
 */
export default defineTool({
  name: TOOL,
  title: "Update a collection and assign products to it",
  description:
    "Staff only (admin/super_admin/store_manager). action=preview_update/update changes a collection's title, subtitle, hero_url or sort (never its status: publication stays with the approved release workflow). action=preview_assign/assign sets products.collection_id for up to 50 products; preview_unassign/unassign clears it. Create collections with store_collection_drafts; list them there too. Every write needs the preview's confirm_token and is audited. Use store_get_product_detail to find product_ids.",
  inputSchema: {
    action: z.enum([
      "preview_update",
      "update",
      "preview_assign",
      "assign",
      "preview_unassign",
      "unassign",
    ]),
    collection_id: z.string().uuid().optional(),
    updates: Updates.optional(),
    product_ids: z.array(z.string().uuid()).min(1).max(MAX_PRODUCTS).optional(),
    confirm_token: z.string().max(512).optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: async (
    { action, collection_id, updates, product_ids, confirm_token, trace_id },
    ctx,
  ) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);

    const isUpdate = action === "preview_update" || action === "update";
    const isAssign = action === "preview_assign" || action === "assign";
    const isPreview = action.startsWith("preview_");

    if (isUpdate && (!collection_id || !updates || Object.keys(updates).length === 0)) {
      return errorResult(
        "update needs collection_id and at least one updates field.",
        "missing_fields",
      );
    }
    if (isAssign && !collection_id) {
      return errorResult("assign needs collection_id.", "missing_fields");
    }
    if (!isUpdate && (!product_ids || product_ids.length === 0)) {
      return errorResult("assign/unassign needs product_ids.", "missing_fields");
    }

    try {
      const { listCollections, upsertCollection } = await import("@/lib/store-admin.functions");
      const all = await listCollections();
      if (!Array.isArray(all))
        return errorResult("Collection authority returned invalid data.", "backend_contract_error");

      if (isUpdate || isAssign) {
        const found = all.find((row) => row.id === collection_id);
        if (!found)
          return errorResult("Collection not found — verify the collection_id", "not_found");

        if (isUpdate) {
          const existing = found as Record<string, unknown>;
          // Status and publish_at always pass through unchanged: this tool
          // cannot publish, schedule or archive a collection.
          const payload = {
            id: existing.id,
            slug: existing.slug,
            title: updates?.title ?? existing.title,
            subtitle:
              updates?.subtitle !== undefined ? updates.subtitle : (existing.subtitle ?? null),
            hero_url:
              updates?.hero_url !== undefined ? updates.hero_url : (existing.hero_url ?? null),
            sort: updates?.sort ?? existing.sort ?? 0,
            status: existing.status,
            publish_at: existing.publish_at ?? null,
          };
          const target = `collection:${collection_id}`;
          const fingerprint = fingerprintConfirmState({ version: 1, action: "update", payload });
          if (isPreview) {
            const token = issueConfirmToken({
              actorId: guard.userId,
              tool: TOOL,
              target,
              fingerprint,
            });
            return jsonResult(
              {
                schema_version: "1.0",
                preview: payload,
                before: visibleCollection(existing),
                mutation: false,
                confirmation_required: true,
                confirm_token: token,
                expires_in_seconds: 900,
              },
              "manage_collections",
            );
          }
          if (!confirm_token)
            return errorResult(
              "Preview first and supply the confirmation token.",
              "confirm_token_required",
            );
          const checked = verifyConfirmToken({
            token: confirm_token,
            actorId: guard.userId,
            tool: TOOL,
            target,
            fingerprint,
          });
          if (!checked.ok)
            return errorResult(
              "The update preview is expired, stale or invalid; request a new preview.",
              checked.code,
            );
          const consumed = await redeemConfirmTokens(supabaseServiceRole(), {
            actorId: guard.userId,
            tool: TOOL,
            entries: [{ token: confirm_token, target, fingerprint }],
          });
          if (!consumed.ok)
            return errorResult(
              "This confirmation is unavailable or has already been used; request a new preview.",
              consumed.code,
            );

          // The React admin's server function is the single write authority;
          // it enforces edit permission and audits store.collection_update.
          const saved = await upsertCollection({ data: payload });
          if (!saved || saved.id !== collection_id) {
            return errorResult(
              "Collection authority returned an unexpected result; inspect the catalog before retrying.",
              "write_result_unverified",
            );
          }
          if (
            saved.status !== existing.status ||
            (saved.publish_at ?? null) !== (existing.publish_at ?? null)
          ) {
            return errorResult(
              "The write changed collection status, which this tool never does; inspect the catalog before retrying.",
              "write_result_unverified",
            );
          }
          const sb = supabaseServiceRole();
          const audit = await sb
            .from("admin_audit_log")
            .select("id,action,created_at")
            .eq("actor_id", guard.userId)
            .eq("target_table", "store_collections")
            .eq("target_id", collection_id)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          return jsonResult(
            {
              schema_version: "1.0",
              updated: true,
              collection: visibleCollection(saved as Record<string, unknown>),
              actor_user_id: guard.userId,
              authority: "store-admin.functions.upsertCollection",
              audit: audit.error
                ? { verified: false, reason: "audit_read_failed" }
                : audit.data
                  ? {
                      verified: true,
                      receipt_id: audit.data.id,
                      action: audit.data.action,
                      at: audit.data.created_at,
                    }
                  : { verified: false, reason: "no_receipt_found" },
            },
            "manage_collections",
          );
        }
      }

      // assign / unassign
      const nextCollectionId = isAssign ? collection_id : null;
      const sb = supabaseServiceRole() as any;
      const { data: products, error: readErr } = await sb
        .from("products")
        .select("id, slug, title, collection_id")
        .in("id", product_ids);
      if (readErr) return safeDatabaseError("read the products", readErr);
      const foundIds = new Set(((products ?? []) as Array<{ id: string }>).map((row) => row.id));
      const missing = (product_ids ?? []).filter((id) => !foundIds.has(id));
      if (missing.length > 0) {
        return errorResult(
          `Product not found: ${missing.join(", ")} — verify every product_id`,
          "not_found",
        );
      }

      const sortedIds = [...(product_ids ?? [])].sort();
      const target = isAssign ? `collection:${collection_id}` : "collection:none";
      const fingerprint = fingerprintConfirmState({
        version: 1,
        action: isAssign ? "assign" : "unassign",
        collection_id: nextCollectionId,
        product_ids: sortedIds,
      });
      if (isPreview) {
        const token = issueConfirmToken({ actorId: guard.userId, tool: TOOL, target, fingerprint });
        return jsonResult(
          {
            schema_version: "1.0",
            preview: {
              collection_id: nextCollectionId,
              products: (products as Array<Record<string, unknown>>).map((row) => ({
                id: row.id,
                slug: row.slug,
                title: row.title,
                from_collection_id: row.collection_id ?? null,
                to_collection_id: nextCollectionId,
              })),
            },
            mutation: false,
            confirmation_required: true,
            confirm_token: token,
            expires_in_seconds: 900,
          },
          "manage_collections",
        );
      }
      if (!confirm_token)
        return errorResult(
          "Preview first and supply the confirmation token.",
          "confirm_token_required",
        );
      const checked = verifyConfirmToken({
        token: confirm_token,
        actorId: guard.userId,
        tool: TOOL,
        target,
        fingerprint,
      });
      if (!checked.ok)
        return errorResult(
          "The assignment preview is expired, stale or invalid; request a new preview.",
          checked.code,
        );
      const consumed = await redeemConfirmTokens(supabaseServiceRole(), {
        actorId: guard.userId,
        tool: TOOL,
        entries: [{ token: confirm_token, target, fingerprint }],
      });
      if (!consumed.ok)
        return errorResult(
          "This confirmation is unavailable or has already been used; request a new preview.",
          consumed.code,
        );

      // Assignment writes go through the product authority so each product
      // gets its own store.product_draft_update audit row and visibility
      // flags are provably untouched.
      const { updateProductDraft } = await import("@/lib/store/product-authority.server");
      const assigned: Array<{ id: unknown; slug: unknown; collection_id: unknown }> = [];
      for (const id of sortedIds) {
        const row = (await updateProductDraft(
          { id, collection_id: nextCollectionId },
          {
            supabase: sb as never,
            userId: guard.userId,
          },
        )) as Record<string, unknown>;
        if (!row || row.id !== id || (row.collection_id ?? null) !== nextCollectionId) {
          return safeDatabaseError(
            `verify the assignment of product ${id} (earlier products in this call may already be assigned; re-preview to continue)`,
            new Error("assignment_readback_mismatch"),
          );
        }
        assigned.push({ id: row.id, slug: row.slug, collection_id: row.collection_id ?? null });
      }
      await sb.from("store_audit_log").insert({
        actor: guard.userId,
        action: `mcp.store_manage_collections.${isAssign ? "assign" : "unassign"}`,
        entity: "products",
        entity_id: null,
        after: {
          via: "mcp",
          collection_id: nextCollectionId,
          product_ids: sortedIds,
          count: assigned.length,
          trace_id: trace_id ?? null,
        },
      });
      return jsonResult(
        {
          schema_version: "1.0",
          assigned: isAssign,
          unassigned: !isAssign,
          collection_id: nextCollectionId,
          products: assigned,
          count: assigned.length,
          actor_user_id: guard.userId,
          authority: "store.product-authority.updateProductDraft",
        },
        "manage_collections",
      );
    } catch (e) {
      return safeDatabaseError("manage the collection", e);
    }
  },
});
