import { pgrstQuote } from "@/lib/postgrest-quote";
import { createServerFn } from "@tanstack/react-start";
import { kpiServerResult } from "@/lib/admin-kpi-state";
import { z } from "zod";
import { checkOrderTransition, ORDER_STATUSES } from "@/lib/order-transitions";
import { applyStablePage, toListPage } from "@/lib/admin-list-page";
import { fetchAllRows } from "@/lib/admin-exact-reads.server";
import { notifyCustomerBestEffort } from "@/lib/notify-best-effort";
import { restockOrderItemsOrThrow } from "@/lib/restock-reconciliation.server";
import { businessDayStartIso } from "@/lib/business-day";
import { stampOrderShipment } from "@/lib/shipping-carriers";
import { shipmentWriteRefusal } from "@/lib/store/order-shipment-guard";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import * as staffGuard from "@/lib/staff-guard.server";
import { sanitizeLikeValue } from "@/lib/postgrest-like";
import { classifyGrantOutcome } from "@/lib/role-grant";
import {
  CANONICAL_PILLAR_KEYS,
  requireExistingProductRead,
  shouldValidateProductCatalogTruth,
  validateProductCatalogTruth,
} from "@/lib/store-product-truth";
import { productSchema } from "@/lib/store-product-schema";
import {
  SKU_CONFLICT_MESSAGE,
  isSkuConflictError,
  newProductDraftVisibility,
  normalizeVariantSku,
  resolveImageAlt,
} from "@/lib/store-product-editor";
import {
  assertObsidianProductInput,
  parseProductInputDraft,
  productInputDraftSchema,
} from "@/lib/product-personalization";
import {
  archivePatch,
  refuseKindChangeIfOrdered,
  restorePatch,
  slugForDuplicate,
} from "@/lib/product-lifecycle";
import {
  attachCustomerTier,
  distinctOrderUserIds,
  type OrderCustomerProfile,
} from "@/lib/order-customer-tier";
import { hasAdminAuthority } from "@/lib/require-admin.server";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";
import { dedupeAdminRecipients } from "@/lib/admin-recipients";
import { callAdminAggregate, type AdminAggregateClient } from "@/lib/admin-aggregates.server";

export { CANONICAL_PILLAR_KEYS } from "@/lib/store-product-truth";

/** Best-effort Mission Control audit writer. Never throws, never blocks. */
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
    console.warn("[admin.audit] failed", e);
  }
}

const STAFF_ROLES = [
  "admin",
  "super_admin",
  "moderator",
  "store_manager",
  "tournament_manager",
] as const;
type StaffRole = (typeof STAFF_ROLES)[number];

/**
 * Spec 015: the role read and the staff assertion now live in ONE place,
 * `src/lib/staff-guard.server.ts`, because `store/product-authority.server.ts`
 * needs the same rule. These thin wrappers keep every existing call site
 * (`assertStaff(supabase, userId, roles)`) working unchanged.
 */
async function getRoles(_supabase: any, userId: string): Promise<string[]> {
  return staffGuard.getRoles(userId);
}

async function countOrderLinesForProduct(productId: string): Promise<number> {
  const { data: variants, error: vErr } = await supabaseAdmin
    .from("product_variants")
    .select("id")
    .eq("product_id", productId);
  if (vErr) throw new Error(vErr.message);
  const ids = (variants ?? []).map((v: { id: string }) => v.id);
  if (ids.length === 0) return 0;
  const { count, error } = await supabaseAdmin
    .from("order_items")
    .select("id", { count: "exact", head: true })
    .in("variant_id", ids);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

async function assertStaff(
  _supabase: any,
  userId: string,
  allowed: readonly StaffRole[] = STAFF_ROLES,
) {
  return staffGuard.assertStaff(userId, allowed);
}

async function assertAdmin(supabase: any, userId: string) {
  return assertStaff(supabase, userId, ["admin"]);
}

/**
 * Mark an order paid, tolerating a pre-migration schema without `paid_at`.
 *
 * Migration `20260912120000_orders_paid_at.sql` adds `orders.paid_at`. If the
 * column is not yet present (or PostgREST reports it missing), fall back to a
 * status-only update so the payment and order never silently diverge.
 */
export async function markOrderPaidWithFallback(
  orderId: string,
  paidAtIso: string = new Date().toISOString(),
): Promise<void> {
  const { error } = await supabaseAdmin
    .from("orders")
    .update({ status: "paid", paid_at: paidAtIso } as any)
    .eq("id", orderId);
  if (!error) return;
  const code = String((error as any)?.code ?? "");
  const message = String((error as any)?.message ?? "").toLowerCase();
  const isMissingPaidAt =
    code === "42703" ||
    code === "PGRST204" ||
    message.includes("paid_at") ||
    message.includes("column");
  if (isMissingPaidAt) {
    console.warn(
      "[markOrderPaidWithFallback] 'paid_at' column unavailable, falling back to status update without paid_at:",
      (error as any)?.message,
    );
    const { error: fallbackError } = await supabaseAdmin
      .from("orders")
      .update({ status: "paid" } as any)
      .eq("id", orderId);
    if (fallbackError) {
      throw new Error("Failed to update order status to paid: " + fallbackError.message);
    }
    return;
  }
  throw new Error("Failed to update order status to paid: " + (error as any)?.message);
}

// ============ STAFF / SESSION ============

export const getStaffRole = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const roles = await getRoles(supabase, userId);
    const staff = roles.filter((r) => (STAFF_ROLES as readonly string[]).includes(r));
    return { roles: staff, isStaff: staff.length > 0 };
  });

export const listAuthEmailSendLog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      template?: "recovery" | "signup" | "otp" | "all";
      status?:
        | "pending"
        | "sent"
        | "failed"
        | "dlq"
        | "suppressed"
        | "bounced"
        | "complained"
        | "all";
      recipient?: string;
      sender?: string;
      subject?: string;
      since_hours?: number;
      limit?: number;
    }) =>
      z
        .object({
          template: z.enum(["recovery", "signup", "otp", "all"]).optional(),
          status: z
            .enum([
              "pending",
              "sent",
              "failed",
              "dlq",
              "suppressed",
              "bounced",
              "complained",
              "all",
            ])
            .optional(),
          recipient: z.string().max(255).optional(),
          sender: z.string().max(255).optional(),
          subject: z.string().max(255).optional(),
          since_hours: z
            .number()
            .int()
            .min(1)
            .max(24 * 30)
            .optional(),
          limit: z.number().int().min(1).max(2000).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const senderOrFilter = (raw: string) => {
      const v = pgrstQuote(`%${raw.replace(/[%_\\]/g, "\\$&")}%`);
      return `metadata->>from.ilike.${v},metadata->>sender.ilike.${v},metadata->>from_email.ilike.${v}`;
    };
    const since = new Date(Date.now() - (data.since_hours ?? 24 * 7) * 60 * 60_000).toISOString();
    const authTemplates = ["recovery", "signup", "otp"];

    let q = supabaseAdmin
      .from("email_send_log" as any)
      .select(
        "id, message_id, template_name, recipient_email, status, error_message, metadata, created_at",
      )
      .in("template_name", authTemplates)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(data.limit ?? 200);

    if (data.template && data.template !== "all") q = q.eq("template_name", data.template);
    if (data.status && data.status !== "all") q = q.eq("status", data.status);
    if (data.recipient) q = q.ilike("recipient_email", `%${data.recipient.toLowerCase()}%`);
    if (data.subject) q = q.ilike("metadata->>subject", `%${data.subject}%`);
    if (data.sender) {
      q = q.or(
        senderOrFilter(data.sender),
      );
    }

    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);

    // 021 T029 / FR-015: read every matching row, not the first 1000. The counts below are
    // "latest status per message", so a capped sample silently under-reported every bucket.
    // `id` is the unique tiebreaker that keeps pages from overlapping when created_at ties.
    const buildStatsQ = () => {
      let q = supabaseAdmin
        .from("email_send_log" as any)
        .select("message_id, template_name, status, created_at")
        .in("template_name", authTemplates)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false });
      if (data.template && data.template !== "all")
        q = q.eq("template_name", data.template);
      if (data.status && data.status !== "all") q = q.eq("status", data.status);
      if (data.recipient)
        q = q.ilike("recipient_email", `%${data.recipient.toLowerCase()}%`);
      if (data.subject) q = q.ilike("metadata->>subject", `%${data.subject}%`);
      if (data.sender) {
        q = q.or(
          senderOrFilter(data.sender),
        );
      }
      return q;
    };
    const { rows: statRows, complete: statsComplete } = await fetchAllRows<any>(buildStatsQ);
    if (!statsComplete) {
      throw new Error("Email stats exceeded the exact-read ceiling; refusing a partial count.");
    }

    const latestByMessage = new Map<string, any>();
    for (const row of statRows ?? []) {
      const key = (row as any).message_id || (row as any).id;
      if (!latestByMessage.has(key)) latestByMessage.set(key, row);
    }
    const counts = {
      total: 0,
      pending: 0,
      sent: 0,
      failed: 0,
      dlq: 0,
      suppressed: 0,
      bounced: 0,
      complained: 0,
    } as Record<string, number>;
    const byTemplate = { recovery: 0, signup: 0, otp: 0 } as Record<string, number>;
    for (const row of latestByMessage.values()) {
      counts.total += 1;
      if (counts[row.status] !== undefined) counts[row.status] += 1;
      if (byTemplate[row.template_name] !== undefined) byTemplate[row.template_name] += 1;
    }

    return { rows: rows ?? [], counts, byTemplate, templates: authTemplates, since };
  });

// ============ DIAGNOSTICS ============

// SECURITY: admin status is now sourced exclusively from public.user_roles.
// The previous hardcoded email allow-list has been removed.

const ROLE_PERMISSIONS: Record<string, string[]> = {
  admin: [
    "users.read",
    "users.write",
    "roles.write",
    "reports.resolve",
    "store.write",
    "orders.write",
    "payments.approve",
    "payments.reject",
    "notifications.broadcast",
    "campaigns.write",
    "monitoring.read",
  ],
  moderator: ["users.read", "reports.resolve", "monitoring.read"],
  store_manager: ["store.write", "orders.write"],
  tournament_manager: ["tournaments.write"],
  user: [],
};

function computePermissions(roles: string[]): string[] {
  const set = new Set<string>();
  for (const r of roles) for (const p of ROLE_PERMISSIONS[r] ?? []) set.add(p);
  return Array.from(set).sort();
}

export const getStaffDiagnostics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    const { data: userRow } = await supabaseAdmin.auth.admin.getUserById(userId);
    const email = userRow?.user?.email ?? null;
    const provider = (userRow?.user?.app_metadata?.provider as string | undefined) ?? "email";
    const roles = await getRoles(null, userId);
    const isAdmin = hasAdminAuthority(roles);

    const isStaff = roles.some((r) => (STAFF_ROLES as readonly string[]).includes(r));
    const permissions = computePermissions(roles);

    return {
      userId,
      email,
      authProvider: provider,
      roles,
      primaryRole: roles[0] ?? "user",
      permissions,
      isAdmin,
      isStaff,
      allowlisted: false,
      mismatch: false,
      lastSyncAt: new Date().toISOString(),
    };
  });

export const verifyAdminAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    const steps: { name: string; pass: boolean; detail: string }[] = [];

    const { data: userRow, error: userErr } = await supabaseAdmin.auth.admin.getUserById(userId);
    steps.push({
      name: "Authenticated user found",
      pass: !!userRow?.user && !userErr,
      detail: userErr?.message ?? userRow?.user?.email ?? "unknown",
    });

    const { data: roleRows, error: roleErr } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    steps.push({
      name: "user_roles record exists",
      pass: !roleErr && (roleRows?.length ?? 0) > 0,
      detail:
        roleErr?.message ??
        `${roleRows?.length ?? 0} role(s): ${(roleRows ?? []).map((r: any) => r.role).join(", ")}`,
    });

    const roles = (roleRows ?? []).map((r: any) => r.role);
    const perms = computePermissions(roles);
    steps.push({
      name: "Permissions resolved",
      pass: perms.length > 0,
      detail: perms.length ? `${perms.length} permission(s)` : "no permissions",
    });

    const isAdmin = hasAdminAuthority(roles);
    steps.push({
      name: "Effective admin status",
      pass: isAdmin,
      detail: isAdmin ? "admin" : "non-admin",
    });

    return { allPassed: steps.every((s) => s.pass), steps };
  });

// ============ DATA-ACCESS DIAGNOSTICS ============

const DATA_ACCESS_RESOURCES = [
  "session_mvp_awards",
  "player_shares",
  "community_builder_stats",
] as const;
type DataAccessResource = (typeof DATA_ACCESS_RESOURCES)[number];

/**
 * Probe the three resources that historically returned `permission denied`
 * before the explicit Data-API GRANTs were added. Each probe runs:
 *  - a user-scoped SELECT (exercises RLS as the signed-in user), and
 *  - a PostgREST privilege lookup (which roles have which grants).
 *
 * Output is rendered on /admin/diagnostics so an admin can confirm at a
 * glance that the three failing resources are now reachable.
 */
export const getDataAccessChecks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };

    const grants = await supabaseAdmin.rpc("diagnostics_table_grants", {
      table_names: DATA_ACCESS_RESOURCES as unknown as string[],
    } as any);

    const grantsByTable: Record<string, Record<string, string[]>> = {};
    for (const r of (grants.data ?? []) as any[]) {
      const t = r.table_name as string;
      const g = r.grantee as string;
      grantsByTable[t] ??= {};
      grantsByTable[t][g] ??= [];
      if (!grantsByTable[t][g].includes(r.privilege_type)) {
        grantsByTable[t][g].push(r.privilege_type);
      }
    }

    type Probe = {
      resource: DataAccessResource;
      pass: boolean;
      code: string;
      detail: string;
      sampleQuery: string;
      grants: Record<string, string[]>;
    };

    async function probe(
      resource: DataAccessResource,
      run: () => Promise<{ error: any }>,
      sampleQuery: string,
    ): Promise<Probe> {
      const { error } = await run();
      const ok = !error;
      const raw = error?.message ?? "";
      const code = ok
        ? "OK"
        : /permission denied/i.test(raw)
          ? "PERMISSION_DENIED"
          : /row-level security/i.test(raw)
            ? "RLS_BLOCKED"
            : "ERROR";
      return {
        resource,
        pass: ok,
        code,
        detail: ok ? "Query succeeded for current user" : raw,
        sampleQuery,
        grants: grantsByTable[resource] ?? {},
      };
    }

    const probes: Probe[] = await Promise.all([
      probe(
        "session_mvp_awards",
        () => supabase.from("session_mvp_awards").select("id").eq("user_id", userId).limit(1),
        "SELECT id FROM session_mvp_awards WHERE user_id = auth.uid() LIMIT 1",
      ),
      probe(
        "player_shares",
        () => supabase.from("player_shares").select("id").eq("sharer_user_id", userId).limit(1),
        "SELECT id FROM player_shares WHERE sharer_user_id = auth.uid() LIMIT 1",
      ),
      probe(
        "community_builder_stats",
        () =>
          supabase
            .from("community_builder_stats")
            .select("user_id")
            .eq("user_id", userId)
            .maybeSingle(),
        "SELECT user_id FROM community_builder_stats WHERE user_id = auth.uid()",
      ),
    ]);

    return {
      checkedAt: new Date().toISOString(),
      probes,
      allPassed: probes.every((p) => p.pass),
    };
  });

// ============ MANUAL PAYMENTS (existing) ============

export const listPendingManualPayments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "moderator"]);

    const { data: payments, error } = await supabaseAdmin
      .from("payments")
      .select(
        "id, order_id, user_id, amount_cents, currency, provider_ref, status, created_at, receipt_ocr, receipt_confidence, receipt_analyzed_at, receipt_status, orders:order_id(id, status, shipping_name, shipping_phone, shipping_address, shipping_city, shipping_postcode, shipping_country, total_cents, currency, notes, order_items(id, quantity, product_title, variant_label, unit_price_cents))",
      )
      .eq("provider", "duitnow")
      .eq("status", "pending_review")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);

    const results = await Promise.all(
      (payments ?? []).map(async (p: any) => {
        let receipt_url: string | null = null;
        if (p.provider_ref) {
          const { data: signed } = await supabaseAdmin.storage
            .from("manual-payments")
            .createSignedUrl(p.provider_ref, 60 * 30);
          receipt_url = signed?.signedUrl ?? null;
        }
        return { ...p, receipt_url };
      }),
    );
    return results;
  });

export const approveManualPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { payment_id: string }) =>
    z.object({ payment_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    // Use the same receipt/order binding and payment CAS as the detail view.
    return updatePaymentStatusCore(
      { id: data.payment_id, status: "succeeded" },
      { userId, supabase },
    );
  });

export const rejectManualPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { payment_id: string; reason?: string }) =>
    z.object({ payment_id: z.string().uuid(), reason: z.string().max(300).optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);

    const { data: payment } = await supabaseAdmin
      .from("payments")
      .select("id, order_id, user_id")
      .eq("id", data.payment_id)
      .maybeSingle();
    if (!payment) throw new Error("Payment not found");

    await supabaseAdmin.from("payments").update({ status: "failed" }).eq("id", payment.id);
    await supabaseAdmin.from("orders").update({ status: "pending" }).eq("id", payment.order_id!);

    const rejectBody = data.reason
      ? `Your receipt was not accepted: ${data.reason}. Please re-upload.`
      : "Your receipt was not accepted. Please re-upload a clearer image.";
    await notifyCustomerBestEffort(supabaseAdmin as any, {
      userId: payment.user_id as string | null,
      type: "payment_rejected",
      title: "Payment needs another look",
      body: rejectBody,
      link: "/orders",
      logTag: "rejectManualPayment",
    });
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      await notifyUsers({
        userIds: [payment.user_id as string],
        category: "general",
        title: "Payment needs another look",
        body: rejectBody,
        url: "/orders",
        source: "admin.rejectManualPayment",
        dedupeKey: `payment_status:${data.payment_id}:rejected`,
      });
    } catch (e) {
      console.warn("[rejectManualPayment] notify failed", (e as Error).message);
    }
    await auditSafe({
      actorUserId: userId,
      action: "payment.manual_reject",
      targetTable: "payments",
      targetId: payment.id,
      before: { ...payment, status: "pending" },
      after: { ...payment, status: "failed" },
      metadata: { reason: data.reason ?? null },
    });
    return { ok: true };
  });

// ============ DUITNOW QR (existing) ============

const QR_KEY = "duitnow-qr.png";

