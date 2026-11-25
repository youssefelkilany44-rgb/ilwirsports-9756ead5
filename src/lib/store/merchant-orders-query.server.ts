/**
 * Spec037 A16 server-authorized, dataset-wide merchant order filtering.
 *
 * Unlike filtering the 50 rendered rows, this scopes all candidates BEFORE
 * pagination, and rejects incomplete scans. No financial status or permission
 * is inferred from the UI. Agent1 can later replace the bounded scan with a
 * stable indexed SQL read without changing the React contract.
 */
import { merchantOrderQuerySchema } from "./merchant-order-query";
import { createHash } from "node:crypto";
import { canonicalJson } from "./mutation-protocol.server";
import {
  compareOrderReadPosition,
  isOrderReadTimestamp,
  orderReadTimestampMicros,
} from "./order-read-timestamp";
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
const MAX_MCP_SCAN = 1000;
const MCP_CHILD_BATCH = 50;
const MAX_MCP_CHILDREN = 500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type MerchantOrderReadOptions = {
  integrity: "mcp";
  /** Same complete operational dataset as the preceding cursor page. */
  expectedSnapshot?: string;
};

export class MerchantOrderReadError extends Error {
  constructor(
    readonly code: "read_failed" | "read_incomplete" | "read_stale",
    message: string,
  ) {
    super(message);
    this.name = "MerchantOrderReadError";
  }
}

function incomplete(): never {
  throw new MerchantOrderReadError(
    "read_incomplete",
    "Order evidence is incomplete or exceeds the safe read limit. Narrow the date/payment filters and retry; no partial totals are available.",
  );
}

function stale(): never {
  throw new MerchantOrderReadError(
    "read_stale",
    "Orders changed while reading or since the previous page. Restart from the first page.",
  );
}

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

type ReadRecord = Record<string, unknown>;
type ParsedQuery = ReturnType<typeof merchantOrderQuerySchema.parse>;
type RelationName = "order_items" | "payments" | "order_entitlements" | "free_claims";
const RELATIONS: ReadonlyArray<{ table: RelationName; projection: string }> = [
  { table: "order_items", projection: "*" },
  { table: "payments", projection: "id,order_id,provider,status,created_at" },
  { table: "order_entitlements", projection: "id,order_id,kind,state" },
  { table: "free_claims", projection: "id,order_id" },
];
const PAYMENT_PROVIDERS = new Set(["stripe", "hitpay", "manual", "duitnow", "whatsapp"]);
const PAYMENT_STATUSES = new Set(["pending", "succeeded", "failed", "refunded", "pending_review"]);
const isRecord = (value: unknown): value is ReadRecord =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const isNullableText = (value: unknown) => value === null || typeof value === "string";
const isCents = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function relationRows(name: RelationName, value: unknown, orderId: string): ReadRecord[] {
  // The actual order_entitlements FK is to-one. Null is a valid embedded
  // absence only after the independent direct relation read agrees below.
  const values =
    name === "order_entitlements" && value === null
      ? []
      : name === "order_entitlements" && isRecord(value)
        ? [value]
        : value;
  if (!Array.isArray(values) || values.length > MAX_MCP_CHILDREN) return incomplete();
  const seen = new Set<string>();
  const rows = values.map((value: unknown) => {
    if (!isRecord(value) || !isUuid(value.id) || seen.has(value.id.toLowerCase()))
      return incomplete();
    seen.add(value.id.toLowerCase());
    if (name === "order_items") {
      if (
        !isUuid(value.order_id) ||
        value.order_id.toLowerCase() !== orderId.toLowerCase() ||
        !isUuid(value.variant_id) ||
        typeof value.product_title !== "string" ||
        !isNullableText(value.variant_label) ||
        !isCents(value.unit_price_cents) ||
        typeof value.quantity !== "number" ||
        !Number.isSafeInteger(value.quantity) ||
        value.quantity <= 0
      )
        return incomplete();
      return {
        ...value,
        id: value.id.toLowerCase(),
        order_id: orderId.toLowerCase(),
        variant_id: value.variant_id.toLowerCase(),
      };
    }
    if (name === "payments") {
      if (
        typeof value.provider !== "string" ||
        !PAYMENT_PROVIDERS.has(value.provider) ||
        typeof value.status !== "string" ||
        !PAYMENT_STATUSES.has(value.status) ||
        !isOrderReadTimestamp(value.created_at)
      )
        return incomplete();
      return {
        id: value.id.toLowerCase(),
        provider: value.provider,
        status: value.status,
        created_at: value.created_at,
      };
    }
    if (name === "order_entitlements") {
      if (
        typeof value.kind !== "string" ||
        !value.kind ||
        typeof value.state !== "string" ||
        !value.state
      )
        return incomplete();
      return { id: value.id.toLowerCase(), kind: value.kind, state: value.state };
    }
    return { id: value.id.toLowerCase() };
  });
  return rows.sort((a, b) =>
    String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0,
  );
}

