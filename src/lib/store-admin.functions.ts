import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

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
type StorePerm = "view" | "edit" | "deploy" | "rollback";

async function getRoles(supabase: any, userId: string): Promise<string[]> {
  const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => r.role);
}

function permsFor(roles: string[]): Record<StorePerm, boolean> {
  const has = (...r: string[]) => roles.some((x) => r.includes(x));
  const full = has("admin");
  const manager = has("store_manager");
  const mod = has("moderator");
  return {
    view: full || manager || mod,
    edit: full || manager,
    deploy: full,
    rollback: full,
  };
}

async function assertPerm(supabase: any, userId: string, perm: StorePerm) {
  const roles = await getRoles(supabase, userId);
  const perms = permsFor(roles);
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
    return { roles, perms: permsFor(roles) };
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
    const { data, error } = await supabaseAdmin
      .from("orders")
      .select("id, status, total_cents, currency, created_at, paid_at, updated_at")
      .or(
        `created_at.gte.${since},status.in.(pending,paid,packed,failed,refund_requested)`,
      )
      .order("created_at", { ascending: false })
      .limit(2000);
    // No silent zero. A briefing that cannot read the orders table must say so,
    // not report a quiet morning.
    if (error) throw new Error(`STORE_TODAY_UNAVAILABLE:${error.message}`);

    const rows = (data ?? []) as any[];
    return summariseStoreToday(
      rows,
      new Date(),
      (rows.find((row) => row.currency)?.currency ?? "MYR").toUpperCase(),
    );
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
    const { data: result, error } = await supabase.rpc("rollback_store_version", {
      _version_id: data.version_id,
    });
    if (error) throw new Error(error.message);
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
        .select("id, title, publish_at")
        .eq("status", "scheduled")
        .not("publish_at", "is", null)
        .order("publish_at", { ascending: true }),
      supabaseAdmin
        .from("store_collections")
        .select("id, title, publish_at")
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
    const all = [
      ...(products.data ?? []).map((r: any) => ({ entity: "product", ...r })),
      ...(collections.data ?? []).map((r: any) => ({ entity: "collection", ...r })),
      ...(sections.data ?? []).map((r: any) => ({ entity: "section", ...r })),
    ].sort((a: any, b: any) => new Date(a.publish_at).getTime() - new Date(b.publish_at).getTime());
    const due = all.filter((r: any) => new Date(r.publish_at).getTime() <= Date.now()).length;
    return { upcoming: all.slice(0, 10), next: all[0] ?? null, total: all.length, due };
  });

export const publishScheduledNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertPerm(supabase, userId, "deploy");
    const { error } = await supabaseAdmin.rpc("process_scheduled_store_publishes");
    if (error) throw new Error(error.message);
    return { ok: true };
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
    const { error } = await supabaseAdmin.rpc("process_scheduled_store_publishes");
    if (error) throw new Error(error.message);
    return { ok: true };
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
        days: z.number().int().min(1).max(180).default(30),
        version_id: z.string().uuid().nullable().optional(),
        mode: z.enum(["live", "preview"]).nullable().optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const since = new Date(Date.now() - data.days * 86400_000).toISOString();

    // Funnel events tracked client-side via analytics_events
    // Expected event names: store_view, product_view, cart_add, checkout_start,
    // payment_success, payment_failure (props: { mode: 'live'|'preview', version_id?: string })
    const eventNames = [
      "store_view",
      "product_view",
      "cart_add",
      "checkout_start",
      "payment_success",
      "payment_failure",
    ];

    const q = supabaseAdmin
      .from("analytics_events")
      .select("name, props, created_at")
      .in("name", eventNames)
      .gte("created_at", since);
    const { data: events, error } = await q.limit(10000);
    if (error) throw new Error(error.message);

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
    // Money-path counts are overwritten below from store_events (server-decisive).
    for (const ev of events ?? []) {
      const props: any = ev.props ?? {};
      const mode: "live" | "preview" = props.mode === "preview" ? "preview" : "live";
      buckets[ev.name][mode] += 1;
      if (props.version_id) {
        const row = ensureVF(props.version_id as string);
        if (ev.name in row[mode]) {
          (row[mode] as any)[ev.name] += 1;
        }
      }
    }

    // Decisive money-path from store_events (server-emitted, deduped).
    const { data: moneyEvents } = await supabaseAdmin
      .from("store_events")
      .select("event, mode, version_id, user_id, amount_cents, created_at")
      .in("event", ["checkout_start", "payment_success", "payment_failure"])
      .gte("created_at", since)
      .limit(20000);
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
    // Guest vs authed split (money-path only, from store_events)
    const gva = {
      guest: { checkout_start: 0, payment_success: 0, payment_failure: 0, revenue_cents: 0 },
      authed: { checkout_start: 0, payment_success: 0, payment_failure: 0, revenue_cents: 0 },
    };
    for (const ev of moneyEvents ?? []) {
      const mode: "live" | "preview" = (ev as any).mode === "preview" ? "preview" : "live";
      buckets[(ev as any).event as string][mode] += 1;
      const vid = (ev as any).version_id as string | null;
      if (vid) {
        const row = ensureVF(vid);
        (row[mode] as any)[(ev as any).event] += 1;
      }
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

    // Live order outcomes
    const [liveOrders, previewOrders, liveVersions] = await Promise.all([
      supabaseAdmin
        .from("orders")
        .select("status, total_cents, created_at")
        .gte("created_at", since),
      supabaseAdmin
        .from("preview_orders")
        .select("status, total_cents, payment_outcome, created_at")
        .gte("created_at", since),
      supabaseAdmin
        .from("store_versions")
        .select("id, label, created_at")
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    const live = {
      orders: liveOrders.data?.length ?? 0,
      paid: (liveOrders.data ?? []).filter((o: any) => o.status === "paid").length,
      revenue_cents: (liveOrders.data ?? [])
        .filter((o: any) => o.status === "paid")
        .reduce((s: number, o: any) => s + (o.total_cents ?? 0), 0),
    };
    const preview = {
      orders: previewOrders.data?.length ?? 0,
      paid: (previewOrders.data ?? []).filter((o: any) => o.status === "paid").length,
      failed: (previewOrders.data ?? []).filter((o: any) => o.status === "failed").length,
      revenue_cents: (previewOrders.data ?? [])
        .filter((o: any) => o.status === "paid")
        .reduce((s: number, o: any) => s + (o.total_cents ?? 0), 0),
    };

    // Annotate version funnel with labels
    for (const v of liveVersions.data ?? []) {
      if (versionFunnel[v.id]) versionFunnel[v.id].label = v.label;
    }

    const conv = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 1000) / 10 : 0);

    return {
      days: data.days,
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
      orders: { live, preview },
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
      versions: liveVersions.data ?? [],
      guest_vs_authed: {
        ...gva,
        guest_conversion_pct: conv(gva.guest.payment_success, gva.guest.checkout_start),
        authed_conversion_pct: conv(gva.authed.payment_success, gva.authed.checkout_start),
      },
    };
  });
