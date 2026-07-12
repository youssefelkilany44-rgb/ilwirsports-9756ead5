/**
 * Product AI draft history — server functions.
 *
 * Timestamped snapshots of an admin's in-progress AI-drafted product page so
 * they can restore a prior version before publishing. Admin-only end to end
 * (RLS + server-side role check). Snapshots are opaque JSON blobs owned by
 * the admin editor UI; the schema is intentionally loose so we can add
 * fields without a migration.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Admin access required");
}

const snapshotSchema = z.object({
  product_id: z.string().uuid(),
  snapshot: z.record(z.any()),
  note: z.string().max(200).optional().nullable(),
});

export const saveProductAiDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => snapshotSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("product_ai_drafts")
      .insert({
        product_id: data.product_id,
        snapshot: data.snapshot,
        note: data.note ?? null,
        created_by: userId,
      })
      .select("id, created_at")
      .single();
    if (error) throw new Error(error.message);
    // Retention: keep last 20 per product to avoid unbounded growth.
    const { data: extra } = await supabaseAdmin
      .from("product_ai_drafts")
      .select("id, created_at")
      .eq("product_id", data.product_id)
      .order("created_at", { ascending: false })
      .range(20, 999);
    if (extra && extra.length) {
      await supabaseAdmin
        .from("product_ai_drafts")
        .delete()
        .in(
          "id",
          extra.map((r: any) => r.id),
        );
    }
    return row;
  });

export const listProductAiDrafts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => z.object({ product_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .from("product_ai_drafts")
      .select("id, created_at, note, snapshot")
      .eq("product_id", data.product_id)
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const deleteProductAiDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("product_ai_drafts").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const logProductDraftEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    z
      .object({
        product_id: z.string().uuid(),
        action: z.enum(["draft_restored", "product_published"]),
        details: z.record(z.any()).optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("store_audit_log").insert({
      actor: userId,
      action: data.action,
      entity: "product",
      entity_id: data.product_id,
      after: { ...(data.details ?? {}), at: new Date().toISOString() },
    } as any);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listProductAuditTrail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    z
      .object({
        search: z.string().optional().nullable(),
        from: z.string().datetime().optional().nullable(),
        to: z.string().datetime().optional().nullable(),
        limit: z.number().int().min(1).max(500).default(200),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let q = supabaseAdmin
      .from("store_audit_log")
      .select("id, created_at, actor, action, entity, entity_id, after")
      .eq("entity", "product")
      .in("action", ["draft_restored", "product_published"])
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (data.from) q = q.gte("created_at", data.from);
    if (data.to) q = q.lte("created_at", data.to);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);

    const ids = Array.from(new Set((rows ?? []).map((r: any) => r.entity_id).filter(Boolean)));
    let titles = new Map<string, string>();
    if (ids.length) {
      const { data: prods } = await supabaseAdmin
        .from("products")
        .select("id, title, slug")
        .in("id", ids);
      titles = new Map((prods ?? []).map((p: any) => [p.id, p.title ?? p.slug ?? p.id]));
    }
    let enriched = (rows ?? []).map((r: any) => ({
      ...r,
      product_title: titles.get(r.entity_id) ?? "(deleted product)",
    }));
    if (data.search) {
      const s = data.search.toLowerCase();
      enriched = enriched.filter(
        (r: any) =>
          r.product_title.toLowerCase().includes(s) ||
          r.action.toLowerCase().includes(s) ||
          (r.entity_id ?? "").toLowerCase().includes(s),
      );
    }
    return enriched;
  });
