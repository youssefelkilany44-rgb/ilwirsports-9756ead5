/**
 * WORKER B (W3) — membership lifecycle runtime consumers.
 *
 * Pins that membership-transitions.ts is now CONSUMED at runtime (composer +
 * server fns), that the history write matches real table columns + the draft
 * RPC contract, and that the money path fails closed.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  describeLifecycle,
  lifecycleEventType,
  lifecycleHistoryWrite,
  previewMembershipChange,
  previewRowAction,
  toTransitionRows,
  type DbMembershipRow,
} from "@/lib/membership-lifecycle-runtime";

const NOW = new Date("2026-09-01T00:00:00Z");
const FUTURE = "2026-10-01T00:00:00Z";
const PAST = "2026-08-01T00:00:00Z";

function dbRow(over: Partial<DbMembershipRow> = {}): DbMembershipRow {
  return {
    id: over.id ?? "m1",
    user_id: "u1",
    tier: over.tier ?? "pro",
    status: over.status ?? "active",
    period_start: PAST,
    period_end: over.period_end ?? FUTURE,
    provider: "manual",
    provider_ref: null,
    recurring_billing_id: null,
    cancel_at_period_end: false,
    ...over,
  };
}

describe("composer consumes the pure transition set", () => {
  it("free → plus previews a start with a started event", () => {
    const p = previewMembershipChange([], "plus", { start: NOW.toISOString(), end: FUTURE }, NOW);
    expect(p.action).toBe("start");
    expect(p.preview?.effective).toBe("plus");
    expect(p.preview?.newEvents.map((e) => e.kind)).toEqual(["started"]);
  });
  it("pro → elite previews an immediate upgrade", () => {
    const p = previewMembershipChange([dbRow()], "elite", { start: NOW.toISOString(), end: FUTURE }, NOW);
    expect(p.action).toBe("upgrade");
    expect(p.preview?.effective).toBe("elite");
    expect(p.preview?.newEvents.map((e) => e.kind)).toEqual(["upgraded"]);
  });
  it("pro → plus previews a scheduled downgrade with UNCHANGED effective tier", () => {
    const p = previewMembershipChange([dbRow()], "plus", { start: NOW.toISOString(), end: FUTURE }, NOW);
    expect(p.action).toBe("downgrade_schedule");
    expect(p.preview?.effective).toBe("pro");
    expect(p.preview?.newEvents.map((e) => e.kind)).toEqual(["downgrade_scheduled"]);
  });
  it("pro → free previews a scheduled cancel, never mid-period", () => {
    const p = previewMembershipChange([dbRow()], "free", { start: NOW.toISOString(), end: FUTURE }, NOW);
    expect(p.action).toBe("cancel_schedule");
    expect(p.preview?.effective).toBe("pro");
    expect(p.preview?.newEvents.map((e) => e.kind)).toEqual(["cancel_scheduled"]);
  });
  it("same tier previews nothing", () => {
    const p = previewMembershipChange([dbRow()], "pro", { start: NOW.toISOString(), end: FUTURE }, NOW);
    expect(p.action).toBe("none");
    expect(p.preview).toBeNull();
  });
  it("row actions consume renew / failRenewal / cancelAtPeriodEnd", () => {
    const rows = [dbRow()];
    expect(
      previewRowAction(rows, "m1", "renew", { newPeriodEnd: "2026-11-01T00:00:00Z" }, NOW).preview
        .newEvents.map((e) => e.kind),
    ).toEqual(["renewed"]);
    expect(previewRowAction(rows, "m1", "fail_once", {}, NOW).preview.newEvents.map((e) => e.kind)).toEqual([
      "renewal_failed",
    ]);
    const fin = previewRowAction(rows, "m1", "fail_final", {}, NOW).preview;
    expect(fin.newEvents.map((e) => e.kind)).toEqual(["renewal_failed", "expired"]);
    expect(
      previewRowAction(rows, "m1", "cancel_now", {}, NOW).preview.newEvents.map((e) => e.kind),
    ).toEqual(["cancel_scheduled"]);
  });
  it("describeLifecycle consumes effectiveTier + applyExpiry as a pure view", () => {
    const rows = [
      dbRow({ id: "a", status: "past_due" }),
      dbRow({ id: "b", status: "cancelled", cancel_at_period_end: true }),
    ];
    const v = describeLifecycle(rows, NOW);
    // Cancel-at-period-end keeps access: the cancelled row with a future end
    // still contributes — exactly like get_active_membership_tier. past_due
    // never does. This agreement is the point of the test.
    expect(v.effective).toBe("pro");
    expect(v.inGrace).toEqual(["a"]);
    expect(v.cancelScheduled).toEqual(["b"]);
    expect(v.wouldExpire.newEvents).toEqual([]);
    const late = describeLifecycle(rows, new Date("2026-11-01T00:00:00Z"));
    expect(late.wouldExpire.newEvents.length).toBe(2);
    expect(late.effective).toBe("free");
  });
  it("toTransitionRows drops DB-only columns without touching tier/status/period", () => {
    const t = toTransitionRows([dbRow()])[0]!;
    expect(Object.keys(t).sort()).toEqual(
      ["id", "period_end", "period_start", "status", "tier", "user_id"].sort(),
    );
  });
});

describe("lifecycle history write matches real columns + draft contract", () => {
  it("shapes started/renewed/expired events onto the events table columns", () => {
    const p = previewMembershipChange([], "pro", { start: NOW.toISOString(), end: FUTURE }, NOW);
    const w = lifecycleHistoryWrite("u1", "m1", p.preview!.newEvents[0]!, 1_700_000_000_000);
    expect(w.provider).toBe("manual");
    expect(w.event_id).toBe("lifecycle:u1:m1:started:1700000000000");
    expect(w.event_type).toBe("lifecycle:started");
    expect(w.user_id).toBe("u1");
    expect(w.payload).toEqual({
      from_tier: "free",
      to_tier: "pro",
      note: expect.any(String),
      membership_id: "m1",
    });
    // No invented columns: exactly the real table's writable set.
    expect(Object.keys(w).sort()).toEqual(
      ["event_id", "event_type", "payload", "provider", "user_id"].sort(),
    );
  });
  it("every BillingEventKind namespaces under lifecycle:", () => {
    for (const k of [
      "started",
      "upgraded",
      "downgrade_scheduled",
      "downgrade_applied",
      "renewed",
      "renewal_failed",
      "cancel_scheduled",
      "cancel_applied",
      "expired",
    ] as const) {
      expect(lifecycleEventType(k)).toBe(`lifecycle:${k}`);
    }
  });
  it("draft writer inserts only real membership_billing_events columns", () => {
    const draft = readFileSync(
      "supabase/drafts/20260909_membership_lifecycle_history.DRAFT.sql",
      "utf8",
    );
    expect(draft).toMatch(/INSERT INTO public\.membership_billing_events/);
    // The INSERT column list is exactly the real table's writable set —
    // tier/membership context travels inside the jsonb payload, never as
    // invented columns. (Function PARAMETER names like _membership_id are
    // fine; match the insert list, not the prose.)
    const insertLine = draft
      .split("\n")
      .find((l) => l.includes("INSERT INTO public.membership_billing_events"));
    expect(insertLine).toBeDefined();
    const cols = draft.slice(draft.indexOf(insertLine!)).split("VALUES")[0]!;
    expect(cols).toMatch(/\(provider, event_id, event_type, user_id, payload\)/);
    expect(cols).not.toMatch(/membership_id|from_tier|to_tier/);
  });
  it("member-history draft never fabricates an amount (NULL, not 0)", () => {
    const draft = readFileSync(
      "supabase/drafts/20260909_membership_lifecycle_member_history.DRAFT.sql",
      "utf8",
    );
    expect(draft).toMatch(/NULL::integer\s+AS b_amount_cents/);
    expect(draft).toMatch(/WHERE e\.user_id = auth\.uid\(\)/);
    expect(draft).toMatch(/e\.event_id LIKE 'lifecycle:%'/);
  });
});

describe("money path fails closed (structural ratchets)", () => {
  const src = readFileSync("src/lib/membership-lifecycle-runtime.functions.ts", "utf8");
  it("provider cancel runs BEFORE the DB flip", () => {
    // Compare call sites, not raw names: the module doc comment names the RPC.
    expect(src.indexOf("await hitpayCancelRecurring")).toBeLessThan(
      src.indexOf('rpc("cancel_membership_autorenew"'),
    );
  });
  it("provider refusal throws without touching the DB", () => {
    expect(src).toMatch(/provider_cancel_failed/);
  });
  it("history write is best-effort and can never fail the cancel", () => {
    expect(src).toMatch(/historyPersisted = false/);
    expect(src).toMatch(/never fails the money action|never fail the cancel|never fails the money/i);
  });
  it("cancel uses the auth-keyed RPC on the user client, not a direct update", () => {
    expect(src).not.toMatch(/\.from\("memberships"\)\s*\.update/);
    expect(src).toMatch(/\.rpc\("cancel_membership_autorenew"/);
  });
  it("sweep calls the existing grace RPC behind an admin gate", () => {
    expect(src).toMatch(/has_role/);
    expect(src).toMatch(/process_membership_grace/);
  });
  it("no nondeterministic inputs in the new runtime", () => {
    for (const f of [
      "src/lib/membership-lifecycle-runtime.ts",
      "src/lib/membership-lifecycle-runtime.functions.ts",
    ]) {
      const s = readFileSync(f, "utf8");
      expect(s).not.toMatch(/Math\.random/);
      expect(s).not.toMatch(/Date\.now\(\)/);
    }
  });
});
