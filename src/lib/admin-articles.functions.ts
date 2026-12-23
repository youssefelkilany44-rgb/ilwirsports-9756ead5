import { applyStablePage, toListPage } from "@/lib/admin-list-page";
import { pgrstQuote } from "@/lib/postgrest-quote";
/**
 * Admin Article CMS server fns. Admin-only (has_role check). Authoring
 * flow for SEO articles surfaced at /blog/$slug.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { recordAdminAudit, recordAdminAuditWithResult } from "@/lib/admin-audit.server";
import { assertAdmin } from "@/lib/require-admin.server";
import { displayArticleAuthor } from "@/lib/article-author-identity";
import { excludesNonIndexableSessionArticles, isNoindexSessionArticle, isSessionArticle } from "@/lib/session-article/visibility";
import { isQaOrTestArticle } from "@/lib/article-seo-text";
import { getPublicArticleProductLink } from "@/lib/article-product-cta";
import {
  articleKind,
  usesGeographyChecks,
  pdpLinksInBody,
  primaryProductSlug,
  publicArticleInternalLinks,
  guidePublicationHardBlock,
} from "@/lib/article-kind";

const FaqItem = z.object({ q: z.string().min(1).max(300), a: z.string().min(1).max(2000) });

const ArticleInput = z.object({
  id: z.string().uuid().optional(),
  slug: z
    .string()
    .min(1)
    .max(160)
    .regex(/^[a-z0-9-]+$/, "lowercase + dashes only"),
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

const CreateFirstArticleInput = z.object({
  source: z.literal("seo-articles-empty-state"),
  clientAttemptId: z.string().uuid(),
  requestedFrom: z.string().max(255),
  retryOfAttemptId: z.string().uuid().nullable().optional(),
});

const ArticleStatusTransitionInput = z.object({
  id: z.string().uuid(),
  status: z.enum(["draft", "scheduled", "published"]),
});

// Keep the list-level status action server-owned: the browser only supplies an
// id and desired status, while readiness is evaluated against the current row.
const ARTICLE_STATUS_READ_SELECT =
  "id, slug, title, body_md, hero_url, author_name, faq, sport_slug, country_code, city, status, published_at, featured, updated_at";

function serializeError(error: unknown) {
  const e = error as any;
  return {
    code: e?.code ?? e?.name ?? "UNKNOWN_ERROR",
    message: e?.message ?? String(error),
    stack: typeof e?.stack === "string" ? e.stack.slice(0, 2000) : null,
    traceId: e?.traceId ?? e?.details ?? e?.hint ?? null,
  };
}

function firstArticlePayload(attemptId: string) {
  const suffix = attemptId.slice(0, 8);
  return {
    slug: `draft-sport-city-hub-${suffix}`,
    title: "Draft Sport City Hub",
    excerpt: "Starter draft created from the SEO Articles onboarding flow.",
    body_md: "",
    status: "draft" as const,
    featured: false,
    faq: [],
    author_name: "ILWIR Editorial",
  };
}

const ARTICLE_LIST_STATUSES = ["draft", "scheduled", "published", "archived"] as const;

/** 021 T030: exact count per article status, plus "all", for the filter chips. Head counts transfer no rows. */
async function articleStatusCounts(): Promise<Record<string, number>> {
  const keys = ["all", ...ARTICLE_LIST_STATUSES] as const;
  const entries = await Promise.all(
    keys.map(async (key) => {
      let q = supabaseAdmin.from("articles").select("id", { count: "exact", head: true });
      if (key !== "all") q = q.eq("status", key);
      const { count, error } = await q;
      if (error || count == null) throw new Error("Article status counts could not be read.");
      return [key, count] as const;
    }),
  );
  return Object.fromEntries(entries);
}

export const listArticles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { status?: string; offset?: number; limit?: number } | undefined) =>
    z
      .object({
        status: z.enum(ARTICLE_LIST_STATUSES).optional(),
        offset: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).max(100).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin((context as any).userId);
    const offset = data.offset ?? 0;
    const limit = data.limit ?? 50;
    // 021 T030: featured first, then the newest update; applyStablePage adds id so the pages are a total order.
    let query = supabaseAdmin
      .from("articles")
      .select(
        "id, slug, title, status, sport_slug, country_code, city, published_at, updated_at, featured",
        { count: "exact" },
      )
      .order("featured", { ascending: false });
    if (data.status) query = query.eq("status", data.status);
    const page = toListPage(await applyStablePage(query, { column: "updated_at", offset, limit }), { offset, limit });
    return { ...page, status_counts: await articleStatusCounts() };
  });

// Unauthenticated audit endpoint: cap writes per isolate minute so a caller
// cannot flood admin_audit_log. Fixed-shape metadata only — no caller text.
const AUTH_FAILURE_AUDIT_LIMIT = 20;
const AUTH_FAILURE_AUDIT_WINDOW_MS = 60_000;
let authFailureAuditWindow = { startedAt: 0, count: 0 };
function allowAuthFailureAudit(now = Date.now()): boolean {
  if (now - authFailureAuditWindow.startedAt >= AUTH_FAILURE_AUDIT_WINDOW_MS) {
    authFailureAuditWindow = { startedAt: now, count: 0 };
  }
  if (authFailureAuditWindow.count >= AUTH_FAILURE_AUDIT_LIMIT) return false;
  authFailureAuditWindow.count += 1;
  return true;
}

