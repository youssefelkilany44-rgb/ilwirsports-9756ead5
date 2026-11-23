/**
 * MCP store operations (orders, refunds, reports, bulk product edits) for the
 * ILWIR connector — Shopify-style control for staff, on the SAME authorities
 * the admin UI uses:
 *   - status changes → updateOrderStatusCore (state machine, CAS, audit, notify)
 *   - refunds        → executeRefundOrder (role gate, idempotency ledger, cap,
 *                      provider adapter bound to the ORDER's payment mode)
 *   - products       → product authority (updateProductDraft / publishProduct /
 *                      unpublishProduct) with catalog-truth checks
 * Nothing here moves money except executeRefundOrder, and nothing here reads
 * or changes HITPAY_MODE. Contact data is masked; addresses are reduced to
 * city + postcode + country.
 */
import type { ToolContext } from "@lovable.dev/mcp-js";
import { createHash } from "node:crypto";
import { isLiveOrder } from "@/lib/store-analytics-revenue";
import { canonicalJson } from "@/lib/store/mutation-protocol.server";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "@/lib/mcp/tools/_confirm-token";
import { errorResult, jsonResult, supabaseForUser, supabaseServiceRole } from "@/lib/mcp/tools/_admin";
import { requireStaff, STORE_ROLES } from "@/lib/mcp/tools/_staff";
import { maskEmail, maskPhone } from "@/lib/mcp/tools/_mask";
import { sanitizeLikeValue } from "@/lib/postgrest-like";
import { allowedNextStatuses, checkOrderTransition } from "@/lib/order-transitions";
import { shipmentWriteRefusal } from "@/lib/store/order-shipment-guard";
import { entitlementOnlyFulfilmentRefusal, isPhysicalFulfilmentAction } from "@/lib/store/order-entitlement-fulfilment.server";
import { evaluatePublishReadiness, validateProductCatalogTruth } from "@/lib/store-product-truth";

export type StoreOpError = { ok: false; code: string; message: string };
export type StoreOpResult = { ok: true; data: unknown } | StoreOpError;

const fail = (code: string, message: string): StoreOpError => ({ ok: false, code, message });
const ok = (data: unknown): StoreOpResult => ({ ok: true, data });

export function storeToolResult(r: StoreOpResult, label: string) {
  if (!r.ok) return errorResult(r.message, r.code);
  return jsonResult(r.data as never, label);
}

/** Money-moving / store-ops roles. Refunds additionally pass assertRefundAdmin. */
export const REFUND_TOOL_ROLES = ["admin", "super_admin", "store_manager"] as const;

/** Orders that represent captured, kept revenue (same set as store-today). */
export const PAID_ORDER_STATES = ["paid", "packed", "shipped", "delivered"] as const;

type Guard = { ok: true; userId: string; sb: any } | StoreOpError;

async function guardStore(ctx: ToolContext, roles: readonly string[] = STORE_ROLES): Promise<Guard> {
  const g = await requireStaff(ctx, roles);
  if (!g.ok) return fail(g.code, g.error);
  return { ok: true, userId: g.userId, sb: supabaseServiceRole() as any };
}

async function audit(sb: any, actor: string, tool: string, entity: string, entityId: string | null, after: unknown) {
  try {
    await sb.from("store_audit_log").insert({
      actor,
      action: `mcp.${tool}`,
      entity,
      entity_id: entityId,
      after: { via: "mcp", ...(after as Record<string, unknown>) },
    });
  } catch (e) {
    console.warn("[store-order-ops] audit failed", e);
  }
}

function shipTo(o: Record<string, any>) {
  return {
    city: o.shipping_city ?? null,
    postcode: o.shipping_postcode ?? null,
    country: o.shipping_country ?? null,
  };
}

