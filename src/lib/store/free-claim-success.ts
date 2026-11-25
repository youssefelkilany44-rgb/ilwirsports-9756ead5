import { isPaidFulfillmentStatus } from "./order-status";
import type { FreeRewardStatus } from "./free-reward-quote.server";

type Receipt = {
  payment_mode?: unknown;
  total_cents?: unknown;
  status?: unknown;
  payment_status?: unknown;
};

/** Display gate only: a zero-priced paid order alone does not prove a free claim. */
export function isVerifiedFreeClaimReceipt(receipt: Receipt | null | undefined): boolean {
  if (receipt?.payment_mode !== "free" || receipt.total_cents !== 0) return false;
  const status = typeof receipt.status === "string" ? receipt.status.toLowerCase() : "";
  const payment =
    typeof receipt.payment_status === "string" ? receipt.payment_status.toLowerCase() : "";
  if (
    [status, payment].some((value) =>
      ["refunded", "cancelled", "canceled", "failed"].includes(value),
    )
  )
    return false;
  return isPaidFulfillmentStatus(status) || (!status && payment === "succeeded");
}

export type AccountReward = Exclude<FreeRewardStatus, { status: "none" }>;

export const accountRewardMessages: Record<
  AccountReward["status"],
  { title: string; body: string }
> = {
  available: {
    title: "Available for an eligible purchase",
    body: "Your bag confirms eligibility, the exact saving and which available benefit applies.",
  },
  reserved: {
    title: "Reserved for an existing order",
    body: "Review your orders before starting another purchase with this reward.",
  },
  reservation_review: {
    title: "Reservation needs review",
    body: "Check your existing order for its latest status before trying this reward again.",
  },
  redeemed: {
    title: "Reward already used",
    body: "This account reward has been redeemed. Your order history has the receipt.",
  },
  expired: {
    title: "Reward expired",
    body: "This reward is past its expiry and cannot be applied to a new purchase.",
  },
  not_first_purchase: {
    title: "First purchase requirement not met",
    body: "This account no longer meets the reward's first paid purchase requirement.",
  },
  policy_changed: {
    title: "Reward currently unavailable",
    body: "The offer is no longer available under its current terms.",
  },
  source_unavailable: {
    title: "Original claim needs review",
    body: "The original claim cannot currently support this reward. Check that order for its status.",
  },
  ineligible_cart: {
    title: "Not eligible for this bag",
    body: "This bag does not meet the reward's current terms. Checkout checks eligibility again when the bag changes.",
  },
};