export const logCreateFirstArticleAuthFailure = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        clientAttemptId: z.string().uuid(),
        reason: z.enum([
          "session-timeout",
          "no-session",
          "back-navigation",
          "network-error",
          "cors-error",
        ]),
        statusCode: z.number().int().min(400).max(599).nullable().optional(),
        // Legacy client fields, accepted for compatibility but never stored
        // (caller text must not reach the service-role audit row).
        requestedFrom: z.string().max(255).optional(),
        errorMessage: z.string().max(2000).nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    if (!allowAuthFailureAudit()) {
      return { ok: false, auditError: "rate-limited" };
    }
    try {
      const { data: prior } = await supabaseAdmin
        .from("admin_audit_log")
        .select("id")
        .eq("action", "article.create_first_attempt")
        .contains("metadata", {
          trace_id: data.clientAttemptId,
          outcome: "auth-rejected",
        } as any)
        .limit(1)
        .maybeSingle();
      if (prior) return { ok: true, auditError: null };
    } catch {
      // Dedupe is best-effort; the insert below is still bounded by the limiter.
    }
    const audit = await recordAdminAuditWithResult({
      // NIL uuid — caller has no admin identity at this point.
      actorId: "00000000-0000-0000-0000-000000000000",
      actorEmail: null,
      action: "article.create_first_attempt",
      resourceType: "article",
      resourceId: null,
      metadata: {
        attempted_at: new Date().toISOString(),
        request_params: {
          source: "seo-articles-empty-state",
          clientAttemptId: data.clientAttemptId,
        },
        response_status: data.statusCode ?? 401,
        outcome: "auth-rejected",
        transient: false,
        error: { code: data.reason, message: data.reason },
        credit_deduction: { attempted: false, deducted: false, reason: data.reason },
        trace_id: data.clientAttemptId,
        pre_auth: true,
      },
    });
    return { ok: audit.ok, auditError: audit.ok ? null : audit.error };
  });

export const createFirstArticle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => CreateFirstArticleInput.parse(d))
  .handler(async ({ data, context }) => {
    const startedAt = new Date().toISOString();
    const traceId = data.clientAttemptId;
    const requestParams = {
      source: data.source,
      requestedFrom: data.requestedFrom,
      clientAttemptId: data.clientAttemptId,
      retryOfAttemptId: data.retryOfAttemptId ?? null,
    };

    try {
      await assertAdmin((context as any).userId);
      // Idempotency runs after the admin check, not before it. It reads
      // admin_audit_log and articles through the service-role client, so while it
      // sat above the check any signed-in user who guessed a clientAttemptId was
      // handed another author's draft id, slug, title, status and created_at.
      // Idempotency: if a prior attempt with this clientAttemptId already
      // succeeded, return that article instead of inserting a duplicate.
      const { data: priorRows } = await supabaseAdmin
        .from("admin_audit_log")
        .select("resource_id, metadata, created_at")
        .eq("action", "article.create_first_attempt")
        .contains("metadata", { trace_id: traceId, outcome: "success" } as any)
        .order("created_at", { ascending: false })
        .limit(1);
      const prior = (priorRows ?? [])[0] as any;
      if (prior?.resource_id) {
        const { data: existing } = await supabaseAdmin
          .from("articles")
          .select("id, slug, title, status, created_at")
          .eq("id", prior.resource_id)
          .maybeSingle();
        if (existing) {
          return {
            ok: true as const,
            transient: false,
            statusCode: 200,
            traceId,
            article: existing,
            creditDeduction: { attempted: false, deducted: false, reason: "idempotent-replay" },
            auditLogged: true,
            auditError: null,
            idempotentReplay: true,
          };
        }
      }
      const payload = firstArticlePayload(data.clientAttemptId);
      const {
        data: row,
        error,
        status,
        statusText,
      } = await supabaseAdmin
        .from("articles")
        .insert(payload)
        .select("id, slug, title, status, created_at")
        .maybeSingle();

      if (error) {
        const err: any = new Error(error.message);
        err.code = error.code ?? "ARTICLE_CREATE_FAILED";
        err.traceId = error.details ?? error.hint ?? traceId;
        throw err;
      }

      const audit = await recordAdminAuditWithResult({
        actorId: (context as any).userId,
        actorEmail: (context as any).claims?.email ?? null,
        action: "article.create_first_attempt",
        resourceType: "article",
        resourceId: row?.id ?? null,
        metadata: {
          attempted_at: startedAt,
          request_params: requestParams,
          response_status: status ?? 201,
          response_status_text: statusText ?? "Created",
          outcome: "success",
          credit_deduction: {
            attempted: false,
            deducted: false,
            reason: "create-first-article-does-not-use-ai-credits",
          },
          trace_id: traceId,
        },
      });

      return {
        ok: true as const,
        transient: false,
        statusCode: status ?? 201,
        traceId,
        article: row,
        creditDeduction: {
          attempted: false,
          deducted: false,
          reason: "create-first-article-does-not-use-ai-credits",
        },
        auditLogged: audit.ok,
        auditError: audit.ok ? null : audit.error,
      };
    } catch (error) {
      const payload = serializeError(error);
      const message = payload.message.toLowerCase();
      const transient =
        message.includes("timeout") ||
        message.includes("network") ||
        message.includes("fetch") ||
        message.includes("temporar");
      const statusCode = transient
        ? 503
        : payload.code === "23505"
          ? 409
          : payload.message.includes("Admin access required")
            ? 403
            : 500;
      const audit = await recordAdminAuditWithResult({
        actorId: (context as any).userId,
        actorEmail: (context as any).claims?.email ?? null,
        action: "article.create_first_attempt",
        resourceType: "article",
        resourceId: null,
        metadata: {
          attempted_at: startedAt,
          request_params: requestParams,
          response_status: statusCode,
          outcome: "failed",
          transient,
          error: payload,
          credit_deduction: { attempted: false, deducted: false, reason: "article-create-failed" },
          trace_id: traceId,
        },
      });
      return {
        ok: false as const,
        transient,
        statusCode,
        traceId,
        // The stack stays in the audit row above; the caller gets the code and
        // message only, so a refused request cannot read server file paths.
        error: { ...payload, stack: null },
        article: null,
        creditDeduction: { attempted: false, deducted: false, reason: "article-create-failed" },
        auditLogged: audit.ok,
        auditError: audit.ok ? null : audit.error,
      };
    }
  });

