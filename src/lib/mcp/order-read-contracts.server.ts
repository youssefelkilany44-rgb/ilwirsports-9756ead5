import { z } from "zod";
import { ORDER_STATUSES } from "@/lib/order-transitions";
import { ORDER_FAMILIES } from "@/lib/store/order-family";
import { ALLOWED_STORE_CURRENCIES } from "@/lib/store-product-schema";
import { validTimestamp } from "./tools/_audit-page-cursor";

export const orderId = z.string().uuid();
export const timestamp = z.string().refine(validTimestamp, "Invalid timestamp");
export const cents = z.number().int().nonnegative().safe();
const nullableText = z.string().nullable();
export const provider = z.enum(["stripe", "hitpay", "manual", "duitnow", "whatsapp"]);
export const paymentStatus = z.enum([
  "pending",
  "succeeded",
  "failed",
  "refunded",
  "pending_review",
]);

export const orderListInputSchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  category: z
    .enum([
      "all",
      "store_product",
      "paid_product",
      "free_claim",
      "competition",
      "flex_league",
      "team_league",
      "membership",
      "mixed",
      "unclassified",
      "review",
    ])
    .default("store_product"),
  payment_mode: z.enum(["all", "live", "sandbox", "free", "unknown"]).default("all"),
  offset: z.number().int().min(0).max(1_000_000).default(0),
  payment_status: paymentStatus.optional(),
  since: timestamp.optional(),
  q: z.string().trim().min(2).max(120).optional(),
  limit: z.number().int().min(1).max(50).default(20),
  before: z.string().min(12).max(1024).optional(),
});
export type OrderListInput = z.input<typeof orderListInputSchema>;

export const orderListRow = z
  .object({
    id: orderId,
    created_at: timestamp,
    status: z.enum(ORDER_STATUSES),
    total_cents: cents,
    currency: z.string().regex(/^[A-Z]{3}$/),
    item_count: cents.describe("Legacy summed quantity; equals quantity_count."),
    line_count: cents,
    quantity_count: cents,
    order_family: z.enum(ORDER_FAMILIES),
    classification_reason: z.string(),
    customer: z
      .object({ name: nullableText, email: nullableText, phone: nullableText, member: z.boolean() })
      .strict(),
    ship_to: z
      .object({ city: nullableText, postcode: nullableText, country: nullableText })
      .strict(),
    fulfilment: z
      .object({ carrier: nullableText, tracking_number: nullableText, tracking_url: nullableText })
      .strict(),
    payment: z.object({ provider, status: paymentStatus }).strict().nullable(),
    payment_mode: nullableText,
  })
  .strict();

const statusCounts = z
  .object(
    Object.fromEntries(["all", ...ORDER_STATUSES].map((status) => [status, cents.optional()])),
  )
  .strict()
  .refine((value) => typeof value.all === "number", "Missing all count");

export const orderListSchema = z
  .object({
    count: cents,
    total: cents,
    offset: cents,
    limit: z.number().int().min(1).max(50),
    status_counts: statusCounts,
    scope: z.string(),
    search_note: nullableText,
    orders: z.array(orderListRow).max(50),
    scanned_orders: cents,
    has_more: z.boolean(),
    next_before: nullableText,
    payment_basis: z.literal("latest_recorded_payment_not_verified_capture"),
    note: z.string(),
  })
  .strict();

export const orderReadErrorSchema = z
  .object({
    code: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
    message: z.string().min(1).max(500),
  })
  .strict();

const reportCommon = z.object({
  from: timestamp,
  to: timestamp,
  statement_at: timestamp,
  excluded_mixed_orders: cents,
  excluded_entitlement_orders: cents,
  excluded_unclassified_orders: cents,
  excluded_unpaid_orders: cents,
  money_basis: z.literal("captured_payment_ledger_confirmed_refunds_not_bank_payout"),
  period_basis: z.literal("order_created_at_half_open_cohort_current_ledger_snapshot"),
});
const currency = z.enum(ALLOWED_STORE_CURRENCIES);
const total = z
  .object({
    currency,
    orders: cents,
    revenue_cents: cents,
    captured_gross_cents: cents,
    confirmed_refunds_cents: cents,
  })
  .strict();
const group = z.object({ key: z.string(), currency, orders: cents, units: cents });
const empty = reportCommon
  .extend({
    group_by: z.enum(["day", "product"]),
    orders: z.literal(0),
    message: z.string(),
    groups: z.array(z.never()).max(0),
  })
  .strict();
const complete = reportCommon.extend({
  basis: z.string(),
  truncated: z.literal(false),
  totals: z.array(total).max(3),
});
const day = complete
  .extend({
    group_by: z.literal("day"),
    product_group_metric: z.null(),
    groups: z
      .array(
        group
          .extend({ key: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), revenue_cents: cents })
          .strict(),
      )
      .max(5000),
  })
  .strict();
const product = complete
  .extend({
    group_by: z.literal("product"),
    product_group_metric: z.literal(
      "line_value_before_discounts_shipping_refunds_not_captured_product_revenue",
    ),
    groups: z
      .array(
        group.extend({ key: orderId, product_title: z.string(), line_value_cents: cents }).strict(),
      )
      .max(5000),
  })
  .strict();
export const salesReportSchema = z.union([empty, day, product]);
