/**
 * Spec037 A16 server-authorized, dataset-wide merchant order filtering.
 *
 * Unlike filtering the 50 rendered rows, this scopes all candidates BEFORE
 * pagination, and rejects incomplete scans. No financial status or permission
 * is inferred from the UI. Agent1 can later replace the bounded scan with a
 * stable indexed SQL read without changing the React contract.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertStaff } from "@/lib/staff-guard.server";
import { countMerchantStoreWork, MERCHANT_ATTENTION_STATUSES } from "./merchant-work-queue";
import { applyStablePage, toListPage } from "@/lib/admin-list-page";
import { fetchAllRows } from "@/lib/admin-exact-reads.server";
import { classifyOrderBusinessDomain } from "@/lib/store/order-business-domain";
import { classifyPersistedOrderFamily, type OrderFamily } from "@/lib/store/order-family";
import { MERCHANT_ORDER_CATEGORIES, isMerchantOrderFamilyCategory } from "@/lib/store/merchant-order-views";
import { attachVerifiedOrderItemKinds, type VariantClient } from "@/lib/store/merchant-order-line-kinds.server";
import {
  selectPersistedMerchantOrderPage,
  normalizeMerchantOrderEntitlements,
  type MerchantOrderCandidate,
} from "@/lib/store/merchant-order-page";
import { ORDER_STATUSES } from "@/lib/order-transitions";
import type { OrderBusinessDomain } from "@/lib/store/order-business-domain";
import { merchantOrderReadScope, merchantOrderInScope } from "./merchant-order-read-scope";
import type { Database } from "@/integrations/supabase/types";
import {
  attachCustomerTier,
  distinctOrderUserIds,
  type OrderCustomerProfile,
} from "@/lib/order-customer-tier";

const statusSchema = z.enum(ORDER_STATUSES);
const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(s + "T00:00:00+08:00");
    return (
      !Number.isNaN(d.getTime()) &&
      new Date(d.getTime() + 8 * 3600_000).toISOString().slice(0, 10) === s
    );
  }, "Invalid Malaysia calendar date");

const inputSchema = z
  .object({
    status: statusSchema.optional(),
    category: z
      .enum(MERCHANT_ORDER_CATEGORIES)
      .default("all"),
    paymentMode: z.enum(["all", "live", "sandbox", "free", "unknown"]).default("all"),
    action: z.enum(["all", "payment_review", "refund_review", "parcel_review"]).default("all"),
    sortBy: z.enum(["recent_activity", "newest_placed", "urgent_live_dispatch"]).default("recent_activity"),
    excludeSandbox: z.boolean().default(false),
    search: z.string().trim().max(120).default(""),
    fromDate: dateSchema.optional(),
    throughDate: dateSchema.optional(),
    // LES storefront scoping: orders carry store_slug (migration
    // 20261208233000). Absent/undefined means every store.
    storeSlug: z.string().trim().max(40).optional(),
    offset: z.number().int().min(0).max(1_000_000).default(0),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .refine((d) => !d.fromDate || !d.throughDate || d.fromDate <= d.throughDate, {
    message: "Start date must not be later than end date.",
  });

const PROJECTION =
  "id, created_at, updated_at, status, payment_mode, shipping_name, guest_email, shipping_phone, shipping_city, total_cents, commerce_quote, order_items(id,order_id,variant_id,quantity,unit_price_cents), order_entitlements(id,kind), free_claims!free_claims_order_id_fkey(id,order_id,variant_id)";
const DETAILS = "*, order_items(*), order_entitlements(id,kind,state), free_claims!free_claims_order_id_fkey(id,order_id,variant_id), payments(id,provider,status,provider_ref,amount_cents,currency,receipt_status,receipt_confidence)";
/** Bounded fail-closed fallback. An incomplete read throws; never present an estimated total. */
const MAX_FILTER_SCAN = 25000;

type MerchantHydratedRow = Database["public"]["Tables"]["orders"]["Row"] & {
  order_items: Database["public"]["Tables"]["order_items"]["Row"][];
  order_entitlements: Pick<
    Database["public"]["Tables"]["order_entitlements"]["Row"],
    "id" | "kind" | "state"
  >[];
  business_domain?: OrderBusinessDomain;
  order_family?: OrderFamily;
  classification_reason?: string;
  free_claims?: { id: string; order_id: string; variant_id: string }[] | null;
  entitlement_only?: boolean;
  product_kind_resolution?: "verified" | "partial" | "unavailable";
  has_refund_drift?: boolean;
  refund_drift_type?: string;
  refund_drift_message?: string;
  refund_drift_unverified?: boolean;
};