export const getDuitnowQrUrl = createServerFn({ method: "GET" }).handler(async () => {
  const { data } = supabaseAdmin.storage.from("store-assets").getPublicUrl(QR_KEY);
  return { url: data.publicUrl ? `${data.publicUrl}?v=${Date.now()}` : null };
});

export const getDuitnowQrUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const { data, error } = await supabaseAdmin.storage
      .from("store-assets")
      .createSignedUploadUrl(QR_KEY, { upsert: true } as any);
    if (error) throw new Error(error.message);
    return { signedUrl: data.signedUrl, path: data.path, token: data.token };
  });

// ============ REPORTS ============

export const listReports = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { status?: string; target_type?: string; offset?: number; limit?: number } | undefined) =>
    z
      .object({
        status: z.enum(["open", "reviewing", "resolved", "dismissed"]).optional(),
        target_type: z.string().min(1).max(40).optional(),
        offset: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).max(100).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "moderator"]);
    const offset = data.offset ?? 0;
    const limit = data.limit ?? 50;
    // The status filter applies to both attempts, so the fallback cannot widen the list.
    const reportsPage = (select: string) => {
      let q = supabaseAdmin.from("reports").select(select, { count: "exact" });
      if (data.status) q = q.eq("status", data.status);
      if (data.target_type) q = q.eq("target_type", data.target_type as any);
      return applyStablePage(q, { column: "created_at", offset, limit });
    };
    const joined = await reportsPage(
      "*, reporter:profiles!reports_reporter_id_fkey(display_name, username, avatar_url)",
    );
    // fall back without join (if FK alias not set)
    const result = joined.error ? await reportsPage("*") : joined;
    return toListPage(result, { offset, limit });
  });

export const resolveReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; status: string; note?: string }) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(["reviewing", "resolved", "dismissed", "open"]),
        note: z.string().max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "moderator"]);
    const { data: before } = await supabaseAdmin
      .from("reports")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    const { error } = await supabaseAdmin
      .from("reports")
      .update({
        status: data.status,
        resolution_note: data.note ?? null,
        resolved_by: userId,
      })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    const { data: after } = await supabaseAdmin
      .from("reports")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    await auditSafe({
      actorUserId: userId,
      action: "report.resolve",
      targetTable: "reports",
      targetId: data.id,
      before,
      after,
    });
    return { ok: true };
  });

// ============ USERS / SUSPENSIONS / ROLES ============

export const listUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { search?: string } | undefined) =>
    z.object({ search: z.string().max(80).optional() }).parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "moderator"]);
    let q = supabaseAdmin
      .from("profiles")
      .select("id, display_name, username, avatar_url, city, created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (data.search) q = q.ilike("display_name", `%${data.search}%`);
    const { data: profiles, error } = await q;
    if (error) throw new Error(error.message);

    const ids = (profiles ?? []).map((p: any) => p.id);
    const [{ data: roles }, { data: susps }] = await Promise.all([
      supabaseAdmin.from("user_roles").select("user_id, role").in("user_id", ids),
      supabaseAdmin
        .from("user_suspensions")
        .select("user_id, reason, expires_at, lifted_at, suspended_at")
        .in("user_id", ids)
        .is("lifted_at", null),
    ]);
    const rolesByUser = new Map<string, string[]>();
    (roles ?? []).forEach((r: any) => {
      const arr = rolesByUser.get(r.user_id) ?? [];
      arr.push(r.role);
      rolesByUser.set(r.user_id, arr);
    });
    const suspByUser = new Map<string, any>();
    (susps ?? []).forEach((s: any) => suspByUser.set(s.user_id, s));

    return (profiles ?? []).map((p: any) => ({
      ...p,
      roles: rolesByUser.get(p.id) ?? [],
      suspension: suspByUser.get(p.id) ?? null,
    }));
  });

export const setUserRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { user_id: string; role: string; grant: boolean }) =>
    z
      .object({
        user_id: z.string().uuid(),
        role: z.enum(["admin", "moderator", "store_manager", "tournament_manager", "user"]),
        grant: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const { data: before } = await supabaseAdmin
      .from("user_roles")
      .select("*")
      .eq("user_id", data.user_id)
      .eq("role", data.role as any);
    // An admin must not be able to strip their own admin role: that can leave the
    // platform with no reachable admin. Mirrors the guard in revokeAdminRole.
    if (!data.grant && data.role === "admin" && data.user_id === userId) {
      throw new Error("You cannot revoke your own admin role");
    }
    if (data.grant) {
      // Unique (user_id, role) — re-granting is a no-op, not an error.
      const { error: insErr } = await supabaseAdmin
        .from("user_roles")
        .upsert({ user_id: data.user_id, role: data.role as any }, {
          onConflict: "user_id,role",
          ignoreDuplicates: true,
        });
      if (insErr) throw new Error(insErr.message);
    } else {
      const { error: delErr } = await supabaseAdmin
        .from("user_roles")
        .delete()
        .eq("user_id", data.user_id)
        .eq("role", data.role as any);
      if (delErr) throw new Error(delErr.message);
    }
    const { data: after } = await supabaseAdmin
      .from("user_roles")
      .select("*")
      .eq("user_id", data.user_id)
      .eq("role", data.role as any);
    await auditSafe({
      actorUserId: userId,
      action: data.grant ? "user.role_grant" : "user.role_revoke",
      targetTable: "user_roles",
      targetId: data.user_id,
      before,
      after,
      metadata: { role: data.role },
    });
    return { ok: true };
  });

export const suspendUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { user_id: string; reason?: string; expires_at?: string | null }) =>
    z
      .object({
        user_id: z.string().uuid(),
        reason: z.string().max(500).optional(),
        expires_at: z.string().datetime().nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    // Lift any current suspension first
    await supabaseAdmin
      .from("user_suspensions")
      .update({ lifted_at: new Date().toISOString() })
      .eq("user_id", data.user_id)
      .is("lifted_at", null);
    const { data: row, error } = await supabaseAdmin
      .from("user_suspensions")
      .insert({
        user_id: data.user_id,
        reason: data.reason ?? null,
        suspended_by: userId,
        expires_at: data.expires_at ?? null,
      })
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);

    await supabaseAdmin.rpc("create_notification", {
      _user_id: data.user_id,
      _type: "account_suspended",
      _title: "Account suspended",
      _body: data.reason ?? "Your account has been suspended. Contact support for details.",
      _link: undefined,
    });
    await auditSafe({
      actorUserId: userId,
      action: "user.suspend",
      targetTable: "user_suspensions",
      targetId: data.user_id,
      before: null,
      after: row,
      metadata: { reason: data.reason ?? null, expires_at: data.expires_at ?? null },
    });
    return { ok: true };
  });

export const liftSuspension = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { user_id: string }) => z.object({ user_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const { data: before } = await supabaseAdmin
      .from("user_suspensions")
      .select("*")
      .eq("user_id", data.user_id)
      .is("lifted_at", null)
      .maybeSingle();
    const { error } = await supabaseAdmin
      .from("user_suspensions")
      .update({ lifted_at: new Date().toISOString() })
      .eq("user_id", data.user_id)
      .is("lifted_at", null);
    if (error) throw new Error(error.message);
    await auditSafe({
      actorUserId: userId,
      action: "user.unsuspend",
      targetTable: "user_suspensions",
      targetId: data.user_id,
      before,
      after: { ...(before ?? {}), lifted_at: new Date().toISOString() },
    });
    return { ok: true };
  });

// ============ SPONSORS ============

// Accepts undefined, null, "", whitespace-only → null. Trims values.
const optionalUrl = z
  .preprocess(
    (v) => {
      if (v === null || v === undefined) return null;
      if (typeof v !== "string") return v;
      const trimmed = v.trim();
      return trimmed === "" ? null : trimmed;
    },
    z.union([z.string().url("Must be a full https:// address"), z.null()]),
  )
  .optional();

const optionalText = (max: number) =>
  z
    .preprocess(
      (v) => {
        if (v === null || v === undefined) return null;
        if (typeof v !== "string") return v;
        const t = v.trim();
        return t === "" ? null : t;
      },
      z.union([z.string().max(max), z.null()]),
    )
    .optional();

export const sponsorSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, "Name is required").max(120),
  description: optionalText(2000),
  tagline: optionalText(140),
  logo_url: optionalUrl,
  banner_url: optionalUrl,
  website: optionalUrl,
  tier: optionalText(40),
  glow_color: z
    .preprocess(
      (v) => {
        if (v === null || v === undefined) return null;
        if (typeof v !== "string") return v;
        const t = v.trim();
        return t === "" ? null : t;
      },
      z.union([
        z.string().regex(/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, "Use #RRGGBB or #RRGGBBAA"),
        z.null(),
      ]),
    )
    .optional(),
  active: z.boolean().optional(),
  featured: z.boolean().optional(),
  homepage_visible: z.boolean().optional(),
  sort_order: z.number().int().optional(),
});

function formatZodError(err: z.ZodError, data: any): Error {
  const lines = err.issues.map((i) => {
    const path = i.path.join(".") || "(root)";
    const received = path.split(".").reduce((o: any, k) => (o == null ? o : o[k]), data);
    const shown =
      received === undefined ? "missing" : received === "" ? '""' : JSON.stringify(received);
    return `• ${path}: ${i.message} (received: ${shown})`;
  });
  return new Error(`Validation failed:\n${lines.join("\n")}`);
}

export function parseSponsorInput(d: unknown) {
  const res = sponsorSchema.safeParse(d);
  if (!res.success) throw formatZodError(res.error, d);
  return res.data;
}

export const listSponsors = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId);
    const { data, error } = await supabaseAdmin
      .from("sponsors")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

const ALLOWED_ASSET_MIME = new Set(["image/png", "image/jpeg", "image/webp", "image/svg+xml"]);
const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const MAX_BANNER_BYTES = 4 * 1024 * 1024;

async function validateSponsorAsset(url: string | null | undefined, kind: "logo" | "banner") {
  if (!url) return;
  const base = `${process.env.SUPABASE_URL}/storage/v1/object/public/store-assets/sponsors/`;
  if (!url.startsWith(base)) {
    throw new Error(`${kind}_url must be uploaded through the sponsor uploader (untrusted host)`);
  }
  let res: Response;
  try {
    res = await fetch(url, { method: "HEAD" });
  } catch (e: any) {
    throw new Error(`${kind} asset is not reachable: ${e?.message ?? "network error"}`);
  }
  if (!res.ok) throw new Error(`${kind} asset not reachable (HTTP ${res.status})`);
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!ALLOWED_ASSET_MIME.has(type)) {
    throw new Error(`${kind} must be PNG, JPG, WEBP, or SVG (got "${type || "unknown"}")`);
  }
  const len = Number(res.headers.get("content-length") ?? "0");
  const max = kind === "logo" ? MAX_LOGO_BYTES : MAX_BANNER_BYTES;
  if (len > max) {
    throw new Error(
      `${kind} is too large: ${(len / 1024 / 1024).toFixed(2)}MB exceeds ${(max / 1024 / 1024).toFixed(0)}MB limit`,
    );
  }
}

export const upsertSponsor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => parseSponsorInput(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const payload: any = { ...data };
    if (!payload.id) delete payload.id;

    await Promise.all([
      validateSponsorAsset(payload.logo_url, "logo"),
      validateSponsorAsset(payload.banner_url, "banner"),
    ]);

    const beforeId = payload.id as string | undefined;
    const { data: before } = beforeId
      ? await supabaseAdmin.from("sponsors").select("*").eq("id", beforeId).maybeSingle()
      : { data: null as any };
    const { data: row, error } = await supabaseAdmin
      .from("sponsors")
      .upsert(payload)
      .select()
      .single();
    if (error) throw new Error(error.message);
    await auditSafe({
      actorUserId: userId,
      action: beforeId ? "sponsor.update" : "sponsor.create",
      targetTable: "sponsors",
      targetId: row?.id ?? beforeId ?? null,
      before,
      after: row,
    });
    return row;
  });

export const deleteSponsor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const { data: before } = await supabaseAdmin
      .from("sponsors")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    const { error } = await supabaseAdmin.from("sponsors").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    await auditSafe({
      actorUserId: userId,
      action: "sponsor.delete",
      targetTable: "sponsors",
      targetId: data.id,
      before,
      after: null,
    });
    return { ok: true };
  });

export const getSponsorAssetUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { kind: "logo" | "banner"; ext: string }) =>
    z
      .object({
        kind: z.enum(["logo", "banner"]),
        ext: z.string().regex(/^[a-z0-9]{2,5}$/),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const path = `sponsors/${data.kind}-${crypto.randomUUID()}.${data.ext}`;
    const { data: signed, error } = await supabaseAdmin.storage
      .from("store-assets")
      .createSignedUploadUrl(path);
    if (error) throw new Error(error.message);
    const { data: pub } = supabaseAdmin.storage.from("store-assets").getPublicUrl(path);
    return { signedUrl: signed.signedUrl, token: signed.token, path, publicUrl: pub.publicUrl };
  });

/**
 * Spec 015 T021 / FR-C01 — digital asset upload for digital_download products.
 *
 * Browser → `getDigitalAssetUploadUrl` (staff-guarded signed URL in the
 * PRIVATE `store-digital` bucket) → browser PUTs the bytes → `attachProductDigitalAsset`
 * (staff-guarded, re-validates, calls T012 `attachDigitalAsset` which bumps the
 * version and keeps the old row for audit — the old object is never deleted).
 * The service key never leaves the server.
 */
export const getDigitalAssetUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { productId: string; ext: string; bytes?: number | null }) =>
    z
      .object({
        productId: z.string().uuid(),
        ext: z.string().min(2).max(5),
        bytes: z.number().int().min(0).nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { validateDigitalAssetFile, buildDigitalAssetPath, DIGITAL_BUCKET } = await import(
      "@/lib/store/digital-asset-upload"
    );
    const filename = `upload.${data.ext.toLowerCase()}`;
    const check = validateDigitalAssetFile({ filename, bytes: data.bytes ?? null });
    if (!check.ok) throw new Error(check.code);
    const path = buildDigitalAssetPath(data.productId, data.ext);
    const { data: signed, error } = await supabaseAdmin.storage
      .from(DIGITAL_BUCKET)
      .createSignedUploadUrl(path);
    if (error) throw new Error(error.message);
    return { signedUrl: signed.signedUrl, token: signed.token, path };
  });

export const attachProductDigitalAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: { productId: string; storage_path: string; filename: string; mime?: string | null; bytes?: number | null }) =>
      z
        .object({
          productId: z.string().uuid(),
          storage_path: z.string().min(1).max(512),
          filename: z.string().min(1).max(255),
          mime: z.string().max(127).nullable().optional(),
          bytes: z.number().int().min(0).nullable().optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const {
      DIGITAL_BUCKET,
      digitalAssetExt,
      inferDigitalTypeFromExt,
      isDigitalAssetPathFor,
      validateDigitalAssetFile,
      verifyDigitalAssetMagicBytes,
    } = await import("@/lib/store/digital-asset-upload");
    if (!isDigitalAssetPathFor(data.storage_path, data.productId)) {
      throw new Error("DIGITAL_ASSET_TYPE_REJECTED");
    }
    const check = validateDigitalAssetFile({ filename: data.filename, bytes: data.bytes ?? null });
    if (!check.ok) throw new Error(check.code);
    const ext = digitalAssetExt(data.filename);
    const bucket = supabaseAdmin.storage.from(DIGITAL_BUCKET);
    if (typeof bucket.download === "function") {
      const { data: blob, error: dlErr } = await bucket.download(data.storage_path);
      if (dlErr) throw new Error(`[file_read_failed] ${dlErr.message} — re-upload the digital file`);
      if (blob && typeof blob.slice === "function") {
        const headerBytes = new Uint8Array(await blob.slice(0, 512).arrayBuffer());
        const magicCheck = verifyDigitalAssetMagicBytes(ext, headerBytes);
        if (!magicCheck.ok) throw new Error(magicCheck.message);
      }
    }
    const { attachDigitalAsset } = await import("@/lib/store/product-authority.server");
    const attached = await attachDigitalAsset(
      {
        productId: data.productId,
        storage_path: data.storage_path,
        filename: data.filename,
        mime: data.mime ?? null,
        bytes: data.bytes ?? null,
      },
      { supabase, userId },
    );
    try {
      const inferredType = inferDigitalTypeFromExt(ext);
      const { data: prodRow } = await supabaseAdmin
        .from("products")
        .select("metadata")
        .eq("id", data.productId)
        .maybeSingle();
      const prevMeta =
        prodRow?.metadata && typeof prodRow.metadata === "object" && !Array.isArray(prodRow.metadata)
          ? (prodRow.metadata as Record<string, unknown>)
          : {};
      const nextDigitalType =
        typeof prevMeta.digital_type === "string" && prevMeta.digital_type.trim() !== ""
          ? prevMeta.digital_type
          : inferredType;
      await supabaseAdmin
        .from("products")
        .update({ metadata: { ...prevMeta, digital_type: nextDigitalType } as any })
        .eq("id", data.productId);
    } catch (metaErr) {
      console.warn("[attachProductDigitalAsset] metadata.digital_type stamp skipped", (metaErr as Error).message);
    }
    return attached;
  });

const AddLicenseCodesSchema = z
  .object({
    product_id: z.string().uuid(),
    codes: z.array(z.string().trim().min(1).max(512)).min(1).max(5000),
  })
  .strict();

export const addLicenseCodes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.input<typeof AddLicenseCodesSchema>) => {
    const parsed = AddLicenseCodesSchema.safeParse(d);
    if (!parsed.success) {
      throw new Error(`[invalid_input] ${parsed.error.issues[0]?.message ?? "Invalid license codes payload"} — provide 1 to 5000 codes`);
    }
    return parsed.data;
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { data: res, error } = await (supabaseAdmin as any).rpc("admin_add_product_license_codes", {
      p_actor: userId,
      p_product_id: data.product_id,
      p_codes: data.codes,
    });
    if (error) {
      const msg = String(error.message ?? "");
      if (["PGRST202", "42883"].includes(String(error.code ?? "")) || /could not find the function/i.test(msg)) {
        throw new Error("[feature_pending_migration] License code pool RPC is pending migration M5 — apply M5 first");
      }
      throw new Error(`[license_codes_upload_failed] ${msg} — check product_id and retry`);
    }
    const added = Number((res as any)?.added ?? 0);
    const duplicates = Number((res as any)?.duplicates ?? 0);
    await auditSafe({
      actorUserId: userId,
      action: "store.license_codes_added",
      targetTable: "product_license_codes",
      targetId: data.product_id,
      metadata: { added, duplicates, submitted: data.codes.length },
    });
    return { added, duplicates };
  });

