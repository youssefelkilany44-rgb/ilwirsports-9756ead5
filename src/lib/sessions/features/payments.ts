/**
 * Spec 015 T061 / FR-F03 — the session fee / payment-policy behaviour,
 * registered as a session feature.
 *
 * Behaviour-identical registration: only a settings schema + defaults that
 * describe what the code already does. No hooks, so wiring the lifecycle into
 * the registry changes nothing.
 *
 * The defaults mirror the current money model exactly (see
 * `src/lib/session-payment-rules.ts`):
 *  - `fee_cents` — per-head price, 0 = free (`SessionInput.fee_cents` default 0,
 *    `min(0).max(100000)`);
 *  - `payment_qr_url` — DuitNow QR the player pays to, absent while free;
 *  - `require_qr_when_paid` — the existing rule that a fee > 0 must carry a QR
 *    (`assertSessionPayment`).
 *
 * Every field is optional with a default, so the schema can never reject a
 * session and adds no required field. The slice lives under
 * `sport_settings.features.payments` (plan AD-5); it is absent on every session
 * created before T061, so the defaults apply and nothing changes.
 */
import { z } from "zod";
import type { SessionFeature } from "../feature-registry";

// Every field is optional and the concrete policy lives in `defaults` below, so
// the schema can never reject a slice and adds no required field. (`.default()`
// is avoided on purpose: a ZodDefault makes the schema's input type diverge from
// its output, which does not fit `SessionFeature<S>`'s `ZodType<S>`.)
export const PaymentsSettingsSchema = z.object({
  fee_cents: z.number().int().min(0).max(100000).optional(),
  payment_qr_url: z.string().nullable().optional(),
  require_qr_when_paid: z.boolean().optional(),
});

export type PaymentsSettings = z.infer<typeof PaymentsSettingsSchema>;

export const paymentsFeature: SessionFeature<PaymentsSettings> = {
  id: "payments",
  version: 1,
  settingsSchema: PaymentsSettingsSchema,
  defaults: { fee_cents: 0, payment_qr_url: null, require_qr_when_paid: true },
};
