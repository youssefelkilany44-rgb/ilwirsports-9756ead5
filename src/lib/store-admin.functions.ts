import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  const roles = (data ?? []).map((r: any) => r.role);
  if (!roles.some((r: string) => r === "admin" || r === "super_admin" || r === "store_manager")) {
    throw new Error("Admin access required");
  }
}

const STATUS = z.enum(["draft", "scheduled", "published", "archived"]);

// ============ COLLECTIONS ============

const collectionSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().min(1).max(80).regex(/^[a-z0-9-]+$/),
  title: z.string().min(1).max(120),
  subtitle: z.string().max(240).nullable().optional(),
  hero_url: z.string().url().nullable().optional(),
  sort: z.number().int().min(0).max(9999).default(0),
  status: STATUS.default("draft"),
  publish_at: z.string().datetime().nullable().optional(),
});

export const listCollections = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { data, error } = await supabaseAdmin
      .from("store_collections")
      .select("*")
      .order("sort", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const upsertCollection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => collectionSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const payload: any = { ...data, created_by: userId };
    if (!payload.id) delete payload.id;
    const { data: row, error } = await supabaseAdmin
      .from("store_collections")
      .upsert(payload)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const deleteCollection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { error } = await supabaseAdmin.from("store_collections").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============ HOMEPAGE SECTIONS ============

const SECTION_KINDS = z.enum([
  "hero_banner",
  "featured_grid",
  "drop_teaser",
  "xp_reward_strip",
  "countdown",
  "collection_row",
  "rich_text",
]);

const sectionSchema = z.object({
  id: z.string().uuid().optional(),
  kind: SECTION_KINDS,
  title: z.string().max(120).nullable().optional(),
  payload: z.record(z.string(), z.any()).default({}),
  sort: z.number().int().min(0).max(9999).default(0),
  status: STATUS.default("draft"),
  publish_at: z.string().datetime().nullable().optional(),
});

export const listHomepageSections = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { data, error } = await supabaseAdmin
      .from("store_homepage_sections")
      .select("*")
      .order("sort", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const upsertHomepageSection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => sectionSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const payload: any = { ...data, created_by: userId };
    if (!payload.id) delete payload.id;
    const { data: row, error } = await supabaseAdmin
      .from("store_homepage_sections")
      .upsert(payload)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const deleteHomepageSection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { error } = await supabaseAdmin.from("store_homepage_sections").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============ DEPLOYMENT / STAGING ============

export const getStagingState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);

    const [deploymentRes, versionsRes, draftCountsRes, publishedCountsRes] = await Promise.all([
      supabaseAdmin
        .from("store_deployment")
        .select("*, active_version:store_versions!store_deployment_active_version_id_fkey(*)")
        .eq("id", true)
        .maybeSingle(),
      supabaseAdmin
        .from("store_versions")
        .select("id, label, notes, created_at, created_by")
        .order("created_at", { ascending: false })
        .limit(20),
      supabaseAdmin
        .from("products")
        .select("id", { count: "exact", head: true })
        .eq("status", "draft"),
      supabaseAdmin
        .from("products")
        .select("id", { count: "exact", head: true })
        .eq("status", "published"),
    ]);

    return {
      deployment: deploymentRes.data ?? null,
      versions: versionsRes.data ?? [],
      counts: {
        draft: draftCountsRes.count ?? 0,
        published: publishedCountsRes.count ?? 0,
      },
    };
  });

export const deployStoreLive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    z.object({ label: z.string().min(1).max(80), notes: z.string().max(500).optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    // Atomic: snapshot + promote drafts/scheduled + flip active_version_id + audit
    const { data: result, error } = await supabase.rpc("deploy_store_live", {
      _label: data.label,
      _notes: data.notes ?? null,
    });
    if (error) throw new Error(error.message);
    return result;
  });

export const rollbackStoreVersion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => z.object({ version_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { data: result, error } = await supabase.rpc("rollback_store_version", {
      _version_id: data.version_id,
    });
    if (error) throw new Error(error.message);
    return result;
  });

// ============ AUDIT LOG ============

export const listAuditLog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    z.object({ limit: z.number().int().min(1).max(200).default(50) }).partial().parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { data: rows, error } = await supabaseAdmin
      .from("store_audit_log")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(data?.limit ?? 50);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

// ============ VERSION DIFF ============

export const getVersionDiff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    z.object({
      version_id: z.string().uuid(),
      compare_to: z.string().uuid().nullable().optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const ids = [data.version_id, data.compare_to].filter(Boolean) as string[];
    const { data: rows, error } = await supabaseAdmin
      .from("store_versions")
      .select("id, label, snapshot, created_at")
      .in("id", ids);
    if (error) throw new Error(error.message);
    const target = rows?.find((r: any) => r.id === data.version_id);
    const base = data.compare_to ? rows?.find((r: any) => r.id === data.compare_to) : null;
    const summarize = (snap: any) => ({
      products: (snap?.products ?? []).length,
      variants: (snap?.variants ?? []).length,
      images: (snap?.images ?? []).length,
      collections: (snap?.collections ?? []).length,
      sections: (snap?.sections ?? []).length,
      xp_rules: (snap?.xp_rules ?? []).length,
      discounts: (snap?.discounts ?? []).length,
    });
    return {
      target: target ? { ...target, summary: summarize(target.snapshot) } : null,
      base: base ? { ...base, summary: summarize(base.snapshot) } : null,
    };
  });