export const listProductDigitalAssets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { productId: string }) => z.object({ productId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { data: rows, error } = await (supabaseAdmin as any)
      .from("product_digital_assets")
      .select("id, filename, mime, bytes, version, is_current, created_at")
      .eq("product_id", data.productId)
      .order("version", { ascending: false });
    if (error) throw new Error(error.message);
    return (rows ?? []) as Array<{
      id: string;
      filename: string;
      mime: string | null;
      bytes: number | null;
      version: number;
      is_current: boolean;
      created_at: string;
    }>;
  });

/**
 * Spec 015 T023 / FR-C04 — admin resend/revoke for digital entitlements.
 *
 * `listOrderEntitlementsAdmin` shows an order's download rights on the order
 * detail page; `revokeOrderEntitlementAdmin` revokes one grant (audited, never
 * deletes — the download route already answers 410 for revoked rows);
 * `resendOrderReceiptAdmin` re-sends the receipt email with the library
 * section to the order's own email under a fresh idempotency key, audited.
 */
export const listOrderEntitlementsAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orderId: string }) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { data: rows, error } = await (supabaseAdmin as any)
      .from("product_entitlements")
      .select("id, product_id, status, downloads_used, revoked_reason, created_at, products:product_id(title)")
      .eq("order_id", data.orderId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (rows ?? []) as Array<{
      id: string;
      product_id: string;
      status: string;
      downloads_used: number | null;
      revoked_reason: string | null;
      created_at: string | null;
      products: { title: string | null } | null;
    }>;
  });

export const revokeOrderEntitlementAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { entitlementId: string; reason?: string }) =>
    z
      .object({ entitlementId: z.string().uuid(), reason: z.string().max(280).optional() })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const reason = data.reason?.trim() || "revoked by staff";
    const { data: row, error } = await (supabaseAdmin as any)
      .from("product_entitlements")
      .update({ status: "revoked", revoked_reason: reason })
      .eq("id", data.entitlementId)
      .eq("status", "active")
      .select("id, order_id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Entitlement not found or already revoked.");
    await auditSafe({
      actorUserId: userId,
      action: "store.entitlement_revoke",
      targetTable: "product_entitlements",
      targetId: data.entitlementId,
      after: { order_id: (row as any).order_id, reason },
    });
    return { ok: true as const };
  });

export const resendOrderReceiptAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orderId: string }) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select("id, user_id, guest_email, shipping_name, total_cents, currency, payment_mode, guest_token, guest_expires_at")
      .eq("id", data.orderId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!order) throw new Error("Order not found.");
    const o = order as {
      user_id: string | null;
      guest_email: string | null;
      shipping_name: string | null;
      total_cents: number;
      currency: string;
      payment_mode?: string | null;
      guest_token: string | null;
      guest_expires_at: string | null;
    };
    let email: string | null = o.guest_email?.trim()?.toLowerCase() || null;
    if (o.user_id && !email) {
      const { data: user } = await supabaseAdmin.auth.admin.getUserById(o.user_id);
      email = user.user?.email?.trim()?.toLowerCase() || null;
    }
    if (!email) throw new Error("No email address on this order.");
    // Phase C (C6): order_items has no product_id column — the product is
    // reached through the variant. The old `products:product_id(...)` embed
    // errored, so `lines` came back null and the resend never flagged a
    // digital order.
    const { data: lines } = await (supabaseAdmin as any)
      .from("order_items")
      .select("variant_id, variant:variant_id(products(product_kind))")
      .eq("order_id", data.orderId);
    const hasDigitalItems = ((lines ?? []) as any[]).some(
      (line) => line?.variant?.products?.product_kind === "digital_download",
    );
    // Phase E: the quote lines decide whether this receipt may promise
    // shipping and tracking. `product_kind` on a quote line is an inventory
    // projection, never a catalogue kind.
    const { orderNeedsShippingById, getCanonicalAppOrigin } = await import("@/lib/guest-account.server");
    const needsShipping = await orderNeedsShippingById(data.orderId);
    const expiresAt = o.guest_expires_at ? Date.parse(o.guest_expires_at) : NaN;
    const magicLink = !o.user_id && o.payment_mode === "free" &&
      z.string().uuid().safeParse(o.guest_token).success &&
      Number.isFinite(expiresAt) && expiresAt > Date.now()
      ? `${getCanonicalAppOrigin()}/checkout/success?order_id=${encodeURIComponent(data.orderId)}&token=${encodeURIComponent(o.guest_token!)}`
      : undefined;
    const { sendTransactionalEmailServer } = await import("@/lib/email/send.server");
    const { formatPriceCents } = await import("@/lib/store-pricing");
    const result = await sendTransactionalEmailServer({
      templateName: "order-receipt",
      recipientEmail: email,
      idempotencyKey: `order-receipt:admin-resend:${data.orderId}:${Date.now()}`,
      templateData: {
        orderId: data.orderId,
        totalFormatted: formatPriceCents(o.total_cents, o.currency),
        currency: o.currency,
        shippingName: o.shipping_name ?? "there",
        isGuest: !o.user_id,
        hasDigitalItems,
        needsShipping,
        // Phase E Task 3b: a free guest claim creates no account, so the
        // resend must render the token-receipt copy, not the library copy.
        accountCreated: !(o.payment_mode === "free" && !o.user_id),
        magicLink,
      },
    });
    await auditSafe({
      actorUserId: userId,
      action: "store.receipt_resend",
      targetTable: "orders",
      targetId: data.orderId,
      after: { sent: (result as any)?.sent ?? null },
    });
    return result;
  });

// ============ STORE / PRODUCTS ============

export const listProducts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager", "moderator"]);
    const { data, error } = await supabaseAdmin
      .from("products")
      .select("*, product_variants(*), product_images(*)")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const upsertProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => productSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { validation_intent: validationIntent, ...productData } = data;
    const payload: any = { ...productData };
    if (!payload.id) delete payload.id;
    const beforeId = payload.id as string | undefined;
    const before = beforeId
      ? requireExistingProductRead<any>(
          await supabaseAdmin
            .from("products")
            .select("*, product_images(url), product_variants(size, color)")
            .eq("id", beforeId)
            .maybeSingle(),
        )
      : null;

    if (beforeId && before) {
      const orderLineCount = await countOrderLinesForProduct(beforeId);
      const kindGate = refuseKindChangeIfOrdered({
        beforeKind: before.product_kind,
        nextKind: payload.product_kind,
        orderLineCount,
      });
      if (!kindGate.ok) throw new Error(kindGate.message);
    }

    // ── Poster guard + server-side fallback ────────────────────────────────
    // When publishing a product whose cover is a video, the OG/Twitter share
    // preview needs a poster image or the social card renders empty. If the
    // client-side capture failed and the admin didn't upload one manually,
    // fall back to the first product image; if that's also missing, block
    // the publish with a clear error rather than shipping a broken preview.
    const willHaveVideo = "video_url" in payload ? !!payload.video_url : !!before?.video_url;
    const posterAfter =
      "video_poster_url" in payload ? payload.video_poster_url : before?.video_poster_url;
    const willBeActive = ("is_active" in payload ? payload.is_active : before?.is_active) === true;
    const isPublishing = shouldValidateProductCatalogTruth({
      intent: validationIntent,
      existed: Boolean(beforeId),
      wasActive: before?.is_active === true,
      willBeActive,
    });
    if (isPublishing) {
      const truth = validateProductCatalogTruth({
        ...(before ?? {}),
        ...payload,
        product_images: before?.product_images ?? [],
        product_variants: before?.product_variants ?? [],
      });
      if (!truth.ok) {
        // A brand-new product has no images/variants yet, so "Active" on first
        // save can never pass. Tell the admin how to get there.
        const hint = beforeId
          ? ""
          : " Save it as a draft first (untick Active), add images and variants, then publish.";
        throw new Error(`Can't publish product: ${truth.errors.join(" ")}${hint}`);
      }
    }
    if (willHaveVideo && isPublishing && !posterAfter) {
      // Server-side fallback: first product image (already same-origin CDN,
      // no ffmpeg needed on the worker runtime).
      const firstImage = ((before?.product_images ?? []) as any[])
        .slice()
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))[0]?.url as string | undefined;
      if (firstImage) {
        payload.video_poster_url = firstImage;
      } else {
        throw new Error(
          "Can't publish: video cover has no poster frame. Upload a poster image (or add a product image) so social previews aren't empty.",
        );
      }
    }

    // AD-2/T012: the three visibility flags are owned by the product authority.
    // When this save is a publish, write the row as a consistent non-visible
    // draft first and let `publishProduct` set is_active/status/catalog_visible
    // together, so a refused publish can never leave a half-set visibility row.
    if (isPublishing) {
      payload.is_active = false;
      payload.status = "draft";
      payload.catalog_visible = false;
    }
    // F-007: the column defaults are status='published' / catalog_visible=true,
    // so a new unpublished product must say 'draft' explicitly.
    const draftPatch = newProductDraftVisibility({
      existed: Boolean(beforeId),
      isPublishing,
    });
    if (draftPatch) Object.assign(payload, draftPatch);
    const { data: inserted, error } = await supabaseAdmin
      .from("products")
      .upsert(payload)
      .select()
      .single();
    if (error) throw new Error(error.message);
    let row: any = inserted;
    if (row?.id) {
      const { publishProduct, unpublishProduct } = await import(
        "@/lib/store/product-authority.server"
      );
      if (isPublishing) {
        row = await publishProduct({ productId: row.id }, { supabase, userId });
      } else if (payload.is_active === false && before?.is_active === true) {
        row = await unpublishProduct({ productId: row.id }, { supabase, userId });
      }
    }
    const priceChanged = beforeId && before && before.price_cents !== row.price_cents;
    await auditSafe({
      actorUserId: userId,
      action: !beforeId
        ? "store.product_create"
        : priceChanged
          ? "store.price_update"
          : "store.product_update",
      targetTable: "products",
      targetId: row?.id ?? beforeId ?? null,
      before,
      after: row,
    });
    // Best-effort "store markets itself": auto-draft an SEO article on publish.
    // OFF unless ILWIR_AUTO_PRODUCT_ARTICLE=1; never throws, never blocks publish.
    if (isPublishing && row?.id) {
      try {
        const { maybeAutoDraftProductArticle } = await import("@/lib/product-article.functions");
        await maybeAutoDraftProductArticle(row.id);
      } catch (e) {
        console.warn("[store.auto_article] failed", e);
      }
    }
    // Keep the product's marketing article in step with the product. An article
    // that stays published for an unbuyable product sends readers to a dead PDP;
    // one that stays drafted after a restock leaves the product unmarketed.
    // Reversible (draft <-> published), never a delete, and never blocks the save.
    if (row?.slug) {
      try {
        // Spec 019 T106: the product_id-based implementation lives with the other
        // publish effects (one owner), not in product-article.functions.
        const { syncProductArticleVisibility } = await import("@/lib/store/publish-effects.server");
        const { isProductPurchasable } = await import("@/lib/product-article.functions");
        await syncProductArticleVisibility(row.slug, isProductPurchasable(row as any));
      } catch (e) {
        console.warn("[store.article_lifecycle] failed", e);
      }
    }
    return row;
  });

/**
 * Server-side poster fallback for existing products: fills `video_poster_url`
 * from the product's first image when it's missing. Idempotent — a no-op if
 * a poster is already set. Use after a client-side capture fails.
 */
export const ensureProductPoster = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { productId: string }) => z.object({ productId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { data: p } = await supabaseAdmin
      .from("products")
      .select("id, video_url, video_poster_url, product_images(url, position)")
      .eq("id", data.productId)
      .maybeSingle();
    if (!p) throw new Error("Product not found");
    if (p.video_poster_url) return { updated: false, url: p.video_poster_url as string };
    if (!p.video_url) return { updated: false, url: null };
    const firstImage = ((p.product_images ?? []) as any[])
      .slice()
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))[0]?.url as string | undefined;
    if (!firstImage) return { updated: false, url: null };
    const { error } = await supabaseAdmin
      .from("products")
      .update({ video_poster_url: firstImage })
      .eq("id", data.productId);
    if (error) throw new Error(error.message);
    return { updated: true, url: firstImage };
  });

/**
 * One-click OG re-scrape trigger. Facebook exposes a public scrape endpoint
 * (`POST graph.facebook.com?id=<url>&scrape=true`) that refreshes their cache
 * within seconds. Twitter/X has no public re-scrape API — we surface its
 * Card Validator URL for the admin to open manually.
 * Never throws on network failure — a re-scrape miss shouldn't break the UI.
 */
export const pingSocialScrapers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { url: string }) => z.object({ url: z.string().url() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const fbEndpoint = `https://graph.facebook.com/?id=${encodeURIComponent(data.url)}&scrape=true`;
    let facebook: { ok: boolean; status: number; message?: string } = { ok: false, status: 0 };
    try {
      const res = await fetch(fbEndpoint, { method: "POST" });
      const body = await res.text().catch(() => "");
      facebook = {
        ok: res.ok,
        status: res.status,
        message: res.ok ? "Cache refreshed" : body.slice(0, 200),
      };
    } catch (e) {
      facebook = { ok: false, status: 0, message: (e as Error).message };
    }
    const twitterValidator = `https://cards-dev.twitter.com/validator?url=${encodeURIComponent(data.url)}`;
    return { facebook, twitterValidator };
  });

const draftContentSchema = z.object({
  product_id: z.string().uuid(),
  faq: z
    .array(z.object({ q: z.string().min(1).max(300), a: z.string().min(1).max(1200) }))
    .max(12)
    .nullable(),
  pillars: z
    .object({
      iman: z.string().max(400).nullable().optional(),
      leadership: z.string().max(400).nullable().optional(),
      workrate: z.string().max(400).nullable().optional(),
      ikhlas: z.string().max(400).nullable().optional(),
      respect: z.string().max(400).nullable().optional(),
    })
    .strict()
    .nullable(),
});

/** Save draft FAQ + pillars into the admin-only product_seo_drafts table
 *  (RLS: admins only). The public storefront never sees drafts. */
export const upsertProductDraftContent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => draftContentSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    // SEO drafts are independent of customer-input drafts.
    const empty = !data.faq && !data.pillars;
    if (empty) {
      const { error } = await supabaseAdmin.from("product_seo_drafts").delete().eq("product_id", data.product_id);
      if (error) throw new Error(error.message);
      return { ok: true, cleared: true };
    }
    const { error } = await supabaseAdmin.from("product_seo_drafts").upsert({
      product_id: data.product_id,
      faq: data.faq,
      pillars: data.pillars,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    return { ok: true, cleared: false };
  });

/** Read the current draft for a product (admin-only via RLS + service role). */
export const getProductDraftContent = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { product_id: string }) =>
    z.object({ product_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { data: row } = await supabaseAdmin
      .from("product_seo_drafts")
      .select("*")
      .eq("product_id", data.product_id)
      .maybeSingle();
    return row ?? null;
  });

/** A configuration draft is private until a separate, revision-checked publish. */
export const getStoreProductInputDraft = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ product_id: z.string().uuid() }).strict().parse(d))
  .handler(async ({ data, context }) => {
    await assertStaff(context.supabase, context.userId, ["admin", "store_manager"]);
    const { data: row, error } = await supabaseAdmin
      .from("store_product_input_drafts")
      .select("draft, revision")
      .eq("product_id", data.product_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return row;
  });

export const saveStoreProductInputDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      product_id: z.string().uuid(),
      expected_revision: z.string().uuid().nullable(),
      draft: productInputDraftSchema,
    }).strict().parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { data: product, error: productError } = await supabaseAdmin
      .from("products").select("id, slug").eq("id", data.product_id).maybeSingle();
    if (productError) throw new Error(productError.message);
    if (!product) throw new Error("Product not found");
    const draft = product.slug === "ilwir-obsidian-energy"
      ? assertObsidianProductInput(data.draft)
      : parseProductInputDraft(data.draft);
    const { data: revision, error } = await supabaseAdmin.rpc("save_store_product_input_draft", {
      _product_id: data.product_id,
      _expected_slug: product.slug,
      _expected_revision: data.expected_revision as string,
      _draft: draft,
      _actor_user_id: userId,
    });
    if (error) throw new Error(error.message);
    await auditSafe({
      actorUserId: userId, action: "store.product_input_draft_save",
      targetTable: "products", targetId: data.product_id,
      metadata: { draft_revision: revision },
    });
    return { revision: revision as string };
  });

export const publishStoreProductInputDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      product_id: z.string().uuid(),
      expected_revision: z.string().uuid(),
    }).strict().parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { data: product, error: productError } = await supabaseAdmin
      .from("products").select("id, slug").eq("id", data.product_id).maybeSingle();
    if (productError) throw new Error(productError.message);
    if (!product) throw new Error("Product not found");
    const { data: draftRow, error: draftError } = await supabaseAdmin
      .from("store_product_input_drafts")
      .select("draft, revision")
      .eq("product_id", data.product_id).maybeSingle();
    if (draftError) throw new Error(draftError.message);
    if (!draftRow || draftRow.revision !== data.expected_revision) {
      throw new Error("Product input draft changed; reload before publishing");
    }
    const draft = product.slug === "ilwir-obsidian-energy"
      ? assertObsidianProductInput(draftRow.draft)
      : parseProductInputDraft(draftRow.draft);
    const { data: published, error } = await supabaseAdmin.rpc("publish_store_product_input_draft", {
      _product_id: data.product_id,
      _expected_slug: product.slug,
      _expected_revision: data.expected_revision,
      _actor_user_id: userId,
    });
    if (error) throw new Error(error.message);
    await auditSafe({
      actorUserId: userId, action: "store.product_input_publish",
      targetTable: "products", targetId: data.product_id,
      metadata: {
        schema_version: draft.version,
        published_revision: published && typeof published === "object" && !Array.isArray(published)
          ? published.revision
          : null,
      },
    });
    return published;
  });

/** List every product with a pending draft — used for the admin filter tab. */
export const listPendingDraftProductIds = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { data } = await supabaseAdmin.from("product_seo_drafts").select("product_id");
    return (data ?? []).map((r: any) => r.product_id as string);
  });

/** Copy the admin-only draft into the live `faq` / `pillars` columns that
 *  the public storefront reads. Draft row is deleted on success. */
