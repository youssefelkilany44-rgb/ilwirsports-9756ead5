import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { entitlementOnlyFulfilmentRefusal, isPhysicalFulfilmentAction } from "@/lib/store/order-entitlement-fulfilment.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { storePermissionsForRoles } from "@/lib/store-admin-permissions";
import {
  calculateStoreAnalyticsRevenue,
  getStoreAnalyticsMoneyScopeError,
  getStoreAnalyticsRefundUnknownMessage,
  readStoreAnalyticsOrderItemRows,
  readStoreAnalyticsPaymentRows,
  readStoreAnalyticsPages,
  readStoreAnalyticsRefundRows,
  type StoreAnalyticsBatchPageReader,
  type StoreAnalyticsOrder,
} from "@/lib/store-analytics-revenue";
import { readStoreAnalyticsRegisteredEmails } from "@/lib/store-analytics-registered-emails";
import { readStoreAnalyticsMoneyEvents } from "@/lib/store-analytics-money-events";
import { throwIfStoreReadFailed } from "@/lib/store-read-errors";
import { splitCatalogDrafts } from "@/lib/store/catalog-draft-classification";
import { executeStaffCatalogRollback } from "@/lib/store/catalog-rollback.server";

async function auditSafe(args: {
  actorUserId: string;
  action: string;
  targetTable: string;
  targetId?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: Record<string, unknown>;
}) {
  try {
    const { writeAdminAudit } = await import("@/lib/admin-audit.server");
    await writeAdminAudit(args);
  } catch (e) {
    console.warn("[store-admin.audit] failed", e);
  }
}

// Role-based permissions for the Store admin
//   super_admin / admin : full (deploy + rollback + edit)
//   store_manager       : edit catalog (no deploy / rollback)
//   moderator           : read-only (audit + versions view)
async function getRoles(supabase: any, userId: string): Promise<string[]> {
  const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => r.role);
}

async function assertPerm(
  supabase: any,
  userId: string,
  perm: "view" | "edit" | "deploy" | "rollback",
) {
  const roles = await getRoles(supabase, userId);
  const perms = storePermissionsForRoles(roles);
  if (!perms[perm]) throw new Error(`Not authorized: requires "${perm}" permission`);
  return perms;
}

// Backwards-compat: any read endpoint requires at least "view"
async function assertAdmin(supabase: any, userId: string) {
  await assertPerm(supabase, userId, "view");
}

export const getMyStorePerms = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const roles = await getRoles(supabase, userId);
    return { roles, perms: storePermissionsForRoles(roles) };
  });

/**
 * The shop's morning briefing.
 *
 * /admin/store opened on an inventory count and a grid of tiles linking to
 * other tiles. Neither answers "did anything happen, and is anything waiting on
 * me". admin.orders.tsx computes a "needs action" pill, but only from the page
 * of rows it happens to have loaded, and the store overview never sees it.
 *
 * Reads a bounded window rather than the whole table: the figures are for today
 * and the trailing week, plus everything still open, and an order that has been
 * unpaid since June is not news. The aggregation and the lateness rule are the
 * existing pure helpers, not a second opinion.
 */
export const getStoreToday = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { summariseStoreToday } = await import("@/lib/store-today");

    const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
    let { data, error, count } = await supabaseAdmin
      .from("orders")
      .select("id, status, total_cents, currency, created_at, paid_at, updated_at, payment_mode", { count: "exact" })
      .or(`created_at.gte.${since},status.in.(pending,paid,packed,failed,refund_requested)`)
      .order("created_at", { ascending: false })
      .limit(2000);
    if (error) {
      const code = String((error as any)?.code ?? "");
      const msg = `${(error as any)?.message ?? ""} ${(error as any)?.details ?? ""} ${(error as any)?.hint ?? ""}`;
      const isMissingPaidAt = code === "PGRST204" || code === "42703" || msg.includes("paid_at");
      if (isMissingPaidAt) {
        const retry = await supabaseAdmin
          .from("orders")
          .select("id, status, total_cents, currency, created_at, updated_at, payment_mode", { count: "exact" })
          .or(`created_at.gte.${since},status.in.(pending,paid,packed,failed,refund_requested)`)
          .order("created_at", { ascending: false })
          .limit(2000);
        data = retry.data as any;
        error = retry.error as any;
        count = retry.count;
      }
    }
    // No silent zero. A briefing that cannot read the orders table must say so,
    // not report a quiet morning.
    if (error) throw new Error(`STORE_TODAY_UNAVAILABLE:${error.message}`);

    if (!Array.isArray(data) || !Number.isSafeInteger(count) || count !== data.length) {
      throw new Error("STORE_TODAY_UNAVAILABLE:incomplete orders read");
    }
    // The overview is explicitly an MYR order-value report, not a currency conversion.
    return summariseStoreToday(data, new Date(), "MYR");
  });

/**
 * Ask the database the way a stranger does.
 *
 * The storefront was empty for every guest from migration 20260815072840 until
 * 2026-09-07 and nothing in the app noticed, because RLS filters silently: the
 * build passed, the gates were green, /store returned 200, and the shop had no
 * products in it. The only check that would have caught it is the one nobody
 * had written — a request made with the publishable key, the credential a
 * browser holds.
 */
export const checkPublicCatalogueHealth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { probePublicCatalogue } = await import("@/lib/store-health.server");
    return probePublicCatalogue();
  });

const STATUS = z.enum(["draft", "scheduled", "published", "archived"]);

// ============ COLLECTIONS ============

const collectionSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9-]+$/),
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
    await assertPerm(supabase, userId, "edit");
    const payload: any = { ...data, created_by: userId };
    if (!payload.id) delete payload.id;
    const beforeId = payload.id as string | undefined;
    const { data: before } = beforeId
      ? await supabaseAdmin.from("store_collections").select("*").eq("id", beforeId).maybeSingle()
      : { data: null as any };
    const { data: row, error } = await supabaseAdmin
      .from("store_collections")
      .upsert(payload)
      .select()
      .single();
    if (error) throw new Error(error.message);
    await auditSafe({
      actorUserId: userId,
      action: "store.collection_update",
      targetTable: "store_collections",
      targetId: row?.id ?? beforeId ?? null,
      before,
      after: row,
    });
    return row;
  });

export const deleteCollection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertPerm(supabase, userId, "edit");
    const { data: before } = await supabaseAdmin
      .from("store_collections")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    const { error } = await supabaseAdmin.from("store_collections").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    await auditSafe({
      actorUserId: userId,
      action: "store.collection_delete",
      targetTable: "store_collections",
      targetId: data.id,
      before,
      after: null,
    });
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
    await assertPerm(supabase, userId, "edit");
    const payload: any = { ...data, created_by: userId };
    if (!payload.id) delete payload.id;
    const beforeId = payload.id as string | undefined;
    const { data: before } = beforeId
      ? await supabaseAdmin
          .from("store_homepage_sections")
          .select("*")
          .eq("id", beforeId)
          .maybeSingle()
      : { data: null as any };
    const { data: row, error } = await supabaseAdmin
      .from("store_homepage_sections")
      .upsert(payload)
      .select()
      .single();
    if (error) throw new Error(error.message);
    await auditSafe({
      actorUserId: userId,
      action: "store.homepage_update",
      targetTable: "store_homepage_sections",
      targetId: row?.id ?? beforeId ?? null,
      before,
      after: row,
    });
    return row;
  });

export const deleteHomepageSection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertPerm(supabase, userId, "edit");
    const { data: before } = await supabaseAdmin
      .from("store_homepage_sections")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    const { error } = await supabaseAdmin
      .from("store_homepage_sections")
      .delete()
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    await auditSafe({
      actorUserId: userId,
      action: "store.homepage_delete",
      targetTable: "store_homepage_sections",
      targetId: data.id,
      before,
      after: null,
    });
    return { ok: true };
  });

// ============ DEPLOYMENT / STAGING ============

export const getStagingState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);

    const [
      deploymentRes,
      versionsRes,
      draftCountsRes,
      scheduledCountsRes,
      publishedCountsRes,
      publicProductsRes,
    ] = await Promise.all([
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
        .select("id, slug, title", { count: "exact" })
        .eq("status", "draft")
        .limit(501),
      supabaseAdmin
        .from("products")
        .select("id, slug, title", { count: "exact" })
        .eq("status", "scheduled")
        .limit(501),
      supabaseAdmin
        .from("products")
        .select("id", { count: "exact", head: true })
        .eq("status", "published"),
      supabaseAdmin
        .from("store_public_products")
        .select("id", { count: "exact", head: true }),
    ]);
    throwIfStoreReadFailed(deploymentRes, "Store deployment read failed");
    throwIfStoreReadFailed(versionsRes, "Store versions read failed");
    throwIfStoreReadFailed(draftCountsRes, "Store draft count read failed");
    // A partial result must never silently hide publishable work or test stock.
    if (draftCountsRes.count === null || (draftCountsRes.count ?? 0) > (draftCountsRes.data?.length ?? 0)) {
      throw new Error("Catalog draft classification is incomplete. Refresh the store state.");
    }
    const classifiedDrafts = splitCatalogDrafts(draftCountsRes.data ?? []);
    throwIfStoreReadFailed(scheduledCountsRes, "Store scheduled count read failed");
    if (scheduledCountsRes.count === null ||
        (scheduledCountsRes.count ?? 0) > (scheduledCountsRes.data?.length ?? 0)) {
      throw new Error("Catalog scheduled classification is incomplete. Refresh the store state.");
    }
    const classifiedScheduled = splitCatalogDrafts(scheduledCountsRes.data ?? []);
    throwIfStoreReadFailed(publishedCountsRes, "Store published count read failed");
    throwIfStoreReadFailed(publicProductsRes, "Public catalog count read failed");

    return {
      deployment: deploymentRes.data ?? null,
      versions: versionsRes.data ?? [],
      counts: {
        draft: draftCountsRes.count ?? 0,
        merchantDraft: classifiedDrafts.merchant.length,
        qaDraft: classifiedDrafts.qa.length,
        scheduledMerchant: classifiedScheduled.merchant.length,
        qaScheduled: classifiedScheduled.qa.length,
        published: publishedCountsRes.count ?? 0,
        publicProductCount: publicProductsRes.count ?? 0,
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
    await assertPerm(supabase, userId, "deploy");
    const { data: result, error } = await supabase.rpc("deploy_store_live", {
      _label: data.label,
      _notes: data.notes ?? null,
    });
    if (error) throw new Error(error.message);
    await auditSafe({
      actorUserId: userId,
      action: "store.deploy_live",
      targetTable: "store_deployment",
      targetId: null,
      before: null,
      after: result as any,
      metadata: { label: data.label, notes: data.notes ?? null },
    });
    return result;
  });

