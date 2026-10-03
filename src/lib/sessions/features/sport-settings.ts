/**
 * Spec 015 T061 / FR-F03 — the existing per-sport settings, registered as a
 * session feature.
 *
 * Behaviour-identical registration: this feature carries ONLY a settings
 * schema + defaults that mirror what the code already persists. It declares no
 * hooks, so wiring the lifecycle into the registry changes nothing. The schema
 * is deliberately the SAME permissive shape `SessionInput.sport_settings`
 * already accepts (`{ [groupId]: string | boolean | string[] }`, keys matching
 * `[a-z0-9_]+`) — it must never reject a session the old code accepted, and it
 * has no required field.
 *
 * Existing sessions store their extras FLAT in `sessions.sport_settings`. The
 * registry reads a feature's slice from `sport_settings.features.<id>` (plan
 * AD-5), which is absent on every session created before T061 — so
 * `resolveFeatureSettings` returns the empty defaults and nothing changes.
 */
import { z } from "zod";
import type { SessionFeature } from "../feature-registry";

/** Mirrors `SessionInput.sport_settings` in `src/lib/sessions.functions.ts`. */
export const SportSettingsSliceSchema = z.record(
  z
    .string()
    .min(1)
    .max(48)
    .regex(/^[a-z0-9_]+$/i),
  z.union([z.string().max(48), z.boolean(), z.array(z.string().max(48)).max(16)]),
);

export type SportSettingsSlice = z.infer<typeof SportSettingsSliceSchema>;

export const sportSettingsFeature: SessionFeature<SportSettingsSlice> = {
  id: "sport_settings",
  version: 1,
  settingsSchema: SportSettingsSliceSchema,
  defaults: {},
};