// ============================================================================
// D. List orders
// ============================================================================
export async function storeListOrders(
  ctx: ToolContext,
  input: { status?: string; payment_status?: string; since?: string; q?: string; limit?: number },
): Promise<StoreOpResult> {
  const g = await guardStore(ctx);
  if (!g.ok) return g;
  const { sb } = g;
  const limit = Math.min(50, Math.max(1, input.limit ?? 20));
  const q = input.q?.trim() ?? "";
  const idPrefix = /^[0-9a-f-]{4,36}$/i.test(q) && !q.includes("@") ? q.toLowerCase() : null;

  let query = sb
    .from("orders")
    .select(
      "id, created_at, status, total_cents, currency, guest_email, shipping_name, shipping_phone, shipping_city, shipping_postcode, shipping_country, carrier, tracking_number, tracking_url, payment_mode, user_id, order_items(quantity)",
    )
    .order("created_at", { ascending: false });
  if (input.status) query = query.eq("status", input.status);
  if (input.since) query = query.gte("created_at", input.since);
  if (q && !idPrefix) query = query.ilike("guest_email", `%${sanitizeLikeValue(q)}%`);
  // uuid columns can't be LIKE-filtered through PostgREST: a prefix search
  // scans the most recent 500 orders and says so.
  const scanLimit = idPrefix || input.payment_status ? 500 : limit;
  const { data, error } = await query.limit(scanLimit);
  if (error) return fail("read_failed", "Could not read orders.");
  let rows = (data ?? []) as Array<Record<string, any>>;
  if (idPrefix) rows = rows.filter((r) => String(r.id).toLowerCase().startsWith(idPrefix));

  const ids = rows.map((r) => r.id);
  const payByOrder: Record<string, { provider: string; status: string }> = {};
  if (ids.length) {
    const { data: pays } = await sb
      .from("payments")
      .select("order_id, provider, status, created_at")
      .in("order_id", ids)
      .order("created_at", { ascending: false });
    for (const p of (pays ?? []) as Array<Record<string, any>>) {
      if (!payByOrder[p.order_id]) payByOrder[p.order_id] = { provider: p.provider, status: p.status };
    }
  }
  if (input.payment_status) rows = rows.filter((r) => payByOrder[r.id]?.status === input.payment_status);
  rows = rows.slice(0, limit);

  return ok({
    count: rows.length,
    scope: idPrefix || input.payment_status ? "searched the 500 most recent matching orders" : null,
    search_note: q && !idPrefix ? "Email search covers guest-checkout emails only." : null,
    orders: rows.map((r) => ({
      id: r.id,
      created_at: r.created_at,
      status: r.status,
      total_cents: r.total_cents,
      currency: r.currency,
      item_count: ((r.order_items ?? []) as Array<{ quantity: number }>).reduce((s, i) => s + (i.quantity ?? 0), 0),
      customer: {
        name: r.shipping_name ?? null,
        email: maskEmail(r.guest_email),
        phone: maskPhone(r.shipping_phone),
        member: !!r.user_id,
      },
      ship_to: shipTo(r),
      fulfilment: { carrier: r.carrier ?? null, tracking_number: r.tracking_number ?? null, tracking_url: r.tracking_url ?? null },
      payment: payByOrder[r.id] ?? null,
      payment_mode: r.payment_mode ?? null,
    })),
  });
}

// ============================================================================
// E. Order detail
// ============================================================================
export async function storeGetOrder(ctx: ToolContext, input: { order_id: string }): Promise<StoreOpResult> {
  const g = await guardStore(ctx);
  if (!g.ok) return g;
  const { sb } = g;
  const { data: order, error } = await sb
    .from("orders")
    .select("*, order_items(*)")
    .eq("id", input.order_id)
    .maybeSingle();
  if (error) return fail("read_failed", "Could not read the order.");
  if (!order) return fail("not_found", "Order not found.");

  const items = (order.order_items ?? []) as Array<Record<string, any>>;
  const variantIds = [...new Set(items.map((i) => i.variant_id).filter(Boolean))];
  const [variantsRes, paymentsRes, entRes, timelineRes, refundsRes] = await Promise.all([
    variantIds.length
      ? sb.from("product_variants").select("id, sku, size, color, product_id, products:product_id(title, slug, product_kind)").in("id", variantIds)
      : Promise.resolve({ data: [] }),
    sb.from("payments").select("id, provider, provider_ref, status, amount_cents, currency, created_at").eq("order_id", input.order_id).order("created_at", { ascending: false }),
    sb.from("product_entitlements").select("id, product_id, status, downloads_used, revoked_reason, created_at").eq("order_id", input.order_id),
    sb.from("store_audit_log").select("action, after, created_at").eq("entity", "order").eq("entity_id", input.order_id).eq("action", "order_status_change").order("created_at", { ascending: true }),
    sb.from("refund_requests").select("status, amount_cents, provider_ref, rail_id, created_at").eq("order_id", input.order_id).order("created_at", { ascending: true }),
  ]);
  const variants = new Map<string, Record<string, any>>(
    ((variantsRes.data ?? []) as Array<Record<string, any>>).map((v) => [v.id, v]),
  );
  return ok({
    id: order.id,
    created_at: order.created_at,
    status: order.status,
    allowed_next_statuses: allowedNextStatuses(order.status),
    totals: {
      subtotal_cents: order.subtotal_cents,
      shipping_cents: order.shipping_cents,
      total_cents: order.total_cents,
      currency: order.currency,
    },
    payment_mode: order.payment_mode ?? null,
    customer: {
      name: order.shipping_name ?? null,
      email: maskEmail(order.guest_email),
      phone: maskPhone(order.shipping_phone),
      member: !!order.user_id,
    },
    ship_to: shipTo(order),
    fulfilment: { carrier: order.carrier ?? null, tracking_number: order.tracking_number ?? null, tracking_url: order.tracking_url ?? null },
    items: items.map((i) => {
      const v = variants.get(i.variant_id);
      return {
        id: i.id,
        product_title: i.product_title,
        variant_label: i.variant_label ?? null,
        quantity: i.quantity,
        unit_price_cents: i.unit_price_cents,
        variant: v ? { sku: v.sku ?? null, size: v.size ?? null, color: v.color ?? null } : null,
        product: v?.products ? { title: v.products.title, slug: v.products.slug, kind: v.products.product_kind } : null,
      };
    }),
    payments: ((paymentsRes.data ?? []) as Array<Record<string, any>>).map((p) => ({
      id: p.id,
      provider: p.provider,
      // DuitNow stores a private receipt path in provider_ref — not a public ref.
      provider_ref: p.provider === "duitnow" ? (p.provider_ref ? "receipt on file" : null) : (p.provider_ref ?? null),
      status: p.status,
      amount_cents: p.amount_cents,
      currency: p.currency,
      created_at: p.created_at,
    })),
    entitlements: entRes.error ? null : (entRes.data ?? []),
    refunds: refundsRes.error ? null : (refundsRes.data ?? []),
    timeline: [
      { status: "created", at: order.created_at },
      ...((timelineRes.data ?? []) as Array<Record<string, any>>).map((r) => ({
        status: r.after?.status ?? "updated",
        tracking_number: r.after?.tracking_number ?? null,
        at: r.created_at,
      })),
    ],
  });
}