export const publishProductContent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { data: row } = await supabaseAdmin
      .from("products")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (!row) throw new Error("Product not found");
    const { data: draft } = await supabaseAdmin
      .from("product_seo_drafts")
      .select("*")
      .eq("product_id", data.id)
      .maybeSingle();
    if (!draft) throw new Error("No draft to publish");
    const faqDraft = Array.isArray((draft as any).faq) ? (draft as any).faq : null;
    const pillarsDraft =
      (draft as any).pillars && typeof (draft as any).pillars === "object"
        ? (draft as any).pillars
        : null;
    let cleanPillars: Record<string, string | null> | null = null;
    if (pillarsDraft) {
      cleanPillars = {};
      for (const k of CANONICAL_PILLAR_KEYS) {
        const v = (pillarsDraft as any)[k];
        cleanPillars[k] = typeof v === "string" && v.trim() ? v.trim() : null;
      }
      if (!Object.values(cleanPillars).some(Boolean)) cleanPillars = null;
    }
    const { data: updated, error } = await supabaseAdmin
      .from("products")
      .update({
        faq: faqDraft,
        pillars: cleanPillars,
      })
      .eq("id", data.id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    const { error: clearError } = await supabaseAdmin.from("product_seo_drafts").delete().eq("product_id", data.id);
    if (clearError) throw new Error(clearError.message);
    await auditSafe({
      actorUserId: userId,
      action: "store.product_content_publish",
      targetTable: "products",
      targetId: data.id,
      before: row,
      after: updated,
    });
    return updated;
  });

/** Server-side product-image validation. Fetches the URL, checks size and
 *  parses PNG/JPEG headers for dimensions, then reports OG/Twitter fitness
 *  (min 600×315 ideal 1200×630, aspect near 1.91:1, ≤ 8 MB). */
export const validateProductImage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { url: string }) => z.object({ url: z.string().url() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const warnings: string[] = [];
    const errors: string[] = [];
    let width = 0,
      height = 0,
      bytes = 0,
      contentType = "";

    try {
      const { assertSafeUrl } = await import("@/lib/ssrf-guard.server");
      await assertSafeUrl(data.url);
    } catch (e: any) {
      errors.push(`URL blocked by SSRF security guard: ${e?.message ?? "untrusted address"}`);
      return { ok: false, width, height, bytes, contentType, warnings, errors };
    }

    try {
      const res = await fetch(data.url, { headers: { Range: "bytes=0-131071" } });
      if (!res.ok && res.status !== 206) {
        errors.push(`Image not reachable (HTTP ${res.status}).`);
        return { ok: false, width, height, bytes, contentType, warnings, errors };
      }
      contentType = res.headers.get("content-type") ?? "";
      const cl =
        res.headers.get("content-range")?.split("/")?.[1] ??
        res.headers.get("content-length") ??
        "0";
      bytes = Number(cl) || 0;
      const buf = new Uint8Array(await res.arrayBuffer());
      // PNG: 89 50 4E 47 0D 0A 1A 0A ... IHDR at offset 16
      if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
        const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
        width = dv.getUint32(16);
        height = dv.getUint32(20);
      }
      // JPEG: FF D8 ... walk segments to SOFx
      else if (buf[0] === 0xff && buf[1] === 0xd8) {
        let i = 2;
        while (i < buf.length - 9) {
          if (buf[i] !== 0xff) {
            i++;
            continue;
          }
          const marker = buf[i + 1];
          const len = (buf[i + 2] << 8) | buf[i + 3];
          // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
          if (
            (marker >= 0xc0 && marker <= 0xc3) ||
            (marker >= 0xc5 && marker <= 0xc7) ||
            (marker >= 0xc9 && marker <= 0xcb) ||
            (marker >= 0xcd && marker <= 0xcf)
          ) {
            height = (buf[i + 5] << 8) | buf[i + 6];
            width = (buf[i + 7] << 8) | buf[i + 8];
            break;
          }
          i += 2 + len;
        }
      } else if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46) {
        // RIFF/WEBP — dims parsing is variable; skip strict check.
        contentType = contentType || "image/webp";
      } else {
        errors.push("Unsupported image format — use JPEG, PNG, or WebP.");
      }
    } catch (e: any) {
      errors.push(`Fetch failed: ${e?.message ?? "unknown error"}`);
      return { ok: false, width, height, bytes, contentType, warnings, errors };
    }
    if (bytes > 8 * 1024 * 1024)
      errors.push(
        `Image is ${(bytes / 1024 / 1024).toFixed(1)} MB — Twitter caps at 5 MB, Facebook at 8 MB.`,
      );
    else if (bytes > 5 * 1024 * 1024)
      warnings.push(
        `Image is ${(bytes / 1024 / 1024).toFixed(1)} MB — Twitter caps at 5 MB, larger cards may be dropped.`,
      );
    if (width && height) {
      if (width < 200 || height < 200)
        errors.push(`Image is ${width}×${height} — too small for social preview (min 200×200).`);
      else if (width < 600 || height < 315)
        warnings.push(
          `Image is ${width}×${height} — below Facebook recommended 1200×630. Cards may look pixelated.`,
        );
      const ratio = width / height;
      if (ratio < 1.5 || ratio > 2.4)
        warnings.push(
          `Aspect ratio ${ratio.toFixed(2)}:1 — OG/Twitter prefer 1.91:1 (e.g. 1200×630). Card may be cropped.`,
        );
    } else if (!errors.length) {
      warnings.push("Could not read image dimensions — validation partial.");
    }
    return { ok: errors.length === 0, width, height, bytes, contentType, warnings, errors };
  });

/** One-click SEO audit — returns per-field issues so the admin sees exactly
 *  what to fix (title/description length, keyword count, FAQ completeness,
 *  canonical pillar presence, missing images). */
export const auditProductSeo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { data: p } = await supabaseAdmin
      .from("products")
      .select("*, product_images(url)")
      .eq("id", data.id)
      .maybeSingle();
    if (!p) throw new Error("Product not found");
    const meta: any = (p as any).metadata ?? {};
    const issues: Array<{ field: string; severity: "error" | "warn"; message: string }> = [];
    const seoTitle: string = meta.seo_title || "";
    const seoDesc: string = meta.seo_description || "";
    const keywords: string[] = Array.isArray(meta.seo_keywords) ? meta.seo_keywords : [];
    const faq: any[] = Array.isArray((p as any).faq) ? (p as any).faq : [];
    const pillars: any = (p as any).pillars ?? {};
    const images: any[] = Array.isArray((p as any).product_images) ? (p as any).product_images : [];

    if (!seoTitle.trim())
      issues.push({
        field: "seo_title",
        severity: "warn",
        message: "Missing SEO title — will fall back to product title.",
      });
    else if (seoTitle.length > 60)
      issues.push({
        field: "seo_title",
        severity: "warn",
        message: `SEO title is ${seoTitle.length} chars (Google truncates >60).`,
      });

    if (!seoDesc.trim())
      issues.push({
        field: "seo_description",
        severity: "warn",
        message: "Missing SEO description — will fall back to description snippet.",
      });
    else if (seoDesc.length > 160)
      issues.push({
        field: "seo_description",
        severity: "warn",
        message: `SEO description is ${seoDesc.length} chars (Google truncates >160).`,
      });
    else if (seoDesc.length < 70)
      issues.push({
        field: "seo_description",
        severity: "warn",
        message: "SEO description is very short (<70 chars) — expand for better SERP snippet.",
      });

    if (keywords.length === 0)
      issues.push({ field: "keywords", severity: "warn", message: "No SEO keywords set." });
    else if (keywords.length < 3)
      issues.push({
        field: "keywords",
        severity: "warn",
        message: `Only ${keywords.length} keyword(s) — aim for 3–8.`,
      });

    if (faq.length === 0)
      issues.push({
        field: "faq",
        severity: "error",
        message: "No FAQ — page won't emit FAQPage JSON-LD (no rich results).",
      });
    else if (faq.length < 3)
      issues.push({
        field: "faq",
        severity: "warn",
        message: `Only ${faq.length} FAQ entry — 3+ recommended for FAQPage eligibility.`,
      });
    faq.forEach((r, i) => {
      const q = (r?.q ?? "").trim();
      const a = (r?.a ?? "").trim();
      if (!q || !a)
        issues.push({
          field: `faq[${i}]`,
          severity: "error",
          message: `FAQ #${i + 1} is missing question or answer.`,
        });
      else if (a.length < 40)
        issues.push({
          field: `faq[${i}]`,
          severity: "warn",
          message: `FAQ #${i + 1} answer is very short (<40 chars).`,
        });
    });

    const missingPillars = CANONICAL_PILLAR_KEYS.filter(
      (k) => !((pillars as any)?.[k] ?? "").trim?.(),
    );
    if (missingPillars.length === 5)
      issues.push({
        field: "pillars",
        severity: "error",
        message: "No pillar copy authored — falling back to generic descriptions.",
      });
    else if (missingPillars.length > 0)
      issues.push({
        field: "pillars",
        severity: "warn",
        message: `Missing pillar copy: ${missingPillars.join(", ")}.`,
      });

    if (images.length === 0)
      issues.push({
        field: "images",
        severity: "error",
        message: "No product image — social share preview will fall back to the site logo.",
      });

    const errorCount = issues.filter((i) => i.severity === "error").length;
    return {
      ok: errorCount === 0,
      issues,
      counts: { errors: errorCount, warnings: issues.length - errorCount },
    };
  });

export const deleteProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    // 021 T046 / FR-021: the admin UI and the MCP tool share one database check and one delete. The RPC locks
    // the row, checks every variant's order history with no sample cap, and writes exactly one audit row with
    // the verified actor. This replaces a count-then-delete that could race an order insert.
    const outcome = await callAdminAggregate<string>(
      supabaseAdmin as unknown as AdminAggregateClient,
      "delete_store_product_if_unordered",
      { p_product_id: data.id, p_actor: userId },
    );
    if (outcome === "not_found") throw new Error("Product not found");
    if (outcome === "has_orders") {
      throw new Error("This product has orders. Archive it instead of deleting.");
    }
    if (outcome !== "deleted") throw new Error("Unexpected delete outcome");
    return { ok: true };
  });

export const archiveProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { data: before } = await supabaseAdmin
      .from("products")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (!before) throw new Error("Product not found");
    const patch = archivePatch(new Date().toISOString());
    const { data: row, error } = await supabaseAdmin
      .from("products")
      .update(patch)
      .eq("id", data.id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    await auditSafe({
      actorUserId: userId,
      action: "store.product_archive",
      targetTable: "products",
      targetId: data.id,
      before,
      after: row,
    });
    return row;
  });

export const restoreProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { data: before } = await supabaseAdmin
      .from("products")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (!before) throw new Error("Product not found");
    const patch = restorePatch();
    const { data: row, error } = await supabaseAdmin
      .from("products")
      .update(patch)
      .eq("id", data.id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    await auditSafe({
      actorUserId: userId,
      action: "store.product_restore",
      targetTable: "products",
      targetId: data.id,
      before,
      after: row,
    });
    return row;
  });

export const duplicateProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { data: source, error: srcErr } = await supabaseAdmin
      .from("products")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (srcErr) throw new Error(srcErr.message);
    if (!source) throw new Error("Product not found");
    const { data: slugs, error: slugErr } = await supabaseAdmin.from("products").select("slug");
    if (slugErr) throw new Error(slugErr.message);
    const taken = new Set((slugs ?? []).map((r: { slug: string }) => r.slug));
    const slug = slugForDuplicate(source.slug, taken);
    const {
      id: _id,
      created_at: _c,
      updated_at: _u,
      version_id: _v,
      draft_of: _d,
      ...rest
    } = source as any;
    const insert = {
      ...rest,
      slug,
      title: `${source.title} (copy)`,
      publish_at: null,
    };
    // AD-2/T012: duplication goes through the product authority so the copy is
    // always a draft (is_active=false / status='draft' / catalog_visible=false)
    // and the write is audited in `store_audit_log`.
    const { createProductDraft } = await import("@/lib/store/product-authority.server");
    const row: any = await createProductDraft(insert, { supabase, userId });
    await auditSafe({
      actorUserId: userId,
      action: "store.product_duplicate",
      targetTable: "products",
      targetId: row.id,
      before: { source_id: source.id, source_slug: source.slug },
      after: { id: row.id, slug: row.slug },
    });
    return row;
  });

const variantSchema = z.object({
  id: z.string().uuid().optional(),
  product_id: z.string().uuid(),
  size: z.string().max(20).nullable().optional(),
  color: z.string().max(40).nullable().optional(),
  sku: z.string().max(80).nullable().optional(),
  gtin: z
    .string()
    .regex(/^\d{8,14}$/, "GTIN must contain 8-14 digits")
    .nullable()
    .optional(),
  mpn: z.string().min(1).max(70).nullable().optional(),
  stock: z.number().int().min(0),
  price_cents: z.number().int().min(0).nullable().optional(),
  // Parcel overrides — null falls back to the product default.
  weight_g: z.number().int().positive().nullable().optional(),
  length_cm: z.number().int().positive().nullable().optional(),
  width_cm: z.number().int().positive().nullable().optional(),
  height_cm: z.number().int().positive().nullable().optional(),
});

export const upsertVariant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => variantSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    // D-01: blank SKU -> NULL (UNIQUE allows many NULLs; "" collides).
    const payload: any = normalizeVariantSku({ ...data });
    if (!payload.id) delete payload.id;
    const { data: row, error } = await supabaseAdmin
      .from("product_variants")
      .upsert(payload)
      .select()
      .single();
    if (error) {
      if (isSkuConflictError(error)) throw new Error(SKU_CONFLICT_MESSAGE);
      throw new Error(error.message);
    }
    return row;
  });

export const deleteVariant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { error } = await supabaseAdmin.from("product_variants").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const addProductImage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { product_id: string; url: string; alt?: string; position?: number }) =>
    z
      .object({
        product_id: z.string().uuid(),
        url: z.string().url(),
        alt: z.string().max(200).optional(),
        position: z.number().int().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    // D-02: never store an image without alt text — default to the product
    // title so publish readiness (`missing_alt`) can clear. Admins edit it in
    // the gallery editor.
    const row: any = { ...data };
    if (!row.alt?.trim()) {
      const { data: product } = await supabaseAdmin
        .from("products")
        .select("title")
        .eq("id", data.product_id)
        .maybeSingle();
      row.alt = resolveImageAlt(null, (product as any)?.title, data.position ?? 1);
    } else {
      row.alt = row.alt.trim();
    }
    const { error } = await supabaseAdmin.from("product_images").insert(row);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const removeProductImage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { error } = await supabaseAdmin.from("product_images").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getProductImageUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { ext: string }) =>
    z.object({ ext: z.string().regex(/^[a-z0-9]{2,5}$/) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const path = `products/img-${crypto.randomUUID()}.${data.ext}`;
    const { data: signed, error } = await supabaseAdmin.storage
      .from("store-assets")
      .createSignedUploadUrl(path);
    if (error) throw new Error(error.message);
    const { data: pub } = supabaseAdmin.storage.from("store-assets").getPublicUrl(path);
    return { signedUrl: signed.signedUrl, token: signed.token, path, publicUrl: pub.publicUrl };
  });

export const updateProductImage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; position?: number; alt?: string | null }) =>
    z
      .object({
        id: z.string().uuid(),
        position: z.number().int().optional(),
        alt: z.string().max(200).nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { id, ...patch } = data;
    if (typeof patch.alt === "string") patch.alt = patch.alt.trim() || null;
    const { error } = await supabaseAdmin.from("product_images").update(patch).eq("id", id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// Per-folder upload policy: enforces the same rules the admin drop-zones
// use (mp4/webm/mov ≤ 50MB for videos, common image types ≤ 25MB for
// everything else) *server-side*, so a tampered client can't sneak past.
const STORE_ASSET_POLICY: Record<
  string,
  { mimes: readonly string[]; maxBytes: number; label: string }
> = {
  "products-video": {
    mimes: ["video/mp4", "video/webm", "video/quicktime"],
    maxBytes: 50 * 1024 * 1024,
    label: "video (MP4/WEBM/MOV, max 50MB)",
  },
};
const DEFAULT_ASSET_POLICY = {
  mimes: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"],
  maxBytes: 25 * 1024 * 1024,
  label: "image (JPEG/PNG/WEBP/GIF/AVIF, max 25MB)",
} as const;

export const getStoreAssetUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { folder: string; ext: string; contentType?: string; size?: number }) =>
    z
      .object({
        folder: z.string().regex(/^[a-z0-9-]{2,40}$/),
        ext: z.string().regex(/^[a-z0-9]{2,5}$/),
        contentType: z.string().min(1).max(120).optional(),
        size: z.number().int().nonnegative().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const policy = STORE_ASSET_POLICY[data.folder] ?? DEFAULT_ASSET_POLICY;
    if (data.contentType && !policy.mimes.includes(data.contentType.toLowerCase())) {
      throw new Error(`Unsupported format for ${policy.label}: ${data.contentType}`);
    }
    if (typeof data.size === "number" && data.size > policy.maxBytes) {
      const mb = (data.size / 1024 / 1024).toFixed(1);
      throw new Error(
        `File too large (${mb}MB) — max ${policy.maxBytes / 1024 / 1024}MB for ${policy.label}`,
      );
    }
    const path = `${data.folder}/${crypto.randomUUID()}.${data.ext}`;
    const { data: signed, error } = await supabaseAdmin.storage
      .from("store-assets")
      .createSignedUploadUrl(path);
    if (error) throw new Error(error.message);
    const { data: pub } = supabaseAdmin.storage.from("store-assets").getPublicUrl(path);
    return { signedUrl: signed.signedUrl, token: signed.token, path, publicUrl: pub.publicUrl };
  });

// ============ ORDERS ============

/** 021 T030: exact count per order status, plus "all", for the filter chips. Head counts transfer no rows. */
async function orderStatusCounts(): Promise<Record<string, number>> {
  const keys = ["all", ...ORDER_STATUSES] as const;
  const entries = await Promise.all(
    keys.map(async (key) => {
      let q = supabaseAdmin.from("orders").select("id", { count: "exact", head: true });
      if (key !== "all") q = q.eq("status", key as any);
      const { count, error } = await q;
      if (error || count == null) throw new Error("Order status counts could not be read.");
      return [key, count] as const;
    }),
  );
  return Object.fromEntries(entries);
}

export const listOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { status?: string; offset?: number; limit?: number } | undefined) =>
    z
      .object({
        status: z.string().optional(),
        offset: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).max(100).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const offset = data.offset ?? 0;
    const limit = data.limit ?? 50;
    let q = supabaseAdmin.from("orders").select("*, order_items(*)", { count: "exact" });
    if (data.status) q = q.eq("status", data.status as any);
    const page = toListPage(await applyStablePage(q, { column: "created_at", offset, limit }), { offset, limit });
    const list = page.rows as any[];

    // Surface each member order's customer tier for the AvatarTier ring. Read
    // admin-side via supabaseAdmin (bypasses the profiles column grants) in one
    // batched IN fetch — never widening a client select onto a revoked column.
    const ids = distinctOrderUserIds(list);
    const profileMap: Record<string, OrderCustomerProfile> = {};
    if (ids.length) {
      const { data: profs } = await supabaseAdmin
        .from("profiles")
        .select("id, display_tier, avatar_url, display_name")
        .in("id", ids);
      for (const p of (profs ?? []) as any[]) {
        profileMap[p.id] = {
          display_tier: p.display_tier ?? null,
          avatar_url: p.avatar_url ?? null,
          display_name: p.display_name ?? null,
        };
      }
    }

    // Attach refund drift status (S-R14, FR-048)
    const orderIds = list.map((o) => o.id).filter(Boolean);
    if (orderIds.length) {
      try {
        const { reconcileRefundState } = await import("@/lib/refund/reconcile");
        const driftResult = await reconcileRefundState(supabaseAdmin as any, orderIds);
        const driftMap = new Map(driftResult.drifts.map((d) => [d.orderId, d]));
        for (const o of list) {
          const drift = driftMap.get(o.id);
          if (drift) {
            o.has_refund_drift = true;
            o.refund_drift_type = drift.driftType;
            o.refund_drift_message = drift.message;
          } else {
            o.has_refund_drift = false;
          }
        }
      } catch (e) {
        // Best-effort drift lookup, never fail listOrders
      }
    }

    return {
      ...page,
      rows: attachCustomerTier(list, profileMap),
      status_counts: await orderStatusCounts(),
    };
  });

