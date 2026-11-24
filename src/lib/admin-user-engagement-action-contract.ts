import { z } from "zod";

// The legacy channel name stays compatible with admin callers. It only reads
// an existing commerce grant; no engagement action can issue a discount.
export const engagementActionInput = z.object({
  userId: z.string().uuid(),
  channel: z.enum(["push", "email", "discount"]),
  title: z.string().trim().min(1).max(120).optional(),
  body: z.string().trim().min(1).max(1000).optional(),
  locale: z.enum(["en", "ms", "ar", "id", "tr", "ur", "fr"]).optional(),
  confirmToken: z.string().min(1).max(512).optional(),
}).strict().superRefine((value, context) => {
  if (value.channel === "email" && (!value.title || !value.body)) {
    context.addIssue({ code: "custom", message: "Review an email subject and message first." });
  }
  if (value.channel !== "email" && (value.title || value.body || value.confirmToken)) {
    context.addIssue({ code: "custom", message: "This action does not accept message or approval fields." });
  }
});
export type EngagementActionInput = z.infer<typeof engagementActionInput>;

// Projection of Agent02's commerce_free_reward_quote_v1 read contract.
// Issuance, eligibility, cost approval and consumption stay in commerce.
export const engagementRewardReceipt = z.object({
  status: z.enum(["available", "reserved", "reservation_review", "redeemed", "expired", "not_first_purchase", "policy_changed", "source_unavailable", "ineligible_cart"]),
  grant_id: z.string().uuid(),
  source_product_id: z.string().uuid(),
  source_claim_id: z.string().uuid(),
  percent: z.union([z.literal(5), z.literal(10)]),
  code: z.string().regex(/^IFR-[A-F0-9]{32}$/),
  expires_at: z.string().datetime({ offset: true }),
  policy_revision: z.string().uuid(),
  effective_policy_revision: z.string().uuid().nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  amount_cents: z.literal(0),
}).strict().superRefine((value, context) => {
  if (value.code !== "IFR-" + value.grant_id.replace(/-/g, "").toUpperCase()
    || (value.status === "available" && !value.effective_policy_revision)) {
    context.addIssue({ code: "custom", message: "Unverified reward receipt." });
  }
});
export const engagementRewardRead = z.union([
  z.object({ status: z.literal("none"), amount_cents: z.literal(0) }).strict(),
  engagementRewardReceipt,
]);
export type EngagementRewardReceipt = z.infer<typeof engagementRewardReceipt>;