function strictOrder(value: unknown): MerchantHydratedRow {
  if (
    !isRecord(value) ||
    !isUuid(value.id) ||
    !isOrderReadTimestamp(value.created_at) ||
    typeof value.status !== "string" ||
    !ORDER_STATUSES.some((status) => status === value.status) ||
    !isCents(value.total_cents) ||
    typeof value.currency !== "string" ||
    !/^[A-Z]{3}$/.test(value.currency) ||
    !isNullableText(value.payment_mode) ||
    !(value.user_id === null || isUuid(value.user_id)) ||
    !(value.commerce_quote === null || isRecord(value.commerce_quote))
  )
    return incomplete();
  for (const field of [
    "shipping_name",
    "guest_email",
    "shipping_phone",
    "shipping_city",
    "shipping_postcode",
    "shipping_country",
    "carrier",
    "tracking_number",
    "tracking_url",
  ]) {
    if (!isNullableText(value[field])) return incomplete();
  }
  const row: ReadRecord = { ...value, id: value.id.toLowerCase() };
  for (const { table } of RELATIONS) row[table] = relationRows(table, value[table], value.id);
  return row as unknown as MerchantHydratedRow;
}

async function strictCandidates(data: ParsedQuery): Promise<MerchantHydratedRow[]> {
  // One parent read, including exact count, avoids treating a server's smaller
  // response cap as end-of-dataset. Relation coverage is independently checked.
  let query = supabaseAdmin.from("orders").select(DETAILS, { count: "exact" });
  if (data.paymentMode !== "unknown" && data.paymentMode !== "all")
    query = query.eq("payment_mode", data.paymentMode);
  if (data.since) query = query.gte("created_at", data.since);
  if (data.fromDate) query = query.gte("created_at", startMYT(data.fromDate));
  if (data.throughDate) query = query.lt("created_at", afterMYT(data.throughDate));
  const result = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(MAX_MCP_SCAN + 1);
  if (result.error)
    throw new MerchantOrderReadError("read_failed", "Could not verify merchant orders.");
  if (
    !Array.isArray(result.data) ||
    !Number.isSafeInteger(result.count) ||
    result.count !== result.data.length ||
    result.data.length > MAX_MCP_SCAN
  )
    return incomplete();
  const rows = result.data.map(strictOrder);
  const seen = new Set<string>();
  const lower = data.since ? orderReadTimestampMicros(data.since) : null;
  const from = data.fromDate ? orderReadTimestampMicros(startMYT(data.fromDate)) : null;
  const through = data.throughDate ? orderReadTimestampMicros(afterMYT(data.throughDate)) : null;
  if (data.since && lower === null) return incomplete();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const at = orderReadTimestampMicros(row.created_at)!;
    if (
      seen.has(row.id) ||
      (i > 0 && compareOrderReadPosition(rows[i - 1], row) <= 0) ||
      (lower !== null && at < lower) ||
      (from !== null && at < from) ||
      (through !== null && at >= through) ||
      (data.paymentMode !== "unknown" &&
        data.paymentMode !== "all" &&
        row.payment_mode !== data.paymentMode)
    )
      return incomplete();
    seen.add(row.id);
  }
  return rows;
}

