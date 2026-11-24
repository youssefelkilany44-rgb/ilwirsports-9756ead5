/**
 * Spec037 A16 server-authorized, dataset-wide merchant order filtering.
 *
 * Unlike filtering the 50 rendered rows, this scopes all candidates BEFORE
 * pagination, and rejects incomplete scans. No financial status or permission
 * is inferred from the UI. Agent1 can later replace the bounded scan with a
 * stable indexed SQL read without changing the React contract.
 */
import { merchantOrderQuerySchema } from "./merchant-order-query";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertStaff } from "@/lib/staff-guard.server";
import { applyStablePage, toListPage } from "@/lib/admin-list-page";
import { fetchAllRows } from "@/lib/admin-exact-reads.server";
import { classifyOrderFamily, type OrderFamily } from "@/lib/store/order-family";
import { classifyOrderBusinessDomain } from "@/lib/store/order-business-domain";
import { attachVerifiedOrderItemKinds, type VariantClient } from "@/lib/store/merchant-order-line-kinds.server";
import {
  selectMerchantOrderPage,
  type MerchantOrderCandidate,
} from "@/lib/store/merchant-order-page";
import { ORDER_STATUSES } from "@/lib/order-transitions";
import type { OrderBusinessDomain } from "@/lib/store/order-business-domain";
import type { Database } from "@/integrations/supabase/types";
import {
  attachCustomerTier,
  distinctOrderUserIds,
  type OrderCustomerProfile,
} from "@/lib/order-customer-tier";

const PROJECTION =
  "id, created_at, status, payment_mode, total_cents, user_id, shipping_name, guest_email, shipping_phone, shipping_city, commerce_quote, order_items(id,variant_id), order_entitlements(id,kind), free_claims(id), payments(id,provider,status,created_at)";
const DETAILS = "*, order_items(*), order_entitlements(id,kind,state), free_claims(id), payments(id,provider,status,created_at)";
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
  free_claims?: {id:string}[];
  payments?: {id:string;provider:string;status:string;created_at:string}[];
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

async function statusCounts(): Promise<Record<string, number>> {
  const entries = await Promise.all(
    ["all", ...ORDER_STATUSES].map(async (status) => {
      let q = supabaseAdmin.from("orders").select("id", { count: "exact", head: true });
      if (status !== "all") q = q.eq("status", status as (typeof ORDER_STATUSES)[number]);
      const { count, error } = await q;
      if (error || count === null) throw new Error("Order status counts could not be verified.");
      return [status, count] as const;
    }),
  );
  return Object.fromEntries(entries);
}

async function attachStaffDetail(rows: MerchantHydratedRow[]) {
  for (const order of rows) {
    if (order.order_entitlements && !Array.isArray(order.order_entitlements)) order.order_entitlements = [order.order_entitlements];
    Object.assign(order, classifyOrderBusinessDomain(order), classifyOrderFamily(order));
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
  return attachCustomerTier(rows, profiles);
}

export async function readMerchantOrdersFiltered(actorId:string,raw:unknown) {
    await assertStaff(actorId, ["admin", "store_manager"]);
    const data=merchantOrderQuerySchema.parse(raw??{});
    const scanNeeded =
      data.category !== "all" ||
      data.paymentMode !== "all" ||
      data.action !== "all" ||
      data.search.length > 0 || Boolean(data.paymentStatus || data.since) ||
      Boolean(data.fromDate || data.throughDate);
    if (!scanNeeded) {
      let query = supabaseAdmin.from("orders").select(DETAILS, { count: "exact" });
      if (data.status) query = query.eq("status", data.status);
      const page = toListPage(
        await applyStablePage(query, {
          column: "created_at",
          offset: data.offset,
          limit: data.limit,
        }),
        { offset: data.offset, limit: data.limit },
      );
      const rows = await attachStaffDetail(page.rows as unknown as MerchantHydratedRow[]);
      return {
        ...page,
        rows,
        status_counts: await statusCounts(),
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
        if(data.since) query=query.gte("created_at",data.since);
        if (data.fromDate) query = query.gte("created_at", startMYT(data.fromDate));
        if (data.throughDate) query = query.lt("created_at", afterMYT(data.throughDate));
        return query.order("created_at", { ascending: false }).order("id", { ascending: false });
      },
      500,
      MAX_FILTER_SCAN,
    );

    const projection = selectMerchantOrderPage(
      scan.rows,
      {
        status: data.status,
        category: data.category,
        paymentMode: data.paymentMode,
        paymentStatus: data.paymentStatus,
        action: data.action,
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
    const rows = await attachStaffDetail(
      projection.ids.map((id) => byId.get(id)!) as unknown as MerchantHydratedRow[],
    );
    return {
      rows,
      total: projection.total,
      offset: data.offset,
      limit: data.limit,
      status_counts: projection.status_counts,
      server_filtered: true,
      exact: true,
    };
  }
