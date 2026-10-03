/**
 * Spec 015 T063 / FR-F01 — sample flagged `kit_colour` session feature.
 *
 * SC-5 proof target: a new session feature with ZERO edits to the core
 * lifecycle files (`sessions.functions.ts`, `attendance.functions.ts`,
 * `session-wrapup.functions.ts`, `join_session` RPC). This module carries ONLY
 * a settings schema + defaults and two UI slots. It declares no hooks, creates
 * no table, and runs no migration — settings persist in the existing
 * `sessions.sport_settings` jsonb under `features.kit_colour` (plan AD-5).
 *
 * Flagged OFF by default: `flag: "kit_colour"` + `isFeatureEnabled` fail-closed
 * semantics (unknown/missing flag ⇒ off). Slots are plain `createElement`
 * components (this file stays `.ts` on purpose) with stable test ids. No slot
 * host is built here — none exists in the tree; hosts read
 * `feature.slots` when they are added later.
 */
import { createElement } from "react";
import { z } from "zod";
import type { SessionFeature } from "../feature-registry";

const HEX_COLOUR = /^#[0-9a-fA-F]{6}$/;

// Every field is optional and the concrete policy lives in `defaults` below, so
// the schema can never reject a session and adds no required field (same shape
// discipline as `payments.ts`).
export const KitColourSettingsSchema = z.object({
  home_colour: z.string().regex(HEX_COLOUR).nullable().optional(),
  away_colour: z.string().regex(HEX_COLOUR).nullable().optional(),
});

export type KitColourSettings = z.infer<typeof KitColourSettingsSchema>;

function KitColourCreateStep() {
  return createElement(
    "div",
    { "data-testid": "kit-colour-create-step" },
    "Kit colours (optional)",
  );
}
KitColourCreateStep.displayName = "KitColourCreateStep";

function KitColourDetail() {
  return createElement("div", { "data-testid": "kit-colour-detail" }, "Kit colours");
}
KitColourDetail.displayName = "KitColourDetail";

export const kitColourFeature: SessionFeature<KitColourSettings> = {
  id: "kit_colour",
  version: 1,
  settingsSchema: KitColourSettingsSchema,
  defaults: { home_colour: null, away_colour: null },
  slots: {
    createStep: KitColourCreateStep,
    detail: KitColourDetail,
  },
  flag: "kit_colour",
};