export const updateOrderStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; status: string; notes?: string; tracking_number?: string }) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.string().min(1).max(40),
        notes: z.string().max(1000).optional(),
        tracking_number: z.string().trim().max(120).optional(),
        // Carrier + link land in columns added by migration 20260828170000 and
        // are written separately below, so an un-applied migration cannot
        // reject the status change itself.
        carrier: z.string().trim().max(60).optional(),
        tracking_url: z.string().trim().max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "super_admin", "store_manager"]);
    return updateOrderStatusCore(supabaseAdmin, data, { userId, supabase });
  });

/**
 * Hermetic core of `updateOrderStatus` (PACKET-A1).
 *
 * All database access goes through the injected `adminClient` so unit tests
 * can supply a mocked client without a live database. In production the
 * handler passes the real `supabaseAdmin`, so behaviour is identical to the
 * previous inline implementation plus the optimistic-concurrency CAS guard.
 *
 * CAS: the `orders.update` filters by BOTH `.eq("id", ...)` AND
 * `.eq("status", prevStatus)`. If a concurrent writer changed the status
 * between the pre-read and the update, 0 rows match and we throw
 * ORDER_STATUS_CONFLICT instead of blindly overwriting the state machine.
 */
export async function updateOrderStatusCore(
  adminClient: any,
  data: { id: string; status: string; notes?: string; tracking_number?: string; carrier?: string; tracking_url?: string },
  context: { userId: string; supabase?: any },
): Promise<{ ok: true }> {
  const { userId } = context;

  // Staff check via the INJECTED client (mirrors assertStaff with the same
  // allowed roles, including the admin -> super_admin expansion). assertStaff
  // itself reads via the global supabaseAdmin and is kept intact for the
  // handler path above; the core must not touch the global so tests stay
  // hermetic.
  const allowed = ["admin", "super_admin", "store_manager"] as const;
  const { data: roleRows, error: roleErr } = await adminClient
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (roleErr) throw new Error(roleErr.message);
  const roles = ((roleRows ?? []) as any[]).map((r: any) => r.role);
  const effectiveAllowed = new Set<string>(allowed as unknown as string[]);
  if (effectiveAllowed.has("admin")) {
    effectiveAllowed.add("super_admin");
  }
  if (!roles.some((r: string) => effectiveAllowed.has(r))) {
    throw new Error("Staff access required");
  }

  const { data: prev } = await adminClient
    .from("orders")
    .select("status, tracking_number, commerce_quote")
    .eq("id", data.id)
    .maybeSingle();
  if (!prev) throw new Error("Order not found");

  // C2-02: a digital-only order cannot carry a carrier or tracking number, and a
  // tracking link must be https. Refused before any write, so the order is untouched.
  const shipmentRefusal = shipmentWriteRefusal({
    commerceQuote: (prev as any).commerce_quote,
    carrier: data.carrier,
    tracking_number: data.tracking_number,
    tracking_url: data.tracking_url,
  });
  if (shipmentRefusal) throw new Error(shipmentRefusal.message);

  // The state machine is enforced HERE, not in the admin screen. Until now
  // this handler took any value the Postgres enum accepted, so cancelled ->
  // paid, refunded -> paid and pending -> delivered all wrote through. The UI
  // never offered those, which is precisely why it was not a boundary: a
  // stale tab, a retry, a script or two admins on the same order all arrive
  // straight here.
  const transition = checkOrderTransition((prev as any).status, data.status);
  if (!transition.ok) throw new Error(transition.reason);
  if (data.status === "paid" && (prev as any).status !== "paid") {
    throw new Error("Payment must be verified through the provider or reviewed receipt before marking an order paid");
  }
  // D3-F4: `refunded` is NOT reachable through the generic fulfilment mutation.
  // The transition graph allows refund_requested -> refunded, which let a caller
  // mark an order refunded with no provider refund, no commission reversal and no
  // restock — and `refunded` is terminal, so the lie could never be corrected.
  // Refunds must go through the payment refund workflow, which verifies the
  // provider, writes the payment row, reverses commission and restocks.
  if (data.status === "refunded") {
    throw new Error(
      "Refunds must go through the refund workflow (store_refund_order or the admin Refund action) so the provider refund, commission reversal and restock all run. The fulfilment path cannot mark an order refunded.",
    );
  }

  const update: any = { status: data.status };
  if (data.notes !== undefined) update.notes = data.notes;
  if (data.tracking_number !== undefined && data.tracking_number !== "") {
    update.tracking_number = data.tracking_number;
  }
  const { data: order, error } = await adminClient
    .from("orders")
    .update(update)
    .eq("id", data.id)
    .eq("status", (prev as any).status)
    .select("user_id, status, tracking_number")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!order && !error) {
    throw new Error("ORDER_STATUS_CONFLICT: Order status was modified concurrently. Please refresh.");
  }

  // A bare tracking number is not actionable: the customer cannot tell which
  // courier it belongs to. Recorded separately so a missing column degrades
  // to "no carrier recorded" rather than failing the whole transition.
  if (data.carrier !== undefined || data.tracking_url !== undefined) {
    await stampOrderShipment(adminClient as any, data.id, {
      carrier: data.carrier,
      tracking_url: data.tracking_url,
    });
  }
  if (order) {
    // Audit + customer notify live in order-status-side-effects.ts so the
    // S-A02 chain is unit-provable without a database. Behaviour unchanged.
    const { recordOrderStatusSideEffects } = await import("@/lib/order-status-side-effects");
    const sideEffects = await recordOrderStatusSideEffects(adminClient as any, {
      orderId: data.id,
      actorId: userId,
      prevStatus: (prev as any)?.status ?? null,
      prevTrackingNumber: (prev as any)?.tracking_number ?? null,
      nextStatus: data.status,
      trackingNumber: update.tracking_number,
      userId: (order.user_id as string | null) ?? null,
    });
    void sideEffects;
  }
  return { ok: true };
}

export const getMyOrderTimeline = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { order_id: string }) => z.object({ order_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: order } = await supabase
      .from("orders")
      .select("id, user_id, status, created_at, tracking_number")
      .eq("id", data.order_id)
      .maybeSingle();
    if (!order || order.user_id !== userId) throw new Error("Order not found");

    const { data: rows } = await supabaseAdmin
      .from("store_audit_log")
      .select("action, before, after, created_at")
      .eq("entity", "order")
      .eq("entity_id", data.order_id)
      .eq("action", "order_status_change")
      .order("created_at", { ascending: true });

    const events = [
      { status: "created", at: order.created_at as string, tracking_number: null as string | null },
      ...(rows ?? []).map((r: any) => ({
        status: (r.after?.status as string) ?? "updated",
        at: r.created_at as string,
        tracking_number: (r.after?.tracking_number as string | null) ?? null,
      })),
    ];
    return {
      current: order.status as string,
      tracking_number: (order as any).tracking_number as string | null,
      events,
    };
  });

// ============ ORDER DETAIL (ADMIN) ============

export const recordOrderItemManufacturing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { item_id: string; action: "start_printing" | "inspect_blank";
    unused?: boolean; unprinted?: boolean; sellable?: boolean }) => z.object({
    item_id: z.string().uuid(),
    action: z.enum(["start_printing", "inspect_blank"]),
    unused: z.boolean().optional(), unprinted: z.boolean().optional(), sellable: z.boolean().optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await assertStaff(context.supabase, context.userId, ["admin", "store_manager"]);
    const { data: result, error } = await supabaseAdmin.rpc("record_store_item_manufacturing" as any, {
      _actor: context.userId, _item_id: data.item_id, _action: data.action,
      _unused: data.unused === true, _unprinted: data.unprinted === true,
      _sellable: data.sellable === true,
    } as any);
    if (error) {
      const messages: Record<string, string> = {
        MANUFACTURING_STATE_UNKNOWN: "This older item needs a manual manufacturing review.",
        MANUFACTURING_ORDER_NOT_ELIGIBLE: "This order can no longer start manufacturing or blank inspection.",
        ITEM_ALREADY_INSPECTED_FOR_RETURN: "This blank was already inspected for return.",
        PRINTED_ITEM_NOT_RESTOCKABLE: "Printing has started; this item cannot return to sellable stock.",
        BLANK_INSPECTION_ATTESTATION_REQUIRED: "Confirm unused, unprinted and sellable before inspection.",
        MANUFACTURING_SNAPSHOT_MISMATCH: "The saved order details need staff review.",
        MANUFACTURING_PRINT_MODE_UNSUPPORTED: "This item has no approved printing mode.",
      };
      throw new Error(Object.entries(messages).find(([code]) => error.message.includes(code))?.[1]
        ?? "Could not record manufacturing. Refresh the order and try again.");
    }
    return result as { already: boolean; action: string; item_id: string };
  });

export const getOrderDetailAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { order_id: string }) =>
    z.object({ order_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);

    const { data: order, error: oErr } = await supabaseAdmin
      .from("orders")
      .select("*, order_items(*)")
      .eq("id", data.order_id)
      .maybeSingle();
    if (oErr) throw new Error(oErr.message);
    if (!order) throw new Error("Order not found");

    const [paymentsRes, notesRes, timelineRes, deliveryRes] = await Promise.all([
      supabaseAdmin
        .from("payments")
        .select("*")
        .eq("order_id", data.order_id)
        .order("created_at", { ascending: false }),
      supabaseAdmin
        .from("order_notes" as any)
        .select("*")
        .eq("order_id", data.order_id)
        .order("created_at", { ascending: false }) as any,
      supabaseAdmin
        .from("store_audit_log")
        .select("action, before, after, created_at")
        .eq("entity", "order")
        .eq("entity_id", data.order_id)
        .eq("action", "order_status_change")
        .order("created_at", { ascending: true }),
      supabaseAdmin
        .from("store_paid_delivery_jobs" as any)
        .select("id,kind,status,attempts,next_attempt_at,last_error")
        .eq("order_id", data.order_id)
        .order("created_at", { ascending: true }),
    ]);

    // DuitNow manual payments store the receipt in the private `manual-payments`
    // bucket, with its object path kept in `provider_ref`. Mint a short-lived
    // signed URL so the store manager can eyeball the proof before confirming
    // payment. Fail-closed: any error just leaves receipt_url null (never throws).
    const payments = await Promise.all(
      (paymentsRes.data ?? []).map(async (p: any) => {
        if (p?.provider !== "duitnow" || !p?.provider_ref) return p;
        if (/^https?:\/\//i.test(p.provider_ref)) return { ...p, receipt_url: p.provider_ref };
        try {
          const { data: signed } = await supabaseAdmin.storage
            .from("manual-payments")
            .createSignedUrl(p.provider_ref, 60 * 60);
          return { ...p, receipt_url: signed?.signedUrl ?? null };
        } catch {
          return { ...p, receipt_url: null };
        }
      }),
    );

    // order_items records only variant_id, so nothing downstream could tell a
    // jersey from an XP boost. A packing slip that lists a digital Power-Up is
    // asking a human to put a database row in a box; resolve the kind once here
    // rather than in every consumer.
    const variantIds = Array.from(
      new Set(((order as any).order_items ?? []).map((i: any) => i?.variant_id).filter(Boolean)),
    );
    const kindByVariant = new Map<string, string>();
    if (variantIds.length) {
      const { data: variants } = await supabaseAdmin
        .from("product_variants")
        .select("id, products:product_id(product_kind)")
        .in("id", variantIds as string[]);
      for (const v of (variants ?? []) as any[]) {
        const kind = v?.products?.product_kind;
        if (v?.id && typeof kind === "string") kindByVariant.set(v.id, kind);
      }
    }
    const itemsWithKind = ((order as any).order_items ?? []).map((i: any) => ({
      ...i,
      // Unknown kind falls back to physical: shipping something that did not
      // need shipping is recoverable, silently not shipping a jersey is not.
      product_kind: kindByVariant.get(i?.variant_id) ?? "physical",
    }));

    return {
      order: { ...(order as any), order_items: itemsWithKind },
      payments,
      notes: (notesRes as any)?.data ?? [],
      delivery: deliveryRes.error
        ? { state: "unavailable", jobs: [] }
        : { state: "ready", jobs: deliveryRes.data ?? [] },
      timeline: (timelineRes.data ?? []).map((r: any) => ({
        status: r.after?.status ?? "updated",
        tracking_number: r.after?.tracking_number ?? null,
        at: r.created_at as string,
      })),
    } as any;
  });

export const retryPaidDeliveryJobAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { order_id: string; job_id: string }) =>
    z.object({ order_id: z.string().uuid(), job_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.supabase, context.userId, ["admin", "store_manager"]);
    const { data: job, error } = await supabaseAdmin
      .from("store_paid_delivery_jobs" as any)
      .update({
        status: "queued",
        attempts: 0,
        next_attempt_at: new Date().toISOString(),
        lease_id: null,
        lease_until: null,
        last_error: null,
      })
      .eq("id", data.job_id)
      .eq("order_id", data.order_id)
      .eq("status", "failed")
      .select("id")
      .maybeSingle();
    if (error || !job) throw new Error("Failed delivery job was not requeued. Refresh the order and try again.");
    const audit = await supabaseAdmin.from("store_audit_log").insert({
      action: "store_paid_delivery_retry",
      actor: context.userId,
      entity: "order",
      entity_id: data.order_id,
      after: { job_id: data.job_id },
    });
    if (audit.error) throw new Error("Delivery requeued, but audit recording failed. Contact support.");
    return { requeued: true };
  });

export const addOrderNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { order_id: string; body: string; is_internal?: boolean }) =>
    z
      .object({
        order_id: z.string().uuid(),
        body: z.string().min(1).max(2000),
        is_internal: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);

    const { data: user } = await supabaseAdmin.auth.admin.getUserById(userId);
    const authorName =
      user?.user?.user_metadata?.display_name ??
      user?.user?.user_metadata?.full_name ??
      user?.user?.email ??
      "Admin";

    const { error } = await supabaseAdmin.from("order_notes" as any).insert({
      order_id: data.order_id,
      author_id: userId,
      author_name: authorName,
      body: data.body,
      is_internal: data.is_internal ?? true,
    } as any);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const cancelOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { order_id: string; reason?: string; restock?: boolean }) =>
    z
      .object({
        order_id: z.string().uuid(),
        reason: z.string().max(500).optional(),
        // Opt-in restock (Shopify-style): return this order's units to sellable
        // stock. Never automatic — the admin confirms the goods are back.
        restock: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);

    const { data: order, error: oErr } = await supabaseAdmin
      .from("orders")
      .select("id, status, user_id")
      .eq("id", data.order_id)
      .maybeSingle();
    if (oErr) throw new Error(oErr.message);
    if (!order) throw new Error("Order not found");
    // Same graph as updateOrderStatus, so the two entry points cannot disagree
    // about what "cancellable" means. The hand-written checks here covered
    // shipped/delivered/already-cancelled but not refunded, which the graph does.
    if (order.status === "cancelled") {
      throw new Error("Order is already cancelled");
    }
    const cancelCheck = checkOrderTransition(order.status, "cancelled");
    if (!cancelCheck.ok) throw new Error(cancelCheck.reason);

    const prevStatus = order.status;
    const { error: uErr } = await supabaseAdmin
      .from("orders")
      .update({ status: "cancelled" })
      .eq("id", data.order_id);
    if (uErr) throw new Error(uErr.message);

    // Opt-in restock: only when the admin asked AND the units were actually
    // consumed (a paid/packed order decremented stock on paid; a pending order
    // only held a reservation, which its own release trigger already gave back).
    // Latched in the RPC so it can never double-restock.
    let restockError: Error | null = null;
    if (data.restock && (prevStatus === "paid" || prevStatus === "packed")) {
      try {
        await restockOrderItemsOrThrow(supabaseAdmin as any, {
          orderId: data.order_id,
          actorUserId: userId,
          source: "cancel",
        });
      } catch (e) {
        restockError = e instanceof Error ? e : new Error(String(e));
        console.error("[cancelOrder] restock reconciliation required", restockError.message);
      }
    }

    const { error: cancelAuditErr } = await supabaseAdmin.from("store_audit_log").insert({
      actor: userId,
      action: "order_status_change",
      entity: "order",
      entity_id: data.order_id,
      before: { status: prevStatus },
      after: { status: "cancelled", at: new Date().toISOString() },
    } as any);
    // S-A01 class: an audit write must never fail silently — the next
    // "Something went wrong" needs a server-side trail. Non-blocking.
    if (cancelAuditErr) console.error("[cancelOrder] audit insert failed", cancelAuditErr.message);

    if (order.user_id) {
      const cancelBody = data.reason
        ? `Your order has been cancelled. Reason: ${data.reason}`
        : "Your order has been cancelled.";
      // Notify must never fail the cancel itself: the status row above is
      // already written, and a failed push must not turn that into a 500.
      await notifyCustomerBestEffort(supabaseAdmin as any, {
        userId: order.user_id as string,
        type: "order_cancelled",
        title: "Order cancelled",
        body: cancelBody,
        link: "/orders",
        logTag: "cancelOrder",
      });
      try {
        const { notifyUsers } = await import("@/lib/notify.server");
        await notifyUsers({
          userIds: [order.user_id as string],
          category: "general",
          title: "Order cancelled",
          body: cancelBody,
          url: "/orders",
          source: "admin.cancelOrder",
          dedupeKey: `order_cancelled:${data.order_id}`,
        });
      } catch (e) {
        console.warn("[cancelOrder] notify failed", (e as Error).message);
      }
    }

    if (restockError) throw restockError;
    return { ok: true };
  });