export const rollbackStoreVersion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => z.object({ version_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertPerm(supabase, userId, "rollback");
    // A03: the database function is service_role-only; never grant the
    // privileged SECURITY DEFINER RPC to all authenticated customers.
    // requireSupabaseAuth validates JWT, assertPerm verifies admin/super_admin,
    // and the service-only bridge rechecks that role before atomic rollback.
    const result = await executeStaffCatalogRollback({
      actorUserId: userId,
      versionId: data.version_id,
    });
    await auditSafe({
      actorUserId: userId,
      action: "store.rollback",
      targetTable: "store_versions",
      targetId: data.version_id,
      before: null,
      after: result as any,
    });
    return result;
  });

export const previewRollbackVersion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => z.object({ version_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertPerm(supabase, userId, "rollback");
    const { data: row, error } = await supabaseAdmin
      .from("store_versions")
      .select("id, label, created_at, snapshot")
      .eq("id", data.version_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Version not found");
    const snap: any = (row as any).snapshot ?? {};
    const count = (k: string) => (Array.isArray(snap?.[k]) ? snap[k].length : 0);
    const [liveP, liveC, liveH] = await Promise.all([
      supabaseAdmin
        .from("products")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true),
      supabaseAdmin.from("store_collections").select("id", { count: "exact", head: true }),
      supabaseAdmin.from("store_homepage_sections").select("id", { count: "exact", head: true }),
    ]);
    throwIfStoreReadFailed(liveP, "Store live product count read failed");
    throwIfStoreReadFailed(liveC, "Store live collection count read failed");
    throwIfStoreReadFailed(liveH, "Store live homepage count read failed");
    return {
      version: { id: row.id, label: (row as any).label, created_at: (row as any).created_at },
      restore: {
        products: count("products"),
        variants: count("variants"),
        images: count("images"),
        collections: count("collections"),
        homepage_sections: count("homepage_sections"),
      },
      live: {
        products: liveP.count ?? 0,
        collections: liveC.count ?? 0,
        homepage_sections: liveH.count ?? 0,
      },
    };
  });

// ============ SCHEDULED PUBLISHING ============

export const getScheduleInfo = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const [products, collections, sections] = await Promise.all([
      supabaseAdmin
        .from("products")
        .select("id, title, slug, publish_at")
        .eq("status", "scheduled")
        .not("publish_at", "is", null)
        .order("publish_at", { ascending: true }),
      supabaseAdmin
        .from("store_collections")
        .select("id, title, slug, publish_at")
        .eq("status", "scheduled")
        .not("publish_at", "is", null)
        .order("publish_at", { ascending: true }),
      supabaseAdmin
        .from("store_homepage_sections")
        .select("id, title, kind, publish_at")
        .eq("status", "scheduled")
        .not("publish_at", "is", null)
        .order("publish_at", { ascending: true }),
    ]);
    throwIfStoreReadFailed(products, "Scheduled product read failed");
    throwIfStoreReadFailed(collections, "Scheduled collection read failed");
    throwIfStoreReadFailed(sections, "Scheduled homepage read failed");
    const { isPrivateQaFixture } = await import("@/lib/store/product-authority.server");
    const all = [
      ...(products.data ?? []).filter((r: any) => !isPrivateQaFixture(r))
        .map((r: any) => ({ entity: "product", ...r })),
      ...(collections.data ?? []).filter((r: any) => !isPrivateQaFixture(r))
        .map((r: any) => ({ entity: "collection", ...r })),
      ...(sections.data ?? []).filter((r: any) => !isPrivateQaFixture(r))
        .map((r: any) => ({ entity: "section", ...r })),
    ].sort((a: any, b: any) => new Date(a.publish_at).getTime() - new Date(b.publish_at).getTime());
    const due = all.filter((r: any) => new Date(r.publish_at).getTime() <= Date.now()).length;
    return { upcoming: all.slice(0, 10), next: all[0] ?? null, total: all.length, due };
  });

/** Server-owned scheduler: never change product visibility outside the readiness authority. */
async function processDueStoreReleases(
  publishScheduledProduct: typeof import("@/lib/store/product-authority.server").publishScheduledProduct,
) {
  const { data: due, error: readError } = await supabaseAdmin
    .from("products")
    .select("id")
    .eq("status", "scheduled")
    .lte("publish_at", new Date().toISOString());
  if (readError) throw new Error(readError.message);

  let published = 0;
  const blocked: Array<{ product_id: string; reasons: string[] }> = [];
  for (const row of due ?? []) {
    try {
      const result = await publishScheduledProduct(row.id);
      if (result.ok) published += 1;
      else blocked.push({ product_id: result.productId, reasons: result.reasons });
    } catch (error) {
      blocked.push({
        product_id: row.id,
        reasons: [error instanceof Error ? error.message : "scheduled_publish_failed"],
      });
    }
  }

  // Collections and homepage sections are published by the separate QA-safe
  // database cron; the product branch was intentionally removed in Spec019.
  const { error: cronError } = await supabaseAdmin.rpc("process_scheduled_store_publishes");
  if (cronError) throw new Error(cronError.message);
  return { ok: true, published_products: published, blocked };
}

export const publishScheduledNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertPerm(supabase, userId, "deploy");
    const { publishScheduledProduct } = await import("@/lib/store/product-authority.server");
    return processDueStoreReleases(publishScheduledProduct);
  });

// ============ AUDIT LOG ============

export const listAuditLog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    z
      .object({
        page: z.number().int().min(1).max(10000).default(1),
        pageSize: z.number().int().min(5).max(200).default(50),
        search: z.string().max(120).optional(),
        action: z.string().max(40).optional(),
        entity: z.string().max(40).optional(),
        from: z.string().datetime().optional(),
        to: z.string().datetime().optional(),
      })
      .partial()
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const page = data?.page ?? 1;
    const pageSize = data?.pageSize ?? 50;
    const hasSearch = !!data?.search;

    // When searching we have to filter in JS, so fetch a wider window then paginate.
    const fetchLimit = hasSearch ? 1000 : page * pageSize;

    let q = supabaseAdmin
      .from("store_audit_log")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false })
      .limit(fetchLimit);
    if (data?.action) q = q.eq("action", data.action);
    if (data?.entity) q = q.eq("entity", data.entity);
    if (data?.from) q = q.gte("created_at", data.from);
    if (data?.to) q = q.lte("created_at", data.to);
    const { data: rows, count, error } = await q;
    if (error) throw new Error(error.message);
    let result = rows ?? [];
    let total = count ?? result.length;
    if (hasSearch) {
      const s = (data?.search ?? "").toLowerCase();
      result = result.filter((r: any) => {
        const blob = JSON.stringify({
          a: r.action,
          e: r.entity,
          id: r.entity_id,
          actor: r.actor,
          before: r.before,
          after: r.after,
        }).toLowerCase();
        return blob.includes(s);
      });
      total = result.length;
    }
    const start = (page - 1) * pageSize;
    const pageRows = result.slice(start, start + pageSize);
    return {
      rows: pageRows,
      total,
      page,
      pageSize,
      hasMore: start + pageRows.length < total,
    };
  });

export const retryScheduledPublishes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertPerm(supabase, userId, "deploy");
    const { publishScheduledProduct } = await import("@/lib/store/product-authority.server");
    return processDueStoreReleases(publishScheduledProduct);
  });

// ============ VERSION DIFF ============

export const getVersionDiff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    z
      .object({
        version_id: z.string().uuid(),
        compare_to: z.string().uuid().nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);

    // Resolve target
    const { data: targetRow, error: e1 } = await supabaseAdmin
      .from("store_versions")
      .select("id, label, snapshot, created_at, notes")
      .eq("id", data.version_id)
      .maybeSingle();
    if (e1) throw new Error(e1.message);

    // Resolve compare_to: explicit, or auto = previous version by created_at
    let baseId = data.compare_to ?? null;
    if (!baseId && targetRow) {
      const { data: prev } = await supabaseAdmin
        .from("store_versions")
        .select("id")
        .lt("created_at", targetRow.created_at)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      baseId = prev?.id ?? null;
    }
    let baseRow: any = null;
    if (baseId) {
      const { data: br } = await supabaseAdmin
        .from("store_versions")
        .select("id, label, snapshot, created_at, notes")
        .eq("id", baseId)
        .maybeSingle();
      baseRow = br;
    }

    const summarize = (snap: any) => ({
      products: (snap?.products ?? []).length,
      variants: (snap?.variants ?? []).length,
      images: (snap?.images ?? []).length,
      collections: (snap?.collections ?? []).length,
      sections: (snap?.sections ?? []).length,
      xp_rules: (snap?.xp_rules ?? []).length,
      discounts: (snap?.discounts ?? []).length,
    });

    // Field-level entity-id diff (added / removed) per collection
    const idsOf = (arr: any[]) => new Set((arr ?? []).map((r: any) => r.id).filter(Boolean));
    const sets = [
      "products",
      "variants",
      "images",
      "collections",
      "sections",
      "xp_rules",
      "discounts",
    ] as const;
    const changes: Record<string, { added: number; removed: number }> = {};
    if (baseRow) {
      for (const k of sets) {
        const a = idsOf((targetRow?.snapshot as any)?.[k]);
        const b = idsOf((baseRow?.snapshot as any)?.[k]);
        let added = 0,
          removed = 0;
        a.forEach((x) => {
          if (!b.has(x)) added++;
        });
        b.forEach((x) => {
          if (!a.has(x)) removed++;
        });
        changes[k] = { added, removed };
      }
    }

    return {
      target: targetRow ? { ...targetRow, summary: summarize((targetRow as any).snapshot) } : null,
      base: baseRow ? { ...baseRow, summary: summarize(baseRow.snapshot) } : null,
      changes,
    };
  });

