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

    // Snapshot draft -> published (atomic-ish; final atomic txn lands in Phase 4)
    const [products, variants, images, collections, sections, xp, discounts] = await Promise.all([
      supabaseAdmin.from("products").select("*"),
      supabaseAdmin.from("product_variants").select("*"),
      supabaseAdmin.from("product_images").select("*"),
      supabaseAdmin.from("store_collections").select("*"),
      supabaseAdmin.from("store_homepage_sections").select("*"),
      supabaseAdmin.from("product_xp_rules").select("*"),
      supabaseAdmin.from("discount_codes").select("*"),
    ]);

    const snapshot = {
      products: products.data ?? [],
      variants: variants.data ?? [],
      images: images.data ?? [],
      collections: collections.data ?? [],
      sections: sections.data ?? [],
      xp_rules: xp.data ?? [],
      discounts: discounts.data ?? [],
    };

    const { data: version, error: vErr } = await supabaseAdmin
      .from("store_versions")
      .insert({ label: data.label, notes: data.notes ?? null, snapshot, created_by: userId })
      .select()
      .single();
    if (vErr) throw new Error(vErr.message);

    // Promote drafts -> published
    await supabaseAdmin.from("products").update({ status: "published" }).eq("status", "draft");
    await supabaseAdmin.from("store_collections").update({ status: "published" }).eq("status", "draft");
    await supabaseAdmin.from("store_homepage_sections").update({ status: "published" }).eq("status", "draft");

    const { error: dErr } = await supabaseAdmin
      .from("store_deployment")
      .upsert({ id: true, active_version_id: version.id, updated_by: userId, updated_at: new Date().toISOString() });
    if (dErr) throw new Error(dErr.message);

    return { ok: true, version };
  });

export const rollbackStoreVersion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => z.object({ version_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { error } = await supabaseAdmin
      .from("store_deployment")
      .upsert({ id: true, active_version_id: data.version_id, updated_by: userId, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