export const getArticle = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).userId);
    const { data: row, error } = await supabaseAdmin
      .from("articles")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return row;
  });

export const transitionArticleStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ArticleStatusTransitionInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).userId);

    const { data: current, error: readError } = await supabaseAdmin
      .from("articles")
      .select(ARTICLE_STATUS_READ_SELECT)
      .eq("id", data.id)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!current) throw new Error("Article not found");

    const nextPublishedAt =
      data.status === "published" ? (current.published_at ?? new Date().toISOString()) : current.published_at;
    if (data.status === "published" || data.status === "scheduled") {
      const report = await buildReadinessReport({
        id: current.id,
        slug: current.slug,
        title: current.title,
        body_md: current.body_md,
        hero_url: current.hero_url,
        author_name: current.author_name,
        faq: Array.isArray(current.faq)
          ? current.faq.filter(
              (item): item is { q: string; a: string } =>
                typeof item === "object" &&
                item !== null &&
                typeof (item as any).q === "string" &&
                typeof (item as any).a === "string",
            )
          : [],
        sport_slug: current.sport_slug,
        country_code: current.country_code,
        city: current.city,
      });
      if (report.verdict === "block") {
        const verb = data.status === "scheduled" ? "schedule" : "publish";
        const detail = report.blockers.map((b) => `• ${b.label}: ${b.reason}`).join("\n");
        const err: any = new Error(
          `Cannot ${verb} — SEO Readiness score ${report.score}/100 (need ≥ 60):\n${detail}`,
        );
        err.readinessReport = report;
        throw err;
      }
    }

    let update = supabaseAdmin
      .from("articles")
      .update({ status: data.status, published_at: nextPublishedAt })
      .eq("id", data.id);
    if (current.updated_at) update = update.eq("updated_at", current.updated_at);
    const { data: row, error: updateError } = await update
      .select(ARTICLE_STATUS_READ_SELECT)
      .maybeSingle();
    if (updateError) throw new Error(updateError.message);
    if (!row) throw new Error("Article changed while you were viewing it; reload and retry");

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: (context as any).userId,
        actorEmail: (context as any).claims?.email ?? null,
        action:
          current.status !== "published" && row.status === "published"
            ? "article.publish"
            : current.status === "published" && row.status !== "published"
              ? "article.unpublish"
              : `article.${row.status}`,
        targetTable: "articles",
        targetId: row.id,
        before: current,
        after: row,
        metadata: { slug: row.slug, status: row.status, published_at: row.published_at ?? null },
      });
    } catch (e) {
      console.warn("[admin-articles.audit] failed", e);
    }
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
/**
 * QA diagnosis 2026-12-09: writers sometimes emit a literal backslash-n
 * sequence instead of real line breaks. Normalize those to real newlines
 * before the quality gate scores the body (word count, headings, links),
 * so the gate reads the article as it will actually render.
 */
function normalizeLiteralNewlines(s: string): string {
  return (s || "").replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n");
}