// ============ STORE ANALYTICS (live + preview) ============

export const getStoreAnalytics = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    z
      .object({
        time_range: z.enum(["24h", "7d", "30d", "all"]).optional(),
        range: z.enum(["24h", "7d", "30d", "all"]).optional(),
        days: z.number().int().min(1).max(365).optional(),
        version_id: z.string().uuid().nullable().optional(),
        mode: z.enum(["live", "sandbox", "preview"]).nullable().optional(),
      })
      .strict()
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);

    const range =
      data.time_range ??
      data.range ??
      (data.days === 1
        ? "24h"
        : data.days === 7
          ? "7d"
          : data.days && data.days > 90
            ? "all"
            : "30d");
    const effectiveDays =
      data.days ?? (range === "24h" ? 1 : range === "7d" ? 7 : range === "all" ? 90 : 30);

    const now = new Date();
    const currentUntil = now;
    let currentSince: Date;
    let prevSince: Date | null = null;
    let prevUntil: Date | null = null;

    if (range === "24h") {
      currentSince = new Date(now.getTime() - 24 * 3600_000);
      prevSince = new Date(now.getTime() - 48 * 3600_000);
      prevUntil = currentSince;
    } else if (range === "7d") {
      currentSince = new Date(now.getTime() - 7 * 86400_000);
      prevSince = new Date(now.getTime() - 14 * 86400_000);
      prevUntil = currentSince;
    } else if (range === "30d") {
      currentSince = new Date(now.getTime() - 30 * 86400_000);
      prevSince = new Date(now.getTime() - 60 * 86400_000);
      prevUntil = currentSince;
    } else if (range === "all") {
      currentSince = new Date(0);
      prevSince = null;
      prevUntil = null;
    } else {
      currentSince = new Date(now.getTime() - effectiveDays * 86400_000);
      prevSince = new Date(now.getTime() - 2 * effectiveDays * 86400_000);
      prevUntil = currentSince;
    }

    const querySince = prevSince ? prevSince.toISOString() : currentSince.toISOString();

    // Funnel events tracked client-side via analytics_events
    const eventNames = [
      "store_view",
      "product_view",
      "cart_add",
      "checkout_start",
      "payment_success",
      "payment_failure",
      "store_whatsapp_click",
      "store_duitnow_qr_view",
      "store_duitnow_qr_download",
      "store_duitnow_proof_submit",
    ];

    type StoreAnalyticsFunnelEvent = {
      id: string;
      name: string;
      props: unknown;
      created_at: string;
    };
    const eventsRead = await readStoreAnalyticsPages<StoreAnalyticsFunnelEvent>(
      (from, to) => {
        let query = supabaseAdmin
          .from("analytics_events")
          .select("id, name, props, created_at", { count: "exact" })
          .in("name", eventNames);
        if (range !== "all") {
          query = query.gte("created_at", querySince);
        }
        return query
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to);
      },
      (event) => event.id,
    );
    if (eventsRead.error) {
      throw new Error("Could not read store funnel events — retry once");
    }

    const events = (eventsRead.data ?? []).filter(
      (event) => new Date(event.created_at) >= currentSince,
    );

    const buckets: Record<string, { live: number; preview: number }> = {};
    for (const n of eventNames) buckets[n] = { live: 0, preview: 0 };
    type ModeCounts = {
      cart_add: number;
      checkout_start: number;
      payment_success: number;
      payment_failure: number;
    };
    type VFRow = { label?: string; live: ModeCounts; preview: ModeCounts };
    const emptyCounts = (): ModeCounts => ({
      cart_add: 0,
      checkout_start: 0,
      payment_success: 0,
      payment_failure: 0,
    });
    const versionFunnel: Record<string, VFRow> = {};
    const ensureVF = (k: string): VFRow =>
      (versionFunnel[k] ??= { live: emptyCounts(), preview: emptyCounts() });

    // Directional (client-side) events from analytics_events — views + cart_add only.
    // Strictly exclude Little Egypt Shop (store_slug === "littleegyptshop") so ILWIR analytics never mix LES traffic.
    for (const ev of events ?? []) {
      const props: any = ev.props ?? {};
      if (props.store_slug === "littleegyptshop") continue;
      const mode: "live" | "preview" = props.mode === "preview" ? "preview" : "live";
      if (buckets[ev.name]) {
        buckets[ev.name][mode] += 1;
      }
      if (props.version_id) {
        const row = ensureVF(props.version_id as string);
        if (ev.name in row[mode]) {
          (row[mode] as any)[ev.name] += 1;
        }
      }
    }

    // Authoritative server-emitted money events, paginated rather than capped.
    const moneyRead = await readStoreAnalyticsMoneyEvents(
      supabaseAdmin,
      range === "all" ? null : currentSince.toISOString(),
    );
    throwIfStoreReadFailed(moneyRead, "Store money-events read failed");
    const moneyEvents = (moneyRead.data ?? []).filter(
      (event) => new Date(event.created_at) >= currentSince,
    );

    for (const n of ["checkout_start", "payment_success", "payment_failure"]) {
      buckets[n] = { live: 0, preview: 0 };
    }
    for (const key of Object.keys(versionFunnel)) {
      versionFunnel[key].live.checkout_start = 0;
      versionFunnel[key].live.payment_success = 0;
      versionFunnel[key].live.payment_failure = 0;
      versionFunnel[key].preview.checkout_start = 0;
      versionFunnel[key].preview.payment_success = 0;
      versionFunnel[key].preview.payment_failure = 0;
    }
    // Guest vs authed split (money-path only, from store_events — strictly live-only so preview/sandbox never leak into live mode)
    const gva = {
      guest: { checkout_start: 0, payment_success: 0, payment_failure: 0, revenue_cents: 0 },
      authed: { checkout_start: 0, payment_success: 0, payment_failure: 0, revenue_cents: 0 },
    };
    for (const ev of moneyEvents ?? []) {
      const mode: "live" | "preview" = (ev as any).mode === "preview" ? "preview" : "live";
      if (buckets[(ev as any).event as string]) {
        buckets[(ev as any).event as string][mode] += 1;
      }
      const vid = (ev as any).version_id as string | null;
      if (vid) {
        const row = ensureVF(vid);
        (row[mode] as any)[(ev as any).event] += 1;
      }
      // R173: Never mix preview/test money events into live Guest vs Signed-in KPIs
      if (mode !== "live") continue;
      const isGuest = !(ev as any).user_id;
      const bucket = isGuest ? gva.guest : gva.authed;
      const name = (ev as any).event as string;
      if (name === "checkout_start" || name === "payment_success" || name === "payment_failure") {
        (bucket as any)[name] += 1;
      }
      if (name === "payment_success") {
        bucket.revenue_cents += ((ev as any).amount_cents as number) ?? 0;
      }
    }

    // Live, sandbox (non-financial test ledger), and preview orders
    let previewOrdersQuery = supabaseAdmin
      .from("preview_orders")
      .select("status, total_cents, payment_outcome, created_at");
    if (range !== "all") {
      previewOrdersQuery = previewOrdersQuery.gte("created_at", currentSince.toISOString());
    }
    let sandboxOrdersQuery = supabaseAdmin
      .from("orders")
      .select("id, status, total_cents, currency, created_at, payment_mode")
      .eq("store_slug" as never, "ilwir")
      .eq("payment_mode", "sandbox");
    if (range !== "all") {
      sandboxOrdersQuery = sandboxOrdersQuery.gte("created_at", currentSince.toISOString());
    }

    const [allLiveOrdersRes, sandboxOrdersRes, previewOrdersRes, liveVersionsRes] = await Promise.all([
      readStoreAnalyticsPages<StoreAnalyticsOrder>(
        (from, to) => {
          let query = supabaseAdmin
            .from("orders")
            .select("id, status, total_cents, currency, created_at, payment_mode, guest_email, user_id", {
              count: "exact",
            })
            .eq("store_slug" as never, "ilwir")
            .or("payment_mode.is.null,payment_mode.neq.sandbox");
          if (prevSince) {
            query = query.gte("created_at", prevSince.toISOString());
          } else if (range !== "all") {
            query = query.gte("created_at", currentSince.toISOString());
          }
          return query
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to);
        },
        (order) => order.id,
      ),
      sandboxOrdersQuery.limit(5000),
      previewOrdersQuery.limit(5000),
      supabaseAdmin
        .from("store_versions")
        .select("id, label, created_at")
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
    throwIfStoreReadFailed(allLiveOrdersRes, "Store live-orders read failed");
    throwIfStoreReadFailed(sandboxOrdersRes, "Store sandbox-orders read failed");
    throwIfStoreReadFailed(previewOrdersRes, "Store preview-orders read failed");
    throwIfStoreReadFailed(liveVersionsRes, "Store versions read failed");

    const allLiveOrders = (allLiveOrdersRes.data ?? []) as StoreAnalyticsOrder[];
    let currentOrders = allLiveOrders.filter(
      (order) => new Date(order.created_at).getTime() >= currentSince.getTime(),
    );
    let prevOrders =
      prevSince && prevUntil
        ? allLiveOrders.filter(
            (order) =>
              new Date(order.created_at).getTime() >= prevSince.getTime() &&
              new Date(order.created_at).getTime() < prevUntil.getTime(),
          )
        : [];

    const refundOrderIds = Array.from(
      new Set(
        [...currentOrders, ...prevOrders]
          .filter((order) => order.payment_mode !== "free" && order.payment_mode !== "sandbox")
          .map((order) => order.id)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const readRefundPage: StoreAnalyticsBatchPageReader = async (batch, from, to) =>
      await supabaseAdmin
        .from("refund_requests")
        .select("id, order_id, status, amount_cents, provider_ref, idempotency_key", { count: "exact" })
        .in("order_id", batch)
        .order("id", { ascending: true })
        .range(from, to);
    const readPaymentPage: StoreAnalyticsBatchPageReader = async (batch, from, to) =>
      await supabaseAdmin
        .from("payments")
        .select("id, order_id, status, amount_cents, currency, created_at", { count: "exact" })
        .in("order_id", batch)
        .in("status", ["succeeded", "refunded"])
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);
    const [refundLedgerRes, capturedPaymentsRes] = await Promise.all([
      readStoreAnalyticsRefundRows(refundOrderIds, readRefundPage),
      readStoreAnalyticsPaymentRows(refundOrderIds, readPaymentPage),
    ]);
    throwIfStoreReadFailed(refundLedgerRes, "Store refund ledger read failed");
    throwIfStoreReadFailed(capturedPaymentsRes, "Store captured-payments read failed");

    const moneyScopeError = getStoreAnalyticsMoneyScopeError(
      [...currentOrders, ...prevOrders], refundLedgerRes.data ?? [], capturedPaymentsRes.data ?? [],
    );
    if (moneyScopeError) throw new Error(moneyScopeError);
    const knownMode = (order: StoreAnalyticsOrder) => order.payment_mode === "live" || order.payment_mode === "free";
    const excludedUnknownModeOrders = currentOrders.filter(order => !knownMode(order)).length;
    currentOrders = currentOrders.filter(knownMode);
    prevOrders = prevOrders.filter(knownMode);
    const revenue = calculateStoreAnalyticsRevenue(
      currentOrders,
      prevOrders,
      refundLedgerRes.data ?? [],
      capturedPaymentsRes.data ?? [],
    );
    const refundUnknownMessage = getStoreAnalyticsRefundUnknownMessage(revenue);
    if (refundUnknownMessage) throw new Error(refundUnknownMessage);

    const {
      currentRevenueOrders,
      prevRevenueOrders,
      currentGrossOrders,
      currentGmv,
      prevGmv,
      currentPaidGmv,
      prevPaidGmv,
      currentRefundCents,
      prevRefundCents,
      currentNetGmv,
      prevNetGmv,
    } = revenue;

    const currentAov = currentRevenueOrders.length
      ? Math.round(currentPaidGmv / currentRevenueOrders.length)
      : 0;
    const prevAov = prevRevenueOrders.length
      ? Math.round(prevPaidGmv / prevRevenueOrders.length)
      : 0;

    const live = {
      currency: "MYR",
      excluded_unknown_mode_orders: excludedUnknownModeOrders,
      orders: currentOrders.length,
      paid: currentRevenueOrders.length,
      revenue_cents: currentGmv,
      net_revenue_cents: currentNetGmv,
      refund_cents: currentRefundCents,
    };

    const sandboxOrders = (sandboxOrdersRes.data ?? []) as Array<{
      id: string;
      status: string;
      total_cents: number | null;
    }>;
    const sandboxSettledStatuses = new Set(["paid", "packed", "shipped", "delivered"]);
    const sandboxPaidOrders = sandboxOrders.filter((o) =>
      sandboxSettledStatuses.has(String(o.status ?? "").toLowerCase()),
    );
    const sandbox = {
      currency: "MYR",
      non_financial: true as const,
      orders: sandboxOrders.length,
      paid: sandboxPaidOrders.length,
      pending_review: sandboxOrders.filter((o) => o.status === "pending_review").length,
      pending: sandboxOrders.filter((o) => o.status === "pending").length,
      revenue_cents: sandboxPaidOrders.reduce((s, o) => s + (o.total_cents ?? 0), 0),
    };

    const previewOrders = (previewOrdersRes.data ?? []) as any[];
    const preview = {
      orders: previewOrders.length,
      paid: previewOrders.filter((o: any) => o.status === "paid").length,
      failed: previewOrders.filter((o: any) => o.status === "failed").length,
      revenue_cents: previewOrders
        .filter((o: any) => o.status === "paid")
        .reduce((s: number, o: any) => s + (o.total_cents ?? 0), 0),
    };

    const currentPaidOrderIds = currentRevenueOrders.map((o: any) => o.id).filter(Boolean);
    const prevPaidOrderIds = prevRevenueOrders.map((o: any) => o.id).filter(Boolean);
    const allPaidOrderIds = Array.from(new Set([...currentPaidOrderIds, ...prevPaidOrderIds]));

    const readOrderItemPage: StoreAnalyticsBatchPageReader = async (batch, from, to) =>
      await supabaseAdmin
        .from("order_items")
        .select("id, order_id, product_title, quantity, unit_price_cents", { count: "exact" })
        .in("order_id", batch)
        .order("order_id", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to);
    const [paidItems, lowStock] = await Promise.all([
      readStoreAnalyticsOrderItemRows(allPaidOrderIds, readOrderItemPage),
      supabaseAdmin
        .from("product_variants")
        // Admin live-stock alerts must never include archived/draft goods or
        // virtual stock placeholders. Filter the joined physical catalog
        // BEFORE limiting, otherwise the first 20 can hide valid alerts.
        .select("sku, stock, products!inner(title, preorder, product_kind, status, is_active, store_slug)", { count: "exact" })
        .eq("products.store_slug" as never, "ilwir")
        .eq("products.product_kind", "physical")
        .eq("products.status", "published")
        .eq("products.is_active", true)
        .lte("stock", 3)
        .order("stock", { ascending: true })
        .order("sku", { ascending: true })
        .limit(20),
    ]);
    throwIfStoreReadFailed(paidItems, "Store paid-items read failed");
    throwIfStoreReadFailed(lowStock, "Store low-stock read failed");

    const currentOrderIdsSet = new Set(currentPaidOrderIds);
    const prevOrderIdsSet = new Set(prevPaidOrderIds);

    const currentItems = (paidItems.data ?? []).filter((it: any) =>
      currentOrderIdsSet.has(it.order_id),
    );
    const prevItems = (paidItems.data ?? []).filter((it: any) =>
      prevOrderIdsSet.has(it.order_id),
    );

    const currentUnitsSold = currentItems.reduce((n: number, it: any) => n + (it.quantity ?? 0), 0);
    const prevUnitsSold = prevItems.reduce((n: number, it: any) => n + (it.quantity ?? 0), 0);

    const currentUpt = currentRevenueOrders.length
      ? Math.round((currentUnitsSold / currentRevenueOrders.length) * 10) / 10
      : 0;
    const prevUpt = prevRevenueOrders.length
      ? Math.round((prevUnitsSold / prevRevenueOrders.length) * 10) / 10
      : 0;

    const productTotals = new Map<string, { units: number; revenue_cents: number }>();
    for (const it of currentItems) {
      const key = String((it as any).product_title ?? "Item");
      const row = productTotals.get(key) ?? { units: 0, revenue_cents: 0 };
      row.units += (it as any).quantity ?? 0;
      row.revenue_cents += ((it as any).quantity ?? 0) * ((it as any).unit_price_cents ?? 0);
      productTotals.set(key, row);
    }
    const topProducts = [...productTotals.entries()]
      .map(([title, v]) => ({ title, ...v }))
      .sort((a, b) => b.revenue_cents - a.revenue_cents)
      .slice(0, 10);

    // Sparkline buckets (14 to 30 intervals)
    const sparklineBucketsCount = range === "24h" ? 24 : range === "7d" ? 14 : 30;
    const startTime =
      range === "all"
        ? currentOrders.length
          ? Math.min(...currentOrders.map((o: any) => new Date(o.created_at).getTime()))
          : now.getTime() - 30 * 86400_000
        : currentSince.getTime();
    const duration = Math.max(1, now.getTime() - startTime);
    const bucketSize = duration / sparklineBucketsCount;

    const sparkline: number[] = new Array(sparklineBucketsCount).fill(0);
    for (const row of currentGrossOrders) {
      const orderTime = new Date(row.order.created_at).getTime();
      const idx = Math.min(
        sparklineBucketsCount - 1,
        Math.max(0, Math.floor((orderTime - startTime) / bucketSize)),
      );
      sparkline[idx] += row.amountCents;
    }

    // Guest -> Registered conversion (5-min TTL cache avoids GoTrue listUsers load during 60s polling)
    const guestOrders = currentOrders.filter((o: any) => !o.user_id && o.guest_email);
    const uniqueGuestEmails = new Set(
      guestOrders
        .map((o: any) => (o.guest_email as string)?.trim().toLowerCase())
        .filter(Boolean),
    );
    let registeredGuestCount: number | null = 0;
    let guestRegistrationState: "available" | "unavailable" = "available";
    if (uniqueGuestEmails.size > 0) {
      try {
        const registeredEmails = await getCachedRegisteredEmails();
        let count = 0;
        for (const em of uniqueGuestEmails) {
          if (registeredEmails.has(em)) {
            count++;
          }
        }
        registeredGuestCount = count;
      } catch {
        guestRegistrationState = "unavailable";
        registeredGuestCount = null;
      }
    }
    const guestConversionPct =
      registeredGuestCount !== null && uniqueGuestEmails.size > 0
        ? Math.round((registeredGuestCount / uniqueGuestEmails.size) * 1000) / 10
        : registeredGuestCount === null
          ? null
          : 0;

    function calcDeltaPct(curr: number, prev: number | null): number | null {
      if (prev === null) return null;
      if (prev === 0) return curr > 0 ? 100 : 0;
      return Math.round(((curr - prev) / prev) * 1000) / 10;
    }

    const deltas = {
      gmv_pct: calcDeltaPct(currentGmv, prevSince ? prevGmv : null),
      net_gmv_pct: calcDeltaPct(currentNetGmv, prevSince ? prevNetGmv : null),
      orders_pct: calcDeltaPct(currentRevenueOrders.length, prevSince ? prevRevenueOrders.length : null),
      aov_pct: calcDeltaPct(currentAov, prevSince ? prevAov : null),
      upt_pct: calcDeltaPct(currentUpt, prevSince ? prevUpt : null),
    };

    // R166: Payment rail split (HitPay vs DuitNow vs WhatsApp) & UTM/Campaign Attribution ROI
    const railSplit: Record<string, { orders: number; revenue_cents: number }> = {
      hitpay: { orders: 0, revenue_cents: 0 },
      duitnow: { orders: 0, revenue_cents: 0 },
      whatsapp: { orders: 0, revenue_cents: 0 },
      other: { orders: 0, revenue_cents: 0 },
    };
    const utmMap = new Map<string, { source: string; campaign: string; orders: number; revenue_cents: number }>();
    if (currentPaidOrderIds.length > 0) {
      const [{ data: paidPayments }, { data: attrRows }] = await Promise.all([
        (supabaseAdmin as any)
          .from("payments")
          .select("order_id, provider, status, amount_cents")
          .in("order_id", currentPaidOrderIds)
          .eq("status", "succeeded"),
        (supabaseAdmin as any)
          .from("orders")
          .select("id, total_cents, attribution")
          .in("id", currentPaidOrderIds),
      ]);
      const seenRailOrder = new Set<string>();
      for (const p of (paidPayments ?? []) as any[]) {
        if (!p?.order_id || seenRailOrder.has(p.order_id)) continue;
        seenRailOrder.add(p.order_id);
        const prov = String(p.provider ?? "").toLowerCase();
        const key = prov.includes("hitpay")
          ? "hitpay"
          : prov.includes("duitnow")
            ? "duitnow"
            : prov.includes("whatsapp")
              ? "whatsapp"
              : "other";
        railSplit[key].orders += 1;
        railSplit[key].revenue_cents += Number(p.amount_cents ?? 0);
      }
      for (const row of (attrRows ?? []) as any[]) {
        const attr = (row?.attribution ?? {}) as Record<string, unknown>;
        const src = String(attr.utm_source ?? (attr.fbclid ? "meta" : attr.ttclid ? "tiktok" : attr.gclid ? "google" : "direct")).trim() || "direct";
        const camp = String(attr.utm_campaign ?? "—").trim() || "—";
        const k = `${src}::${camp}`;
        const cur = utmMap.get(k) ?? { source: src, campaign: camp, orders: 0, revenue_cents: 0 };
        cur.orders += 1;
        cur.revenue_cents += Number(row?.total_cents ?? 0);
        utmMap.set(k, cur);
      }
    }
    const utmAttribution = [...utmMap.values()]
      .sort((a, b) => b.revenue_cents - a.revenue_cents)
      .slice(0, 15);
    const manualRailClicks = {
      whatsapp_clicks: (buckets.store_whatsapp_click?.live ?? 0) + (buckets.store_whatsapp_click?.preview ?? 0),
      duitnow_qr_views: (buckets.store_duitnow_qr_view?.live ?? 0) + (buckets.store_duitnow_qr_view?.preview ?? 0),
      duitnow_qr_downloads: (buckets.store_duitnow_qr_download?.live ?? 0) + (buckets.store_duitnow_qr_download?.preview ?? 0),
      duitnow_proof_submits: (buckets.store_duitnow_proof_submit?.live ?? 0) + (buckets.store_duitnow_proof_submit?.preview ?? 0),
    };

    const metrics = {
      gmv_cents: currentGmv,
      net_gmv_cents: currentNetGmv,
      refund_cents: currentRefundCents,
      aov_cents: currentAov,
      units_per_transaction: currentUpt,
      paid_revenue_orders: currentRevenueOrders.length,
      units_sold: currentUnitsSold,
      top_products: topProducts,
      low_stock: (lowStock.data ?? []) as any[],
      low_stock_total: typeof lowStock.count === "number" ? lowStock.count : null,
      deltas,
      sparkline,
      rail_split: railSplit,
      manual_rail_clicks: manualRailClicks,
      utm_attribution: utmAttribution,
      guest_registered: {
        state: guestRegistrationState,
        total_guest_emails: uniqueGuestEmails.size,
        registered_count: registeredGuestCount,
        conversion_pct: guestConversionPct,
      },
    };

    // Annotate version funnel with labels
    for (const v of liveVersionsRes.data ?? []) {
      if (versionFunnel[v.id]) versionFunnel[v.id].label = v.label;
    }

    const conv = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 1000) / 10 : 0);

    return {
      range,
      days: effectiveDays,
      events: buckets,
      funnel: {
        live: {
          views: buckets.store_view.live,
          cart_add: buckets.cart_add.live,
          checkout_start: buckets.checkout_start.live,
          payment_success: buckets.payment_success.live,
          payment_failure: buckets.payment_failure.live,
          conversion_pct: conv(buckets.payment_success.live, buckets.store_view.live),
          checkout_completion_pct: conv(buckets.payment_success.live, buckets.checkout_start.live),
        },
        preview: {
          views: buckets.store_view.preview,
          cart_add: buckets.cart_add.preview,
          checkout_start: buckets.checkout_start.preview,
          payment_success: buckets.payment_success.preview,
          payment_failure: buckets.payment_failure.preview,
          conversion_pct: conv(buckets.payment_success.preview, buckets.store_view.preview),
          checkout_completion_pct: conv(
            buckets.payment_success.preview,
            buckets.checkout_start.preview,
          ),
        },
      },
      orders: { live, sandbox, preview },
      version_funnel: Object.entries(versionFunnel)
        .map(([id, v]) => {
          const combined = {
            cart_add: v.live.cart_add + v.preview.cart_add,
            checkout_start: v.live.checkout_start + v.preview.checkout_start,
            payment_success: v.live.payment_success + v.preview.payment_success,
            payment_failure: v.live.payment_failure + v.preview.payment_failure,
          };
          return {
            id,
            label: v.label,
            live: { ...v.live, conversion_pct: conv(v.live.payment_success, v.live.cart_add) },
            preview: {
              ...v.preview,
              conversion_pct: conv(v.preview.payment_success, v.preview.cart_add),
            },
            ...combined,
            conversion_pct: conv(combined.payment_success, combined.cart_add),
          };
        })
        .sort((a, b) => b.payment_success - a.payment_success),
      versions: liveVersionsRes.data ?? [],
      guest_vs_authed: {
        ...gva,
        guest_conversion_pct: conv(gva.guest.payment_success, gva.guest.checkout_start),
        authed_conversion_pct: conv(gva.authed.payment_success, gva.authed.checkout_start),
      },
      metrics,
    };
  });

