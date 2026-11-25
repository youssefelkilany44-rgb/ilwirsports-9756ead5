import { z } from "zod";

/** A policy fixes one channel for the account journey. No automatic fallback
 * after a withdrawn consent or an uncertain provider outcome. */
export const freeProductJourneyStageSchema = z
  .object({
    day: z.number().int().min(0).max(20),
    title: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .refine((value) => !/[\r\n]/.test(value)),
    body: z.string().trim().min(1).max(120),
  })
  .strict();

export const freeProductJourneyPolicySchema = z
  .object({
    source_product_id: z.string().uuid(),
    expected_revision: z.string().uuid().nullable(),
    channel: z.enum(["email", "push"]),
    locale: z.literal("en"),
    stages: z
      .array(freeProductJourneyStageSchema)
      .min(1)
      .max(3)
      .refine(
        (stages) =>
          stages.every((stage, index) => index === 0 || stage.day > stages[index - 1].day),
        "Stage days must be unique and increasing.",
      ),
  })
  .strict();

export const freeProductJourneyDueSchema = z
  .object({
    state: z.enum(["ready", "disabled"]),
    contacts: z.array(z.string().uuid()).max(3),
    enrolled: z.number().int().min(0).max(100),
  })
  .strict()
  .refine(
    (value) => new Set(value.contacts).size === value.contacts.length,
    "Duplicate contact receipt.",
  )
  .refine(
    (value) => value.state !== "disabled" || value.contacts.length === 0,
    "Disabled journeys cannot claim contacts.",
  );

export const freeProductJourneySettleSchema = z
  .object({
    state: z.literal("recorded"),
    provider_accepted: z.boolean(),
    inbox_delivered: z.null(),
    contact_state: z.enum(["waiting", "accepted", "suppressed", "skipped", "failed", "ambiguous"]),
  })
  .strict();

export type FreeProductJourneyPolicyInput = z.infer<typeof freeProductJourneyPolicySchema>;
export const FREE_PRODUCT_JOURNEY_WINDOW_DAYS = 21;
export const FREE_PRODUCT_JOURNEY_TICK_LIMIT = 3;
export const FREE_PRODUCT_JOURNEY_FAMILY = "free_product_to_paid";

/** Explicit draft defaults; configuration never enables dispatch. Actual reward
 * terms are appended from the account-bound quote at claim time and rechecked
 * at the provider boundary. No promotional code is generated here. */
export const DEFAULT_FREE_PRODUCT_JOURNEY_STAGES = [
  {
    day: 0,
    title: "Your free product is ready",
    body: "Your free product is in your library. Review your account reward if a first paid purchase is useful to you.",
  },
  {
    day: 3,
    title: "A useful next step",
    body: "We hope your free product has been useful. Your library and account reward details are available when needed.",
  },
  {
    day: 7,
    title: "Your account reward details",
    body: "If a paid product is relevant to you, review your account reward and eligible products before checking out.",
  },
] as const;
