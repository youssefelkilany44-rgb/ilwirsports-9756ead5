import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { logAdminMutation } from "./_admin-audit";
import { PdpSectionsSchema } from "@/lib/store/pdp-sections";
import { canonicalJson } from "@/lib/store/mutation-protocol.server";

export default defineTool({
  name: "save_product_draft",
  title: "Save new product AI draft version",
  description:
    "Staff/Admin. Save a private product AI draft. For product-page sections, provide page_sections as an ordered array of typed blocks (text, highlights, existing image ID, existing video, FAQ); call dry_run to inspect, then save with a unique idempotency_key. No public product changes; publication/rollback goes through publish_product_page. Older snapshots beyond 20 per product are pruned.",
  inputSchema: {
    product_id: z.string().uuid(),
    snapshot: z
      .record(z.any())
      .default({})
      .describe("Draft JSON payload (title, description, faq, pillars, etc.)."),
    page_sections: PdpSectionsSchema.optional().describe(
      "Complete ordered product-page sections. Array order is display order; use managed image IDs, never external embeds. Empty [] removes custom sections only when later published.",
    ),
    base_updated_at: z.string().datetime({ offset: true }).optional().describe(
      "Optimistic product updated_at from a previous preview; stale versions are refused.",
    ),
    dry_run: z.boolean().default(false),
    idempotency_key: z.string().uuid().optional().describe(
      "Required for page_sections draft saves; a stable UUID per intended save, reused on retry.",
    ),
    note: z.string().max(200).optional(),
  },
  annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ product_id, snapshot, note, page_sections, base_updated_at, dry_run, idempotency_key }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole();
    if (page_sections === undefined && "pdp_sections" in snapshot) {
      return errorResult("Use typed page_sections instead of an unvalidated snapshot layout.", "invalid_input");
    }
    if (page_sections !== undefined && !idempotency_key) {
      return errorResult("Product-page drafts require idempotency_key (UUID).", "idempotency_required");
    }
    if (page_sections !== undefined && idempotency_key) {
      const { data: prior, error: priorError } = await sb.from("product_ai_drafts")
        .select("id,product_id,created_by,snapshot,created_at")
        .eq("id", idempotency_key).maybeSingle();
      if (priorError) return errorResult("Could not check draft idempotency.", "read_failed");
      if (prior) {
        const oldSnapshot = (prior as any).snapshot ?? {};
        const submitted = canonicalJson({ ...snapshot, pdp_sections: page_sections });
        const previous = canonicalJson({ ...oldSnapshot, product_updated_at: undefined, kind: undefined });
        if ((prior as any).product_id !== product_id || (prior as any).created_by !== guard.userId ||
            previous !== submitted) {
          return errorResult("This draft idempotency_key was used for a different snapshot.", "idempotency_conflict");
        }
        return jsonResult({ mode: "replayed", changed: false, draft_id: prior.id, created_at: prior.created_at, product_id }, "draft");
      }
    }
    let savedSnapshot: Record<string, unknown> = snapshot;
    if (page_sections !== undefined) {
      const { data: product, error: productError } = await sb.from("products")
        .select("id,updated_at,metadata").eq("id", product_id).maybeSingle();
      if (productError) return errorResult("Could not read product version.", "read_failed");
      if (!product) return errorResult("Product not found.", "not_found");
      if (base_updated_at && product.updated_at !== base_updated_at)
        return errorResult("Product changed since section draft preview. Read current state.", "stale_preview");
      savedSnapshot = { ...snapshot, kind: "pdp_sections_v1", pdp_sections: page_sections,
        product_updated_at: product.updated_at };
      if (dry_run) return jsonResult({
        mode: "preview", changed: false, product_id,
        base_updated_at: product.updated_at, current_layout: (product.metadata as any)?.pdp_sections_v1 ?? [],
        proposed_layout: page_sections, would_save: savedSnapshot,
      }, "draft");
    } else if (dry_run) {
      return jsonResult({ mode: "preview", changed: false, product_id, would_save: snapshot }, "draft");
    }
    const { data, error } = await sb
      .from("product_ai_drafts")
      .insert({
        ...(idempotency_key ? { id: idempotency_key } : {}),
        product_id,
        snapshot: savedSnapshot,
        note: note ?? null,
        created_by: guard.userId,
      })
      .select("id, created_at")
      .single();
    if (error?.code === "23505" && page_sections !== undefined && idempotency_key) {
      // The same create raced another request. Never insert a second draft.
      const { data: raced, error: racedError } = await sb.from("product_ai_drafts")
        .select("id,product_id,created_by,snapshot,created_at")
        .eq("id", idempotency_key).maybeSingle();
      if (racedError || !raced) return errorResult(
        "A concurrent draft write completed, but the receipt cannot be verified.", "idempotency_unverified");
      const recorded = (raced as any).snapshot ?? {};
      if ((raced as any).product_id !== product_id || (raced as any).created_by !== guard.userId ||
          canonicalJson({ ...recorded, product_updated_at: undefined, kind: undefined }) !==
            canonicalJson({ ...snapshot, pdp_sections: page_sections })) {
        return errorResult("The idempotency key belongs to another draft.", "idempotency_conflict");
      }
      return jsonResult({
        mode: "replayed", changed: false, draft_id: raced.id,
        created_at: raced.created_at, product_id,
      }, "draft");
    }
    if (error || !data)
      return errorResult("Product page draft could not be saved.", "draft_write_failed");

    // Wire audit logging (T022 / US5)
    try {
      await logAdminMutation(sb, guard.userId, "save_product_draft", {
        tool: "save_product_draft",
        table: "products",
        rowCount: 1,
        extra: { draft_id: data.id, product_id, note: note ?? null },
      });
    } catch (auditErr: any) {
      const { data: rolledBack, error: rollbackError } = await sb
        .from("product_ai_drafts")
        .delete()
        .eq("id", data.id)
        .select("id")
        .maybeSingle();
      if (rollbackError || rolledBack?.id !== data.id) {
        return errorResult(
          `Audit failed and draft rollback could not be verified${rollbackError ? `: ${rollbackError.message}` : "."}`,
          "rollback_failed",
        );
      }
      return errorResult(`Audit write failed: ${auditErr.message}`, "audit_failed");
    }

    const { data: extra, error: retentionReadError } = await sb
      .from("product_ai_drafts")
      .select("id")
      .eq("product_id", product_id)
      .order("created_at", { ascending: false })
      .range(20, 999);
    if (retentionReadError) {
      return errorResult(
        "Draft saved, but retention cleanup could not be verified",
        "retention_failed",
      );
    }
    if (extra && extra.length) {
      const { error: retentionDeleteError } = await sb
        .from("product_ai_drafts")
        .delete()
        .in(
          "id",
          extra.map((r: any) => r.id),
        );
      if (retentionDeleteError) {
        return errorResult("Draft saved, but retention cleanup failed", "retention_failed");
      }
    }
    return jsonResult(page_sections !== undefined ? {
      ...data,
      draft_id: data.id,
      product_id,
      actor_user_id: guard.userId,
      base_updated_at: savedSnapshot.product_updated_at ?? null,
      mode: "created",
      changed: true,
      audit_recorded: true, // logAdminMutation returned successfully; audit ID is not projected by the shared helper.
    } : data, "draft");
  },
});