// ============ STORE HEALTH ============

export type StoreHealthState = "pass" | "fail" | "unknown";

export type StoreHealthCheck = {
  /** Stable key for the UI. */
  key: string;
  name: string;
  state: StoreHealthState;
  /** What "good" looks like, in operator words. */
  expected: string;
  /** What was actually observed. Status codes and counts only — never secrets. */
  actual: string;
  /** Where the operator goes to act on this. */
  link: string;
};

/**
 * The whole shop's pulse in one read: catalogue visibility, payment rail
 * config, webhook deliveries, the payment ledger, inventory holds, feeds,
 * messaging config, and the automation ledger.
 *
 * Every check is independent and none throws: a failed dependency reports a
 * failed check, never a failed page. A surface that cannot read its source
 * says so — a health page that renders "all clear" because a query died is
 * the exact outage this console exists to prevent.
 *
 * HitPay is presence-and-mode ONLY (SANDBOX ONLY standing rule). No key, no
 * salt, no credential value is ever read into a return value here.
 */
export const getStoreHealth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const checkedAt = new Date().toISOString();
    const checks: StoreHealthCheck[] = [];
    const push = (c: StoreHealthCheck) => checks.push(c);

    // 1. Public catalogue — the stranger-view probe (commit e8eb37e08).
    try {
      const { probePublicCatalogue } = await import("@/lib/store-health.server");
      const health = await probePublicCatalogue();
      push({
        key: "catalogue",
        name: "Guests can see the shop",
        state: health.ok ? "pass" : "fail",
        expected: "Logged-out visitors see products, variants and prices",
        actual: health.summary,
        link: "/store",
      });
    } catch (e: any) {
      push({
        key: "catalogue",
        name: "Guests can see the shop",
        state: "fail",
        expected: "Logged-out visitors see products, variants and prices",
        actual: `The check itself failed: ${e?.message ?? "unknown error"}. That is not a healthy shop.`,
        link: "/store",
      });
    }

    // 2. HitPay mode + credential presence. Values never leave the server.
    try {
      const { resolveHitpayCurrentMode, resolveHitpayRuntime } = await import("@/lib/hitpay-runtime.server");
      const { mode } = await resolveHitpayCurrentMode();
      // C2-05: presence comes from the ONE resolver (the owner's Vault pair first, then the env pair).
      // A live key counts only when BOTH the live key and the live salt resolve for live. The shared
      // HITPAY_API_KEY / HITPAY_SALT never make live look ready (the resolver never uses them for live).
      const readiness = async (target: "sandbox" | "live") => {
        try {
          const runtime = await resolveHitpayRuntime({ mode: target });
          return { ready: true, source: runtime.credentialSource };
        } catch {
          return { ready: false, source: null };
        }
      };
      const liveRes = await readiness("live");
      const sandboxRes = mode === "sandbox" ? await readiness("sandbox") : { ready: false, source: null };
      const boot = {
        ready: sandboxRes.ready,
        hasApiKey: sandboxRes.ready,
        hasSalt: sandboxRes.ready,
        sharedVarsPresent: false,
      };
      const liveEnv = { apiKey: liveRes.ready, salt: liveRes.ready };
      const liveReady = liveEnv.apiKey && liveEnv.salt;
      if (mode !== "sandbox") {
        push({
          key: "hitpay",
          name: "Payments are in live mode",
          state: mode === "live" && liveReady ? "pass" : "fail",
          expected: "Live mode with HITPAY_LIVE_API_KEY and HITPAY_LIVE_SALT present",
          actual: mode === "live" && liveReady
            ? "Live mode with live credentials present (presence only — values never shown)."
            : `Mode reads "${mode}" but ${[!liveEnv.apiKey && "HITPAY_LIVE_API_KEY", !liveEnv.salt && "HITPAY_LIVE_SALT"].filter(Boolean).join(" and ") || "the live credentials"} ${!liveEnv.apiKey && !liveEnv.salt ? "are" : "is"} missing${boot.sharedVarsPresent ? "; the shared HITPAY_API_KEY/HITPAY_SALT are never used for live" : ""}. Do not take payments until this is resolved.`,
          link: "/admin/payments-health",
        });
      } else {
        push({
          key: "hitpay",
          name: "Payments are in sandbox",
          state: boot.ready ? "pass" : "unknown",
          expected: "Sandbox mode with API key and webhook salt present",
          actual: boot.ready
            ? "Sandbox mode, key and salt present (presence only — values never shown)."
            : `Sandbox mode, but ${[!boot.hasApiKey && "API key", !boot.hasSalt && "webhook salt"].filter(Boolean).join(" and ")} missing — sandbox checkout cannot run yet.`,
          link: "/admin/payments-health",
        });
      }
    } catch (e: any) {
      push({
        key: "hitpay",
        name: "Payments are in sandbox",
        state: "unknown",
        expected: "Sandbox mode with API key and webhook salt present",
        actual: `Could not read payment config: ${e?.message ?? "unknown error"}.`,
        link: "/admin/payments-health",
      });
    }

    // 3 + 8. Webhook deliveries and the automation ledger (same source).
    try {
      const since = new Date(Date.now() - 24 * 3_600_000).toISOString();
      const { data, error } = await supabaseAdmin
        .from("webhook_events")
        .select(
          "id, provider, event_type, order_id, signature_valid, http_status, error, created_at",
        )
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as any[];
      const { webhookRowToJob, summariseAutomationJobs } = await import("@/lib/automation-jobs");
      const jobs = rows.map((r) => webhookRowToJob(r, new Date()));
      const summary = summariseAutomationJobs(jobs);
      const invalid = rows.filter((r) => r.signature_valid === false).length;
      const verified = rows.filter((r) => r.signature_valid === true).length;
      push({
        key: "webhook",
        name: "Webhook signature verification",
        state:
          invalid > 0 ? "fail" : rows.length === 0 || verified !== rows.length ? "unknown" : "pass",
        expected: "Every observed delivery has a recorded valid signature",
        actual:
          rows.length === 0
            ? "No webhook deliveries in the last 24h — no traffic to judge."
            : invalid > 0
              ? `${invalid} of ${rows.length} deliveries failed signature in 24h — those orders were NOT moved. Check the webhook salt.`
              : `${verified} of ${rows.length} deliveries have a recorded valid signature.`,
        link: "/admin/store/automation",
      });
      push({
        key: "automation",
        name: "Webhook delivery outcomes",
        state:
          summary.failed > 0
            ? "fail"
            : rows.length === 0 || summary.unknown > 0
              ? "unknown"
              : "pass",
        expected: "Observed deliveries have recorded outcomes",
        actual:
          rows.length === 0
            ? "No automation jobs in the last 24h."
            : `${summary.succeeded} acknowledged · ${summary.failed} failed · ${summary.unknown} unknown, of ${summary.total}. Order and downstream notification outcomes must be checked separately.`,
        link: "/admin/store/automation",
      });
    } catch (e: any) {
      const actual = `Could not read webhook deliveries: ${e?.message ?? "unknown error"}.`;
      push({
        key: "webhook",
        name: "Payment webhooks arrive and verify",
        state: "unknown",
        expected: "Deliveries verify and move their orders exactly once",
        actual,
        link: "/admin/store/automation",
      });
      push({
        key: "automation",
        name: "Side effects never block the money",
        state: "unknown",
        expected: "Every post-commit job succeeded or is visibly queued",
        actual,
        link: "/admin/store/automation",
      });
    }

    // 4. Payment ledger — counts by status, never amounts alone.
    try {
      const { data, error } = await supabaseAdmin.from("payments").select("status").limit(2000);
      if (error) throw new Error(error.message);
      const counts: Record<string, number> = {};
      for (const row of (data ?? []) as any[]) {
        const s = String(row.status ?? "unknown");
        counts[s] = (counts[s] ?? 0) + 1;
      }
      const parts = Object.entries(counts)
        .sort((a, b) => b[1] - a[1])
        .map(([s, n]) => `${n} ${s}`);
      push({
        key: "ledger",
        name: "Payment ledger is readable",
        state: "pass",
        expected: "Every money movement carries a status",
        actual:
          parts.length > 0
            ? `${(data ?? []).length} payment rows: ${parts.join(" · ")}.`
            : "Ledger readable, no payment rows yet.",
        link: "/admin/payments-health",
      });
    } catch (e: any) {
      push({
        key: "ledger",
        name: "Payment ledger is readable",
        state: "fail",
        expected: "Every money movement carries a status",
        actual: `Ledger unreadable: ${e?.message ?? "unknown error"} — money without a readable ledger is money you cannot reconcile.`,
        link: "/admin/payments-health",
      });
    }

    // Pure commerce-kernel canaries; no claim about live rules or provider settlement.
    try {
      const { commercePricingCanary } = await import("@/lib/store-health-checks");
      const quote = commercePricingCanary();
      const sane = quote.ok;
      push({
        key: "pricing",
        name: "Pricing engine quotes sanely",
        state: sane ? "pass" : "fail",
        expected: "The shared quote helper reconciles a reference basket to the cent",
        actual: sane
          ? "Kernel canary: Pro jersey basket RM 212.63; mixed physical/digital basket RM 287.68. Live campaign configuration is checked separately."
          : `Kernel canary failed: physical ${quote.physicalCents}c, mixed ${quote.mixedCents}c.`,
        link: "/admin/store/feed-diff",
      });
    } catch (e: any) {
      push({
        key: "pricing",
        name: "Pricing engine quotes sanely",
        state: "fail",
        expected: "The shared quote helper reconciles a reference basket to the cent",
        actual: `Quote helper failed to run: ${e?.message ?? "unknown error"} — totals cannot be proven.`,
        link: "/admin/store/feed-diff",
      });
    }

    // 5. Inventory + reservation holds.
    try {
      const [variants, holds] = await Promise.all([
        supabaseAdmin.from("product_variants").select("stock, reserved").limit(5000),
        supabaseAdmin
          .from("orders")
          .select("id")
          .eq("reservation_released", false)
          .gt("reservation_expires_at", new Date().toISOString())
          .limit(500),
      ]);
      if (variants.error) throw new Error(variants.error.message);
      if (holds.error) throw new Error(holds.error.message);
      const rows = (variants.data ?? []) as any[];
      const physical = rows.reduce((s, v) => s + (Number(v.stock) || 0), 0);
      const reserved = rows.reduce((s, v) => s + (Number(v.reserved) || 0), 0);
      const activeHolds = (holds.data ?? []).length;
      const { hasInvalidInventory } = await import("@/lib/store-health-checks");
      push({
        key: "inventory",
        name: "Inventory and reservation holds",
        state: hasInvalidInventory(rows) ? "fail" : "pass",
        expected: "Stock, held and net figures reconcile; holds expire and release",
        actual: `${physical.toLocaleString()} physical · ${reserved.toLocaleString()} held · ${(physical - reserved).toLocaleString()} net · ${activeHolds} active holds.`,
        link: "/admin/store/products",
      });
    } catch (e: any) {
      push({
        key: "inventory",
        name: "Inventory and reservation holds",
        state: "fail",
        expected: "Stock, held and net figures reconcile; holds expire and release",
        actual: `Inventory unreadable: ${e?.message ?? "unknown error"}.`,
        link: "/admin/store/products",
      });
    }

    // 6. Channel feeds — the product sitemap shoppers and crawlers read.
    try {
      const site = (process.env.PUBLIC_SITE_URL ?? "https://ilwirsports.app").replace(/\/+$/, "");
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      try {
        const res = await fetch(`${site}/sitemap-products.xml`, { signal: ctrl.signal });
        const body = res.ok ? await res.text() : "";
        const urls = (body.match(/<url>/g) ?? []).length;
        push({
          key: "feeds",
          name: "Product feed is served",
          state: res.ok && urls > 0 ? "pass" : "fail",
          expected: "sitemap-products.xml returns URLs crawlers can follow",
          actual: res.ok
            ? `${urls} product URLs in the sitemap.`
            : `Sitemap returned HTTP ${res.status} — products are invisible to shopping crawlers.`,
          link: "/admin/store/feed-diff",
        });
      } finally {
        clearTimeout(timer);
      }
    } catch (e: any) {
      push({
        key: "feeds",
        name: "Product feed is served",
        state: "unknown",
        expected: "sitemap-products.xml returns URLs crawlers can follow",
        actual: `Feed check could not run: ${e?.name === "AbortError" ? "timed out" : (e?.message ?? "unknown error")}.`,
        link: "/admin/store/feed-diff",
      });
    }

    // 7. Messaging config — presence only, never values, never a test send.
    // A mass send is never a health check.
    try {
      const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());
      const hasVapid =
        Boolean(process.env.VAPID_PUBLIC_KEY?.trim()) ||
        Boolean(process.env.PUBLIC_VAPID_KEY?.trim());
      const missing = [
        !hasResend && "receipt email (RESEND_API_KEY)",
        !hasVapid && "push (VAPID key)",
      ].filter(Boolean);
      push({
        key: "messaging",
        name: "Messaging credential hints",
        state: "unknown",
        expected: "Verify the configured email/FCM providers and a controlled delivery",
        actual:
          missing.length === 0
            ? "Legacy email/VAPID variables are present; this does not verify the active provider or delivery."
            : `Legacy variables absent: ${missing.join(" · ")}. The active provider may use different configuration; delivery is not verified here.`,
        link: "/admin/email-health",
      });
    } catch (e: any) {
      push({
        key: "messaging",
        name: "Email and push are configured",
        state: "unknown",
        expected: "Receipts and order updates can reach the customer",
        actual: `Could not read messaging config: ${e?.message ?? "unknown error"}.`,
        link: "/admin/email-health",
      });
    }

    // 10. Money taken that no order absorbed.
    //
    // Read the webhook ledger. payment_audit_logs belongs to participant_payments
    // and cannot accept commerce provider references or a null system actor.
    try {
      const since = new Date(Date.now() - 7 * 24 * 3_600_000).toISOString();
      const { data, error } = await supabaseAdmin
        .from("webhook_events")
        .select("id, error, order_id, created_at")
        .eq("provider", "hitpay")
        .or(
          "error.like.amount_mismatch:%,error.like.amount_unverified:%,error.like.paid_after_order_closed:%,error.like.fulfilment_failed:%,error.like.payment_ledger_unavailable:%,error.like.payment_ledger_update_failed:%,error.like.mode_mismatch:%",
        )
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as any[];
      push({
        key: "reconciliation",
        name: "No payment is waiting on a human",
        state: rows.length === 0 ? "pass" : "fail",
        expected: "No payment reconciliation failures recorded in the last 7 days",
        actual:
          rows.length === 0
            ? "No reconciliation failures recorded in the last 7 days; this does not prove provider settlement."
            : `${rows.length} reconciliation event${rows.length === 1 ? "" : "s"} recorded. Review current order state before acting. Most recent: ${String(rows[0].error).slice(0, 160)}`,
        link: "/admin/webhook-logs",
      });
    } catch (e: any) {
      push({
        key: "reconciliation",
        name: "No payment is waiting on a human",
        state: "unknown",
        expected: "No payment in the last 7 days was taken without its order being fulfilled",
        actual: `Could not read the webhook ledger: ${e?.message ?? "unknown error"}. Money may be stranded and this check cannot say.`,
        link: "/admin/webhook-logs",
      });
    }

    const failed = checks.filter((c) => c.state === "fail").length;
    const unknown = checks.filter((c) => c.state === "unknown").length;
    return {
      checkedAt,
      checks,
      summary:
        failed > 0
          ? `${failed} check${failed === 1 ? "" : "s"} need${failed === 1 ? "s" : ""} a human. Start at the top — the catalogue question outranks everything below it.`
          : unknown > 0
            ? `No failures. ${unknown} check${unknown === 1 ? "" : "s"} could not be judged (no traffic or not configured) — listed as unknown, never as healthy.`
            : "All observed checks pass. Provider settlement and downstream delivery still require their own evidence.",
    };
  });

