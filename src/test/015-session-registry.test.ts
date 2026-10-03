/**
 * Spec 015 T060 / FR-F01 / FR-F02 — session feature registry + hook runner.
 *
 * The registry is explicit and ordered; settings live in the session's
 * `sport_settings` jsonb under `features.<id>`; the runner is fail-open for
 * `after*` hooks and for hook faults, but a `before*` veto is authoritative.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type {
  HookResult,
  SessionFeature,
  SessionHookCtx,
  SessionHookPhase,
} from "@/lib/sessions/feature-registry";
import {
  getFeatures,
  isFeatureEnabled,
  registerFeature,
  resolveFeatureSettings,
} from "@/lib/sessions/feature-registry";
import {
  HOOK_TIMEOUT_MS,
  runSessionHooks,
} from "@/lib/sessions/hook-runner.server";
import {
  registerSessionFeatures,
  sessionFeatures,
} from "@/lib/sessions/features/index";

function makeFeature<S>(feature: Omit<SessionFeature<S>, "version">): SessionFeature<S> {
  return { version: 1, ...feature };
}

function ctx<S>(phase: SessionHookPhase, settings: S): SessionHookCtx<S> {
  return { sessionId: "s-1", settings, actor: { userId: "u-1", role: "player" }, phase };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("015 FR-F01 — explicit, deterministic registry", () => {
  it("returns features in registration order", () => {
    registerFeature(makeFeature({ id: "order-a", settingsSchema: z.object({}), defaults: {} }));
    registerFeature(makeFeature({ id: "order-b", settingsSchema: z.object({}), defaults: {} }));
    registerFeature(makeFeature({ id: "order-c", settingsSchema: z.object({}), defaults: {} }));

    const ordered = getFeatures()
      .map((f) => f.id)
      .filter((id) => id.startsWith("order-"));
    expect(ordered).toEqual(["order-a", "order-b", "order-c"]);
  });

  it("throws on a duplicate id instead of overwriting", () => {
    const feature = makeFeature({
      id: "dup-1",
      settingsSchema: z.object({}),
      defaults: {},
    });
    registerFeature(feature);
    expect(() => registerFeature(feature)).toThrow(/dup-1/);
  });

  it("registerSessionFeatures is idempotent", () => {
    sessionFeatures.push(
      makeFeature({
        id: "manifest-1",
        settingsSchema: z.object({}),
        defaults: {},
      }) as unknown as SessionFeature<unknown>,
    );
    registerSessionFeatures();
    registerSessionFeatures();
    expect(getFeatures().filter((f) => f.id === "manifest-1")).toHaveLength(1);
  });
});

describe("015 FR-F01 — settings resolve from sport_settings.features.<id>", () => {
  const kit = makeFeature({
    id: "kit",
    settingsSchema: z.object({ colour: z.string(), size: z.enum(["S", "M", "L"]) }),
    defaults: { colour: "red", size: "M" as const },
  });

  it("falls back to defaults when the slice is absent", () => {
    expect(resolveFeatureSettings(undefined, kit)).toEqual({ colour: "red", size: "M" });
    expect(resolveFeatureSettings({}, kit)).toEqual({ colour: "red", size: "M" });
  });

  it("merges a partial slice over the defaults", () => {
    const resolved = resolveFeatureSettings({ features: { kit: { colour: "blue" } } }, kit);
    expect(resolved).toEqual({ colour: "blue", size: "M" });
    expect(resolved.invalid).toBeUndefined();
  });

  it("returns defaults plus {invalid:true} on a schema failure — never throws", () => {
    const resolved = resolveFeatureSettings(
      { features: { kit: { colour: "blue", size: "XL" } } },
      kit,
    );
    expect(resolved).toEqual({ colour: "red", size: "M", invalid: true });
  });

  it("treats a non-object slice as invalid", () => {
    expect(resolveFeatureSettings({ features: { kit: "nope" } }, kit)).toEqual({
      colour: "red",
      size: "M",
      invalid: true,
    });
  });
});

describe("015 FR-F01 — feature flags default OFF", () => {
  const flagged = makeFeature({
    id: "kit_colour",
    flag: "kit_colour",
    settingsSchema: z.object({}),
    defaults: {},
  });
  const unflagged = makeFeature({ id: "payments", settingsSchema: z.object({}), defaults: {} });

  it("keeps unflagged features on and flagged features off when unknown", () => {
    expect(isFeatureEnabled(unflagged)).toBe(true);
    expect(isFeatureEnabled(flagged)).toBe(false);
    expect(isFeatureEnabled(flagged, {})).toBe(false);
    expect(isFeatureEnabled(flagged, { other: true })).toBe(false);
    expect(isFeatureEnabled(flagged, { kit_colour: false })).toBe(false);
    expect(isFeatureEnabled(flagged, { kit_colour: true })).toBe(true);
  });
});

describe("015 FR-F02 — hook runner veto and fail-open contract", () => {
  it("propagates a before* veto and stops later hooks", async () => {
    const later = vi.fn(async () => ({ ok: true }) as const);
    registerFeature(
      makeFeature({
        id: "veto-a",
        settingsSchema: z.object({}),
        defaults: {},
        hooks: {
          beforeJoin: async () => ({ ok: false, code: "PAYMENT_REQUIRED", message: "Pay first." }),
        },
      }),
    );
    registerFeature(
      makeFeature({
        id: "veto-b",
        settingsSchema: z.object({}),
        defaults: {},
        hooks: { beforeJoin: later },
      }),
    );

    const result = await runSessionHooks("beforeJoin", ctx("beforeJoin", {}));
    expect(result).toEqual({ ok: false, code: "PAYMENT_REQUIRED", message: "Pay first." });
    expect(later).not.toHaveBeenCalled();
  });

  it("does not throw out of the runner when a before* hook throws, and continues", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const later = vi.fn(async () => ({ ok: true }) as const);
    registerFeature(
      makeFeature({
        id: "throw-a",
        settingsSchema: z.object({}),
        defaults: {},
        hooks: {
          beforeCreate: async () => {
            throw new Error("raw internal detail");
          },
        },
      }),
    );
    registerFeature(
      makeFeature({
        id: "throw-b",
        settingsSchema: z.object({}),
        defaults: {},
        hooks: { beforeCreate: later },
      }),
    );

    await expect(runSessionHooks("beforeCreate", ctx("beforeCreate", {}))).resolves.toEqual({
      ok: true,
    });
    expect(later).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalled();
  });

  it("times out a never-resolving hook and continues", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const later = vi.fn(async () => ({ ok: true }) as const);
    registerFeature(
      makeFeature({
        id: "hang-a",
        settingsSchema: z.object({}),
        defaults: {},
        hooks: { afterEnd: () => new Promise<HookResult>(() => {}) },
      }),
    );
    registerFeature(
      makeFeature({
        id: "hang-b",
        settingsSchema: z.object({}),
        defaults: {},
        hooks: { afterEnd: later },
      }),
    );

    const pending = runSessionHooks("afterEnd", ctx("afterEnd", {}));
    await vi.advanceTimersByTimeAsync(HOOK_TIMEOUT_MS);
    await expect(pending).resolves.toEqual({ ok: true });
    expect(later).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalled();
  });

  it("swallows after* hook errors and ignores their results", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    registerFeature(
      makeFeature({
        id: "after-a",
        settingsSchema: z.object({}),
        defaults: {},
        hooks: {
          afterCheckIn: async () => {
            throw new Error("boom");
          },
        },
      }),
    );
    registerFeature(
      makeFeature({
        id: "after-b",
        settingsSchema: z.object({}),
        defaults: {},
        hooks: {
          afterCheckIn: async () => ({ ok: false, code: "IGNORED", message: "ignored" }),
        },
      }),
    );

    await expect(runSessionHooks("afterCheckIn", ctx("afterCheckIn", {}))).resolves.toEqual({
      ok: true,
    });
    expect(warn).toHaveBeenCalled();
  });
});
