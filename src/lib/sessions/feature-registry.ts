/**
 * Spec 015 T060 / FR-F01 / FR-F02 — typed session feature registry.
 *
 * A session feature declares its id, a zod schema + defaults for its own
 * settings slice, which lifecycle hooks it uses, optional UI slots, and an
 * optional feature-flag key. Features register EXPLICITLY (see
 * `./features/index.ts`); there is no dynamic discovery, so registration order
 * is the module evaluation order and is therefore deterministic.
 *
 * Settings persist in the existing `sessions.sport_settings` jsonb under
 * `features.<id>` — no new table (plan AD-5).
 */
import type { ComponentType } from "react";
import type { ZodType } from "zod";

export type SessionHookPhase =
  | "beforeCreate"
  | "afterCreate"
  | "beforeJoin"
  | "afterJoin"
  | "afterLeave"
  | "afterCheckIn"
  | "afterEnd";

export type HookResult = { ok: true } | { ok: false; code: string; message: string };

export type SessionHookActor = { userId: string; role: string };

export type SessionHookCtx<S> = {
  sessionId: string;
  settings: S;
  actor: SessionHookActor;
  payload?: unknown;
  phase: SessionHookPhase;
};

export type SessionFeatureSlots = {
  detail?: ComponentType;
  hostConsole?: ComponentType;
  createStep?: ComponentType;
};

export type SessionFeature<S> = {
  id: string;
  version: 1;
  settingsSchema: ZodType<S>;
  defaults: S;
  hooks?: Partial<
    Record<SessionHookPhase, (ctx: SessionHookCtx<S>) => Promise<HookResult>>
  >;
  slots?: SessionFeatureSlots;
  /** Feature flag key; when set and off, the feature's hooks/slots are skipped. */
  flag?: string;
};

/** `defaults` plus a marker when the persisted slice failed schema validation. */
export type ResolvedFeatureSettings<S> = S & { invalid?: true };

// A heterogeneous registry holds features of many S. `SessionFeature<S>` is
// invariant in S (the hook parameter is contravariant), so the only sound top
// type for the registry is `any` — `unknown` is not assignable to a concrete S.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySessionFeature = SessionFeature<any>;

// Module-level registry. Insertion order is preserved by Map, which is what
// makes `getFeatures()` deterministic for a given registration sequence.
const registry = new Map<string, AnySessionFeature>();

/**
 * Register a feature. Throws on a duplicate id — the registry is the single
 * source of truth and a silent overwrite would hide wiring mistakes.
 */
export function registerFeature<S>(feature: SessionFeature<S>): SessionFeature<S> {
  if (registry.has(feature.id)) {
    throw new Error(`Duplicate session feature id: ${feature.id}`);
  }
  registry.set(feature.id, feature as AnySessionFeature);
  return feature;
}

/** All registered features, in deterministic registration order. */
export function getFeatures(): AnySessionFeature[] {
  return [...registry.values()];
}

/**
 * Resolve a feature's settings from the session's `sport_settings` jsonb.
 *
 * Reads `sportSettings?.features?.[feature.id]`, lays it over the feature
 * defaults, and zod-validates the merge. Never throws: a parse failure returns
 * the defaults with `{ invalid: true }` so the lifecycle can keep going while
 * the caller (or telemetry) can surface the misconfiguration.
 */
export function resolveFeatureSettings<S>(
  sportSettings: unknown,
  feature: SessionFeature<S>,
): ResolvedFeatureSettings<S> {
  const defaults = feature.defaults;
  const features =
    sportSettings && typeof sportSettings === "object"
      ? (sportSettings as { features?: unknown }).features
      : undefined;
  const raw =
    features && typeof features === "object"
      ? (features as Record<string, unknown>)[feature.id]
      : undefined;

  if (raw !== undefined && raw !== null && (typeof raw !== "object" || Array.isArray(raw))) {
    return { ...(defaults as object), invalid: true } as ResolvedFeatureSettings<S>;
  }

  const merged =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? { ...(defaults as object), ...(raw as object) }
      : (defaults as object);

  const parsed = feature.settingsSchema.safeParse(merged);
  if (parsed.success) return parsed.data as ResolvedFeatureSettings<S>;
  return { ...(defaults as object), invalid: true } as ResolvedFeatureSettings<S>;
}

/**
 * A feature without a flag is always on. A flagged feature is on only when the
 * caller's flag map explicitly says so — unknown/missing flags default to OFF
 * (fail closed).
 */
export function isFeatureEnabled(
  feature: AnySessionFeature,
  flags?: Record<string, boolean>,
): boolean {
  if (!feature.flag) return true;
  return flags?.[feature.flag] === true;
}