// ============ AUTOMATION JOBS ============

export const getAutomationJobs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { data, error } = await supabaseAdmin
      .from("webhook_events")
      .select("id, provider, event_type, order_id, signature_valid, http_status, error, created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    // No silent empty: an unreadable ledger is a failed read, not a quiet shop.
    if (error) throw new Error(`AUTOMATION_JOBS_UNAVAILABLE:${error.message}`);
    const { webhookRowToJob, summariseAutomationJobs } = await import("@/lib/automation-jobs");
    const jobs = ((data ?? []) as any[]).map((r) => webhookRowToJob(r, new Date()));
    return { jobs, summary: summariseAutomationJobs(jobs) };
  });

// ============ ORDER TRANSITIONS & PRODUCTION LOCK (T041, T045) ============

let cachedRegisteredEmails: { emails: Set<string>; expiresAt: number } | null = null;
async function getCachedRegisteredEmails(): Promise<Set<string>> {
  const nowMs = Date.now();
  if (cachedRegisteredEmails && cachedRegisteredEmails.expiresAt > nowMs) {
    return cachedRegisteredEmails.emails;
  }
  const emails = await readStoreAnalyticsRegisteredEmails((page, perPage) =>
    supabaseAdmin.auth.admin.listUsers({ page, perPage }),
  );
  cachedRegisteredEmails = { emails, expiresAt: nowMs + 5 * 60_000 };
  return emails;
}