/** Normalize body for similarity: lowercase, strip md/punct, collapse spaces. */
function normalizeBody(s: string): string {
  return (s || "")
    .toLowerCase()
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/[#>*_`~\-]+/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** 5-word shingle set for Jaccard similarity. */
function shingleSet(text: string, n = 5): Set<string> {
  const words = text.split(/\s+/).filter(Boolean);
  const out = new Set<string>();
  for (let i = 0; i + n <= words.length; i++) out.add(words.slice(i, i + n).join(" "));
  return out;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

export async function buildReadinessReport(p: ReadinessInput) {
  const checks: Check[] = [];
  // Score the body with literal "\\n" sequences turned into real line breaks;
  // a single-line body with escaped newlines read as one giant line.
  const bodyMd = normalizeLiteralNewlines(p.body_md ?? "");

  // A product article has no city, club or session and never will. Scoring it
  // on those edges cost 36 of 90 points before a word was read, capping a
  // perfect store article at 60/100 and blocking every real one at 13.
  const kind = articleKind(p.sport_slug);
  const geography = usesGeographyChecks(kind);
  const store = kind === "store";
  const guide = kind === "guide";

  // ── Knowledge graph: Sport → Country → City → Club → Session → Article → Author
  const sportId = p.sport_slug
    ? ((
        await supabaseAdmin.from("sports").select("id, name").eq("slug", p.sport_slug).maybeSingle()
      ).data?.id ?? null)
    : null;

  if (geography) checks.push({
    key: "sport",
    label: "Sport linked",
    category: "graph",
    weight: 6,
    ok: !!sportId,
    detail: sportId
      ? `Linked to ${p.sport_slug}`
      : p.sport_slug
        ? `Sport "${p.sport_slug}" not found in sports table`
        : "No sport selected",
    fixHint: "Editor → Sport dropdown",
  });
  if (geography) checks.push({
    key: "country",
    label: "Country linked",
    category: "graph",
    weight: 5,
    ok: !!p.country_code,
    detail: p.country_code ? `Country: ${p.country_code}` : "No country selected",
    fixHint: "Editor → Country dropdown",
  });

  // Country ↔ Sport active edge (top_sports array on country_sports row)
  let countrySportActive = false;
  if (p.sport_slug && p.country_code) {
    const { data: cs } = await supabaseAdmin
      .from("country_sports")
      .select("top_sports")
      .eq("country", p.country_code)
      .maybeSingle();
    countrySportActive = Array.isArray(cs?.top_sports) && cs!.top_sports.includes(p.sport_slug);
  }
  if (geography) checks.push({
    key: "country_sport",
    label: "Sport active in country",
    category: "graph",
    weight: 4,
    ok: countrySportActive,
    detail: countrySportActive
      ? `${p.sport_slug} is active in ${p.country_code}`
      : "Sport/country pair missing from country_sports",
    fixHint: "Activate this sport for the country in the admin sports tab",
  });

  if (geography) checks.push({
    key: "city",
    label: "City linked",
    category: "graph",
    weight: 5,
    ok: !!p.city,
    detail: p.city ? `City: ${p.city}` : "No city set",
    fixHint: "Editor → City field",
  });

  // City → Club → Session edges
  let sCount = 0,
    cCount = 0;
  if (p.city) {
    let sQ = supabaseAdmin
      .from("sessions")
      .select("id", { count: "exact", head: true })
      .ilike("city", p.city);
    if (sportId) sQ = sQ.eq("sport_id", sportId);
    sCount = (await sQ).count ?? 0;
    let cQ = supabaseAdmin
      .from("clubs")
      .select("id", { count: "exact", head: true })
      .ilike("city", p.city);
    if (sportId) cQ = cQ.eq("sport_id", sportId);
    cCount = (await cQ).count ?? 0;
  }
  if (geography) checks.push({
    key: "clubs",
    label: "Club exists (City → Club)",
    category: "graph",
    weight: 8,
    ok: cCount > 0,
    detail: p.city
      ? `${cCount} club(s) in ${p.city}${p.sport_slug ? ` for ${p.sport_slug}` : ""}`
      : "Set a city first",
    fixHint: "Create a club in this city before publishing",
  });
  if (geography) checks.push({
    key: "sessions",
    label: "Session exists (Club → Session)",
    category: "graph",
    weight: 8,
    ok: sCount > 0,
    detail: p.city
      ? `${sCount} session(s) in ${p.city}${p.sport_slug ? ` for ${p.sport_slug}` : ""}`
      : "Set a city first",
    fixHint: "Host a session in this city before publishing",
  });

  // ── Product edges (store articles only). These replace the city/club/session
  // checks with the evidence a product article can actually carry: it must sell
  // a real, purchasable product, and it must link to it.
  let productSlug: string | null = null;
  let productOk = false;
  let productDetail = "No product page linked";
  if (store) {
    const links = pdpLinksInBody(bodyMd);
    productSlug = primaryProductSlug(bodyMd);
    if (!links.length) {
      productDetail = "Body has no link to a /product/... page";
    } else if (productSlug) {
      const { data: prod } = await supabaseAdmin
        .from("products")
        .select("title, is_active, archived_at, status")
        .eq("slug", productSlug)
        .maybeSingle();
      if (!prod) {
        productDetail = `No product with slug "${productSlug}"`;
      } else if (prod.is_active === false || prod.archived_at) {
        productDetail = `"${prod.title}" is not on sale — an article for an unbuyable product is a dead end`;
      } else {
        productOk = true;
        productDetail = `Sells "${prod.title}" (/product/${productSlug})`;
      }
    }
  }
  if (store) {
    checks.push({
      key: "product_linked",
      label: "Sells a live product (Article → Product)",
      category: "graph",
      weight: 12,
      ok: productOk,
      detail: productDetail,
      fixHint: "Link the body to an active product page, e.g. [Shop it](/product/your-slug)",
    });
    checks.push({
      key: "product_cta",
      label: "Conversion CTA present",
      category: "links",
      weight: 6,
      ok: pdpLinksInBody(bodyMd).length >= 1,
      detail: `${pdpLinksInBody(bodyMd).length} product link(s) in body`,
      fixHint: "Close the article with a markdown link to the product page",
    });
  }

  // Article → Author edge (Person + ProfilePage JSON-LD)
  const authorName = (p.author_name ?? "").trim();
  const authorSlug = authorName.toLowerCase().replace(/\s+/g, "-");
  let authorProfileOk = false;
  let authorDetail = "No author set";
  if (authorName) {
    if (authorSlug === "ilwir-editorial" || authorName === "ILWIR Editorial") {
      authorProfileOk = true;
      authorDetail = "Linked to /authors/ilwir-editorial (Person + ProfilePage)";
    } else {
      authorDetail = `Author "${authorName}" has no /authors/${authorSlug} profile page`;
    }
  }
  checks.push({
    key: "author_profile",
    label: "Author profile page (Article → Author)",
    category: "graph",
    weight: 8,
    ok: authorProfileOk,
    detail: authorDetail,
    fixHint: 'Set Author to "ILWIR Editorial" or create /authors/{slug} with bio + expertise',
  });

  // ── Internal links
  const internalLinks = publicArticleInternalLinks(bodyMd);
  checks.push({
    key: "internal_links",
    label: store ? "Verified product/internal navigation (≥ 1)" : "Public article navigation (≥ 2)",
    category: "links",
    weight: 6,
    // A store guide should link to its actual PDP, not invent irrelevant
    // clubs/venues to satisfy the generic city-hub graph rule.
    ok: internalLinks.length >= (store ? 1 : 2),
    detail: `${internalLinks.length} internal link(s) found in body`,
    fixHint: "Add real Markdown links to related public sessions, sports or club pages.",
  });

  if (guide) {
    const hasSessionsLink = internalLinks.some((path) => path === "/sessions" || path.startsWith("/sessions?"));
    checks.push({
      key: "guide_sessions",
      label: "Actionable player journey (Guide → Sessions)",
      category: "graph",
      weight: 12,
      ok: hasSessionsLink,
      detail: hasSessionsLink ? "Links to the real sessions finder" : "Missing a route to the live sessions finder",
      fixHint: "Add [Browse real sessions](/sessions), and explain when to use it.",
    });
  }

  // Related articles for sport (Article ↔ Article edge)
  let relCount = 0;
  if (p.sport_slug) {
    let rQ = supabaseAdmin
      .from("articles")
      .select("id", { count: "exact", head: true })
      .eq("sport_slug", p.sport_slug)
      .in("status", ["published", "scheduled"]);
    if (p.id) rQ = rQ.neq("id", p.id);
    relCount = (await rQ).count ?? 0;
  }
  if (!guide) checks.push({
    key: "related",
    label: geography ? "Related articles for sport" : "Related product articles",
    category: "links",
    // The first product article in the store has no sibling by definition, so
    // this cannot be a meaningful barrier for it — weighted low rather than
    // dropped, because a linked cluster is still worth something.
    weight: geography ? 4 : 2,
    ok: relCount > 0,
    detail: p.sport_slug
      ? `${relCount} other published article(s) for ${p.sport_slug}`
      : "Set a sport first",
    fixHint: geography
      ? "Publish another article for this sport, or pick a sport that already has content"
      : "Publish another product article — the first one in the store carries no related-article signal",
  });

  // ── Content quality
  const words = bodyMd.trim().split(/\s+/).filter(Boolean).length;
  checks.push({
    key: "body_length",
    label: store ? "Specific product guide (≥ 300 words)" : "Complete article (≥ 600 words)",
    category: "content",
    weight: 8,
    // Google has no universal minimum. A 300-word guide with verifiable
    // variants/FAQ can be more valuable than 600 words of invented specs.
    ok: words >= (store ? 300 : 600),
    detail: `${words} word(s)`,
    fixHint: "Expand the body — use AI draft, then enrich with local detail",
  });

  const faq = (p.faq ?? []).filter((f) => f.q?.trim() && f.a?.trim());
  checks.push({
    key: "faq",
    label: "FAQ entries (≥ 3)",
    category: "content",
    weight: 6,
    ok: faq.length >= 3,
    detail: `${faq.length} FAQ entries`,
    fixHint: "Editor → FAQ section",
  });

  // Exact slug/title duplicate
  let dup = false;
  if (p.slug || p.title) {
    let dQ = supabaseAdmin.from("articles").select("id").in("status", ["published", "scheduled"]);
    if (p.id) dQ = dQ.neq("id", p.id);
    if (p.slug && p.title) dQ = dQ.or(`slug.eq.${pgrstQuote(p.slug)},title.eq.${pgrstQuote(p.title)}`);
    else if (p.slug) dQ = dQ.eq("slug", p.slug);
    else if (p.title) dQ = dQ.eq("title", p.title);
    const { data: dRows } = await dQ.limit(1);
    dup = (dRows ?? []).length > 0;
  }
  checks.push({
    key: "duplicate_exact",
    label: "No duplicate slug/title",
    category: "content",
    weight: 6,
    ok: !dup,
    detail: dup
      ? "Another published article shares this slug or title"
      : "Slug and title are unique",
    fixHint: "Change the slug or title in the editor",
  });

  // Near-duplicate body (5-gram Jaccard against recent articles, same sport when set)
  let bestSim = 0;
  let bestSlug: string | null = null;
  const norm = normalizeBody(bodyMd);
  if (norm.split(" ").length >= 80) {
    const draftShingles = shingleSet(norm);
    let nq = supabaseAdmin
      .from("articles")
      .select("slug, body_md")
      .in("status", ["published", "scheduled"])
      .order("updated_at", { ascending: false })
      .limit(40);
    if (p.id) nq = nq.neq("id", p.id);
    if (p.sport_slug) nq = nq.eq("sport_slug", p.sport_slug);
    const { data: pool } = await nq;
    for (const row of pool ?? []) {
      const sim = jaccard(draftShingles, shingleSet(normalizeBody((row as any).body_md ?? "")));
      if (sim > bestSim) {
        bestSim = sim;
        bestSlug = (row as any).slug;
      }
    }
  }
  const simPct = Math.round(bestSim * 100);
  checks.push({
    key: "duplicate_near",
    label: "No near-duplicate body (< 35% similar)",
    category: "content",
    weight: 6,
    ok: bestSim < 0.35,
    detail: bestSlug
      ? `Highest similarity: ${simPct}% vs /blog/${bestSlug}`
      : "No similar article body found",
    fixHint: "Rewrite sections with city/club specifics — avoid templated copy across cities",
  });

  // ── Authority
  checks.push({
    key: "hero",
    label: "Hero image attached",
    category: "authority",
    weight: 6,
    ok: !!(p.hero_url && p.hero_url.trim()),
    detail: p.hero_url ? "Hero present" : "Missing hero",
    fixHint: 'Click "AI hero" in the editor',
  });
  checks.push({
    key: "author_set",
    label: "Author name set",
    category: "authority",
    weight: 4,
    ok: !!authorName,
    detail: authorName || "Defaults to ILWIR Editorial — set explicitly for stronger signals",
    fixHint: 'Editor → Author name (use "ILWIR Editorial")',
  });

  const total = checks.reduce((s, c) => s + c.weight, 0);
  const earned = checks.reduce((s, c) => s + (c.ok ? c.weight : 0), 0);
  const score = Math.round((earned / total) * 100);
  const blockers = checks.filter((c) => !c.ok);
  // Cross-sport guides must never exploit their smaller knowledge graph to
  // publish thin or unattributed pages. Minimum verified navigation, original
  // depth, FAQs, authorship and deduplication are hard gates independent of score.
  const guideHardBlock = guide && guidePublicationHardBlock(checks);
  const verdict: "ok" | "warn" | "block" = guideHardBlock || score < 60
    ? "block" : score >= 80 ? "ok" : "warn";

  // Knowledge-graph chain string for the UI
  const chain = guide
    ? [
        { key: "guides", label: "Player guides", ok: true },
        { key: "sessions", label: "Sessions finder", ok: internalLinks.includes("/sessions") },
        { key: "article", label: "Article", ok: !!(p.slug && p.title) },
        { key: "author", label: authorName || "Author", ok: authorProfileOk },
      ]
    : store
      ? [
          { key: "store", label: "Store", ok: true },
          { key: "product", label: productSlug || "Product", ok: productOk },
          { key: "article", label: "Article", ok: !!(p.slug && p.title) },
          { key: "author", label: authorName || "Author", ok: authorProfileOk },
        ]
      : [
    { key: "sport", label: p.sport_slug || "Sport", ok: !!sportId },
    { key: "country", label: p.country_code || "Country", ok: !!p.country_code },
    { key: "country_sport", label: "Active", ok: countrySportActive },
    { key: "city", label: p.city || "City", ok: !!p.city },
    { key: "clubs", label: "Club", ok: cCount > 0 },
    { key: "sessions", label: "Session", ok: sCount > 0 },
    { key: "article", label: "Article", ok: !!(p.slug && p.title) },
    { key: "author", label: authorName || "Author", ok: authorProfileOk },
  ];

  return {
    score,
    verdict,
    checks,
    chain,
    blockers: blockers.map((b) => ({
      key: b.key,
      label: b.label,
      category: b.category,
      reason: b.detail,
      fixHint: b.fixHint,
    })),
    ok: checks.filter((c) => c.ok).map((c) => c.label),
    issues: blockers.map((b) => ({ field: b.key, label: b.label, reason: b.detail })),
    valid: verdict !== "block",
  };
}

export const validateArticleLinks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid().nullable().optional(),
        slug: z.string().nullable().optional(),
        title: z.string().nullable().optional(),
        body_md: z.string().nullable().optional(),
        hero_url: z.string().nullable().optional(),
        author_name: z.string().nullable().optional(),
        faq: z
          .array(z.object({ q: z.string(), a: z.string() }))
          .nullable()
          .optional(),
        sport_slug: z.string().nullable().optional(),
        country_code: z.string().nullable().optional(),
        city: z.string().nullable().optional(),
      })
      .parse(d),
  )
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
        const err: any = new Error(
          `Cannot ${verb} — SEO Readiness score ${report.score}/100 (need ≥ 60):\n${detail}`,
        );
        err.readinessReport = report;
        throw err;
      }
    }
    if (payload.status === "published" && !payload.published_at) {
      payload.published_at = new Date().toISOString();
    }

    const beforeId = payload.id as string | undefined;
    const { data: before } = beforeId
      ? await supabaseAdmin.from("articles").select("*").eq("id", beforeId).maybeSingle()
      : { data: null as any };
    const { data: row, error } = await supabaseAdmin
      .from("articles")
      .upsert(payload, { onConflict: "id" })
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      const action =
        before?.status !== "published" && row?.status === "published"
          ? "article.publish"
          : before?.status === "published" && row?.status !== "published"
            ? "article.unpublish"
            : `article.${row?.status ?? payload.status}`;
      await writeAdminAudit({
        actorUserId: (context as any).userId,
        actorEmail: (context as any).claims?.email ?? null,
        action,
        targetTable: "articles",
        targetId: row?.id ?? payload.id ?? null,
        before,
        after: row,
        metadata: {
          slug: payload.slug,
          sport_slug: payload.sport_slug ?? null,
          country_code: payload.country_code ?? null,
          published_at: payload.published_at ?? null,
        },
      });
    } catch (e) {
      console.warn("[admin-articles.audit] failed", e);
    }
    return row;
  });

