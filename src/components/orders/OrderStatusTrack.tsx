/**
 * Phase E Task 2 — where this order actually is.
 *
 * The order card used to print one lowercase status word (`paid`, `packed`,
 * `pending_review`) and nothing else. That single word cannot tell a customer
 * whether anything is left to happen, and a customer who bought a PDF was
 * shown the same vocabulary as someone waiting for a parcel.
 *
 * (The prose above deliberately avoids the phrase "...tell <preposition> a
 * quoted word": `scripts/review-diff.cjs` scans comments too and read it as an
 * undeclared package import, which blocks the push gate as Critical. Same
 * class of trap as `contrast-wcag-aa.test.ts` matching class names in
 * comments.)
 *
 * Four tracks, because there are four honest answers:
 *   shipping  Placed -> Paid -> Packed -> Shipped -> Delivered
 *   download  Placed -> Paid -> Check library (not asserted delivered)
 *   unlock    Placed -> Paid -> Check benefits (not asserted granted)
 *   unknown   Placed -> Paid                (no delivery claim at all)
 *
 * `unlock` exists for the same reason Task 1 exists, mirrored: showing
 * "Packed / Shipped / Delivered" to someone who bought an XP boost is the
 * identical lie as telling a PDF buyer their boost is activating. Nothing
 * about an account unlock moves.
 *
 * `unknown` is for a line whose declared delivery atom the resolver rejects.
 * Task 1's fix round (491c5b016) made `lineDelivery` delegate to
 * `resolveCapabilities`, so such a line now resolves `indeterminate` — the
 * same answer `commerceLineRequiresShipping` gave the MONEY quote when it
 * declined to charge for carriage. Drawing a parcel journey over it would
 * promise delivery the customer was never charged for. The track stops at the
 * payment states it can actually prove and claims nothing further.
 *
 * A terminal order (cancelled / refunded / abandoned / failed /
 * refund_requested) renders ONE chip instead. Drawing four greyed steps after
 * a cancelled order implies it is still moving; that is a lie told in UI, and
 * the plan calls it out by name ("never a fake progress line").
 *
 * 375px is a first-class target: the steps share the row with `flex-1
 * min-w-0`, labels are allowed to wrap on two short lines, and there is no
 * horizontal scroll or fixed-width connector to overflow.
 */

import { useI18n } from "@/lib/i18n";

/** Statuses that END the journey — a progress line would misrepresent them. */
const TERMINAL_LABELS: Record<string, string> = {
  cancelled: "Cancelled",
  refunded: "Refunded",
  abandoned: "Abandoned",
  // Beyond the plan's three, for the same reason: a failed payment and an open
  // refund request are not positions on the fulfilment line.
  failed: "Payment failed",
  refund_requested: "Refund requested",
};

const LABEL_TO_I18N_KEY: Record<string, string> = {
  Placed: "orders.track.placed",
  Paid: "orders.track.paid",
  Pay: "orders.track.paid",
  Packed: "orders.track.packed",
  Shipped: "orders.track.shipped",
  Delivered: "orders.track.delivered",
  Cancelled: "orders.track.cancelled",
  Refunded: "orders.track.refunded",
  Abandoned: "orders.track.abandoned",
  "Payment failed": "orders.track.failed",
  "Refund requested": "orders.track.refundRequested",
  Claimed: "orders.track.claimed",
  Verified: "orders.track.verified",
  "Ready in library": "orders.track.readyInLibrary",
  Activated: "orders.track.activated",
  Confirmed: "orders.track.confirmed",
  "Check library": "orders.track.checkLibrary",
  "Check benefits": "orders.track.checkBenefits",
};

/**
 * True when the order has ENDED. Exported so the card can render the status
 * once — the terminal chip states it — instead of printing "CANCELLED" twice.
 */
export function isTerminalOrderStatus(status: string): boolean {
  return status in TERMINAL_LABELS;
}

/**
 * Which journey this order is on. The caller derives it from the order's quote
 * lines via `order-fulfilment.ts` — see `orderTrack` in `src/routes/orders.tsx`.
 */
export type OrderTrack = "shipping" | "download" | "unlock" | "unknown";

const STEPS: Record<OrderTrack, readonly string[]> = {
  shipping: ["Placed", "Paid", "Packed", "Shipped", "Delivered"],
  download: ["Placed", "Paid", "Check library"],
  unlock: ["Placed", "Paid", "Check benefits"],
  unknown: ["Placed", "Paid"],
};

const FREE_STEPS: Record<OrderTrack, readonly string[]> = {
  shipping: ["Claimed", "Packed", "Shipped", "Delivered"],
  download: ["Claimed", "Verified", "Ready in library"],
  unlock: ["Claimed", "Activated"],
  unknown: ["Claimed", "Confirmed"],
};