// ============================================================================
// F. Update order status (fulfilment)
// ============================================================================
export async function storeUpdateOrderStatus(
  ctx: ToolContext,
  input: {
    order_id: string;
    status: string;
    tracking_number?: string;
    carrier?: string;
    tracking_url?: string;
    notes?: string;
    dry_run?: boolean;
    confirm?: boolean;
  },
): Promise<StoreOpResult> {
  const g = await guardStore(ctx);
  if (!g.ok) return g;
  const { sb, userId } = g;
  const { data: cur, error } = await sb
    .from("orders")
    .select("id, status, tracking_number, carrier, user_id, commerce_quote")
    .eq("id", input.order_id)
    .maybeSingle();
  if (error) return fail("read_failed", "Could not read the order.");
  if (!cur) return fail("not_found", "Order not found.");
  const t = checkOrderTransition(cur.status, input.status);
  if (!t.ok) return fail("invalid_transition", t.reason);
  if (input.status === "paid" && cur.status !== "paid") {
    return fail("payment_unverified", "Payment must be verified through the provider or a reviewed receipt before an order is marked paid.");
  }
  // C2-02: refused in preview too, so a staff member never confirms a shipment
  // the order cannot carry (digital-only order, or a non-https tracking link).
  const shipmentRefusal = shipmentWriteRefusal({
    commerceQuote: cur.commerce_quote,
    carrier: input.carrier,
    tracking_number: input.tracking_number,
    tracking_url: input.tracking_url,
  });
  if (shipmentRefusal) return fail(shipmentRefusal.code, shipmentRefusal.message);
  // Preview must refuse too: never display a bogus "would ship Flex League".
  if (isPhysicalFulfilmentAction({
    status: input.status,
    carrier: input.carrier,
    tracking_number: input.tracking_number,
    tracking_url: input.tracking_url,
  })) {
    try {
      const refusal = await entitlementOnlyFulfilmentRefusal(sb, input.order_id);
      if (refusal) return fail(refusal.code, refusal.message);
    } catch {
      return fail("order_classification_unavailable", "Could not verify the order's merchandise and entitlements; no status change was made.");
    }
  }
  const preview = {
    order_id: input.order_id,
    from: cur.status,
    to: input.status,
    tracking_number: input.tracking_number ?? cur.tracking_number ?? null,
    carrier: input.carrier ?? cur.carrier ?? null,
    customer_will_be_notified: !!cur.user_id && !t.noop,
  };
  if (input.dry_run) return ok({ dry_run: true, would_update: preview });
  if (input.confirm !== true) {
    return ok({
      confirmation_required: true,
      would_update: preview,
      next_action: "Show the change to the owner, then call again with confirm=true.",
    });
  }
  try {
    const { updateOrderStatusCore } = await import("@/lib/admin.functions");
    await updateOrderStatusCore(
      sb,
      {
        id: input.order_id,
        status: input.status,
        notes: input.notes,
        tracking_number: input.tracking_number,
        carrier: input.carrier,
        tracking_url: input.tracking_url,
      },
      { userId },
    );
  } catch (e) {
    return fail("update_failed", e instanceof Error ? e.message : "Could not update the order.");
  }
  await audit(sb, userId, "store_update_order_status", "order", input.order_id, { from: cur.status, to: input.status });
  return ok({ order_id: input.order_id, updated: true, from: cur.status, to: input.status });
}

