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

type ReadinessInput = {
  id?: string | null;
  slug?: string | null;
  title?: string | null;
  body_md?: string | null;
  hero_url?: string | null;
  author_name?: string | null;
  faq?: { q: string; a: string }[] | null;
  sport_slug?: string | null;
  country_code?: string | null;
  city?: string | null;
};

type Check = {
  key: string;
  label: string;
  category: "graph" | "content" | "links" | "authority";
  weight: number;
  ok: boolean;
  detail: string;
  fixHint?: string;
};

/**
 * SEO Readiness panel — replaces the older link-only guard. Scores the draft
 * 0–100 and returns categorised checks the editor surfaces as a checklist.
 *
 * Publishing rules:
 *   score >= 80 → publish allowed
 *   60–79      → warning (still allowed)
 *   < 60       → block publish
 */
async function buildReadinessReport(p: ReadinessInput) {
  const checks: Check[] = [];
  const sportId = p.sport_slug
    ? (await supabaseAdmin.from("sports").select("id").eq("slug", p.sport_slug).maybeSingle()).data?.id ?? null
    : null;

  // 1. Knowledge graph
  checks.push({
    key: "sport", label: "Sport linked", category: "graph", weight: 8,
    ok: !!sportId, detail: sportId ? `Linked to ${p.sport_slug}` : (p.sport_slug ? `Sport "${p.sport_slug}" not found in sports table` : "No sport selected"),
    fixHint: "Editor → Sport dropdown",
  });
  checks.push({
    key: "country", label: "Country linked", category: "graph", weight: 6,
    ok: !!p.country_code, detail: p.country_code ? `Country: ${p.country_code}` : "No country selected",
    fixHint: "Editor → Country dropdown",
  });
  checks.push({
    key: "city", label: "City linked", category: "graph", weight: 6,
    ok: !!p.city, detail: p.city ? `City: ${p.city}` : "No city set",
    fixHint: "Editor → City field",
  });

  // 2. Sessions + Clubs in the city
  let sCount = 0, cCount = 0;
  if (p.city) {
    let sQ = supabaseAdmin.from("sessions").select("id", { count: "exact", head: true }).ilike("city", p.city);
    if (sportId) sQ = sQ.eq("sport_id", sportId);
    sCount = (await sQ).count ?? 0;
    let cQ = supabaseAdmin.from("clubs").select("id", { count: "exact", head: true }).ilike("city", p.city);
    if (sportId) cQ = cQ.eq("sport_id", sportId);
    cCount = (await cQ).count ?? 0;
  }
  checks.push({
    key: "sessions", label: "Sessions exist in city", category: "links", weight: 10,
    ok: sCount > 0, detail: p.city ? `${sCount} session(s) in ${p.city}${p.sport_slug ? ` for ${p.sport_slug}` : ""}` : "Set a city first",
    fixHint: "Host a session in this city before publishing",
  });
  checks.push({
    key: "clubs", label: "Clubs exist in city", category: "links", weight: 10,
    ok: cCount > 0, detail: p.city ? `${cCount} club(s) in ${p.city}${p.sport_slug ? ` for ${p.sport_slug}` : ""}` : "Set a city first",
    fixHint: "Create a club in this city before publishing",
  });

  // 3. Related articles (same sport, excluding this draft)
  let relCount = 0;
  if (p.sport_slug) {
    let rQ = supabaseAdmin.from("articles").select("id", { count: "exact", head: true })
      .eq("sport_slug", p.sport_slug).in("status", ["published", "scheduled"]);
    if (p.id) rQ = rQ.neq("id", p.id);
    relCount = (await rQ).count ?? 0;
  }
  checks.push({
    key: "related", label: "Related articles exist", category: "links", weight: 8,
    ok: relCount > 0, detail: p.sport_slug ? `${relCount} other published article(s) for ${p.sport_slug}` : "Set a sport first",
    fixHint: "Publish another article for this sport, or pick a sport that already has content",
  });

  // 4. Internal links inside body
  const internalLinkRe = /\]\((\/(?:blog|clubs|sessions|sports|venues|authors)\/[^\s)]+)/g;
  const internalLinks = [...((p.body_md ?? "").matchAll(internalLinkRe))];
  checks.push({
    key: "internal_links", label: "Internal links (≥ 2)", category: "links", weight: 8,
    ok: internalLinks.length >= 2,
    detail: `${internalLinks.length} internal link(s) found in body`,
    fixHint: "Add markdown links like [Clubs in {city}](/clubs?city={city}) to the body",
  });

  // 5. Content depth
  const words = (p.body_md ?? "").trim().split(/\s+/).filter(Boolean).length;
  checks.push({
    key: "body_length", label: "Body length (≥ 600 words)", category: "content", weight: 10,
    ok: words >= 600, detail: `${words} word(s)`,
    fixHint: "Expand the body — use AI draft, then enrich with local detail",
  });

  // 6. FAQ
  const faq = (p.faq ?? []).filter((f) => f.q?.trim() && f.a?.trim());
  checks.push({
    key: "faq", label: "FAQ entries (≥ 3)", category: "content", weight: 8,
    ok: faq.length >= 3, detail: `${faq.length} FAQ entries`,
    fixHint: "Editor → FAQ section",
  });

  // 7. Duplicate content check
  let dup = false;
  if (p.slug || p.title) {
    let dQ = supabaseAdmin.from("articles").select("id").in("status", ["published", "scheduled"]);
    if (p.id) dQ = dQ.neq("id", p.id);
    if (p.slug && p.title) dQ = dQ.or(`slug.eq.${p.slug},title.eq.${p.title.replace(/,/g, "")}`);
    else if (p.slug) dQ = dQ.eq("slug", p.slug);
    else if (p.title) dQ = dQ.eq("title", p.title);
    const { data: dRows } = await dQ.limit(1);
    dup = (dRows ?? []).length > 0;
  }
  checks.push({
    key: "duplicate", label: "No duplicate slug/title", category: "content", weight: 6,
    ok: !dup, detail: dup ? "Another published article shares this slug or title" : "Slug and title are unique",
    fixHint: "Change the slug or title in the editor",
  });

  // 8. Hero image
  checks.push({
    key: "hero", label: "Hero image attached", category: "authority", weight: 8,
    ok: !!(p.hero_url && p.hero_url.trim()), detail: p.hero_url ? "Hero present" : "Missing hero",
    fixHint: "Click \"AI hero\" in the editor",
  });

  // 9. Author
  checks.push({
    key: "author", label: "Author set", category: "authority", weight: 4,
    ok: !!(p.author_name && p.author_name.trim()),
    detail: p.author_name ?? "Defaults to ILWIR Editorial — set explicitly for stronger signals",
    fixHint: "Editor → Author name (use \"ILWIR Editorial\")",
  });

  const total = checks.reduce((s, c) => s + c.weight, 0);
  const earned = checks.reduce((s, c) => s + (c.ok ? c.weight : 0), 0);
  const score = Math.round((earned / total) * 100);
  const blockers = checks.filter((c) => !c.ok);
  const verdict: "ok" | "warn" | "block" = score >= 80 ? "ok" : score >= 60 ? "warn" : "block";

  return {
    score,
    verdict,
    checks,
    blockers: blockers.map((b) => ({ key: b.key, label: b.label, category: b.category, reason: b.detail, fixHint: b.fixHint })),
    // Back-compat with previous validateArticleLinks consumers:
    ok: checks.filter((c) => c.ok).map((c) => c.label),
    issues: blockers.map((b) => ({ field: b.key, label: b.label, reason: b.detail })),
    valid: verdict !== "block",
  };
}

export const validateArticleLinks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    id: z.string().uuid().nullable().optional(),
    slug: z.string().nullable().optional(),
    title: z.string().nullable().optional(),
    body_md: z.string().nullable().optional(),
    hero_url: z.string().nullable().optional(),
    author_name: z.string().nullable().optional(),
    faq: z.array(z.object({ q: z.string(), a: z.string() })).nullable().optional(),
    sport_slug: z.string().nullable().optional(),
    country_code: z.string().nullable().optional(),
    city: z.string().nullable().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).userId);
    return await buildReadinessReport(data);
  });

export const upsertArticle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ArticleInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).userId);
    const payload: any = { ...data };
    if (payload.status === "published" || payload.status === "scheduled") {
      const report = await buildReadinessReport(payload);
      if (report.verdict === "block") {
        const verb = payload.status === "scheduled" ? "schedule" : "publish";
        const detail = report.blockers.map((b) => `• ${b.label}: ${b.reason}`).join("\n");
        const err: any = new Error(`Cannot ${verb} — SEO Readiness score ${report.score}/100 (need ≥ 60):\n${detail}`);
        err.readinessReport = report;
        throw err;
      }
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