// ============ FEATURED ============

export const setFeatured = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { type: string; id: string; value: boolean }) =>
    z
      .object({
        type: z.enum(["club", "session", "tournament"]),
        id: z.string().uuid(),
        value: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const table =
      data.type === "club" ? "clubs" : data.type === "session" ? "sessions" : "tournaments";
    const { data: before } = await supabaseAdmin
      .from(table)
      .select("id, featured")
      .eq("id", data.id)
      .maybeSingle();
    const { error } = await supabaseAdmin
      .from(table)
      .update({ featured: data.value })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    await auditSafe({
      actorUserId: userId,
      action: `${data.type}.set_featured`,
      targetTable: table,
      targetId: data.id,
      before,
      after: { ...(before ?? {}), featured: data.value },
    });
    return { ok: true };
  });

export const listFeaturedCandidates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { type: string }) =>
    z.object({ type: z.enum(["club", "session", "tournament"]) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId);
    const table =
      data.type === "club" ? "clubs" : data.type === "session" ? "sessions" : "tournaments";
    const cols =
      data.type === "club"
        ? "id, name, logo_url, region, member_count, featured"
        : data.type === "session"
          ? "id, title, start_at, venue_name, featured"
          : "id, name, banner_url, starts_at, featured";
    const { data: rows, error } = await supabaseAdmin
      .from(table)
      .select(cols)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

// ============ ANNOUNCEMENTS / BROADCAST ============

export const broadcastAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { title: string; body: string; link?: string }) =>
    z
      .object({
        title: z.string().min(2).max(120),
        body: z.string().min(2).max(2000),
        link: z.string().max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    // call SECURITY DEFINER fn, but use authenticated supabase so auth.uid() is set
    const { data: count, error } = await supabase.rpc("admin_broadcast_notification", {
      _title: data.title,
      _body: data.body,
      _link: data.link ?? undefined,
    });
    if (error) throw new Error(error.message);
    await auditSafe({
      actorUserId: userId,
      action: "announcement.broadcast",
      targetTable: "notifications",
      targetId: null,
      before: null,
      after: {
        title: data.title,
        body: data.body,
        link: data.link ?? null,
        recipient_count: count,
      },
    });
    return { ok: true, count };
  });

// ============ ANALYTICS ============

export type AnalyticsCardStat = {
  key: string;
  value: number;
  ms: number;
  rows: number | null;
  error: string | null;
};

export const getAdminAnalytics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId);
    const since7 = new Date(Date.now() - 7 * 86400000).toISOString();
    // orders_today is the KL business calendar day, not a rolling 24h window
    // (which at 00:05 MYT still counted yesterday as "today").
    const today = businessDayStartIso(new Date());

    async function timed(
      key: string,
      run: () => any,
    ): Promise<{
      key: string;
      res: { count?: number | null; data?: any; error?: any };
      ms: number;
      error: string | null;
    }> {
      const t0 = Date.now();
      try {
        const res = await Promise.resolve(run());
        const ms = Date.now() - t0;
        return { key, res, ms, error: (res as any)?.error?.message ?? null };
      } catch (e: any) {
        return {
          key,
          res: { count: 0, data: [], error: e },
          ms: Date.now() - t0,
          error: e?.message ?? String(e),
        };
      }
    }

    const [users, clubs, sessions, tournaments, orders, paidOrders, openReports, pendingPayments] =
      await Promise.all([
        timed("total_users", () =>
          supabaseAdmin.from("profiles").select("*", { count: "exact", head: true }),
        ),
        timed("total_clubs", () =>
          supabaseAdmin.from("clubs").select("*", { count: "exact", head: true }),
        ),
        timed("sessions_7d", () =>
          supabaseAdmin
            .from("sessions")
            // Never select("*"): sessions.qr_token is column-revoked and a
            // star projection fails the whole query with permission denied.
            // A count needs only one column.
            .select("id", { count: "exact", head: true })
            .gte("created_at", since7),
        ),
        timed("total_tournaments", () =>
          supabaseAdmin.from("tournaments").select("*", { count: "exact", head: true }),
        ),
        timed("orders_today", () =>
          supabaseAdmin
            .from("orders")
            .select("*", { count: "exact", head: true })
            .gte("created_at", today),
        ),
        timed("gmv_7d_cents", () =>
          supabaseAdmin
            .from("orders")
            .select("total_cents")
            .eq("status", "paid")
            .gte("created_at", since7),
        ),
        timed("open_reports", () =>
          supabaseAdmin
            .from("reports")
            .select("*", { count: "exact", head: true })
            .eq("status", "open"),
        ),
        timed("pending_payments", () =>
          supabaseAdmin
            .from("payments")
            .select("*", { count: "exact", head: true })
            .eq("status", "pending_review"),
        ),
      ]);

    const gmv7d = ((paidOrders.res.data ?? []) as any[]).reduce(
      (s, o) => s + (o.total_cents ?? 0),
      0,
    );

    const stats: AnalyticsCardStat[] = [
      {
        key: "total_users",
        value: users.res.count ?? 0,
        ms: users.ms,
        rows: users.res.count ?? null,
        error: users.error,
      },
      {
        key: "total_clubs",
        value: clubs.res.count ?? 0,
        ms: clubs.ms,
        rows: clubs.res.count ?? null,
        error: clubs.error,
      },
      {
        key: "sessions_7d",
        value: sessions.res.count ?? 0,
        ms: sessions.ms,
        rows: sessions.res.count ?? null,
        error: sessions.error,
      },
      {
        key: "total_tournaments",
        value: tournaments.res.count ?? 0,
        ms: tournaments.ms,
        rows: tournaments.res.count ?? null,
        error: tournaments.error,
      },
      {
        key: "orders_today",
        value: orders.res.count ?? 0,
        ms: orders.ms,
        rows: orders.res.count ?? null,
        error: orders.error,
      },
      {
        key: "gmv_7d_cents",
        value: gmv7d,
        ms: paidOrders.ms,
        rows: (paidOrders.res.data ?? []).length,
        error: paidOrders.error,
      },
      {
        key: "open_reports",
        value: openReports.res.count ?? 0,
        ms: openReports.ms,
        rows: openReports.res.count ?? null,
        error: openReports.error,
      },
      {
        key: "pending_payments",
        value: pendingPayments.res.count ?? 0,
        ms: pendingPayments.ms,
        rows: pendingPayments.res.count ?? null,
        error: pendingPayments.error,
      },
    ];

    return kpiServerResult({
      total_users: users.res.count ?? 0,
      total_clubs: clubs.res.count ?? 0,
      sessions_7d: sessions.res.count ?? 0,
      total_tournaments: tournaments.res.count ?? 0,
      orders_today: orders.res.count ?? 0,
      gmv_7d_cents: gmv7d,
      open_reports: openReports.res.count ?? 0,
      pending_payments: pendingPayments.res.count ?? 0,
      stats,
      generated_at: new Date().toISOString(),
    });
  });

// ============ RECENT ACTIVITY ============

export type AdminActivityItem = {
  id: string;
  kind: "order" | "payment" | "report" | "session" | "user" | "store";
  title: string;
  detail?: string | null;
  href?: string | null;
  ts: string;
  tone?: "default" | "warning" | "success" | "danger";
};

export const getRecentActivity = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId);

    const [orders, payments, reports, sessions, profiles, audit] = await Promise.all([
      supabaseAdmin
        .from("orders")
        .select("id, status, total_cents, created_at")
        .order("created_at", { ascending: false })
        .limit(10),
      supabaseAdmin
        .from("payments")
        .select("id, status, amount_cents, created_at")
        .order("created_at", { ascending: false })
        .limit(10),
      supabaseAdmin
        .from("reports")
        .select("id, reason, status, created_at")
        .order("created_at", { ascending: false })
        .limit(10),
      supabaseAdmin
        .from("sessions")
        .select("id, title, created_at")
        .order("created_at", { ascending: false })
        .limit(10),
      supabaseAdmin
        .from("profiles")
        .select("id, display_name, created_at")
        .order("created_at", { ascending: false })
        .limit(10),
      supabaseAdmin
        .from("store_audit_log")
        .select("id, action, entity, created_at")
        .order("created_at", { ascending: false })
        .limit(10)
        .then(
          (r) => r,
          () => ({ data: [] as any[] }),
        ),
    ]);

    const items: AdminActivityItem[] = [];

    for (const o of (orders.data ?? []) as any[]) {
      items.push({
        id: `order:${o.id}`,
        kind: "order",
        title: `Order ${String(o.id).slice(0, 8)} · ${o.status}`,
        detail: typeof o.total_cents === "number" ? `RM ${(o.total_cents / 100).toFixed(2)}` : null,
        href: "/admin/orders",
        ts: o.created_at,
        tone: o.status === "paid" ? "success" : "default",
      });
    }
    for (const p of (payments.data ?? []) as any[]) {
      items.push({
        id: `payment:${p.id}`,
        kind: "payment",
        title: `Payment ${p.status}`,
        detail:
          typeof p.amount_cents === "number" ? `RM ${(p.amount_cents / 100).toFixed(2)}` : null,
        href: "/admin/payments",
        ts: p.created_at,
        tone:
          p.status === "pending_review"
            ? "warning"
            : p.status === "approved"
              ? "success"
              : p.status === "rejected"
                ? "danger"
                : "default",
      });
    }
    for (const r of (reports.data ?? []) as any[]) {
      items.push({
        id: `report:${r.id}`,
        kind: "report",
        title: `Report · ${r.reason ?? "flagged"}`,
        detail: r.status,
        href: "/admin/reports",
        ts: r.created_at,
        tone: r.status === "open" ? "warning" : "default",
      });
    }
    for (const s of (sessions.data ?? []) as any[]) {
      items.push({
        id: `session:${s.id}`,
        kind: "session",
        title: `New session · ${s.title ?? "Untitled"}`,
        href: null,
        ts: s.created_at,
      });
    }
    for (const u of (profiles.data ?? []) as any[]) {
      items.push({
        id: `user:${u.id}`,
        kind: "user",
        title: `New user · ${u.display_name ?? "Unnamed"}`,
        href: "/admin/users",
        ts: u.created_at,
      });
    }
    for (const a of ((audit as any).data ?? []) as any[]) {
      items.push({
        id: `audit:${a.id}`,
        kind: "store",
        title: `Store · ${a.action}`,
        detail: a.entity,
        href: "/admin/store/audit",
        ts: a.created_at,
        tone: String(a.action).includes("fail") ? "danger" : "default",
      });
    }

    items.sort((a, b) => (a.ts < b.ts ? 1 : -1));
    return items.slice(0, 20);
  });

// ============ ONBOARDING FUNNEL HEALTH ============

/**
 * Detect users that reached `onboarding_profile_fields_completed` (or were
 * marked onboarded in `profiles`) but never recorded `onboarding_completed`.
 * Returns counts plus a sample of the offending user_ids so the admin can
 * inspect a specific id in the debug view. Backfill is retired and must not
 * create synthetic completion telemetry.
 */
export const getOnboardingFunnelHealth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId);

    const [completed, pfc, onboardedProfiles] = await Promise.all([
      supabaseAdmin
        .from("analytics_events")
        .select("user_id")
        .eq("name", "onboarding_completed")
        .not("user_id", "is", null),
      supabaseAdmin
        .from("analytics_events")
        .select("user_id")
        .eq("name", "onboarding_profile_fields_completed")
        .not("user_id", "is", null),
      supabaseAdmin.from("profiles").select("id, updated_at, created_at").eq("onboarded", true),
    ]);

    const completedSet = new Set(((completed.data ?? []) as any[]).map((r) => r.user_id));
    const pfcUsers = new Set(((pfc.data ?? []) as any[]).map((r) => r.user_id));
    const onboardedRows = (onboardedProfiles.data ?? []) as any[];

    const missingFromPfc = [...pfcUsers].filter((u) => !completedSet.has(u));
    const missingFromProfiles = onboardedRows
      .filter((p) => !completedSet.has(p.id))
      .map((p) => p.id);

    // Union, deduped — these are the candidates the backfill would touch.
    const missing = Array.from(new Set<string>([...missingFromPfc, ...missingFromProfiles]));

    return {
      completed_user_count: completedSet.size,
      profile_fields_completed_user_count: pfcUsers.size,
      onboarded_profile_count: onboardedRows.length,
      missing_completed_count: missing.length,
      missing_from_profile_fields_completed: missingFromPfc.length,
      missing_from_onboarded_profiles: missingFromProfiles.length,
      sample_missing_user_ids: missing.slice(0, 25),
    };
  });

/**
 * RETIRED — kept only so historic imports do not break. This used to insert
 * synthetic `onboarding_completed` rows for `profiles.onboarded = true` users,
 * which masked the true telemetry coverage gap. It is now a hard no-op that
 * throws. Callers must use `getAdminAccountsTruth` (profiles-based) instead.
 */
export const runOnboardingBackfill = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin"]);
    throw new Error(
      "runOnboardingBackfill is retired. Use getAdminAccountsTruth (profiles.created_at / profiles.onboarded) for real numbers; do not create synthetic onboarding_completed events.",
    );
  });

/**
 * Per-user debug view: every onboarding analytics event the user emitted,
 * plus the localStorage `trackOnce` keys we expect for them. The admin can
 * cross-check with the user's browser if events are mysteriously missing.
 */
export const debugUserOnboarding = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string }) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId);

    const { data: events, error } = await supabaseAdmin
      .from("analytics_events")
      .select("name, props, created_at, session_id, path")
      .eq("user_id", data.userId)
      .like("name", "onboarding%")
      .order("created_at", { ascending: true })
      .limit(500);
    if (error) throw new Error(error.message);

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("id, display_name, onboarded, created_at, updated_at")
      .eq("id", data.userId)
      .maybeSingle();

    const eventNames = new Set((events ?? []).map((e: any) => e.name));
    const trackOnceKeys = [
      {
        key: "onboarding_started",
        ls_key: "ilwir.once.onboarding_started",
        emitted: eventNames.has("onboarding_started"),
      },
      {
        key: `onboarding_completed:${data.userId}`,
        ls_key: `ilwir.once.onboarding_completed:${data.userId}`,
        emitted: eventNames.has("onboarding_completed"),
      },
    ];

    return {
      profile,
      events: events ?? [],
      track_once_keys: trackOnceKeys,
      counts: {
        total: events?.length ?? 0,
        unique_names: eventNames.size,
      },
    };
  });

// ============ SHIPPING RATES ============

export const listShippingRates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { data, error } = await supabaseAdmin
      .from("shipping_rates")
      .select("*")
      .order("region", { ascending: true });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const upsertShippingRate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      id?: string;
      region: string;
      rate_cents: number;
      free_above_cents?: number | null;
      currency?: string;
      label?: string | null;
    }) =>
      z
        .object({
          id: z.string().uuid().optional(),
          region: z.string().min(1).max(8),
          rate_cents: z.number().int().min(0),
          free_above_cents: z.number().int().min(0).nullable().optional(),
          currency: z.string().min(3).max(8).optional(),
          label: z.string().max(120).nullable().optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const row: any = {
      region: data.region.toUpperCase(),
      rate_cents: data.rate_cents,
      free_above_cents: data.free_above_cents ?? null,
      currency: data.currency ?? "MYR",
      label: data.label ?? null,
    };
    if (data.id) row.id = data.id;
    const { data: out, error } = await supabaseAdmin
      .from("shipping_rates")
      .upsert(row)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return out;
  });

export const deleteShippingRate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { error } = await supabaseAdmin.from("shipping_rates").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const assignOrderShipping = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { order_id: string; shipping_rate_id: string | null }) =>
    z
      .object({
        order_id: z.string().uuid(),
        shipping_rate_id: z.string().uuid().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);

    const { data: order, error: oErr } = await supabaseAdmin
      .from("orders")
      .select("id, subtotal_cents, currency")
      .eq("id", data.order_id)
      .maybeSingle();
    if (oErr) throw new Error(oErr.message);
    if (!order) throw new Error("Order not found");

    let shipping_cents = 0;
    let currency = order.currency ?? "MYR";

    if (data.shipping_rate_id) {
      const { data: rate, error: rErr } = await supabaseAdmin
        .from("shipping_rates")
        .select("id, rate_cents, free_above_cents, currency")
        .eq("id", data.shipping_rate_id)
        .maybeSingle();
      if (rErr) throw new Error(rErr.message);
      if (!rate) throw new Error("Shipping rate not found");
      currency = rate.currency ?? currency;
      if (rate.free_above_cents != null && (order.subtotal_cents ?? 0) >= rate.free_above_cents) {
        shipping_cents = 0;
      } else {
        shipping_cents = rate.rate_cents ?? 0;
      }
    }

    const total_cents = (order.subtotal_cents ?? 0) + shipping_cents;
    const { data: updated, error: uErr } = await supabaseAdmin
      .from("orders")
      .update({
        shipping_rate_id: data.shipping_rate_id,
        shipping_cents,
        currency,
        total_cents,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.order_id)
      .select("*")
      .single();
    if (uErr) throw new Error(uErr.message);
    return updated;
  });

// ============ PAYMENT STATUS ============

export function assertManualPaymentApproval(
  payment: { provider?: string | null; status?: string | null; provider_ref?: string | null; order_id?: string | null; amount_cents?: number | null; currency?: string | null },
  order: { status?: string | null; total_cents?: number | null; currency?: string | null } | null,
): void {
  const isManualProvider = payment.provider === "duitnow" || payment.provider === "whatsapp";
  if (!isManualProvider || payment.status !== "pending_review" ||
      !payment.provider_ref?.trim() || !payment.order_id ||
      order?.status !== "pending_review" ||
      typeof payment.amount_cents !== "number" || !Number.isInteger(payment.amount_cents) || payment.amount_cents <= 0 ||
      payment.amount_cents !== order.total_cents || payment.currency !== order.currency) {
    throw new Error("Receipt and payment/order amount must be verified before approval");
  }
}