// ============================================================================
// G. Refund an order
// ============================================================================
export function refundIdempotencyKey(orderId: string, amount?: number) {
  return `mcp:${orderId}:${amount ?? "full"}`;
}

/** Ledger statuses that mean this idempotency key has moved, or is moving, money. `failed` is not one: it may retry. */
const APPLIED_REFUND_STATUSES = ["refunded", "processing", "UNVERIFIED"] as const;

async function findAppliedRefund(
  sb: any,
  key: string,
): Promise<{ row: Record<string, any> | null; error: string | null }> {
  const { data, error } = await sb
    .from("refund_requests")
    .select("status, amount_cents, provider_ref, rail_id")
    .eq("idempotency_key", key)
    .in("status", [...APPLIED_REFUND_STATUSES])
    .maybeSingle();
  if (error) return { row: null, error: error.message ?? "ledger read failed" };
  return { row: data ?? null, error: null };
}

export async function storeRefundOrder(
  ctx: ToolContext,
  input: {
    order_id: string;
    amount?: number;
    reason: string;
    restock?: boolean;
    dry_run?: boolean;
    confirm?: boolean;
    confirm_token?: string;
  },
): Promise<StoreOpResult> {
  const g = await guardStore(ctx, REFUND_TOOL_ROLES);
  if (!g.ok) return g;
  const { sb, userId } = g;
  const { data: order, error } = await sb
    .from("orders")
    .select("id, status, total_cents, currency, payment_mode")
    .eq("id", input.order_id)
    .maybeSingle();
  if (error) return fail("read_failed", "Could not read the order.");
  if (!order) return fail("not_found", "Order not found.");
  const { data: pay } = await sb
    .from("payments")
    .select("id, provider, status, amount_cents")
    .eq("order_id", input.order_id)
    .in("status", ["succeeded", "refunded"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const refundModule = await import("@/lib/refund/refund-order");
  let mode: string | null = null;
  let modeError: string | null = null;
  try {
    mode = await refundModule.resolveOrderRefundMode(sb, input.order_id);
  } catch (e) {
    modeError = e instanceof Error ? e.message : "Payment environment unknown";
  }
  const key = refundIdempotencyKey(input.order_id, input.amount);
  const preview = {
    order_id: input.order_id,
    order_status: order.status,
    captured_cents: pay?.amount_cents ?? null,
    refund_cents: input.amount ?? pay?.amount_cents ?? null,
    full_refund: input.amount === undefined,
    currency: order.currency,
    provider: pay?.provider ?? null,
    payment_environment: mode,
    environment_problem: modeError,
    restock: input.restock === true,
    idempotency_key: key,
  };
  // 022 W4 — a replay of a refund this key already recorded returns that recorded result. It runs BEFORE the
  // ceiling pre-check: the order is already refunded, so the pre-check would refuse the very refund that
  // succeeded. No provider call and no new claim happen on this path.
  const applied = await findAppliedRefund(sb, key);
  if (applied.error) return fail("read_failed", "Could not read the refund ledger. No refund was made.");
  if (applied.row) {
    const row = applied.row;
    if (input.confirm === true && input.dry_run !== true) {
      await audit(sb, userId, "store_refund_order", "order", input.order_id, {
        status: row.status,
        amount_cents: row.amount_cents,
        idempotency_key: key,
        already_applied: true,
      });
    }
    return ok({
      order_id: input.order_id,
      status: row.status,
      amount_cents: row.amount_cents,
      provider_ref: row.provider_ref,
      rail: row.rail_id,
      already_applied: true,
      note:
        row.status === "refunded"
          ? null
          : "The refund is NOT confirmed. Check the provider dashboard / reconciliation before telling the customer it is done.",
    });
  }
  if (!pay) return fail("no_captured_payment", "This order has no captured payment to refund.");
  // 022 T016 / FR-012 — the pre-check is ADVISORY. assert_refund_allowed locks the order row only inside its own
  // call, so on its own it cannot stop two concurrent refunds that both read "0 refunded so far". The AUTHORITY is
  // the guard_refund_claim trigger on the refund_requests claim that executeRefundOrder writes: it locks the order,
  // refuses an amount over the captured payment and refuses a refund while another is processing or UNVERIFIED.
  // This call gives the operator an early, readable refusal before any claim is attempted.
  const requestedCents = input.amount ?? pay.amount_cents ?? 0;
  const { data: ceiling, error: ceilingError } = await sb.rpc("assert_refund_allowed" as never, {
    p_order_id: input.order_id,
    p_amount_cents: requestedCents,
  } as never);
  if (ceilingError) return fail("refund_refused", ceilingError.message);

  // 025 S004 — the token binds order + amount + idempotency key, so a confirm prepared
  // for RM 50 cannot execute a refund that is now RM 500. The ceiling trigger prevents
  // over-refunding, not mis-refunding; the token is what proves the human saw the number
  // that will leave the account. Minted AFTER the ceiling read so the token covers it.
  const refundFingerprint = fingerprintConfirmState({
    order_id: input.order_id,
    amount_cents: requestedCents,
    idempotency_key: key,
    currency: order.currency,
    provider: pay.provider ?? null,
  });
  const refundToken = issueConfirmToken({
    actorId: userId,
    tool: "store_refund_order",
    target: input.order_id,
    fingerprint: refundFingerprint,
  });

  if (input.dry_run) return ok({ dry_run: true, would_refund: { ...preview, ceiling }, refund_token: refundToken });
  if (input.confirm !== true) {
    return ok({
      confirmation_required: true,
      would_refund: preview,
      refund_token: refundToken,
      next_action:
        "Refunds return real money. Read the amount back to the owner and only call again with confirm=true and this refund_token after a clear yes.",
    });
  }

  if (!input.confirm_token) {
    return fail(
      "stale_preview",
      "Call without confirm first to get the refund_token for this exact amount, then confirm with it.",
    );
  }
  const verified = await redeemConfirmTokens(sb, {
    actorId: userId,
    tool: "store_refund_order",
    entries: [{ token: input.confirm_token, target: input.order_id, fingerprint: refundFingerprint }],
  });
  if (!verified.ok) {
    const code = verified.code === "confirm_token_stale" ? "stale_preview" : verified.code;
    return fail(code, "The refund changed after the preview. Preview again for a new refund_token.");
  }
  try {
    const result = await refundModule.executeRefundOrder(
      { orderId: input.order_id, amount: input.amount, idempotencyKey: key, reason: input.reason, restock: input.restock === true },
      { supabase: supabaseForUser(ctx), userId },
    );
    await audit(sb, userId, "store_refund_order", "order", input.order_id, {
      status: result.status,
      amount_cents: result.amount,
      idempotency_key: key,
      already_applied: result.alreadyApplied,
    });
    return ok({
      order_id: input.order_id,
      status: result.status,
      amount_cents: result.amount,
      provider_ref: result.providerRef,
      rail: result.railId,
      already_applied: result.alreadyApplied,
      note:
        result.status === "refunded"
          ? null
          : "The refund is NOT confirmed. Check the provider dashboard / reconciliation before telling the customer it is done.",
    });
  } catch (e) {
    return fail("refund_failed", e instanceof Error ? e.message : "Refund failed.");
  }
}

// ============================================================================
// H. Sales report
// ============================================================================
function mytDay(iso: string) {
  return new Date(new Date(iso).getTime() + 8 * 3600_000).toISOString().slice(0, 10);
}

/** A parent count cannot detect PostgREST clipping nested order_items.
 * Count the real line rows directly in bounded batches; fail closed on any
 * error, missing count, or mismatch before displaying units/product sales.
 */
async function hasCompleteMerchandiseLines(sb: any, orders: Array<Record<string, any>>): Promise<boolean> {
  const expected = orders.reduce((sum, order) => sum + order.order_items.length, 0);
  let counted = 0;
  const batchSize = 100;
  for (let start = 0; start < orders.length; start += batchSize * 5) {
    const batch: string[][] = [];
    for (let offset = start; offset < Math.min(start + batchSize * 5, orders.length); offset += batchSize) {
      batch.push(orders.slice(offset, offset + batchSize).map((order) => String(order.id)));
    }
    let results: any[];
    try {
      results = await Promise.all(batch.map((ids) => sb
        .from("order_items")
        .select("id", { count: "exact", head: true })
        .in("order_id", ids)));
    } catch {
      return false;
    }
    for (const result of results) {
      if (result.error || !Number.isSafeInteger(result.count) || result.count < 0) return false;
      counted += result.count;
    }
  }
  return counted === expected;
}

export async function storeSalesReport(
  ctx: ToolContext,
  input: { from?: string; to?: string; group_by: "day" | "product" },
): Promise<StoreOpResult> {
  const g = await guardStore(ctx);
  if (!g.ok) return g;
  const { sb } = g;
  const to = input.to ?? new Date().toISOString();
  const from = input.from ?? new Date(Date.now() - 30 * 86_400_000).toISOString();
  const CAP = 5000;
  const { data, error, count } = await sb
    .from("orders")
    .select("id, created_at, status, total_cents, currency, payment_mode, order_items(product_title, quantity, unit_price_cents), order_entitlements(id)", { count: "exact" })
    .in("status", [...PAID_ORDER_STATES])
    .gte("created_at", from)
    .lte("created_at", to)
    .order("created_at", { ascending: true })
    .limit(CAP);
  if (error || !Array.isArray(data)) return fail("read_failed", "Could not read a complete orders result for the report.");
  // PostgREST can impose a lower row cap than the requested limit.
  // Only an exact count equal to returned rows establishes completeness;
  // exactly CAP rows is valid if count equals CAP.
  if (!Number.isSafeInteger(count) || count !== data.length) {
    return fail("report_incomplete", "Sales report result is incomplete. Narrow the date range; no partial revenue total was returned.");
  }
  // Reuse the same live-vs-sandbox/free authority as Admin Store Analytics.
  // A payment for a Flex League entitlement alone is NOT a Store merchandise
  // sale: require at least one positive-quantity order_items line.
  let classificationUnavailable = false;
  let heldMixedOrders = 0;
  const rows = (data as Array<Record<string, any>>).filter((o) => {
    if (!isLiveOrder(o as any)) return false;
    // The report uses the service-role connection, which bypasses RLS; the
    // order_entitlements(order_id) FK makes the collection relation explicit.
    // Missing embedded arrays must never be mistaken for an empty collection.
    if (!Array.isArray(o.order_items) || !Array.isArray(o.order_entitlements)) {
      classificationUnavailable = true;
      return false;
    }
    // The full total of a mixed merchandise/competition order cannot be
    // attributed to the Store. Hold it out for line-level reconciliation.
    if (o.order_entitlements.length > 0) {
      if (o.order_items.length > 0) heldMixedOrders++;
      return false;
    }
    if (!Number.isSafeInteger(o.total_cents) || o.total_cents <= 0 ||
        o.order_items.length === 0 ||
        !o.order_items.every((item: any) =>
          Number.isSafeInteger(item.quantity) && item.quantity > 0 &&
          Number.isSafeInteger(item.unit_price_cents) && item.unit_price_cents >= 0)) {
      classificationUnavailable = true;
      return false;
    }
    return true;
  });
  if (classificationUnavailable) {
    return fail("report_classification_unavailable", "Merchandise and entitlement classification could not be verified. No partial revenue total was returned.");
  }
  if (!rows.length) {
    return ok({ from, to, group_by: input.group_by, orders: 0, excluded_mixed_orders: heldMixedOrders, message: "No live merchandise revenue orders in range.", groups: [] });
  }
  if (!(await hasCompleteMerchandiseLines(sb, rows))) {
    return fail("report_incomplete", "Merchandise line coverage could not be verified; no partial units or revenue total was returned.");
  }
  const groups = new Map<string, { key: string; currency: string; orders: Set<string>; units: number; revenue_cents: number }>();
  const totals = new Map<string, { orders: number; revenue_cents: number }>();
  for (const o of rows) {
    const t = totals.get(o.currency) ?? { orders: 0, revenue_cents: 0 };
    t.orders += 1;
    t.revenue_cents += o.total_cents ?? 0;
    totals.set(o.currency, t);
    if (input.group_by === "day") {
      const k = `${mytDay(o.created_at)}|${o.currency}`;
      const gr = groups.get(k) ?? { key: mytDay(o.created_at), currency: o.currency, orders: new Set(), units: 0, revenue_cents: 0 };
      gr.orders.add(o.id);
      gr.revenue_cents += o.total_cents ?? 0;
      gr.units += ((o.order_items ?? []) as Array<{ quantity: number }>).reduce((s, i) => s + (i.quantity ?? 0), 0);
      groups.set(k, gr);
    } else {
      for (const i of (o.order_items ?? []) as Array<Record<string, any>>) {
        const k = `${i.product_title}|${o.currency}`;
        const gr = groups.get(k) ?? { key: i.product_title, currency: o.currency, orders: new Set(), units: 0, revenue_cents: 0 };
        gr.orders.add(o.id);
        gr.units += i.quantity ?? 0;
        gr.revenue_cents += (i.unit_price_cents ?? 0) * (i.quantity ?? 0);
        groups.set(k, gr);
      }
    }
  }
  return ok({
    from,
    to,
    group_by: input.group_by,
    basis:
      input.group_by === "day"
        ? "Non-sandbox/non-free merchandise order totals (including legacy unclassified payment modes, shipping and discounts) in Malaysia time. Excludes entitlement-only/mixed orders and refunded states; not independently provider-capture reconciled."
        : "Non-sandbox/non-free merchandise line value (including legacy unclassified payment modes) before discounts/shipping. Entitlement-only/mixed orders and refunded states excluded; not independently provider-capture reconciled.",
    truncated: false,
    excluded_mixed_orders: heldMixedOrders,
    totals: [...totals.entries()].map(([currency, t]) => ({ currency, ...t })),
    groups: [...groups.values()]
      .map((gr) => ({ key: gr.key, currency: gr.currency, orders: gr.orders.size, units: gr.units, revenue_cents: gr.revenue_cents }))
      .sort((a, b) => (input.group_by === "day" ? a.key.localeCompare(b.key) : b.revenue_cents - a.revenue_cents)),
  });
}

// ============================================================================
// I. Bulk product update — through the product authority.
// ============================================================================
export type BulkSet = { active?: boolean; price_cents?: number; compare_at_cents?: number | null; tags_add?: string[] };

/**
 * 025 S003 — the pre-image a bulk plan is bound to.
 *
 * Everything the plan reads must be in the hash, or a concurrent edit slips through
 * the confirm. Bookkeeping timestamps are excluded (they change on an edit that does
 * not alter what this plan sees) and the nested reads are sorted, because PostgREST
 * returns them without an ORDER BY and an unstable array order would refuse a plan
 * that never changed.
 */
function bulkPreimage(product: Record<string, any> | undefined, id: string): unknown {
  if (!product) return { id, missing: true };
  const byUrl = (a: any, b: any) => String(a?.url ?? "").localeCompare(String(b?.url ?? ""));
  const byVariant = (a: any, b: any) =>
    `${a?.size ?? ""}|${a?.color ?? ""}`.localeCompare(`${b?.size ?? ""}|${b?.color ?? ""}`);
  const byPath = (a: any, b: any) => String(a?.storage_path ?? "").localeCompare(String(b?.storage_path ?? ""));
  const { updated_at: _u, created_at: _c, ...rest } = product;
  return {
    ...rest,
    product_images: [...(product.product_images ?? [])].sort(byUrl),
    product_variants: [...(product.product_variants ?? [])].sort(byVariant),
    product_digital_assets: [...(product.product_digital_assets ?? [])].sort(byPath),
  };
}

/** True when the row already holds every value this plan would write. */
function bulkRowSatisfied(
  plan: { columns: Record<string, unknown>; visibility: "publish" | "unpublish" | null },
  product: Record<string, any> | undefined,
): boolean {
  if (!product) return false;
  for (const [key, value] of Object.entries(plan.columns)) {
    if (canonicalJson(product[key] ?? null) !== canonicalJson(value ?? null)) return false;
  }
  if (plan.visibility === "publish") return product.is_active === true && product.status === "published";
  if (plan.visibility === "unpublish") return product.is_active !== true && product.status !== "published";
  return true;
}

export async function storeBulkUpdateProducts(
  ctx: ToolContext,
  input: { product_ids: string[]; set: BulkSet; dry_run?: boolean; confirm?: boolean; plan_hash?: string },
): Promise<StoreOpResult> {
  const g = await guardStore(ctx);
  if (!g.ok) return g;
  const { sb, userId } = g;
  const ids = [...new Set(input.product_ids)];
  if (!ids.length || ids.length > 50) return fail("invalid_input", "Pass 1–50 product ids.");
  const set = input.set ?? {};
  if (!Object.keys(set).length) return fail("invalid_input", "Nothing to change.");

  const { data, error } = await sb
    .from("products")
    .select(
      "*, product_images(url, alt), product_variants(size, color, stock, price_cents), product_digital_assets(storage_path, is_current)",
    )
    .in("id", ids);
  if (error) return fail("read_failed", "Could not read the products.");
  const byId = new Map(((data ?? []) as Array<Record<string, any>>).map((p) => [p.id, p]));

  type Plan = { product_id: string; title: string | null; columns: Record<string, unknown>; visibility: "publish" | "unpublish" | null; refused: string[] };
  const plans: Plan[] = ids.map((id) => {
    const p = byId.get(id);
    if (!p) return { product_id: id, title: null, columns: {}, visibility: null, refused: ["not_found"] };
    const columns: Record<string, unknown> = {};
    const refused: string[] = [];
    if (set.price_cents !== undefined) columns.price_cents = set.price_cents;
    if (set.compare_at_cents !== undefined) columns.compare_at_price_cents = set.compare_at_cents;
    if (set.tags_add?.length) {
      const meta = { ...((p.metadata ?? {}) as Record<string, unknown>) };
      const cur = Array.isArray(meta.seo_keywords) ? (meta.seo_keywords as string[]) : [];
      meta.seo_keywords = [...new Set([...cur, ...set.tags_add.map((t) => t.trim()).filter(Boolean)])].slice(0, 20);
      columns.metadata = meta;
    }
    const price = (columns.price_cents ?? p.price_cents) as number;
    const compare = ("compare_at_price_cents" in columns ? columns.compare_at_price_cents : p.compare_at_price_cents) as number | null;
    if (compare != null && compare <= price) refused.push("compare_at_not_above_price");
    const merged = { ...p, ...columns };
    const willBeActive = set.active ?? p.is_active === true;
    let visibility: Plan["visibility"] = null;
    if (set.active === true && p.is_active !== true) visibility = "publish";
    if (set.active === false && (p.is_active === true || p.status === "published")) visibility = "unpublish";
    if (willBeActive) {
      const truth = validateProductCatalogTruth(merged);
      if (!truth.ok) refused.push(...truth.errors);
      if (visibility === "publish") {
        const ready = evaluatePublishReadiness(merged);
        if (!ready.ok) refused.push(...ready.reasons);
      }
    }
    return { product_id: id, title: p.title ?? null, columns, visibility, refused };
  });

  const summary = plans.map((pl) => ({
    product_id: pl.product_id,
    title: pl.title,
    changes: Object.keys(pl.columns).map((k) => (k === "metadata" ? "tags (seo_keywords)" : k)),
    visibility: pl.visibility,
    will_apply: pl.refused.length === 0,
    refused_reasons: pl.refused,
  }));

  // 025 S003 — the hash the operator saw. It covers the set AND the state of every
  // product in the plan, so a price changed in another tab cannot be overwritten by
  // a confirm prepared before that change.
  const normalisedSet = {
    ...set,
    tags_add: set.tags_add ? [...set.tags_add].sort() : undefined,
  };
  const planHash = createHash("sha256")
    .update(canonicalJson({ set: normalisedSet, rows: ids.map((id) => bulkPreimage(byId.get(id), id)) }))
    .digest("hex");

  if (input.dry_run) return ok({ dry_run: true, plan: summary, plan_hash: planHash });
  if (input.confirm !== true) {
    return ok({
      confirmation_required: true,
      plan: summary,
      plan_hash: planHash,
      next_action:
        "Show this plan to the owner. Products with refused_reasons are skipped. Call again with confirm=true and this plan_hash to apply.",
    });
  }

  if (input.plan_hash !== planHash) {
    // A retry after a successful apply recomputes a different hash, because the rows
    // now hold the intended values. That is a replay, not a stale plan: say so instead
    // of asking the operator to preview work that is already done.
    const pending = plans.filter((pl) => pl.refused.length === 0 && !bulkRowSatisfied(pl, byId.get(pl.product_id)));
    if (pending.length === 0) {
      return ok({
        applied: 0,
        skipped: plans.filter((pl) => pl.refused.length > 0).length,
        already_applied: true,
        results: plans.map((pl) => ({
          product_id: pl.product_id,
          applied: false,
          ...(pl.refused.length ? { error: pl.refused.join("; ") } : { already_applied: true }),
        })),
      });
    }
    return fail(
      "stale_preview",
      "The products changed after the preview. Preview again for a new plan_hash, then apply.",
    );
  }

  const authority = await import("@/lib/store/product-authority.server");
  const actx = { supabase: sb as never, userId };
  const results: Array<{ product_id: string; applied: boolean; error?: string }> = [];
  for (const pl of plans) {
    if (pl.refused.length) {
      results.push({ product_id: pl.product_id, applied: false, error: pl.refused.join("; ") });
      continue;
    }
    try {
      if (Object.keys(pl.columns).length) await authority.updateProductDraft({ id: pl.product_id, ...pl.columns }, actx);
      if (pl.visibility === "publish") await authority.publishProduct({ productId: pl.product_id }, actx);
      if (pl.visibility === "unpublish") await authority.unpublishProduct({ productId: pl.product_id }, actx);
      results.push({ product_id: pl.product_id, applied: true });
    } catch (e) {
      results.push({ product_id: pl.product_id, applied: false, error: e instanceof Error ? e.message : "failed" });
    }
  }
  await audit(sb, userId, "store_bulk_update_products", "products", null, {
    set,
    applied: results.filter((r) => r.applied).map((r) => r.product_id),
    skipped: results.filter((r) => !r.applied).map((r) => r.product_id),
  });
  return ok({
    applied: results.filter((r) => r.applied).length,
    skipped: results.filter((r) => !r.applied).length,
    results,
  });
}
