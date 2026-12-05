import { z } from "zod";

const uuid = z.string().uuid();
const timestamp = z.string().datetime({ offset: true });

/** Context only: account identity always comes from the authenticated JWT. */
export const freeRewardReceiptReadSchema = z
  .object({
    claim_order_id: uuid.transform((id) => id.toLowerCase()).optional(),
  })
  .strict();

export const freeRewardReceiptStatusSchema = z.enum([
  "available",
  "reserved",
  "reservation_review",
  "redeemed",
  "expired",
  "not_first_purchase",
  "source_unavailable",
]);

const unavailable = z
  .object({
    state: z.literal("unavailable"),
    cart_eligibility: z.literal("not_evaluated"),
  })
  .strict();
const none = z
  .object({
    state: z.literal("none"),
    claim_order_id: uuid.nullable(),
    cart_eligibility: z.literal("not_evaluated"),
  })
  .strict();
const grant = z
  .object({
    state: z.literal("grant"),
    status: freeRewardReceiptStatusSchema,
    grant_id: uuid,
    source_claim_id: uuid,
    source_order_id: uuid,
    source_product_id: uuid,
    issued_at: timestamp,
    expires_at: timestamp,
    percent: z.union([z.literal(5), z.literal(10)]),
    code: z.string().regex(/^ILWIR-[2-9A-HJ-KM-NP-Z]{6}$/),
    currency: z.string().regex(/^[A-Z]{3}$/),
    policy_revision: uuid,
    claim_order_id: uuid.nullable(),
    claim_relation: z.enum(["not_requested", "source_claim", "other_claim"]),
    cart_eligibility: z.literal("not_evaluated"),
  })
  .strict();

/** A grant receipt is not a quote. No amount, cart approval, private costs or scope. */
export const freeRewardReceiptSchema = z
  .discriminatedUnion("state", [unavailable, none, grant])
  .superRefine((value, ctx) => {
    if (value.state !== "grant") return;
    const issue = () =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid reward receipt binding" });
    // The account-scoped RPC is authoritative: any stored code matching the
    // brand format binds to its grant. (Codes are server-drawn, not derived.)
    if (Date.parse(value.expires_at) <= Date.parse(value.issued_at)) issue();
    if (value.claim_relation === "not_requested" && value.claim_order_id !== null) issue();
    if (value.claim_relation === "source_claim" && value.claim_order_id !== value.source_order_id)
      issue();
    if (
      value.claim_relation === "other_claim" &&
      (value.claim_order_id === null || value.claim_order_id === value.source_order_id)
    )
      issue();
  });

export type FreeRewardReceiptRead = z.infer<typeof freeRewardReceiptReadSchema>;
export type FreeRewardReceipt = z.infer<typeof freeRewardReceiptSchema>;

export function unavailableFreeRewardReceipt(): FreeRewardReceipt {
  return { state: "unavailable", cart_eligibility: "not_evaluated" };
}