async function verifyStrictRelations(rows: MerchantHydratedRow[]): Promise<void> {
  const seen = new Map<RelationName, Set<string>>(
    RELATIONS.map(({ table }) => [table, new Set<string>()]),
  );
  for (let start = 0; start < rows.length; start += MCP_CHILD_BATCH) {
    const batch = rows.slice(start, start + MCP_CHILD_BATCH);
    const ids = batch.map((row) => row.id);
    const scope = new Set(ids);
    for (const { table, projection } of RELATIONS) {
      const result = await supabaseAdmin
        .from(table)
        .select(projection, { count: "exact" })
        .in("order_id", ids)
        .limit(MAX_MCP_CHILDREN + 1);
      if (result.error)
        throw new MerchantOrderReadError(
          "read_failed",
          "Could not verify complete order relations.",
        );
      if (
        !Array.isArray(result.data) ||
        !Number.isSafeInteger(result.count) ||
        result.count !== result.data.length ||
        result.data.length > MAX_MCP_CHILDREN
      )
        return incomplete();
      const byOrder = new Map<string, ReadRecord[]>(ids.map((id) => [id, []]));
      for (const value of result.data as unknown[]) {
        if (
          !isRecord(value) ||
          !isUuid(value.id) ||
          !isUuid(value.order_id) ||
          !scope.has(value.order_id.toLowerCase()) ||
          seen.get(table)!.has(value.id.toLowerCase())
        )
          return incomplete();
        seen.get(table)!.add(value.id.toLowerCase());
        byOrder.get(value.order_id.toLowerCase())!.push(value);
      }
      for (const row of batch) {
        const direct = relationRows(table, byOrder.get(row.id)!, row.id);
        // Compare both identities and filter/return fields. Equal counts alone
        // cannot detect a swapped payment or an item changed after parent read.
        if (canonicalJson(direct) !== canonicalJson(row[table])) return incomplete();
      }
    }
  }
}

function strictFingerprint(rows: MerchantHydratedRow[], data: ParsedQuery): string {
  // Offset and page size are intentionally absent: the adapter binds them in
  // its own signed cursor, while every page refers to this same full dataset.
  const filters = {
    status: data.status,
    category: data.category,
    paymentMode: data.paymentMode,
    action: data.action,
    search: data.search,
    paymentStatus: data.paymentStatus,
    since: data.since,
    fromDate: data.fromDate,
    throughDate: data.throughDate,
  };
  return createHash("sha256")
    .update(canonicalJson({ version: 1, filters, rows }))
    .digest("hex");
}

async function readStrictMerchantOrders(data: ParsedQuery, options: MerchantOrderReadOptions) {
  if (options.expectedSnapshot !== undefined && !/^[0-9a-f]{64}$/.test(options.expectedSnapshot))
    return stale();
  const candidates = await strictCandidates(data);
  const snapshot = strictFingerprint(candidates, data);
  if (options.expectedSnapshot !== undefined && options.expectedSnapshot !== snapshot)
    return stale();
  await verifyStrictRelations(candidates);
  // This is a bounded, rechecked operational read, not an MVCC financial
  // snapshot. A second complete parent read detects concurrent parent/child
  // changes, including changes that leave counts and identities unchanged.
  const checked = await strictCandidates(data);
  if (strictFingerprint(checked, data) !== snapshot) return stale();
  const projection = selectMerchantOrderPage(candidates, data, true);
  const byId = new Map(candidates.map((row) => [row.id, row]));
  const rows = projection.ids.map((id) => {
    const row = byId.get(id)!;
    return { ...row, ...classifyOrderBusinessDomain(row), ...classifyOrderFamily(row) };
  });
  return {
    rows,
    total: projection.total,
    offset: data.offset,
    limit: data.limit,
    status_counts: projection.status_counts,
    server_filtered: true,
    exact: true,
    snapshot_fingerprint: snapshot,
    scanned_orders: candidates.length,
    integrity_basis: "bounded_rechecked_operational_read_not_atomic_snapshot" as const,
  };
}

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

export async function readMerchantOrdersFiltered(
  actorId: string,
  raw: unknown,
  options?: MerchantOrderReadOptions,
) {
    await assertStaff(actorId, ["admin", "store_manager"]);
    const data=merchantOrderQuerySchema.parse(raw??{});
  if (options?.integrity === "mcp") return readStrictMerchantOrders(data, options);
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
