/**
 * Spec 015 T060 / FR-F03 — explicit session feature manifest.
 *
 * NO dynamic discovery: every feature is an explicit import so the bundle and
 * the registration order are statically knowable. T061 registers the real
 * features (sport settings, payments); the list starts minimal on purpose.
 */
import type { SessionFeature } from "../feature-registry";
import { getFeatures, registerFeature } from "../feature-registry";
import { kitColourFeature } from "./kit-colour";
import { paymentsFeature } from "./payments";
import { sportSettingsFeature } from "./sport-settings";

/**
 * Explicit, ordered feature list. T061 registers the real features here: the
 * existing sport settings and payments, in that order. Both are
 * behaviour-identical (settings schema + defaults only, no hooks). T063 appends
 * the sample flagged `kit_colour` feature (settings + slots only, no hooks, off
 * by default) as the SC-5 proof — the manifest is not a core lifecycle file.
 * The `unknown` element type is required because `SessionFeature<S>` is
 * invariant in `S`.
 */
export const sessionFeatures: SessionFeature<unknown>[] = [
  sportSettingsFeature as unknown as SessionFeature<unknown>,
  paymentsFeature as unknown as SessionFeature<unknown>,
  kitColourFeature as unknown as SessionFeature<unknown>,
];

/**
 * Register every feature in `sessionFeatures`, exactly once. Safe to call more
 * than once (e.g. from multiple entry points): features already in the registry
 * are skipped, and a duplicate id inside the manifest still throws.
 */
export function registerSessionFeatures(): void {
  const existing = new Set(getFeatures().map((feature) => feature.id));
  const seen = new Set<string>();
  for (const feature of sessionFeatures) {
    if (seen.has(feature.id)) {
      throw new Error(`Duplicate session feature id in sessionFeatures: ${feature.id}`);
    }
    seen.add(feature.id);
    if (!existing.has(feature.id)) registerFeature(feature);
  }
}