export const deleteArticle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).userId);
    const { data: before } = await supabaseAdmin
      .from("articles")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    const { error } = await supabaseAdmin.from("articles").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: (context as any).userId,
        actorEmail: (context as any).claims?.email ?? null,
        action: "article.delete",
        targetTable: "articles",
        targetId: data.id,
        before,
        after: null,
      });
    } catch (e) {
      console.warn("[admin-articles.audit] failed", e);
    }
    return { ok: true };
  });

const SESSION_ARTICLE_EVENT_COLUMNS =
  "id, title, slug, start_at, end_at, status, visibility, venue_name, venue_address, city, fee_cents, currency";

type SessionEventFact = {
  name: string | null;
  startAt: string | null;
  endAt: string | null;
  cancelled: boolean;
  venueName: string | null;
  venueAddress: string | null;
  city: string | null;
  feeCents: number | null;
  currency: string | null;
};

type SessionArticleLink = {
  session_id: string | null;
  session_slug: string | null;
  session_ended: boolean;
  session_event: SessionEventFact | null;
};

/**
 * Spec 023 FR-023 — the minimal public facts a session article needs for its
 * Reviews section and SportsEvent JSON-LD. Only a PUBLIC session is linked:
 * anything else gets no id, no event and no reviews. The articles.session_id
 * column is read in its own query, so a database that does not have it yet
 * degrades to "not a linked session article" and never 404s the article.
 */
