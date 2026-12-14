/**
 * R177 - read HitPay's recurring-billing webhook body.
 *
 * What the live bodies actually look like, measured from four verified deliveries on
 * 2026-12-14 at 14:39 (event recurring_billing.subscription_updated, green HMAC,
 * HTTP 200): the body is
 *
 *   { event: string, changed_fields: string[], recurring_billing: { id, status,
 *     reference, amount, price, currency, customer_email, name, cycle, created_at,
 *     updated_at, expires_at, total_charge, times_charged, times_to_be_charged,
 *     business_recurring_plans_id, url, ... } }
 *
 * The subscription id is at recurring_billing.id. The route was reading
 * payload.recurring_billing_id and payload.subscription_id at the top level, which are
 * null on this shape, so every delivery parked as evidence-unbound.
 *
 * Two rules this module exists to keep:
 *  1. A recurring-billing event carries subscription state, never a charge. It can
 *     change what a member's subscription is; it can never mark anything paid.
 *  2. An id is only usable when it is a UUID at a known path. Anything else returns a
 *     reason, so the caller parks the delivery instead of guessing.
 */

export type RecurringEventIdPath = "recurring_billing.id" | "subscription_id" | "recurring_billing_id";

export type ParsedRecurringEvent = {
  kind: "recurring_billing";
  event: string | null;
  changedFields: string[];
  subscriptionId: string | null;
  idPath: RecurringEventIdPath | null;
  status: string | null;
  reference: string | null;
  currency: string | null;
  amountMinor: number | null;
  customerEmail: string | null;
  terminal: boolean;
  blocksCheckout: boolean;
  isCharge: false;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BLOCKING = new Set(["scheduled", "active", "retrying"]);
const TERMINAL = new Set(["canceled", "cancelled", "inactive", "completed"]);

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

export function isTerminalStatus(status: unknown): boolean {
  return TERMINAL.has(String(status ?? "").toLowerCase());
}

export function isBlockingBillingStatus(status: unknown): boolean {
  return BLOCKING.has(String(status ?? "").toLowerCase());
}

export function parseRecurringBillingEvent(payload: unknown): ParsedRecurringEvent | null {
  const body = asRecord(payload);
  if (!body) return null;

  const billing = asRecord(body.recurring_billing);
  const event = asString(body.event);
  if (!billing && !(event ?? "").toLowerCase().startsWith("recurring_billing.")) return null;
  // A charge delivery carries charge_id and no recurring_billing. Never read it here.
  if (!billing && asString(body.charge_id)) return null;

  let subscriptionId: string | null = null;
  let idPath: RecurringEventIdPath | null = null;
  const candidates: Array<[RecurringEventIdPath, unknown]> = [
    ["recurring_billing.id", billing?.id],
    ["subscription_id", body.subscription_id],
    ["recurring_billing_id", body.recurring_billing_id],
  ];
  for (const [path, value] of candidates) {
    const candidate = asString(value);
    if (candidate && UUID.test(candidate)) {
      subscriptionId = candidate.toLowerCase();
      idPath = path;
      break;
    }
  }

  const status = asString(billing?.status ?? body.status)?.toLowerCase() ?? null;
  const changedRaw = Array.isArray(body.changed_fields) ? body.changed_fields : [];
  const changedFields = changedRaw.map((x) => asString(x)).filter((x): x is string => Boolean(x));

  const amount = asNumber(billing?.amount ?? body.amount);
  const price = asNumber(billing?.price);

  return {
    kind: "recurring_billing",
    event,
    changedFields,
    subscriptionId,
    idPath,
    status,
    reference: asString(billing?.reference ?? body.reference),
    currency: asString(billing?.currency ?? body.currency)?.toLowerCase() ?? null,
    amountMinor: amount !== null ? amount : price,
    customerEmail: asString(billing?.customer_email)?.toLowerCase() ?? null,
    terminal: isTerminalStatus(status),
    blocksCheckout: isBlockingBillingStatus(status),
    isCharge: false,
  };
}

/**
 * What the route should do to the member's record for this status, and nothing more.
 *
 * "end_subscription" means the provider says this subscription is over: write the
 * bound row and mirror it on the membership with the same writer the charge path uses.
 * "none" means leave everything alone. There is deliberately no "grant" value: a
 * recurring-billing event can end a subscription, never start or extend one.
 */
export function recurringStatusAction(status: unknown): "none" | "end_subscription" {
  return isTerminalStatus(status) ? "end_subscription" : "none";
}

export function recurringEventRejection(parsed: ParsedRecurringEvent | null): string | null {
  if (!parsed) return "not_a_recurring_billing_event";
  if (!parsed.subscriptionId) return "no_subscription_id_in_body";
  if (!parsed.status) return "no_status_in_body";
  return null;
}
