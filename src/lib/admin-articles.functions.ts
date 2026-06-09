/**
 * Admin Article CMS server fns. Admin-only (has_role check). Authoring
 * flow for SEO articles surfaced at /blog/$slug.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { recordAdminAudit } from "@/lib/admin-audit.server";

async function assertAdmin(userId: string) {
  const { data, error } = await supabaseAdmin
    .from("user_roles").select("role").eq("user_id", userId);
  if (error) throw new Error(error.message);
  if (!(data ?? []).some((r: any) => r.role === "admin"))
    throw new Error("Admin access required");
}

const FaqItem = z.object({ q: z.string().min(1).max(300), a: z.string().min(1).max(2000) });

const ArticleInput = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().min(1).max(160).regex(/^[a-z0-9-]+$/, "lowercase + dashes only"),
  title: z.string().min(1).max(200),
  excerpt: z.string().max(500).optional().nullable(),
  body_md: z.string().default(""),
  hero_url: z.string().max(2000).optional().nullable(),
  author_name: z.string().max(120).optional().nullable(),
  sport_slug: z.string().max(60).optional().nullable(),
  country_code: z.string().max(8).optional().nullable(),
  city: z.string().max(120).optional().nullable(),
  status: z.enum(["draft", "scheduled", "published", "archived"]).default("draft"),
  published_at: z.string().nullable().optional(),
  featured: z.boolean().default(false),
  seo_title: z.string().max(200).optional().nullable(),
  meta_description: z.string().max(320).optional().nullable(),
  faq: z.array(FaqItem).max(20).default([]),
});

export const listArticles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin((context as any).userId);
    const { data, error } = await supabaseAdmin
      .from("articles")
      .select("id, slug, title, status, sport_slug, country_code, city, published_at, updated_at, featured")
      .order("featured", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const getArticle = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).userId);
    const { data: row, error } = await supabaseAdmin
      .from("articles").select("*").eq("id", data.id).maybeSingle();
    if (error) throw new Error(error.message);
    return row;
  });

export const upsertArticle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ArticleInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).userId);
    const payload: any = { ...data };
    // Orphan-link guard: published articles MUST link to Sport, Country, City
    // so /blog/$slug renders the Sport/City/Country knowledge-graph block.
    if (payload.status === "published" || payload.status === "scheduled") {
      const missing: string[] = [];
      if (!payload.sport_slug) missing.push("Sport");
      if (!payload.country_code) missing.push("Country");
      if (!payload.city) missing.push("City");
      if (missing.length)
        throw new Error(`Cannot ${payload.status === "scheduled" ? "schedule" : "publish"} — missing link(s): ${missing.join(", ")}. Set them on the editor first.`);
    }
    if (payload.status === "published" && !payload.published_at) {
      payload.published_at = new Date().toISOString();
    }
    const { data: row, error } = await supabaseAdmin
      .from("articles").upsert(payload, { onConflict: "id" })
      .select("*").maybeSingle();
    if (error) throw new Error(error.message);
    await recordAdminAudit({
      actorId: (context as any).userId,
      actorEmail: (context as any).claims?.email ?? null,
      action: `article.${payload.status}`,
      resourceType: "article",
      resourceId: row?.id ?? payload.id ?? null,
      metadata: {
        slug: payload.slug,
        sport_slug: payload.sport_slug ?? null,
        country_code: payload.country_code ?? null,
        published_at: payload.published_at ?? null,
      },
    });
    return row;
  });

export const deleteArticle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).userId);
    const { error } = await supabaseAdmin.from("articles").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    await recordAdminAudit({
      actorId: (context as any).userId,
      actorEmail: (context as any).claims?.email ?? null,
      action: "article.delete",
      resourceType: "article",
      resourceId: data.id,
    });
    return { ok: true };
  });

export const getPublicArticle = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ slug: z.string().min(1) }).parse(d))
  .handler(async ({ data }) => {
    const nowIso = new Date().toISOString();
    const { data: row } = await supabaseAdmin
      .from("articles")
      .select("id, slug, title, excerpt, body_md, hero_url, author_name, sport_slug, country_code, city, published_at, updated_at, seo_title, meta_description, faq, featured")
      .eq("slug", data.slug)
      .in("status", ["published", "scheduled"])
      .lte("published_at", nowIso)
      .maybeSingle();
    return row;
  });

export const getRelatedArticles = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({
    slug: z.string().min(1),
    sport_slug: z.string().nullable().optional(),
    country_code: z.string().nullable().optional(),
    limit: z.number().int().min(1).max(12).default(6),
  }).parse(d))
  .handler(async ({ data }) => {
    const nowIso = new Date().toISOString();
    let q = supabaseAdmin
      .from("articles")
      .select("slug, title, excerpt, hero_url, sport_slug, country_code, city, published_at")
      .neq("slug", data.slug)
      .in("status", ["published", "scheduled"])
      .lte("published_at", nowIso)
      .order("published_at", { ascending: false })
      .limit(data.limit);
    if (data.sport_slug) q = q.eq("sport_slug", data.sport_slug);
    else if (data.country_code) q = q.eq("country_code", data.country_code);
    const { data: rows } = await q;
    return rows ?? [];
  });