async function readSessionArticleLink(articleId: string, metadata: unknown): Promise<SessionArticleLink> {
  const unlinked: SessionArticleLink = {
    session_id: null,
    session_slug: null,
    session_ended: false,
    session_event: null,
  };
  if (!isSessionArticle(metadata)) return unlinked;
  try {
    // Typed clients do not know articles.session_id until its migration is applied and types regenerated.
    const { data: link, error: linkError } = await (supabaseAdmin as any)
      .from("articles")
      .select("session_id")
      .eq("id", articleId)
      .maybeSingle();
    const sessionId = !linkError && typeof link?.session_id === "string" ? link.session_id : null;
    if (!sessionId) return unlinked;

    const { data: session, error: sessionError } = await supabaseAdmin
      .from("sessions")
      .select(SESSION_ARTICLE_EVENT_COLUMNS)
      .eq("id", sessionId)
      .maybeSingle();
    if (sessionError || !session) return unlinked;
    if (String(session.visibility ?? "").toLowerCase() !== "public") return unlinked;

    const cancelled = ["cancelled", "canceled"].includes(String(session.status ?? "").toLowerCase());
    const endOrStart = Date.parse(String(session.end_at ?? session.start_at ?? ""));
    const ended = !cancelled && Number.isFinite(endOrStart) && endOrStart <= Date.now();
    return {
      session_id: sessionId,
      session_slug: typeof session.slug === "string" && session.slug ? session.slug : null,
      session_ended: ended,
      session_event: {
        name: session.title ?? null,
        startAt: session.start_at ?? null,
        endAt: session.end_at ?? null,
        cancelled,
        venueName: session.venue_name ?? null,
        venueAddress: session.venue_address ?? null,
        city: session.city ?? null,
        feeCents: typeof session.fee_cents === "number" ? session.fee_cents : null,
        currency: session.currency ?? null,
      },
    };
  } catch (err) {
    console.warn("[getPublicArticle] session link read failed", err);
    return unlinked;
  }
}