function startMYT(date: string): string {
  return new Date(date + "T00:00:00+08:00").toISOString();
}

function afterMYT(date: string): string {
  return new Date(Date.parse(date + "T00:00:00+08:00") + 86_400_000).toISOString();
}

async function statusCounts(storeSlug?: string): Promise<Record<string, number>> {
  const entries = await Promise.all(
    ["all", ...ORDER_STATUSES].map(async (status) => {
      let q = supabaseAdmin.from("orders").select("id", { count: "exact", head: true });
      if (status !== "all") q = q.eq("status", status as (typeof ORDER_STATUSES)[number]);
      if (storeSlug) q = q.eq("store_slug" as never, storeSlug);
      const { count, error } = await q;
      if (error || count === null) throw new Error("Order status counts could not be verified.");
      return [status, count] as const;
    }),
  );
  return Object.fromEntries(entries);
}

async function attachStaffDetail(rows: MerchantHydratedRow[]) {
  for (const order of rows) {
    const entitlements = normalizeMerchantOrderEntitlements(order.order_entitlements);
    if (entitlements !== undefined) order.order_entitlements = entitlements;
    Object.assign(order, classifyOrderBusinessDomain(order));
  }
  // Both filtered and unfiltered A16 order reads must verify real product kinds
  // before the UI offers physical parcel actions. No title/status inference.
  await attachVerifiedOrderItemKinds(rows, supabaseAdmin as unknown as VariantClient);
  const ids = distinctOrderUserIds(rows);
  const profiles: Record<string, OrderCustomerProfile> = {};
  if (ids.length) {
    const result = await supabaseAdmin
      .from("profiles")
      .select("id, display_tier, avatar_url, display_name")
      .in("id", ids);
    if (result.error) throw new Error("Customer profile information could not be read.");
    for (const p of result.data ?? []) {
      profiles[p.id] = {
        display_tier: p.display_tier ?? null,
        avatar_url: p.avatar_url ?? null,
        display_name: p.display_name ?? null,
      };
    }
  }
  // Member emails live in auth, not profiles. Without this the list shows "No contact info" for member orders.
  const emails: Record<string, string> = {};
  await Promise.all(ids.slice(0, 100).map(async (uid) => {
    try {
      const { data: u } = await supabaseAdmin.auth.admin.getUserById(uid);
      if (u?.user?.email) emails[uid] = u.user.email;
    } catch { /* contact lookup is best effort */ }
  }));
  for (const o of rows as any[]) if (o.user_id && emails[o.user_id]) o.customer_email = emails[o.user_id];
  const orderIds = rows.map((o) => o.id);
  if (orderIds.length) {
    try {
      const { reconcileRefundState } = await import("@/lib/refund/reconcile");
      const drift = await reconcileRefundState(supabaseAdmin, orderIds);
      const driftMap = new Map(drift.drifts.map((entry) => [entry.orderId, entry]));
      for (const o of rows) {
        const item = driftMap.get(o.id);
        o.has_refund_drift = Boolean(item);
        if (item) {
          o.refund_drift_type = item.driftType;
          o.refund_drift_message = item.message;
        }
      }
    } catch {
      // Existing order list's refund-drift observation is best-effort;
      // a failed reconciliation never changes the actual order status.
      for (const o of rows) o.refund_drift_unverified = true;
    }
  }
  // Derive a read-only label from the FK-scoped claim and exact order line; never return the private claim rows.
  return attachCustomerTier(rows.map((order) => {
    const { free_claims, ...visible } = order;
    return { ...visible, ...classifyPersistedOrderFamily({ ...visible, free_claims }) };
  }), profiles);
}

// Exact read-only merchant shortcut count. No customer fields leave this handler.
export const getMerchantStoreWorkCount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertStaff(context.userId, ["admin", "store_manager"]);
    const scan = await fetchAllRows<MerchantOrderCandidate>(
      () => supabaseAdmin.from("orders")
        .select("id, created_at, status, payment_mode, order_items(id), order_entitlements(id,kind), free_claims!free_claims_order_id_fkey(id)")
        .in("status", [...MERCHANT_ATTENTION_STATUSES])
        .in("payment_mode", ["live", "free"])
        .order("created_at", { ascending: false }).order("id", { ascending: false }),
      500, MAX_FILTER_SCAN,
    );
    return { count: countMerchantStoreWork(scan.rows, scan.complete) };
  });