async function finishManualPaymentApproval(payment: { order_id: string | null; user_id?: string | null; amount_cents?: number | null; currency?: string | null }, actorId: string) {
  if (!payment.order_id) throw new Error("Payment is not linked to an order");
  const orderId = payment.order_id;
  const updatePaidOrder = (values: { status: "paid"; paid_at?: string }) => supabaseAdmin
    .from("orders")
    // paid_at exists only after the forward migration; generated types lag it.
    .update(values as any)
    .eq("id", orderId)
    .eq("status", "pending_review")
    .select("id")
    .maybeSingle();
  let { data: changed, error: paidError } = await updatePaidOrder({
    status: "paid", paid_at: new Date().toISOString(),
  });
  if (paidError && ["42703", "PGRST204"].includes(paidError.code ?? "")) {
    ({ data: changed, error: paidError } = await updatePaidOrder({ status: "paid" }));
  }
  if (paidError) throw new Error(`ORDER_PAYMENT_RECONCILIATION_REQUIRED: ${paidError.message}`);
  if (!changed) throw new Error("ORDER_STATUS_CONFLICT: Payment succeeded but order changed; reconcile before fulfilment");

  // Activate bound competition entries (flex_entry / league_entry / tournament_entry)
  // and alert admins if any M5 license-code entitlement entered `awaiting_code` (T015, T104, T113).
  try {
    const {
      fulfilOrderCompetitionEntitlement,
      checkAwaitingLicenseCodesAlert,
    } = await import("@/lib/order-paid-fulfilment.server");
    await fulfilOrderCompetitionEntitlement(orderId, null, null, actorId);
    await checkAwaitingLicenseCodesAlert(orderId);
  } catch (fulfilErr) {
    console.warn("[finishManualPaymentApproval] post-paid fulfilment check warning", (fulfilErr as Error).message);
    if (String((fulfilErr as Error).message ?? "").includes("[competition_entitlement_failed]")) {
      throw fulfilErr;
    }
  }
  try {
    const { recordStoreEvent } = await import("@/lib/store-events.server");
    await recordStoreEvent({
      event: "payment_success",
      order_id: payment.order_id,
      user_id: payment.user_id ?? null,
      amount_cents: payment.amount_cents ?? null,
      currency: payment.currency ?? null,
      mode: "live",
      event_id: payment.order_id,
    });
  } catch (e) {
    console.warn("[updatePaymentStatus] store_events(paid) failed", (e as Error).message);
  }
  try {
    const { notifyAdmins } = await import("@/lib/notify-admins.server");
    await notifyAdmins({
      title: "Order paid",
      body: "A DuitNow receipt was approved. Open the order to fulfil it.",
      url: `/admin/orders/${payment.order_id}`,
      dedupeKey: `admin_store_sale:${payment.order_id}`,
      event: "admin_store_sale",
      source: "admin.approveManualPayment",
      alsoEmail: true,
    });
  } catch (e) {
    console.warn("[updatePaymentStatus] admin alert failed", (e as Error).message);
  }
}

export const listOrderPayments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { order_id: string }) => z.object({ order_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    const { data: rows, error } = await supabaseAdmin
      .from("payments")
      .select("*")
      .eq("order_id", data.order_id)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const updatePaymentStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; status: string; provider_ref?: string; restock?: boolean }) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(["pending", "succeeded", "failed", "refunded", "pending_review"]),
        provider_ref: z.string().max(200).optional(),
        // Opt-in restock on refund (Shopify-style) — admin confirms goods are back.
        restock: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => updatePaymentStatusCore(data, {
    userId: context.userId,
    supabase: context.supabase,
  }));

export async function updatePaymentStatusCore(
  data: { id: string; status: "pending" | "succeeded" | "failed" | "refunded" | "pending_review"; provider_ref?: string; restock?: boolean },
  context: { userId: string; supabase: any; providerRefundVerified?: boolean },
): Promise<{ ok: true }> {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    if (data.status === "succeeded" || data.status === "refunded") {
      await assertAdmin(supabase, userId);
    }
    // Read the prior status first so the write below is a compare-and-set.
    // Without it, two staff refunding at once — or one double-click — each ran
    // the refund side effects (restock, commission reversal) a second time.
    const { data: priorPayment, error: priorError } = await supabaseAdmin
      .from("payments")
      .select("status, provider, provider_ref, order_id, user_id, amount_cents, currency")
      .eq("id", data.id)
      .maybeSingle();
    if (priorError) throw new Error(priorError.message);
    if (!priorPayment) throw new Error("This payment could not be found.");
    const previousStatus = (priorPayment as any).status as typeof data.status;
    if (previousStatus === data.status) {
      // The payment CAS may have won while the subsequent order update failed.
      // Reconcile ONLY a receipt-bound manual payment; do not touch a closed
      // order or invent a new provider success on retry.
      if (
        data.status === "succeeded" &&
        (String(priorPayment.provider) === "duitnow" || String(priorPayment.provider) === "whatsapp") &&
        priorPayment.order_id
      ) {
        const { data: pendingOrder, error: pendingErr } = await supabaseAdmin
          .from("orders")
          .select("status, total_cents, currency")
          .eq("id", priorPayment.order_id)
          .maybeSingle();
        if (pendingErr) throw new Error(pendingErr.message);
        if (pendingOrder?.status === "paid") {
          // A prior approval may have paid the order before fulfilment failed.
          // Recheck the original manual evidence before converging that effect.
          assertManualPaymentApproval(
            { ...priorPayment, status: "pending_review" },
            { ...pendingOrder, status: "pending_review" },
          );
          const { fulfilOrderCompetitionEntitlement } = await import("@/lib/order-paid-fulfilment.server");
          await fulfilOrderCompetitionEntitlement(priorPayment.order_id, null, data.id, userId);
          return { ok: true };
        }
        assertManualPaymentApproval({ ...priorPayment, status: "pending_review" }, pendingOrder);
        await finishManualPaymentApproval(priorPayment, userId);
        if (priorPayment.user_id) {
          await notifyCustomerBestEffort(supabaseAdmin as any, {
            userId: priorPayment.user_id, type: "payment_update", title: "Payment succeeded",
            body: "Your payment was marked as succeeded.", link: "/orders", logTag: "updatePaymentStatus",
          });
          try {
            const { notifyUsers } = await import("@/lib/notify.server");
            await notifyUsers({
              userIds: [priorPayment.user_id], category: "general",
              title: "Payment succeeded", body: "Your payment was marked as succeeded.",
              url: "/orders", source: "admin.updatePaymentStatus",
              dedupeKey: `payment_status:${data.id}:succeeded`,
            });
          } catch (e) {
            console.warn("[updatePaymentStatus] retry notify failed", (e as Error).message);
          }
        }
        return { ok: true };
      }
      throw new Error(`This payment is already marked ${data.status}. No change was made.`);
    }
    if (previousStatus === "refunded" || (previousStatus === "succeeded" && data.status !== "refunded")) {
      throw new Error("Verified payment state cannot be changed by a staff status edit");
    }
    if (data.provider_ref !== undefined && !(data.status === "refunded" && context.providerRefundVerified === true)) {
      throw new Error("Receipt reference is immutable through payment status edits");
    }
    if (data.status === "succeeded") {
      if (data.provider_ref !== undefined) throw new Error("Receipt reference cannot be replaced during approval");
      if (!priorPayment.order_id) throw new Error("Receipt and payment/order amount must be verified before approval");
      const { data: order, error: orderError } = await supabaseAdmin
        .from("orders")
        .select("status, total_cents, currency")
        .eq("id", priorPayment.order_id)
        .maybeSingle();
      if (orderError) throw new Error(orderError.message);
      assertManualPaymentApproval(priorPayment, order);
    }
    if (data.status === "refunded" && context.providerRefundVerified !== true) {
      throw new Error("Refunds require the verified provider refund workflow");
    }
    const update: any = { status: data.status };
    // provider_ref is the ORIGINAL purchase receipt/payment request. The
    // refund reference lives in refund_requests, never overwrites this row.
    const { data: payment, error } = await supabaseAdmin
      .from("payments")
      .update(update)
      .eq("id", data.id)
      .eq("status", previousStatus)
      .select("order_id, user_id, amount_cents, currency")
      .maybeSingle();
    if (error) throw new Error(error.message);
    // CAS lost: someone else changed this payment between the read and write.
    if (!payment) {
      throw new Error("This payment was changed by someone else. Reload before trying again.");
    }
    // Durable "who did what" record for every staff-driven money transition,
    // matching what the HitPay webhook already writes for provider-driven ones.
    try {
      const { logPaymentAudit } = await import("@/lib/payment-audit.server");
      await logPaymentAudit({
        payment_id: data.id,
        actor_id: userId,
        action: "admin_payment_status_change",
        previous_status: previousStatus,
        new_status: data.status,
        reason: data.restock ? "staff update (restock requested)" : "staff update",
      });
    } catch (e) {
      console.warn("[updatePaymentStatus] audit write failed", (e as Error).message);
    }
    let restockError: Error | null = null;
    // auto-sync order status when payment succeeds/refunds
    if (payment?.order_id) {
      if (data.status === "succeeded") {
        await finishManualPaymentApproval(payment, userId);
      } else if (data.status === "refunded") {
        // Read the order's current status BEFORE flipping to refunded so we know
        // whether stock was ever consumed (only paid/packed decremented it).
        const { data: ordPrev, error: ordPrevError } = await supabaseAdmin
          .from("orders")
          .select("status")
          .eq("id", payment.order_id)
          .maybeSingle();
        if (ordPrevError || !ordPrev) {
          restockError = new Error(
            `ORDER_RESTOCK_RECONCILIATION_REQUIRED: could not read the order before refund settlement (${ordPrevError?.message ?? "order not found"}).`,
          );
        } else {
          const { error: orderStatusError } = await supabaseAdmin
            .from("orders")
            .update({ status: "refunded" })
            .eq("id", payment.order_id);
          if (orderStatusError) {
            restockError = new Error(
              `ORDER_RESTOCK_RECONCILIATION_REQUIRED: payment was refunded but order status could not be updated (${orderStatusError.message}).`,
            );
          }

          // Opt-in restock (Shopify-style): only when asked AND the units were
          // actually consumed and not yet shipped (paid/packed). Shipped/delivered
          // refunds do NOT auto-restock — the goods are with the customer; an admin
          // restocks manually once they physically return. Latched in the RPC.
          const prevOrdStatus = (ordPrev as any).status as string;
          if (
            !restockError &&
            data.restock &&
            (prevOrdStatus === "paid" || prevOrdStatus === "packed")
          ) {
            try {
              await restockOrderItemsOrThrow(supabaseAdmin as any, {
                orderId: payment.order_id,
                actorUserId: userId,
                source: "refund",
              });
            } catch (e) {
              restockError = e instanceof Error ? e : new Error(String(e));
              console.error(
                "[updatePaymentStatus] restock reconciliation required",
                restockError.message,
              );
            }
          }
        }
        // Refund-aware commission: insert idempotent negative reversal row so
        // organizer_earnings + next payout batch reflect the refund.
        try {
          await supabaseAdmin.rpc("create_order_refund_reversal" as any, {
            _order_id: payment.order_id,
          });
        } catch (e) {
          const msg = (e as Error)?.message ?? "unknown";
          console.warn("[adminUpdatePayment] reversal failed", msg);
          // Best-effort alert pipeline — never block the refund itself.
          let recipients: string[] = [];
          try {
            const { data: admins } = await supabaseAdmin
              .from("user_roles")
              .select("user_id, role")
              .in("role", ADMIN_AUTHORITY_ROLES);
            recipients = dedupeAdminRecipients((admins ?? []) as Array<{ user_id: string; role: string }>);
            if (recipients.length) {
              await supabaseAdmin.from("notifications").insert(
                recipients.map((uid: string) => ({
                  user_id: uid,
                  type: "admin.reversal_failure",
                  title: "Refund reversal failed",
                  body: `Order ${payment.order_id} was refunded but the commission reversal did not write. Organizer earnings may overstate. Reason: ${msg}`,
                  link: "/admin",
                })) as any,
              );
            }
          } catch (notifyErr) {
            console.warn("[adminUpdatePayment] alert notify failed", notifyErr);
          }
          try {
            const { writeAdminAudit } = await import("@/lib/admin-audit.server");
            await writeAdminAudit({
              actorUserId: userId,
              action: "order.reversal_failed",
              targetTable: "orders",
              targetId: payment.order_id,
              before: null,
              after: null,
              metadata: { paymentId: data.id, reason: msg },
            });
          } catch (auditErr) {
            console.warn("[adminUpdatePayment] alert audit failed", auditErr);
          }
          // Email alert — best effort, respects per-admin opt-out.
          try {
            const { sendTransactionalEmailServer } = await import("@/lib/email/send.server");
            const { data: optRows } = await supabaseAdmin
              .from("profiles_private")
              .select("id, notif_reversal_failure_email")
              .in("id", recipients);
            const optedOut = new Set(
              (optRows ?? [])
                .filter((r: any) => r.notif_reversal_failure_email === false)
                .map((r: any) => r.id as string),
            );
            const targets = recipients.filter((uid: string) => !optedOut.has(uid));
            for (const uid of targets) {
              try {
                const { data: u } = await (supabaseAdmin as any).auth.admin.getUserById(uid);
                const email = u?.user?.email;
                if (!email) continue;
                await sendTransactionalEmailServer({
                  templateName: "reversal-failure-alert",
                  recipientEmail: email,
                  idempotencyKey: `reversal-fail-${payment.order_id}`,
                  templateData: {
                    orderId: payment.order_id,
                    paymentId: data.id,
                    reason: msg,
                    adminUrl: "https://ilwirsports.app/admin",
                  },
                });
              } catch (perUserErr) {
                console.warn("[adminUpdatePayment] alert email failed", perUserErr);
              }
            }
          } catch (emailErr) {
            console.warn("[adminUpdatePayment] alert email pipeline failed", emailErr);
          }
        }
      }
    }
    if (payment?.user_id) {
      // Same rule as cancelOrder: the payment row above is already written;
      // a failed notification must degrade to a log, never a 500.
      await notifyCustomerBestEffort(supabaseAdmin as any, {
        userId: payment.user_id as string,
        type: "payment_update",
        title: `Payment ${data.status}`,
        body: `Your payment was marked as ${data.status}.`,
        link: "/orders",
        logTag: "updatePaymentStatus",
      });
      try {
        const { notifyUsers } = await import("@/lib/notify.server");
        await notifyUsers({
          userIds: [payment.user_id as string],
          category: "general",
          title: `Payment ${data.status}`,
          body: `Your payment was marked as ${data.status}.`,
          url: "/orders",
          source: "admin.updatePaymentStatus",
          dedupeKey: `payment_status:${data.id}:${data.status}`,
        });
      } catch (e) {
        console.warn("[updatePaymentStatus] notify failed", (e as Error).message);
      }
    }
    if (restockError) throw restockError;
    return { ok: true };
}

// ============ INVENTORY ADJUST ============

export const adjustVariantStock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { variant_id: string; delta?: number; set?: number }) =>
    z
      .object({
        variant_id: z.string().uuid(),
        delta: z.number().int().optional(),
        set: z.number().int().min(0).optional(),
      })
      .refine((v) => v.delta !== undefined || v.set !== undefined, {
        message: "Provide delta or set",
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "store_manager"]);
    let next = data.set;
    if (next === undefined) {
      const { data: cur, error: e1 } = await supabaseAdmin
        .from("product_variants")
        .select("stock")
        .eq("id", data.variant_id)
        .single();
      if (e1) throw new Error(e1.message);
      next = Math.max(0, (cur?.stock ?? 0) + (data.delta ?? 0));
    }
    const { error } = await supabaseAdmin
      .from("product_variants")
      .update({ stock: next })
      .eq("id", data.variant_id);
    if (error) throw new Error(error.message);
    return { ok: true, stock: next };
  });

// ============ ADMIN INVITES & ROLE MANAGEMENT ============

const ADMIN_ROLES = ["admin"] as const;
const ALL_STAFF_ROLES = ["admin", "store_manager", "moderator", "tournament_manager"] as const;
const STAFF_ROLE_ENUM = z.enum(ALL_STAFF_ROLES);
type GrantableRole = z.infer<typeof STAFF_ROLE_ENUM>;

async function assertCanGrantRole(supabase: any, userId: string, role: GrantableRole) {
  if (role === "admin") {
    await assertAdmin(supabase, userId);
  } else {
    await assertAdmin(supabase, userId);
  }
}

function genToken() {
  // 32 hex chars
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}

export const listAdmins = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);

    const { data: rows, error } = await supabaseAdmin
      .from("user_roles")
      .select("id, user_id, role, created_at")
      .in("role", ALL_STAFF_ROLES as unknown as any)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);

    const ids = Array.from(new Set((rows ?? []).map((r: any) => r.user_id)));
    const { data: profiles } = await supabaseAdmin
      .from("profiles")
      .select("id, display_name, username, avatar_url")
      .in("id", ids);
    const pMap = new Map((profiles ?? []).map((p: any) => [p.id, p]));

    const results = await Promise.all(
      (rows ?? []).map(async (r: any) => {
        let email: string | null = null;
        try {
          const { data: u } = await supabaseAdmin.auth.admin.getUserById(r.user_id);
          email = u?.user?.email ?? null;
        } catch {
          email = null;
        }
        return { ...r, profile: pMap.get(r.user_id) ?? null, email };
      }),
    );
    return results;
  });

export const listAdminInvites = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { offset?: number; limit?: number } | undefined) =>
    z
      .object({
        offset: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).max(100).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    // 021 T030 / FR-016: this list was a 200-row cap with no total, so an admin could not tell
    // whether they were seeing every invite. It now pages in a total order with an exact count.
    const offset = data.offset ?? 0;
    const limit = data.limit ?? 50;
    const query = supabaseAdmin.from("admin_invites").select("*", { count: "exact" });
    return toListPage(await applyStablePage(query, { column: "created_at", offset, limit }), {
      offset,
      limit,
    });
  });