export const getPublicArticle = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ slug: z.string().min(1) }).parse(d))
  .handler(async ({ data }) => {
    const nowIso = new Date().toISOString();
    const { data: row } = await supabaseAdmin
      .from("articles")
      .select(
        "id, slug, title, excerpt, body_md, hero_url, author_name, sport_slug, country_code, city, published_at, updated_at, seo_title, meta_description, faq, featured, metadata, product_id",
      )
      .eq("slug", data.slug)
      .in("status", ["published", "scheduled"])
      .lte("published_at", nowIso)
      .maybeSingle();

    if (!row) return null;

    const { metadata: articleMetadata, product_id: productId, ...publicRow } = row as typeof row & { metadata?: unknown };
    // A purchase CTA requires a real, currently visible and saleable catalog
    // record. No editor-controlled URL and no private/draft product can leak.
    let product_link: ReturnType<typeof getPublicArticleProductLink> = null;
    if (typeof productId === "string" && productId) {
      try {
        const { data: product, error } = await supabaseAdmin.from("products")
          .select("slug,title,status,is_active,catalog_visible,archived_at,preorder,thumb_url,product_images(url,position)")
          .eq("id", productId).maybeSingle();
        if (!error) product_link = getPublicArticleProductLink(product);
      } catch { /* Nonessential product CTA must not take the article offline. */ }
    }
    const articleMeta =
      articleMetadata && typeof articleMetadata === "object" && !Array.isArray(articleMetadata)
        ? (articleMetadata as Record<string, unknown>)
        : {};
    // Product/legacy AI drafts stay noindex until enriched. R186's separate
    // sport-guide lane intentionally does not set the PRODUCT enriched flag:
    // it has its own CMS score >=80 + indexable=true publishing gate.
    // Its three first guides exposed a false robots noindex despite CMS 91–100
    // scores, because auto=true was misclassified as a product article.
    // Only that explicit, published-quality hub class is exempt. Do not let an
    // article linked to a catalog product or a session claim the hub exemption.
    const approvedAutoHub =
      articleMeta.auto === true &&
      articleMeta.article_agent === "hub" &&
      articleMeta.indexable === true &&
      !productId &&
      articleMeta.session_article !== true;
    const is_unenriched_product_article =
      articleMeta.auto === true && articleMeta.enriched !== true && !approvedAutoHub;
    // Spec 023 T25: a session article is noindex unless metadata.indexable === true.
    const is_session_article_noindex = isNoindexSessionArticle(articleMetadata);
    const sessionLink = await readSessionArticleLink(row.id, articleMetadata);

    // Founder byline contract (SEO E-E-A-T): every public article carries an
    // explicit author identity. The founder byline links the Person JSON-LD
    // node back to Yusuf's credentials; editorial/other authors keep their own
    // name with the standard editor title.
    // Preserve a verified owner-selected alias on this article (e.g. Yusuf Kilany)
    // instead of overwriting its visible byline with the canonical Person name.
    // Unknown or empty bylines must not be attributed to the founder.
    const { byline: author_byline, title: author_title } =
      displayArticleAuthor((publicRow as any)?.author_name);

    return {
      ...publicRow,
      author_byline,
      author_title,
      product_link,
      is_unenriched_product_article,
      is_session_article_noindex,
      ...sessionLink,
    };
  });