/**
 * Furthest step the order has reached, as an index into the step list.
 *
 * `pending` / `pending_review` sit at "Placed": the order exists, the money
 * has not cleared. Free digital claims jump to "Ready in library" once settled;
 * paid orders stop at "Paid" until library entitlement is verified separately.
 */
function reachedIndex(status: string, track: OrderTrack, isFree: boolean): number {
  const steps = isFree ? FREE_STEPS[track] : STEPS[track];
  const last = steps.length - 1;
  const digital = track !== "shipping";
  if (isFree) {
    switch (status) {
      case "pending":
      case "pending_review":
        return 0;
      case "paid":
        return digital ? last : 0;
      case "packed":
        return digital ? last : 1;
      case "shipped":
        return digital ? last : 2;
      case "delivered":
        return last;
      default:
        return 0;
    }
  }
  switch (status) {
    case "pending":
    case "pending_review":
      return 0;
    case "paid":
      return 1;
    case "packed":
      return digital ? 1 : 2;
    case "shipped":
      return digital ? 1 : 3;
    case "delivered":
      return digital ? 1 : last;
    default:
      // An unrecognised status is honestly reported as "we know it was placed"
      // rather than guessed further down the line.
      return 0;
  }
}

export interface OrderStatusTrackProps {
  /** `orders.status` verbatim. */
  status: string;
  /** Which journey to draw. */
  track: OrderTrack;
  /** `#A099BD6D` — used only for the list's accessible name. */
  orderRef: string;
  /** True for `payment_mode === "free"` claims (no financial payment step). */
  isFree?: boolean;
}

export function OrderStatusTrack({ status, track, orderRef, isFree = false }: OrderStatusTrackProps) {
  const { t } = useI18n();
  const localizeLabel = (raw: string) => {
    const key = LABEL_TO_I18N_KEY[raw];
    return key ? t(key) : raw;
  };
  const terminal = TERMINAL_LABELS[status];
  if (terminal) {
    const localizedTerminal = localizeLabel(terminal);
    return (
      <p
        data-testid="order-status-terminal"
        className="mt-3 inline-flex items-center gap-2 rounded-full border border-rose-400/35 bg-rose-500/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-rose-200"
      >
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-rose-300" />
        {localizedTerminal}
      </p>
    );
  }

  const baseSteps = isFree ? FREE_STEPS[track] : STEPS[track];
  const steps =
    !isFree && (status === "pending" || status === "pending_review")
      ? baseSteps.map((label, idx) => (idx === 1 && label === "Paid" ? "Pay" : label))
      : baseSteps;
  const reached = reachedIndex(status, track, isFree);

  return (
    <div
      data-testid="order-status-track"
      role="list"
      aria-label={`Order ${orderRef} progress`}
      className="mt-3 flex items-start gap-1"
    >
      {steps.map((label, i) => {
        const state = i < reached ? "done" : i === reached ? "current" : "upcoming";
        const dot =
          state === "upcoming"
            ? "bg-border"
            : state === "current"
              ? "bg-emerald-glow ring-2 ring-emerald-glow/35"
              : "bg-emerald-glow/70";
        // 80% is the dimmest mist alpha the WCAG AA floor permits on obsidian;
        // everything fainter is below 4.5:1 and is rejected by
        // src/test/contrast-wcag-aa.test.ts (which also scans comments, so the
        // rejected class names are deliberately not spelled out here). The
        // emerald "completed" meaning is carried by the dot and the connector
        // rather than by fading the label below legibility.
        const text =
          state === "upcoming"
            ? "text-mist/80"
            : state === "current"
              ? "text-emerald-glow"
              : "text-mist";
        return (
          <div
            key={label}
            role="listitem"
            aria-label={`${label} — ${state === "current" ? "current step" : state}`}
            className="flex min-w-0 flex-1 flex-col items-center gap-1"
          >
            <div className="flex w-full items-center" aria-hidden="true">
              <span
                className={`h-px flex-1 ${i === 0 ? "bg-transparent" : i <= reached ? "bg-emerald-glow/40" : "bg-border"}`}
              />
              <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
              <span
                className={`h-px flex-1 ${i === steps.length - 1 ? "bg-transparent" : i < reached ? "bg-emerald-glow/40" : "bg-border"}`}
              />
            </div>
            <span
              className={`text-center text-[9px] font-semibold uppercase leading-tight tracking-[0.08em] ${text}`}
            >
              {localizeLabel(label)}
            </span>
          </div>
        );
      })}
    </div>
  );
}
