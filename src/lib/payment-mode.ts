import { resolveHitpayMode, type HitpayMode } from "@/lib/hitpay-mode";

/**
 * Was this order real money, or a test?
 *
 * Until now a sandbox order and a live order were byte-identical in the
 * database: `HITPAY_MODE` only chose which host the checkout POSTed to, and
 * nothing about the environment was written down. So the 25 orders sitting in
 * the admin today — all created against the sandbox — will sit next to the
 * first real customer orders with no way to tell them apart. Fulfilling a test
 * order ships goods nobody paid for; cancelling a real one loses a customer.
 *
 * `orders.payment_mode` records the environment the charge was created in, and
 * these helpers turn it into something the admin can read at a glance.
 */

/**
 * `"unknown"` is a real, distinct state and must never be collapsed into
 * `"sandbox"`. An order written before the column existed genuinely has no
 * recorded environment, and quietly labelling it a test is the one mistake
 * that costs a customer their order.
 */
export type OrderPaymentMode = HitpayMode | "free" | "unknown";

/** Read the recorded mode off an order row, tolerating rows that predate the column. */
export function orderPaymentMode(order: { payment_mode?: string | null } | null | undefined): OrderPaymentMode {
  const raw = (order?.payment_mode ?? "").trim().toLowerCase();
  if (raw === "live") return "live";
  if (raw === "sandbox") return "sandbox";
  // Free claims are stamped "free" and never touch HitPay. They are a known state, not an unrecorded one.
  if (raw === "free") return "free";
  return "unknown";
}

/** True only when the order is known to have moved real money. */
export function isRealMoneyOrder(order: { payment_mode?: string | null } | null | undefined): boolean {
  return orderPaymentMode(order) === "live";
}

/** True only when the order is known to be a test. Unknown is not a test. */
export function isTestOrder(order: { payment_mode?: string | null } | null | undefined): boolean {
  return orderPaymentMode(order) === "sandbox";
}

export type PaymentModeBadge = {
  /** Short label for the pill. */
  label: string;
  /** Longer sentence for a tooltip / detail row. */
  detail: string;
  /** Semantic tone, mapped to colour by the caller. */
  tone: "test" | "live" | "unknown";
  /** Whether the badge should be shown at all. Live is the normal case. */
  prominent: boolean;
};

/**
 * How an order's environment should read in the admin.
 *
 * Sandbox is `prominent` because a test order in a list of real ones is the
 * dangerous case — it must announce itself. Live is the expected state once
 * the store is open, so it stays quiet. Unknown is prominent because it is a
 * question the operator has to answer before acting on the order.
 */
export function paymentModeBadge(mode: OrderPaymentMode): PaymentModeBadge {
  switch (mode) {
    case "sandbox":
      return {
        label: "TEST ORDER",
        detail: "Created against the HitPay sandbox. No money moved — do not fulfil or refund.",
        tone: "test",
        prominent: true,
      };
    case "live":
      return {
        label: "LIVE",
        detail: "Real payment through HitPay live. Fulfil and refund as normal.",
        tone: "live",
        prominent: false,
      };
    case "free":
      return {
        label: "FREE CLAIM",
        detail: "Free claim. No payment was taken, so there is nothing to verify with HitPay.",
        tone: "live",
        prominent: false,
      };
    default:
      return {
        label: "UNVERIFIED",
        detail:
          "This order was placed before the payment environment was recorded. Check the HitPay dashboard before fulfilling or refunding.",
        tone: "unknown",
        prominent: true,
      };
  }
}


/**
 * Whether the store is safe to switch to live payments.
 *
 * `HITPAY_MODE` and `HITPAY_API_KEY`/`HITPAY_SALT` are separate settings: the
 * mode picks the host, the key authenticates against it. Setting one without
 * the other does not half-work, it fails — a sandbox key against
 * api.hit-pay.com is rejected, so checkout breaks for every customer. This is
 * exactly why the mode cannot be a button in the admin UI: a button flips the
 * host, and nothing else.
 */
export type HitpayReadiness = {
  mode: HitpayMode;
  hasApiKey: boolean;
  hasSalt: boolean;
  /** Blocking problems — the store must not take live payments while non-empty. */
  blockers: string[];
  ready: boolean;
};

export function checkHitpayReadiness(
  env: { HITPAY_MODE?: string; HITPAY_API_KEY?: string; HITPAY_SALT?: string } = process.env as never,
): HitpayReadiness {
  const mode = resolveHitpayMode(env.HITPAY_MODE);
  const hasApiKey = Boolean((env.HITPAY_API_KEY ?? "").trim());
  const hasSalt = Boolean((env.HITPAY_SALT ?? "").trim());
  const blockers: string[] = [];

  if (!hasApiKey) blockers.push("HITPAY_API_KEY is not set — checkout cannot create a payment request.");
  if (!hasSalt)
    blockers.push(
      "HITPAY_SALT is not set — the webhook cannot verify callbacks, so paid orders would never be marked paid.",
    );
  if (mode === "live" && (env.HITPAY_MODE ?? "").trim() !== (env.HITPAY_MODE ?? "").trim().toLowerCase()) {
    blockers.push(
      `HITPAY_MODE is "${env.HITPAY_MODE}" — it resolves to live, but write it lowercase so every reader agrees.`,
    );
  }

  return { mode, hasApiKey, hasSalt, blockers, ready: blockers.length === 0 };
}

/**
 * Record the payment environment on a freshly created order.
 *
 * Deliberately a separate write rather than a field in the INSERT: the column
 * arrives with a migration the owner applies by hand, and the deploy that
 * carries this code can reach production first. An INSERT naming a column that
 * does not exist yet is rejected whole — checkout would break for every
 * customer to gain a label. So the order is created first and stamped after,
 * and a failure here is logged and swallowed.
 *
 * When the stamp is lost, the row keeps the column default (`'sandbox'`) or
 * NULL, and the admin reads it as a test or as unverified. Both are the safe
 * direction: an operator investigates instead of shipping goods.
 */
export async function stampOrderPaymentMode(
  client: { from: (t: string) => any },
  orderId: string,
  mode: HitpayMode,
): Promise<{ stamped: boolean; reason?: string }> {
  try {
    const { error } = await client.from("orders").update({ payment_mode: mode }).eq("id", orderId);
    if (error) {
      // 42703 = undefined_column: the migration has not been applied yet.
      console.warn("[payment_mode] stamp failed", error.code ?? "", error.message ?? error);
      return { stamped: false, reason: error.code ?? error.message ?? "update_failed" };
    }
    return { stamped: true };
  } catch (e: any) {
    console.warn("[payment_mode] stamp threw", e?.message ?? e);
    return { stamped: false, reason: e?.message ?? "threw" };
  }
}

/**
 * Admin-facing status label. A RM 0 free claim is stored as status "paid"
 * (that is what grants the entitlement), but "PAID" on a free order reads as
 * revenue. Display only: the stored status and every status-driven rule stay
 * unchanged.
 */
export function orderStatusLabel(order: {
  status: string;
  total_cents?: number | null;
  payment_mode?: string | null;
}): string {
  if (order.status === "paid" && order.payment_mode === "free" && Number(order.total_cents ?? 0) === 0) {
    return "free claim";
  }
  return order.status;
}