export const createAdminInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { email: string; role?: GrantableRole }) =>
    z
      .object({
        email: z.string().email().max(200),
        role: STAFF_ROLE_ENUM.optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const email = data.email.trim().toLowerCase();
    const role = data.role ?? "admin";

    const token = genToken();
    const { data: row, error } = await supabaseAdmin
      .from("admin_invites")
      .insert({ email, role: role as any, token, invited_by: userId })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const revokeAdminInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const { error } = await supabaseAdmin
      .from("admin_invites")
      .delete()
      .eq("id", data.id)
      .is("used_at", null);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const acceptAdminInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { token: string }) =>
    z.object({ token: z.string().min(8).max(128) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;

    // Typed error codes so the UI can render category-specific messaging
    // and the E2E spec can assert on the exact failure mode rather than a
    // brittle substring of the human message.
    const fail = (code: string, message: string): never => {
      const err = new Error(message) as Error & { code: string };
      err.code = code;
      throw err;
    };

    const { data: invite, error } = await supabaseAdmin
      .from("admin_invites")
      .select("*")
      .eq("token", data.token)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!invite) fail("INVITE_NOT_FOUND", "Invite not found or revoked.");
    if (invite!.used_at) fail("INVITE_USED", "This invite has already been used.");
    if (new Date(invite!.expires_at).getTime() < Date.now())
      fail("INVITE_EXPIRED", "This invite has expired. Ask an admin to reissue it.");

    const { data: u } = await supabaseAdmin.auth.admin.getUserById(userId);
    const userEmail = u?.user?.email?.toLowerCase() ?? "";
    if (userEmail !== invite!.email.toLowerCase()) {
      fail(
        "INVITE_EMAIL_MISMATCH",
        `This invite is for ${invite!.email}. Please sign in with that email.`,
      );
    }

    {
      const { error: insErr } = await supabaseAdmin
        .from("user_roles")
        .insert({ user_id: userId, role: invite!.role as any });
      if (insErr) throw new Error(insErr.message);
    }

    await supabaseAdmin
      .from("admin_invites")
      .update({ used_at: new Date().toISOString(), used_by: userId })
      .eq("id", invite!.id);

    // Privilege escalation must leave a trail — sibling grantAdminByEmail and
    // revokeAdminRole audit, but this handler never did.
    await auditSafe({
      actorUserId: userId,
      action: "user.role_grant_via_invite",
      targetTable: "user_roles",
      targetId: userId,
      metadata: { role: invite!.role, invite_id: invite!.id, email: invite!.email },
    });

    return { ok: true, role: invite!.role };
  });

export const revokeAdminRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { user_id: string; role: GrantableRole }) =>
    z
      .object({
        user_id: z.string().uuid(),
        role: STAFF_ROLE_ENUM,
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (data.role === "admin") {
      await assertAdmin(supabase, userId);
    } else {
      await assertAdmin(supabase, userId);
    }
    if (data.user_id === userId) throw new Error("You cannot revoke your own admin role");
    const { error } = await supabaseAdmin
      .from("user_roles")
      .delete()
      .eq("user_id", data.user_id)
      .eq("role", data.role as any);
    if (error) throw new Error(error.message);
    // Privilege de-escalation must leave a trail — sibling setUserRole
    // audits but these two handlers never did.
    await auditSafe({
      actorUserId: userId,
      action: "user.role_revoke",
      targetTable: "user_roles",
      targetId: data.user_id,
      metadata: { role: data.role },
    });
    return { ok: true };
  });

export const grantAdminByEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { email: string; role?: GrantableRole }) =>
    z
      .object({
        email: z.string().email().max(200),
        role: STAFF_ROLE_ENUM.optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const role = data.role ?? "admin";
    await assertAdmin(supabase, userId);
    const email = data.email.trim().toLowerCase();

    // Find user by email via auth admin listUsers (paged)
    let foundId: string | null = null;
    for (let page = 1; page <= 10 && !foundId; page++) {
      const { data: list, error } = await supabaseAdmin.auth.admin.listUsers({
        page,
        perPage: 200,
      });
      if (error) throw new Error(error.message);
      const u = list?.users?.find((x: any) => (x.email ?? "").toLowerCase() === email);
      if (u) foundId = u.id;
      if (!list?.users?.length || list.users.length < 200) break;
    }
    if (!foundId) {
      return { ok: false, reason: "no_account" as const };
    }

    // `user_roles` is unique on (user_id, role): a plain insert of a role the
    // account already holds raises 23505 and the raw constraint text reaches the
    // admin's toast. Re-granting is a no-op with the same end state, so upsert
    // with ON CONFLICT DO NOTHING and report which of the two actually happened.
    const { data: inserted, error: insErr } = await supabaseAdmin
      .from("user_roles")
      .upsert({ user_id: foundId, role: role as any }, {
        onConflict: "user_id,role",
        ignoreDuplicates: true,
      })
      .select("id");
    if (insErr) throw new Error(insErr.message);
    await auditSafe({
      actorUserId: userId,
      action: "user.role_grant",
      targetTable: "user_roles",
      targetId: foundId,
      metadata: { role, email },
    });
    return {
      ok: true,
      user_id: foundId,
      outcome: classifyGrantOutcome(inserted),
    };
  });

// ============ USERS DIRECTORY ============

export const listAdminUsers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      search?: string;
      role?: string; // "all" | "admin" | "moderator" | "store_manager" | "tournament_manager" | "user" | "suspended"
      suspended?: boolean;
      city?: string;
      signupSince?: string; // ISO date
      membership?: "free" | "paid"; // Phase C: free = no ACTIVE membership row
      limit?: number;
      offset?: number;
    }) =>
      z
        .object({
          search: z.string().optional(),
          role: z.string().optional(),
          suspended: z.boolean().optional(),
          city: z.string().optional(),
          signupSince: z.string().optional(),
          membership: z.enum(["free", "paid"]).optional(),
          limit: z.number().int().min(1).max(100).optional(),
          offset: z.number().int().min(0).optional(),
        })
        .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);

    const limit = data.limit ?? 25;
    const offset = data.offset ?? 0;

    // Pre-resolve filter user_id sets
    let restrictIds: string[] | null = null;
    if (data.role && data.role !== "all" && data.role !== "user") {
      const { data: roleRows, error } = await supabaseAdmin
        .from("user_roles")
        .select("user_id")
        .eq("role", data.role as any);
      if (error) throw new Error(error.message);
      restrictIds = (roleRows ?? []).map((r: any) => r.user_id);
      if (restrictIds.length === 0) {
        return { rows: [], total: 0, limit, offset };
      }
    }
    if (data.suspended) {
      const { data: suspRows, error } = await supabaseAdmin
        .from("user_suspensions")
        .select("user_id")
        .is("lifted_at", null);
      if (error) throw new Error(error.message);
      const suspIds = (suspRows ?? []).map((r: any) => r.user_id);
      restrictIds = restrictIds ? restrictIds.filter((id) => suspIds.includes(id)) : suspIds;
      if (restrictIds.length === 0) {
        return { rows: [], total: 0, limit, offset };
      }
    }

    let q = supabaseAdmin
      .from("profiles")
      .select("id, username, display_name, avatar_url, city, created_at, updated_at, onboarded", {
        count: "exact",
      })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + limit - 1);

    if (restrictIds) q = q.in("id", restrictIds);
    // Phase C — "free user list": free = no ACTIVE membership; paid = active
    // Plus/Pro/Elite. Same rule as resolveMembershipTiers (status = active).
    if (data.membership) {
      const { data: paidRows, error: paidErr } = await supabaseAdmin
        .from("memberships")
        .select("user_id")
        .eq("status", "active");
      if (paidErr) throw new Error(paidErr.message);
      const paidIds = Array.from(new Set((paidRows ?? []).map((r: any) => r.user_id as string)));
      if (data.membership === "paid") {
        if (paidIds.length === 0) return { rows: [], total: 0, limit, offset };
        q = q.in("id", paidIds);
      } else if (paidIds.length > 0) {
        q = q.not("id", "in", `(${paidIds.join(",")})`);
      }
    }
    if (data.city) q = q.ilike("city", `%${data.city}%`);
    if (data.signupSince) q = q.gte("created_at", data.signupSince);
    if (data.search) {
      // Sanitize against PostgREST .or() filter injection — see postgrest-like.ts.
      const s = sanitizeLikeValue(data.search);
      q = q.or(`username.ilike.%${s}%,display_name.ilike.%${s}%`);
    }

    const { data: rows, error, count } = await q;
    if (error) throw new Error(error.message);

    const ids = (rows ?? []).map((r: any) => r.id);
    // Pull roles + active suspensions for visible page
    const [{ data: roles }, { data: susp }] = await Promise.all([
      ids.length
        ? supabaseAdmin.from("user_roles").select("user_id, role").in("user_id", ids)
        : Promise.resolve({ data: [] as any[] }),
      ids.length
        ? supabaseAdmin
            .from("user_suspensions")
            .select("user_id, reason, suspended_at, expires_at")
            .in("user_id", ids)
            .is("lifted_at", null)
        : Promise.resolve({ data: [] as any[] }),
    ]);

    const roleMap = new Map<string, string[]>();
    for (const r of roles ?? []) {
      const list = roleMap.get(r.user_id) ?? [];
      list.push(r.role);
      roleMap.set(r.user_id, list);
    }
    const suspMap = new Map<string, any>();
    for (const s of susp ?? []) suspMap.set(s.user_id, s);

    return {
      rows: (rows ?? []).map((r: any) => ({
        ...r,
        roles: roleMap.get(r.id) ?? [],
        suspension: suspMap.get(r.id) ?? null,
      })),
      total: count ?? 0,
      limit,
      offset,
    };
  });

export const getAdminUserDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string }) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);

    const target = data.userId;

    const [profileRes, authRes, rolesRes, suspRes, hostedRes, joinedRes, paymentsRes] =
      await Promise.all([
        supabaseAdmin.from("profiles").select("*").eq("id", target).maybeSingle(),
        supabaseAdmin.auth.admin.getUserById(target),
        supabaseAdmin.from("user_roles").select("role, created_at").eq("user_id", target),
        supabaseAdmin
          .from("user_suspensions")
          .select("*")
          .eq("user_id", target)
          .order("suspended_at", { ascending: false }),
        supabaseAdmin
          .from("sessions")
          .select("id", { count: "exact", head: true })
          .eq("host_id", target),
        supabaseAdmin
          .from("session_participants")
          .select("id", { count: "exact", head: true })
          .eq("user_id", target),
        supabaseAdmin
          .from("payments")
          .select("id", { count: "exact", head: true })
          .eq("user_id", target),
      ]);

    if (profileRes.error) throw new Error(profileRes.error.message);

    const authUser = (authRes as any)?.data?.user ?? null;
    const activeSuspension = (suspRes.data ?? []).find((s: any) => !s.lifted_at) ?? null;

    return {
      profile: profileRes.data,
      email: authUser?.email ?? null,
      lastSignInAt: authUser?.last_sign_in_at ?? null,
      createdAt: authUser?.created_at ?? profileRes.data?.created_at ?? null,
      roles: (rolesRes.data ?? []).map((r: any) => r.role),
      suspensionHistory: suspRes.data ?? [],
      activeSuspension,
      counts: {
        sessionsHosted: hostedRes.count ?? 0,
        sessionsJoined: joinedRes.count ?? 0,
        payments: paymentsRes.count ?? 0,
      },
    };
  });

export const setUserSuspension = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      userId: string;
      action: "suspend" | "lift";
      reason?: string;
      expiresAt?: string | null;
    }) =>
      z
        .object({
          userId: z.string().uuid(),
          action: z.enum(["suspend", "lift"]),
          reason: z.string().max(500).optional(),
          expiresAt: z.string().nullable().optional(),
        })
        .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);

    if (data.action === "suspend") {
      // Lift any existing active suspension first to avoid duplicates
      await supabaseAdmin
        .from("user_suspensions")
        .update({ lifted_at: new Date().toISOString() })
        .eq("user_id", data.userId)
        .is("lifted_at", null);

      const { data: row, error } = await supabaseAdmin
        .from("user_suspensions")
        .insert({
          user_id: data.userId,
          reason: data.reason ?? null,
          suspended_by: userId,
          expires_at: data.expiresAt ?? null,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { ok: true, suspension: row };
    }

    // lift
    const { error } = await supabaseAdmin
      .from("user_suspensions")
      .update({ lifted_at: new Date().toISOString() })
      .eq("user_id", data.userId)
      .is("lifted_at", null);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============ GOLDEN SESSION ADMIN OVERRIDE ============

/**
 * Staff-only: toggle is_golden on a specific session.
 * - Setting golden=true sets golden_source='admin' (auto picker will never override).
 * - Setting golden=false clears both flags (a future weekly run may re-pick that city — fine).
 * - Writes an admin_audit_log row capturing before/after.
 * The +60 XP award hook is untouched and already pays out for ANY golden session.
 */
export const setSessionGolden = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { sessionId: string; golden: boolean }) =>
    z.object({ sessionId: z.string().uuid(), golden: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin", "moderator"]);

    const { data: before, error: bErr } = await supabaseAdmin
      .from("sessions")
      .select("id, title, city, is_golden, golden_source")
      .eq("id", data.sessionId)
      .maybeSingle();
    if (bErr) throw new Error(bErr.message);
    if (!before) throw new Error("Session not found");

    const patch = data.golden
      ? { is_golden: true, golden_source: "admin" }
      : { is_golden: false, golden_source: null };

    const { data: after, error: uErr } = await supabaseAdmin
      .from("sessions")
      .update(patch as never)
      .eq("id", data.sessionId)
      .select("id, is_golden, golden_source")
      .single();
    if (uErr) throw new Error(uErr.message);

    const { recordAdminAudit } = await import("@/lib/admin-audit.server");
    const { data: userRow } = await supabaseAdmin.auth.admin.getUserById(userId);
    await recordAdminAudit({
      actorId: userId,
      actorEmail: userRow?.user?.email ?? null,
      action: "golden_override",
      resourceType: "session",
      resourceId: data.sessionId,
      metadata: {
        before: {
          is_golden: (before as any).is_golden,
          golden_source: (before as any).golden_source,
        },
        after: { is_golden: (after as any).is_golden, golden_source: (after as any).golden_source },
        city: (before as any).city,
        title: (before as any).title,
      },
    });

    return { ok: true, session: after };
  });

const BackfillCityInput = z.object({
  /** Max users per run — keeps a single admin click bounded. */
  limit: z.number().int().min(1).max(500).optional(),
});

/**
 * Admin backfill: fill empty profile cities from each user's most recent
 * attended-session venue (nearest check-in signal). Only touches profiles
 * whose city is NULL/empty — never overwrites an existing value.
 */
export const backfillProfileCitiesFromVenues = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => BackfillCityInput.parse(d ?? {}))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const limit = data.limit ?? 200;

    // Profiles with no city yet (newest first).
    const { data: profilesRes, error: pErr } = await supabaseAdmin!
      .from("profiles")
      .select("id")
      .or("city.is.null,city.eq.")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (pErr) throw new Error(pErr.message);
    const targets = (profilesRes ?? []) as any[];
    if (targets.length === 0) return { ok: true, updated: 0, skipped: 0 };

    const ids = targets.map((t) => t.id as string);

    // Most recent attended session per user → its venue's city. A session may
    // have no venue_id; those rows are simply unusable and get skipped.
    const { data: partsRes, error: spErr } = await supabaseAdmin!
      .from("session_participants")
      .select("user_id, session_id, attended_at")
      .not("attended_at", "is", null)
      .in("user_id", ids)
      .order("attended_at", { ascending: false });
    if (spErr) throw new Error(spErr.message);
    const participants = (partsRes ?? []) as any[];

    const sessionIdSet = [...new Set(participants.map((p) => p.session_id as string))];
    type SessionVenue = { id: string; venue_id: string | null };
    let sessionsById = new Map<string, SessionVenue>();
    if (sessionIdSet.length) {
      const { data: sessRes, error: sErr } = await supabaseAdmin!
        .from("sessions")
        .select("id, venue_id")
        .in("id", sessionIdSet);
      if (sErr) throw new Error(sErr.message);
      sessionsById = new Map(
        ((sessRes ?? []) as any[]).map((s) => [s.id as string, { id: s.id, venue_id: s.venue_id ?? null }]),
      );
    }

    const venueIdSet = [
      ...new Set(
        [...sessionsById.values()]
          .map((s) => s.venue_id)
          .filter((v): v is string => !!v),
      ),
    ];
    const venueCity = new Map<string, string>();
    if (venueIdSet.length) {
      const { data: venuesRes, error: vErr } = await supabaseAdmin!
        .from("venues")
        .select("id, city")
        .in("id", venueIdSet);
      if (vErr) throw new Error(vErr.message);
      for (const v of ((venuesRes ?? []) as any[])) {
        if (v.city) venueCity.set(v.id as string, v.city as string);
      }
    }

    // First attended session (most recent) with a resolvable venue city wins.
    const cityForUser = new Map<string, string>();
    for (const p of participants) {
      if (cityForUser.has(p.user_id)) continue;
      const sess = sessionsById.get(p.session_id);
      if (!sess?.venue_id) continue;
      const city = venueCity.get(sess.venue_id);
      if (city && !cityForUser.has(p.user_id)) cityForUser.set(p.user_id as string, city);
    }

    let updated = 0;
    for (const [uid, city] of cityForUser) {
      const { error } = await supabaseAdmin!
        .from("profiles")
        .update({ city } as never)
        .eq("id", uid);
      if (!error) updated++;
    }
    return {
      ok: true,
      scanned: targets.length,
      updated,
      skipped: targets.length - updated,
    };
  });

// ============ CLUB LISTING KIND MANAGEMENT (S-X20) ============

export const listAdminClubs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { q?: string; limit?: number; offset?: number }) =>
    z
      .object({
        q: z.string().optional(),
        limit: z.number().int().min(1).max(150).optional().default(50),
        offset: z.number().int().min(0).optional().default(0),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin"]);

    const offset = data.offset ?? 0;
    const limit = data.limit ?? 50;
    let query = supabaseAdmin!
      .from("clubs")
      .select("id, name, slug, listing_kind, verified, created_at", { count: "exact" });

    if (data.q && data.q.trim()) {
      query = query.ilike("name", `%${sanitizeLikeValue(data.q.trim())}%`);
    }

    return toListPage(await applyStablePage(query, { column: "created_at", offset, limit }), { offset, limit });
  });

export const updateClubListingKind = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { clubId: string; listingKind: "community" | "directory" }) =>
    z
      .object({
        clubId: z.string().uuid(),
        listingKind: z.enum(["community", "directory"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStaff(supabase, userId, ["admin"]);

    const { data: prevClub, error: readErr } = await supabaseAdmin!
      .from("clubs")
      .select("id, name, slug, listing_kind")
      .eq("id", data.clubId)
      .maybeSingle();

    if (readErr || !prevClub) {
      throw new Error(`Club not found: ${readErr?.message || data.clubId}`);
    }

    const { error: updateErr } = await supabaseAdmin!
      .from("clubs")
      .update({ listing_kind: data.listingKind } as never)
      .eq("id", data.clubId);

    if (updateErr) {
      throw new Error(`Failed to update listing_kind: ${updateErr.message}`);
    }

    await auditSafe({
      actorUserId: userId,
      action: "club.update_listing_kind",
      targetTable: "clubs",
      targetId: data.clubId,
      before: { listing_kind: prevClub.listing_kind },
      after: { listing_kind: data.listingKind },
      metadata: { club_name: prevClub.name, club_slug: prevClub.slug },
    });

    return { ok: true, clubId: data.clubId, listingKind: data.listingKind };
  });