function isMissingColumnError(err: any, colName: string): boolean {
  const code = String(err?.code ?? "");
  const msg = `${err?.message ?? ""} ${err?.details ?? ""} ${err?.hint ?? ""}`;
  return code === "42703" || code === "PGRST204" || msg.includes(colName);
}

export const setOrderProductionLock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    z
      .object({
        order_id: z.string().uuid(),
        locked: z.boolean(),
        note: z.string().max(500).optional().nullable(),
      })
      .strict()
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertPerm(supabase, userId, "edit");

    // Unlocking an old incorrect lock is allowed; creating a physical
    // production lock for an entitlement-only payment is not.
    if (data.locked) {
      const refusal = await entitlementOnlyFulfilmentRefusal(supabaseAdmin, data.order_id);
      if (refusal) throw new Error(refusal.message);
    }

    try {
      const { data: rpcResult, error } = await (supabaseAdmin.rpc as any)(
        "admin_set_order_production_lock",
        {
          p_actor: userId,
          p_order_id: data.order_id,
          p_locked: data.locked,
          p_note: data.note ?? null,
        },
      );

      if (error) {
        const code = (error as any)?.code;
        const msg = (error as any)?.message || "";
        if (
          code === "PGRST202" ||
          code === "42883" ||
          msg.includes("admin_set_order_production_lock") ||
          msg.includes("does not exist")
        ) {
          return {
            ok: false,
            error: "[feature_pending_migration] Production lock RPC not applied to live DB yet (pending M2 migration).",
            pending_migration: true,
          };
        }
        if (code === "P0001" || msg.includes("order_lock_conflict")) {
          throw new Error(
            "[order_lock_conflict] Order must be in paid status and currently in the opposite lock state.",
          );
        }
        throw new Error(`[order_lock_failed] ${msg}`);
      }

      return {
        ok: true,
        order: rpcResult,
        locked: data.locked,
      };
    } catch (e: any) {
      const msg = e?.message ?? "";
      if (
        msg.includes("[feature_pending_migration]") ||
        msg.includes("[order_lock_conflict]")
      ) {
        throw e;
      }
      if (msg.includes("function") && msg.includes("does not exist")) {
        return {
          ok: false,
          error: "[feature_pending_migration] Production lock RPC not applied to live DB yet (pending M2 migration).",
          pending_migration: true,
        };
      }
      throw e;
    }
  });