export const getRelatedArticles = createServerFn({ method: "GET" })
  .inputValidator((d) =>
    z
      .object({
        slug: z.string().min(1),
        sport_slug: z.string().nullable().optional(),
        country_code: z.string().nullable().optional(),
        city: z.string().nullable().optional(),
        limit: z.number().int().min(1).max(12).default(6),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const nowIso = new Date().toISOString();
    const base = () =>
      supabaseAdmin
        .from("articles")
        .select("slug, title, excerpt, hero_url, sport_slug, country_code, city, published_at, metadata")
        .neq("slug", data.slug)
        // A session article that is not indexable is a stub the sitemap already
        // refuses; recommending it under every other article is the same defect
        // wearing a different hat.
        .or(excludesNonIndexableSessionArticles)
        .in("status", ["published", "scheduled"])
        .lte("published_at", nowIso)
        .order("published_at", { ascending: false })
        .limit(data.limit);

    /**
     * Dynamic cluster ladder — tightest locality first:
     *   1. sport + city      (same game, same neighbourhood)
     *   2. sport + country   (same game, same country)
     *   3. sport only        (same game, national)
     *   4. fallback          (top-rated recent national guides)
     * Each rung tops the list up to `limit`; deduped by slug so a guide never
     * appears twice.
     */
    const seen = new Set<string>([data.slug]);
    const related: Array<{
      slug: string;
      title: string;
      excerpt: string | null;
      hero_url: string | null;
      sport_slug: string | null;
      country_code: string | null;
      city: string | null;
      published_at: string | null;
    }> = [];

    const take = (rows: Array<Record<string, unknown>> | null) => {
      for (const row of rows ?? []) {
        if (related.length >= data.limit) break;
        const slug = String(row.slug ?? "");
        if (!slug || seen.has(slug)) continue;
        seen.add(slug);
        // Fixtures are real rows on real URLs, but they are not reading
        // recommendations: the related block under every article was linking to
        // "QA Team Sheet Series Test", "QA join check" and
        // "test-friday-night-futsal".
        const meta = (row.metadata ?? null) as Record<string, unknown> | null;
        if (meta && (meta.qa === true || meta.qa_fixture === true)) continue;
        if (isQaOrTestArticle(slug, String(row.title ?? ""))) continue;
        const { metadata: _metadata, ...publicRow } = row as Record<string, unknown> & { metadata?: unknown };
        related.push(publicRow as (typeof related)[number]);
      }
    };

    // Rung 1 — sport × city cluster.
    if (data.sport_slug && data.city) {
      const { data: rows } = await base()
        .eq("sport_slug", data.sport_slug)
        .eq("city", data.city);
      take(rows);
    }
    // Rung 2 — sport × country cluster.
    if (related.length < data.limit && data.sport_slug && data.country_code) {
      const { data: rows } = await base()
        .eq("sport_slug", data.sport_slug)
        .eq("country_code", data.country_code);
      take(rows);
    }
    // Rung 3 — sport-only cluster.
    if (related.length < data.limit && data.sport_slug) {
      const { data: rows } = await base().eq("sport_slug", data.sport_slug);
      take(rows);
    }
    // Rung 4 — top recent national guides fill any remaining slots.
    if (related.length < data.limit) {
      const { data: rows } = await base();
      take(rows);
    }

    return related;
  });