// POST keeps customer name/email/phone search terms out of URL query strings.
export const listMerchantOrdersFiltered = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof inputSchema> | undefined) =>
    inputSchema.parse(input ?? {}),
  )
  .handler(async ({ context, data }) => {
    const roles = await assertStaff(context.userId, ["admin", "store_manager"]);
    const scope = merchantOrderReadScope(roles, data.category);

    const scanNeeded =
      scope === "store" ||
      data.category !== "all" ||
      data.paymentMode !== "all" ||
      data.action !== "all" ||
      data.excludeSandbox ||
      data.search.length > 0 ||
      Boolean(data.fromDate || data.throughDate);
    if (!scanNeeded) {
      let query = supabaseAdmin.from("orders").select(DETAILS, { count: "exact" });
      if (data.status) query = query.eq("status", data.status);
      if (data.storeSlug) query = query.eq("store_slug" as never, data.storeSlug);
      const sortColumn = data.sortBy === "newest_placed" ? "created_at" : "updated_at";
      const page = toListPage(
        await applyStablePage(query, {
          column: sortColumn,
          offset: data.offset,
          limit: data.limit,
        }),
        { offset: data.offset, limit: data.limit },
      );
      const rows = await attachStaffDetail(page.rows as unknown as MerchantHydratedRow[]);
      return {
        ...page,
        rows,
        status_counts: await statusCounts(data.storeSlug),
        server_filtered: true,
        exact: true,
      };
    }

    // Server-side narrowing before the complete candidate scan. A status
    // constraint is deliberately NOT applied here: the count beside each
    // status tab must reflect the currently selected category/payment/date/search.
    const scan = await fetchAllRows<MerchantOrderCandidate>(
      () => {
        let query = supabaseAdmin.from("orders").select(PROJECTION);
        if (data.paymentMode !== "unknown" && data.paymentMode !== "all") query = query.eq("payment_mode", data.paymentMode);
        if (data.fromDate) query = query.gte("created_at", startMYT(data.fromDate));
        if (data.throughDate) query = query.lt("created_at", afterMYT(data.throughDate));
        if (data.storeSlug) query = query.eq("store_slug" as never, data.storeSlug);
        return query.order("updated_at", { ascending: false }).order("id", { ascending: false });
      },
      500,
      MAX_FILTER_SCAN,
    );

    const projection = selectPersistedMerchantOrderPage(
      scan.rows.filter(row => merchantOrderInScope(row, scope)),
      {
        status: data.status,
        category: data.category,
        paymentMode: data.paymentMode,
        action: data.action,
        sortBy: data.sortBy,
        excludeSandbox: data.excludeSandbox,
        search: data.search,
        offset: data.offset,
        limit: data.limit,
      },
      scan.complete,
    );
    if (!projection.ids.length) {
      return {
        rows: [] as MerchantHydratedRow[],
        total: projection.total,
        offset: data.offset,
        limit: data.limit,
        status_counts: projection.status_counts,
        server_filtered: true,
        exact: true,
      };
    }
    const result = await supabaseAdmin.from("orders").select(DETAILS).in("id", projection.ids);
    if (result.error) throw new Error("Filtered order details could not be read.");
    const byId = new Map((result.data ?? []).map((o) => [o.id, o]));
    // A deletion between the scan and detail fetch is a concurrent change,
    // never pretend the page is exact; clients can Retry for a coherent read.
    if (projection.ids.some((id) => !byId.has(id))) {
      throw new Error("Orders changed while filtering. Refresh for a consistent result.");
    }
    const details = projection.ids.map((id) => byId.get(id)!) as unknown as MerchantHydratedRow[];
    if (details.some(row => !merchantOrderInScope(row, scope))) {
      throw new Error("Order source scope changed while filtering. Refresh for a consistent result.");
    }
    const rows = await attachStaffDetail(details);
    if (isMerchantOrderFamilyCategory(data.category) && rows.some((row) => row.order_family !== data.category)) {
      throw new Error("Order source evidence changed while filtering. Refresh for a consistent result.");
    }
    return {
      rows,
      total: projection.total,
      offset: data.offset,
      limit: data.limit,
      status_counts: projection.status_counts,
      server_filtered: true,
      exact: true,
    };
  });
