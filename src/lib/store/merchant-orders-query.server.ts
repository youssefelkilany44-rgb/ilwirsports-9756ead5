/**
 * Spec037 A16 server-authorized, dataset-wide merchant order filtering.
 *
 * Unlike filtering the 50 rendered rows, this scopes all candidates BEFORE
 * pagination, and rejects incomplete scans. No financial status or permission
 * is inferred from the UI. Agent1 can later replace the bounded scan with a
 * stable indexed SQL read without changing the React contract.
 */
import { z } from "zod";
import { MCP_MERCHANT_ORDER_CATEGORIES } from "./merchant-order-views";
import { createHash } from "node:crypto";
import { canonicalJson } from "./mutation-protocol.server";
import {
  compareOrderReadPosition,
  isOrderReadTimestamp,
  orderReadTimestampMicros,
} from "./order-read-timestamp";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertStaff } from "@/lib/staff-guard.server";
import { classifyPersistedOrderFamily } from "@/lib/store/order-family";
import { classifyOrderBusinessDomain } from "@/lib/store/order-business-domain";
import {
  selectPersistedMerchantOrderPage,
  type MerchantOrderCandidate,
} from "@/lib/store/merchant-order-page";
import { ORDER_STATUSES } from "@/lib/order-transitions";
import { merchantOrderReadScope, merchantOrderInScope, type MerchantOrderReadScope } from "./merchant-order-read-scope";

// Minimize private DB projection. Contacts are masked in the MCP adapter.
const ITEM_FIELDS = "id,order_id,variant_id,product_title,variant_label,quantity,unit_price_cents";
const DETAILS = "id,created_at,status,payment_mode,total_cents,currency,user_id,shipping_name,guest_email,shipping_phone,shipping_city,shipping_postcode,shipping_country,carrier,tracking_number,tracking_url,commerce_quote,order_items(" + ITEM_FIELDS + "),order_entitlements(id,kind,state),free_claims!free_claims_order_id_fkey(id,order_id,variant_id),payments(id,provider,status,created_at)";
const merchantOrderQuerySchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  category: z.enum(MCP_MERCHANT_ORDER_CATEGORIES).default("store_product"),
  paymentMode: z.enum(["all","live","sandbox","free","unknown"]).default("all"),
  action: z.literal("all").default("all"),
  paymentStatus: z.enum(["pending","succeeded","failed","refunded","pending_review"]).optional(),
  since: z.string().refine(isOrderReadTimestamp).optional(),
  search: z.string().trim().max(120).default(""),
  offset: z.number().int().min(0).max(1_000_000).default(0),
  limit: z.number().int().min(1).max(50).default(20),
}).strict();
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

type MerchantHydratedRow = MerchantOrderCandidate & {
  total_cents: number;
  currency: string;
  user_id: string | null;
  shipping_postcode: string | null;
  shipping_country: string | null;
  carrier: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  order_items: NonNullable<MerchantOrderCandidate["order_items"]>;
  free_claims: NonNullable<MerchantOrderCandidate["free_claims"]>;
  order_entitlements: { id: string; kind?: string | null; state?: string | null }[];
  payments: NonNullable<MerchantOrderCandidate["payments"]>;
};
type ReadRecord = Record<string, unknown>;
type ParsedQuery = ReturnType<typeof merchantOrderQuerySchema.parse>;
type RelationName = "order_items" | "payments" | "order_entitlements" | "free_claims";
const RELATIONS: ReadonlyArray<{ table: RelationName; projection: string }> = [
  { table: "order_items", projection: ITEM_FIELDS },
  { table: "payments", projection: "id,order_id,provider,status,created_at" },
  { table: "order_entitlements", projection: "id,order_id,kind,state" },
  { table: "free_claims", projection: "id,order_id,variant_id" },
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
    if (!isUuid(value.order_id) || value.order_id.toLowerCase() !== orderId.toLowerCase() || !isUuid(value.variant_id)) return incomplete();
    return { id: value.id.toLowerCase(), order_id: orderId.toLowerCase(), variant_id: value.variant_id.toLowerCase() };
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
  if (data.since && lower === null) return incomplete();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const at = orderReadTimestampMicros(row.created_at)!;
    if (
      seen.has(row.id) ||
      (i > 0 && compareOrderReadPosition(rows[i - 1], row) <= 0) ||
      (lower !== null && at < lower) ||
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

function strictFingerprint(rows: MerchantHydratedRow[], data: ParsedQuery, scope: MerchantOrderReadScope): string {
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
  };
  return createHash("sha256")
    .update(canonicalJson({ version: 2, scope, filters, rows }))
    .digest("hex");
}

async function readStrictMerchantOrders(data: ParsedQuery, options: MerchantOrderReadOptions, scope: MerchantOrderReadScope) {
  if (options.expectedSnapshot !== undefined && !/^[0-9a-f]{64}$/.test(options.expectedSnapshot))
    return stale();
  const candidates = (await strictCandidates(data)).filter(row => merchantOrderInScope(row, scope));
  const snapshot = strictFingerprint(candidates, data, scope);
  if (options.expectedSnapshot !== undefined && options.expectedSnapshot !== snapshot)
    return stale();
  await verifyStrictRelations(candidates);
  // This is a bounded, rechecked operational read, not an MVCC financial
  // snapshot. A second complete parent read detects concurrent parent/child
  // changes, including changes that leave counts and identities unchanged.
  const checked = (await strictCandidates(data)).filter(row => merchantOrderInScope(row, scope));
  if (strictFingerprint(checked, data, scope) !== snapshot) return stale();
  const projection = selectPersistedMerchantOrderPage(candidates, data, true);
  const byId = new Map(candidates.map((row) => [row.id, row]));
  const rows = projection.ids.map((id) => {
    const row = byId.get(id)!;
    return { ...row, ...classifyOrderBusinessDomain(row), ...classifyPersistedOrderFamily(row) };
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

/** Independently verify the actor before using the service client. */
export async function readMerchantOrdersFiltered(actorId: string, raw: unknown, options: MerchantOrderReadOptions) {
  const roles = await assertStaff(actorId, ["admin", "store_manager"]);
  const data = merchantOrderQuerySchema.parse(raw ?? {});
  const scope = merchantOrderReadScope(roles, data.category);
  return readStrictMerchantOrders(data, options, scope);
}