export const transitionOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    z
      .object({
        order_id: z.string().uuid(),
        to: z.string().min(1).optional(),
        to_status: z.string().min(1).optional(),
        from_status: z.string().min(1).optional(),
        carrier: z.string().max(120).optional().nullable(),
        tracking_number: z.string().max(120).optional().nullable(),
        tracking_url: z.string().max(500).optional().nullable(),
        notes: z.string().max(1000).optional().nullable(),
      })
      .strict()
      .refine((v) => Boolean(v.to || v.to_status), {
        message: "[invalid_input] Target status `to` is required — pass packed, shipped, or delivered",
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertPerm(supabase, userId, "edit");

    const rawTo = (data.to ?? data.to_status ?? "").trim();
    if (!rawTo) {
      throw new Error("[invalid_input] Target status `to` is required — pass packed, shipped, or delivered");
    }
    // Only the refund workflow can verify the provider refund and apply its
    // settlement, commission reversal and restock side effects.
    if (rawTo === "refunded") {
      throw new Error("[refund_workflow_required] Refunds must go through the refund workflow — use store_refund_order or the admin Refund action.");
    }

    if (isPhysicalFulfilmentAction({
      status: rawTo,
      carrier: data.carrier,
      tracking_number: data.tracking_number,
      tracking_url: data.tracking_url,
    })) {
      const refusal = await entitlementOnlyFulfilmentRefusal(supabaseAdmin, data.order_id);
      if (refusal) throw new Error(refusal.message);
    }

    let from = data.from_status?.trim() || "";
    if (!from) {
      const { data: existing, error: readErr } = await supabaseAdmin
        .from("orders")
        .select("status")
        .eq("id", data.order_id)
        .maybeSingle();
      if (readErr) throw new Error(`[order_read_failed] ${readErr.message} — retry shortly`);
      if (!existing) throw new Error(`[order_not_found] Order ${data.order_id} does not exist — refresh orders list`);
      from = String(existing.status ?? "").trim();
    }

    // Allowed transitions per FR-031
    const to = rawTo;

    if (from !== to) {
      if (to === "paid" && from === "pending") {
        throw new Error(
          "[transition_not_allowed] Pending to paid transition requires verified payment settlement — use HitPay webhook or manual receipt approval",
        );
      }

      const allowedTransitions: Record<string, string[]> = {
        pending: ["cancelled", "failed", "abandoned", "pending_review"],
        pending_review: ["cancelled", "failed"],
        paid: ["packed", "cancelled", "refund_requested"],
        packed: ["shipped", "cancelled", "refund_requested"],
        shipped: ["delivered", "refund_requested"],
        delivered: ["refund_requested"],
        refund_requested: ["refunded", "paid", "packed", "shipped", "delivered", "cancelled"],
        cancelled: ["refunded"],
        failed: ["cancelled", "pending"],
        abandoned: ["cancelled", "pending"],
        refunded: [],
      };

      const allowed = allowedTransitions[from] ?? [];
      if (!allowed.includes(to)) {
        throw new Error(
          `[illegal_transition] Cannot transition order state (${from} -> ${to}) — allowed targets: ${allowed.join(", ") || "none"}`,
        );
      }
    }

    const isRefundDecline =
      from === "refund_requested" &&
      ["paid", "packed", "shipped", "delivered"].includes(to);
    const cleanCarrier = data.carrier?.trim() || null;
    const cleanTracking = data.tracking_number?.trim() || null;
    let finalTrackingUrl = data.tracking_url?.trim() || null;

    if (to === "shipped" && !isRefundDecline) {
      if (!cleanCarrier || !cleanTracking) {
        throw new Error(
          "[carrier_and_tracking_required] Carrier and tracking number are required to ship — enter courier and tracking number",
        );
      }
      // Official J&T Malaysia tracking URL: https://www.jtexpress.my/tracking/<tracking_number>
      if (
        !finalTrackingUrl ||
        cleanCarrier.toLowerCase().includes("j&t") ||
        cleanCarrier.toLowerCase().includes("jnt")
      ) {
        finalTrackingUrl = `https://www.jtexpress.my/tracking/${encodeURIComponent(cleanTracking)}`;
      }
    }

    const updatePayload: Record<string, any> = {
      status: to,
      updated_at: new Date().toISOString(),
    };
    if (cleanTracking) updatePayload.tracking_number = cleanTracking;
    if (!isRefundDecline) {
      if (to === "packed") updatePayload.packed_at = new Date().toISOString();
      if (to === "shipped") updatePayload.shipped_at = new Date().toISOString();
      if (to === "delivered") updatePayload.delivered_at = new Date().toISOString();
    }

    // SQL CAS: WHERE id = data.order_id AND status = from
    const { data: updatedOrder, error } = await supabaseAdmin
      .from("orders")
      .update(updatePayload as any)
      .eq("id", data.order_id)
      .eq("status", from as any)
      .select()
      .maybeSingle();

    if (error) {
      throw new Error(`[order_update_failed] ${error.message} — refresh order and retry`);
    }

    if (!updatedOrder) {
      const { data: current } = await supabaseAdmin
        .from("orders")
        .select("status")
        .eq("id", data.order_id)
        .maybeSingle();

      if (!current) {
        throw new Error(`[order_not_found] Order ${data.order_id} does not exist — refresh orders list`);
      }
      throw new Error(
        `[order_transition_conflict] Order status is "${current.status}", expected "${from}" — refresh the order and retry`,
      );
    }

    // Stamp carrier + safe tracking URL separately so pre-migration 42703 degrades cleanly
    if (cleanCarrier || finalTrackingUrl) {
      try {
        const { stampOrderShipment } = await import("@/lib/shipping-carriers");
        await stampOrderShipment(supabaseAdmin as any, data.order_id, {
          ...(cleanCarrier ? { carrier: cleanCarrier } : {}),
          ...(finalTrackingUrl ? { tracking_url: finalTrackingUrl } : {}),
        });
      } catch (shipErr) {
        console.warn("[transitionOrder.stampOrderShipment] warning", shipErr);
      }
    }

    // T045: Idempotent buyer notifications (order:<id>:<status>) on paid, shipped, delivered
    const idempotencyKey = `order:${data.order_id}:${to}`;

    // 1. Audit trail in store_audit_log and admin_audit_log
    await auditSafe({
      actorUserId: userId,
      action: "order_status_change",
      targetTable: "orders",
      targetId: data.order_id,
      before: { status: from },
      after: {
        status: to,
        carrier: cleanCarrier,
        tracking_number: cleanTracking,
        tracking_url: finalTrackingUrl,
      },
      metadata: { idempotencyKey },
    });

    try {
      await supabaseAdmin.from("store_audit_log").insert({
        actor: userId,
        action: "order_status_change",
        entity: "order",
        entity_id: data.order_id,
        before: { status: from },
        after: {
          status: to,
          carrier: cleanCarrier,
          tracking_number: cleanTracking,
          tracking_url: finalTrackingUrl,
          at: new Date().toISOString(),
        },
      });
    } catch (e) {
      console.warn("[store-admin.transitionOrder] store_audit_log insert warning", e);
    }

    // 2. Buyer notifications on paid, shipped, delivered
    if (to === "paid" || to === "shipped" || to === "delivered") {
      const targetUserId = updatedOrder.user_id as string | null;
      const guestEmail = (updatedOrder.guest_email as string | null) || null;

      const titles: Record<string, string> = {
        paid: "Payment received ✅",
        shipped: "🚚 Your order has shipped",
        delivered: "🎉 Your order was delivered",
      };
      const title = titles[to] ?? `Order ${to}`;
      const body =
        to === "shipped" && cleanTracking
          ? `Your order has shipped via ${cleanCarrier || "J&T Express"}. Tracking: ${cleanTracking}`
          : to === "delivered"
            ? `Your order #${data.order_id.slice(0, 8).toUpperCase()} was delivered.`
            : `Your order #${data.order_id.slice(0, 8).toUpperCase()} payment is confirmed.`;

      // In-app Bell Notification (if authed user)
      if (targetUserId) {
        try {
          const { createBellNotification } = await import("@/lib/bell-notification.server");
          await createBellNotification({
            userId: targetUserId,
            type: "order_update",
            title,
            body,
            link: "/orders",
            logTag: `transitionOrder-${to}`,
          });
        } catch (e) {
          console.warn("[transitionOrder.createBellNotification] warning", e);
        }

        // Push / Web notification via notifyUsers
        try {
          const { notifyUsers } = await import("@/lib/notify.server");
          await notifyUsers({
            userIds: [targetUserId],
            category: "general",
            title,
            body,
            url: "/orders",
            source: "admin.transitionOrder",
            event: to === "paid" ? "order_paid" : to === "shipped" ? "order_shipped" : undefined,
            dedupeKey: idempotencyKey,
          });
        } catch (e) {
          console.warn("[transitionOrder.notifyUsers] warning", e);
        }
      }

      // Email notification (authed profile email or guest email)
      try {
        let recipientEmail = guestEmail;
        if (!recipientEmail && targetUserId) {
          try {
            const { data: u } = await supabaseAdmin.auth.admin.getUserById(targetUserId);
            recipientEmail = u?.user?.email || null;
          } catch {
            recipientEmail = null;
          }
        }

        if (recipientEmail) {
          const { sendTransactionalEmailServer } = await import("@/lib/email/send.server");
          const isRefundDecline =
            from === "refund_requested" &&
            ["paid", "packed", "shipped", "delivered"].includes(to);
          if (isRefundDecline) {
            await sendTransactionalEmailServer({
              templateName: "event-notification",
              recipientEmail,
              idempotencyKey,
              templateData: {
                title: "Refund request update",
                body: `Your refund request for order #${data.order_id.slice(0, 8).toUpperCase()} was declined and your order remains ${to}.`,
                linkText: "View order",
                linkUrl: `https://ilwirsports.app/orders?order=${data.order_id}`,
                orderId: data.order_id,
              },
            });
          } else if (to === "shipped") {
            await sendTransactionalEmailServer({
              templateName: "order-shipped",
              recipientEmail,
              idempotencyKey,
              templateData: {
                orderId: data.order_id,
                customerName: (updatedOrder as any)?.shipping_name || "there",
                carrier: (updatedOrder as any)?.carrier || null,
                trackingNumber: (updatedOrder as any)?.tracking_number || null,
                trackingUrl: finalTrackingUrl || null,
              },
            });
          } else {
            await sendTransactionalEmailServer({
              templateName: to === "paid" ? "order-receipt" : "event-notification",
              recipientEmail,
              idempotencyKey,
              templateData: {
                title,
                body: `${body} Order reference: #${data.order_id.slice(0, 8).toUpperCase()}.`,
                linkText: "View order",
                linkUrl: finalTrackingUrl || `https://ilwirsports.app/orders?order=${data.order_id}`,
                orderId: data.order_id,
              },
            });
          }

          // When a physical order is marked delivered (not a refund decline), send an idempotent review invite
          if (to === "delivered" && !isRefundDecline && targetUserId) {
            try {
              const { data: items } = await (supabaseAdmin as any)
                .from("order_items")
                .select("product_title, product_variants:variant_id(product_id, products:product_id(id, title, slug))")
                .eq("order_id", data.order_id)
                .limit(1);
              const firstProd = items?.[0]?.product_variants?.products;
              if (firstProd?.id) {
                await sendTransactionalEmailServer({
                  templateName: "product-review-request",
                  recipientEmail,
                  idempotencyKey: `product-review-invite:${data.order_id}:${firstProd.id}`,
                  templateData: {
                    orderId: data.order_id,
                    productId: firstProd.id,
                    productTitle: firstProd.title || items?.[0]?.product_title || "your ILWIR item",
                    productSlug: firstProd.slug ?? null,
                    customerName: (updatedOrder as any)?.shipping_name || "there",
                    isFreeClaim: (updatedOrder as any)?.payment_mode === "free",
                  },
                });
              }
            } catch (reviewMailErr) {
              console.warn("[transitionOrder.reviewInvite] warning", (reviewMailErr as Error).message);
            }
          }
        }
      } catch (e) {
        console.warn("[transitionOrder.sendTransactionalEmailServer] warning", e);
      }
    }

    return {
      ok: true,
      order: updatedOrder,
    };
  });

// Legacy clients must not write unfenced product preferences.
export const updateProductPaymentRails = createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator((d:unknown)=>z.object({product_id:z.string().uuid(),payment_rails:z.object({hitpay:z.boolean(),whatsapp:z.boolean(),duitnow:z.boolean()}).strict()}).strict().parse(d))
 .handler(async({context})=>{
   await assertPerm(context.supabase,context.userId,"edit");
   throw new Error("[preview_required] Use revision-bound Product Payment Methods.");
 });
export const bulkUpdateProductPaymentRails = createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator((d:unknown)=>z.object({product_ids:z.array(z.string().uuid()).min(1).max(200),payment_rails:z.object({hitpay:z.boolean(),whatsapp:z.boolean(),duitnow:z.boolean()}).strict()}).strict().parse(d))
 .handler(async({context})=>{
   await assertPerm(context.supabase,context.userId,"edit");
   throw new Error("[preview_required] Use revision-bound bulk payment preview.");
 });
