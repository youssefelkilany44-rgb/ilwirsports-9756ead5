/**
 * Spec 015 T061 / FR-F02 / FR-F03 — session lifecycle hook wiring.
 *
 * T060 built the registry + fail-open runner; T061 registers the two existing
 * features (sport settings, payments) and wires the runner into create / join /
 * leave / check-in / end without changing behaviour. These tests pin the
 * contract:
 *
 *  - hooks run in registration order at every phase;
 *  - a `before*` veto blocks create/join and carries the feature's OWN code and
 *    message (surfaced through the error path the handler already uses);
 *  - a hook that throws or hangs never breaks create/join/leave;
 *  - with no hooked feature registered, every phase resolves to the same
 *    `{ ok: true }` — the pre-T061 behaviour.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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
  registerFeature,
  resolveFeatureSettings,
} from "@/lib/sessions/feature-registry";
import { HOOK_TIMEOUT_MS, runSessionHooks } from "@/lib/sessions/hook-runner.server";
import { registerSessionFeatures, sessionFeatures } from "@/lib/sessions/features";
import { paymentsFeature } from "@/lib/sessions/features/payments";
import { sportSettingsFeature } from "@/lib/sessions/features/sport-settings";

const PHASES: SessionHookPhase[] = [
  "beforeCreate",
  "afterCreate",
  "beforeJoin",
  "afterJoin",
  "afterLeave",
  "afterCheckIn",
  "afterEnd",
];

function makeFeature<S>(feature: Omit<SessionFeature<S>, "version">): SessionFeature<S> {
  return { version: 1, ...feature };
}

function ctx<S>(phase: SessionHookPhase, settings: S): SessionHookCtx<S> {
  return { sessionId: "s-1", settings, actor: { userId: "u-1", role: "player" }, phase };
}

type PhaseHook = (c: SessionHookCtx<unknown>) => Promise<HookResult>;

function phaseHooks(tag: string, log: string[]): Partial<Record<SessionHookPhase, PhaseHook>> {
  const hooks: Partial<Record<SessionHookPhase, PhaseHook>> = {};
  for (const p of PHASES) {
    hooks[p] = async () => {
      log.push(`${tag}:${p}`);
      return { ok: true };
    };
  }
  return hooks;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("015 T061 — existing features register through the explicit manifest", () => {
  it("lists sport_settings then payments and registers them idempotently", () => {
    expect(sessionFeatures.map((f) => f.id)).toEqual(["sport_settings", "payments", "kit_colour"]);
    registerSessionFeatures();
    registerSessionFeatures();
    const ids = getFeatures().map((f) => f.id);
    expect(ids.filter((id) => id === "sport_settings")).toHaveLength(1);
    expect(ids.filter((id) => id === "payments")).toHaveLength(1);
  });
});

describe("015 T061 — sport_settings feature describes the existing extras", () => {
  it("never rejects a flat sport_settings record and defaults to empty", () => {
    expect(resolveFeatureSettings(undefined, sportSettingsFeature)).toEqual({});
    expect(resolveFeatureSettings({}, sportSettingsFeature)).toEqual({});
    // An existing session's flat extras have no `features` key → inert defaults,
    // never `invalid`, so no pre-T061 session can be rejected.
    expect(
      resolveFeatureSettings(
        { pitch: "turf", lights_req: true, extras: ["gk", "tactical"] },
        sportSettingsFeature,
      ),
    ).toEqual({});
  });

  it("validates a nested slice and adds no required field", () => {
    const resolved = resolveFeatureSettings(
      { features: { sport_settings: { pitch: "turf", lights_req: true, extras: ["gk"] } } },
      sportSettingsFeature,
    );
    expect(resolved).toEqual({ pitch: "turf", lights_req: true, extras: ["gk"] });
    expect(resolved.invalid).toBeUndefined();
    expect(sportSettingsFeature.settingsSchema.safeParse({}).success).toBe(true);
    expect(sportSettingsFeature.defaults).toEqual({});
  });
});

describe("015 T061 — payments feature describes the fee / QR policy", () => {
  it("defaults to a free, QR-optional session and merges a partial slice", () => {
    expect(paymentsFeature.defaults).toEqual({
      fee_cents: 0,
      payment_qr_url: null,
      require_qr_when_paid: true,
    });
    expect(resolveFeatureSettings(undefined, paymentsFeature)).toEqual(paymentsFeature.defaults);
    const merged = resolveFeatureSettings(
      { features: { payments: { fee_cents: 1200 } } },
      paymentsFeature,
    );
    expect(merged).toEqual({ fee_cents: 1200, payment_qr_url: null, require_qr_when_paid: true });
    expect(merged.invalid).toBeUndefined();
  });

  it("falls back to defaults plus {invalid:true} on a bad slice — never throws", () => {
    expect(
      resolveFeatureSettings({ features: { payments: { fee_cents: -5 } } }, paymentsFeature),
    ).toEqual({ ...paymentsFeature.defaults, invalid: true });
  });
});

describe("015 T061 — with no hooked feature, behaviour is identical to before", () => {
  it("returns the same { ok: true } for every phase (only inert features registered)", async () => {
    const hooked = getFeatures().filter((f) => f.hooks && Object.keys(f.hooks).length > 0);
    expect(hooked).toEqual([]);
    for (const phase of PHASES) {
      await expect(runSessionHooks(phase, ctx(phase, {}))).resolves.toEqual({ ok: true });
    }
  });
});

describe("015 T061 — hooks run in registration order at each phase", () => {
  it("runs registered features in manifest order for every phase", async () => {
    const log: string[] = [];
    registerFeature(
      makeFeature<unknown>({
        id: "order-first",
        settingsSchema: z.object({}),
        defaults: {},
        hooks: phaseHooks("first", log),
      }),
    );
    registerFeature(
      makeFeature<unknown>({
        id: "order-second",
        settingsSchema: z.object({}),
        defaults: {},
        hooks: phaseHooks("second", log),
      }),
    );

    for (const phase of PHASES) {
      log.length = 0;
      await runSessionHooks(phase, ctx(phase, {}));
      expect(log).toEqual([`first:${phase}`, `second:${phase}`]);
    }
  });
});

describe("015 T061 — a throwing or hanging hook never breaks the lifecycle", () => {
  it("swallows a throwing beforeJoin hook and continues to { ok: true }", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    registerFeature(
      makeFeature<unknown>({
        id: "throw-join",
        settingsSchema: z.object({}),
        defaults: {},
        hooks: {
          beforeJoin: async () => {
            throw new Error("raw internal detail");
          },
        },
      }),
    );
    await expect(runSessionHooks("beforeJoin", ctx("beforeJoin", {}))).resolves.toEqual({
      ok: true,
    });
    expect(warn).toHaveBeenCalled();
  });

  it("swallows a throwing afterCreate hook (a committed create stays successful)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    registerFeature(
      makeFeature<unknown>({
        id: "throw-create",
        settingsSchema: z.object({}),
        defaults: {},
        hooks: {
          afterCreate: async () => {
            throw new Error("boom");
          },
        },
      }),
    );
    await expect(runSessionHooks("afterCreate", ctx("afterCreate", {}))).resolves.toEqual({
      ok: true,
    });
  });

  it("times out a hanging afterLeave hook and continues to { ok: true } (fake timers)", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    registerFeature(
      makeFeature<unknown>({
        id: "hang-leave",
        settingsSchema: z.object({}),
        defaults: {},
        hooks: { afterLeave: () => new Promise<HookResult>(() => {}) },
      }),
    );

    const pending = runSessionHooks("afterLeave", ctx("afterLeave", {}));
    await vi.advanceTimersByTimeAsync(HOOK_TIMEOUT_MS);
    await expect(pending).resolves.toEqual({ ok: true });
    expect(warn).toHaveBeenCalled();
  });
});

describe("015 T061 — a before* veto blocks create/join with the feature's own code", () => {
  it("blocks beforeJoin with the feature's own code and message", async () => {
    registerFeature(
      makeFeature<unknown>({
        id: "veto-join",
        settingsSchema: z.object({}),
        defaults: {},
        hooks: {
          beforeJoin: async () => ({ ok: false, code: "PAYMENT_REQUIRED", message: "Pay first." }),
        },
      }),
    );
    await expect(runSessionHooks("beforeJoin", ctx("beforeJoin", {}))).resolves.toEqual({
      ok: false,
      code: "PAYMENT_REQUIRED",
      message: "Pay first.",
    });
  });

  it("blocks beforeCreate with the feature's own code and message", async () => {
    registerFeature(
      makeFeature<unknown>({
        id: "veto-create",
        settingsSchema: z.object({}),
        defaults: {},
        hooks: {
          beforeCreate: async () => ({
            ok: false,
            code: "HOST_NOT_ELIGIBLE",
            message: "Not eligible to host this sport.",
          }),
        },
      }),
    );
    await expect(runSessionHooks("beforeCreate", ctx("beforeCreate", {}))).resolves.toEqual({
      ok: false,
      code: "HOST_NOT_ELIGIBLE",
      message: "Not eligible to host this sport.",
    });
  });
});

describe("015 T061 — lifecycle call sites are wired without behaviour change", () => {
  const root = process.cwd();
  const source = (path: string) => readFileSync(resolve(root, path), "utf8");
  const sessions = source("src/lib/sessions.functions.ts");
  const attendance = source("src/lib/attendance.functions.ts");
  const wrapup = source("src/lib/session-wrapup.functions.ts");

  function between(body: string, from: string, to: string): string {
    const start = body.indexOf(from);
    const end = body.indexOf(to, start + from.length);
    expect(start, `missing start anchor ${from}`).toBeGreaterThanOrEqual(0);
    expect(end, `missing end anchor ${to}`).toBeGreaterThan(start);
    return body.slice(start, end);
  }

  it("runs beforeCreate/afterCreate around the create write, after the row exists", () => {
    const create = between(
      sessions,
      "export const createSession =",
      "export const getSessionJoinedCount =",
    );
    const rowExists = create.indexOf("if (!row?.id) throw new Error");
    const afterCreate = create.indexOf('runSessionHooks("afterCreate"');
    expect(rowExists).toBeGreaterThanOrEqual(0);
    expect(afterCreate).toBeGreaterThan(rowExists);
    expect(create).toContain('runSessionHooks("beforeCreate"');
    // before* veto reuses the handler's existing thrown-Error path, carrying the
    // feature's own code + message.
    expect(create).toMatch(/if \(!hook\.ok\) throw new Error/);
    // after* result is discarded → it can never fail a committed create.
    expect(create).toContain('await runSessionHooks("afterCreate"');
    expect(create).toContain("return row;");
  });

  it("runs beforeJoin/afterJoin around the canonical RPC, veto via the existing shape", () => {
    const join = between(sessions, "export const joinSession =", "// ── Position capture");
    const before = join.indexOf('runSessionHooks("beforeJoin"');
    const rpc = join.indexOf('supabase.rpc("join_session"');
    const after = join.indexOf('runSessionHooks("afterJoin"');
    expect(before).toBeGreaterThanOrEqual(0);
    expect(rpc).toBeGreaterThan(before);
    expect(after).toBeGreaterThan(rpc);
    // The veto uses the SAME { status, error, message } shape as KICKED /
    // SESSION_CLOSED / JOIN_FAILED — no new error shape.
    expect(join).toContain(
      "if (!hook.ok) return { status: null, error: hook.code, message: hook.message }",
    );
    expect(join).toContain('await runSessionHooks("afterJoin"');
    expect(join).toContain("return { status, error: null };");
    // The join_session RPC semantics are untouched.
    expect(join).not.toMatch(/\.upsert\(|\.insert\(\{\s*session_id/);
  });

  it("runs afterLeave after the leave write", () => {
    const leave = between(
      sessions,
      "export const cancelParticipation =",
      "export const joinSession =",
    );
    // The current session release is an atomic server RPC, not an exposed
    // client-side status update. Hooks must follow the confirmed transition.
    expect(leave).toContain('"release_session_participant_and_promote_waitlist"');
    const transition = leave.indexOf('"release_session_participant_and_promote_waitlist"');
    const afterLeave = leave.indexOf('runSessionHooks("afterLeave"');
    expect(afterLeave).toBeGreaterThan(transition);
    expect(leave).toContain('await runSessionHooks("afterLeave"');
    expect(leave).toContain("return { ok: true, promotedUserId };");
  });

  it("runs afterCheckIn after the attendance flip and afterEnd after wrap-up opens", () => {
    const scan = between(
      attendance,
      "async function runScan(",
      "export const getMyAttendancePass =",
    );
    expect(scan).toContain('"consume_attendance_challenge"');
    expect(scan).toContain('await runSessionHooks("afterCheckIn"');

    const wrap = between(wrapup, "export const openSessionWrapup =", "export const castMvpVote =");
    expect(wrap).toContain('await runSessionHooks("afterEnd"');
    expect(wrap).toContain("return { ok: true, opened: true as const, closes_at: closesAt };");
  });

  it("wires all seven lifecycle phases across the three modules", () => {
    const wired = sessions + attendance + wrapup;
    for (const phase of PHASES) {
      expect(wired).toContain(`runSessionHooks("${phase}"`);
    }
  });
});
