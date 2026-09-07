/**
 * LANE B — membership lifecycle: one deterministic effective tier + full flows.
 * Billing history is append-only; downgrades/cancels apply at period end;
 * Barakah never appears as a paid lever (asserted structurally).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  effectiveTier,
  startPaid,
  upgrade,
  scheduleDowngrade,
  renew,
  failRenewal,
  cancelAtPeriodEnd,
  applyExpiry,
  type MembershipRow,
} from "@/lib/membership-transitions";

const NOW = new Date("2026-09-01T00:00:00Z");
const FUTURE = "2026-10-01T00:00:00Z";
const PAST = "2026-08-01T00:00:00Z";

function row(over: Partial<MembershipRow> = {}): MembershipRow {
  return {
    id: over.id ?? "row-1",
    user_id: "u1",
    tier: over.tier ?? "pro",
    status: over.status ?? "active",
    period_start: PAST,
    period_end: over.period_end ?? FUTURE,
    ...over,
  };
}

describe("effectiveTier — one deterministic tier", () => {
  it("resolves free with no rows", () => {
    expect(effectiveTier([], NOW)).toBe("free");
  });
  it("resolves the strongest active tier", () => {
    expect(effectiveTier([row({ tier: "plus" }), row({ id: "r2", tier: "elite" })], NOW)).toBe(
      "elite",
    );
  });
  it("cancelled rows keep access until period end, then drop", () => {
    const rows = [row({ status: "cancelled", period_end: FUTURE })];
    expect(effectiveTier(rows, NOW)).toBe("pro");
    expect(effectiveTier(rows, new Date("2026-11-01T00:00:00Z"))).toBe("free");
  });
  it("past_due and expired rows never contribute", () => {
    expect(effectiveTier([row({ status: "past_due" })], NOW)).toBe("free");
    expect(effectiveTier([row({ status: "expired" })], NOW)).toBe("free");
  });
  it("is deterministic: same input, same output", () => {
    const rows = [row({ tier: "plus" }), row({ id: "r2", tier: "pro" })];
    expect(effectiveTier(rows, NOW)).toBe(effectiveTier(rows, NOW));
  });
});

describe("lifecycle flows preserve billing history", () => {
  it("Free→Plus start is immediate and logged", () => {
    const r = startPaid(
      { userId: "u1", tier: "plus", periodStart: PAST, periodEnd: FUTURE, rowId: "n1" },
      [],
      NOW,
    );
    expect(r.effective).toBe("plus");
    expect(r.newEvents).toHaveLength(1);
    expect(r.newEvents[0].kind).toBe("started");
  });
  it("Pro→Elite upgrade is immediate; prior row kept as history", () => {
    const prior = [row({ tier: "pro" })];
    const r = upgrade(
      prior,
      { to: "elite", periodStart: PAST, periodEnd: FUTURE, rowId: "n2", userId: "u1" },
      NOW,
    );
    expect(r.effective).toBe("elite");
    expect(r.rows).toHaveLength(2);
    expect(r.newEvents[0]).toMatchObject({ kind: "upgraded", from_tier: "pro", to_tier: "elite" });
  });
  it("upgrade refuses a non-higher tier", () => {
    expect(() =>
      upgrade(
        [row({ tier: "pro" })],
        { to: "plus", periodStart: PAST, periodEnd: FUTURE, rowId: "x", userId: "u1" },
        NOW,
      ),
    ).toThrow();
  });
  it("downgrade schedules at period end — access unchanged now", () => {
    const r = scheduleDowngrade([row({ tier: "pro" })], "plus", NOW);
    expect(r.effective).toBe("pro");
    expect(r.newEvents[0].kind).toBe("downgrade_scheduled");
  });
  it("renewal extends the row and logs", () => {
    const r = renew(
      [row({ status: "past_due" })],
      { rowId: "row-1", newPeriodEnd: "2026-11-01T00:00:00Z" },
      NOW,
    );
    expect(r.rows[0].status).toBe("active");
    expect(r.newEvents[0].kind).toBe("renewed");
  });
  it("first failed renewal → past_due grace; second → expired + free", () => {
    const g = failRenewal([row()], { rowId: "row-1", consecutiveFailures: 1 }, NOW);
    expect(g.rows[0].status).toBe("past_due");
    const e = failRenewal([row()], { rowId: "row-1", consecutiveFailures: 2 }, NOW);
    expect(e.rows[0].status).toBe("expired");
    expect(e.effective).toBe("free");
    expect(e.newEvents.map((x) => x.kind)).toEqual(["renewal_failed", "expired"]);
  });
  it("cancel-at-period-end keeps access now, frees after expiry", () => {
    const c = cancelAtPeriodEnd([row()], { rowId: "row-1" }, NOW);
    expect(c.effective).toBe("pro");
    const after = applyExpiry(c.rows, new Date("2026-11-01T00:00:00Z"));
    expect(after.effective).toBe("free");
    expect(after.newEvents[0].kind).toBe("cancel_applied");
  });
  it("applyExpiry is idempotent on already-expired rows", () => {
    const rows = [row({ status: "expired", period_end: PAST })];
    expect(applyExpiry(rows, NOW).newEvents).toHaveLength(0);
  });
});

describe("Barakah stays spiritual-only", () => {
  it("no code identifier (types, fields, keys, branches) touches barakah", () => {
    const src = readFileSync(resolve(__dirname, "../lib/membership-transitions.ts"), "utf8");
    // Strip comments: the guarantee is documented in prose, but no CODE may
    // consult barakah — it can never be a paid lever or a feature gate.
    const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(code.toLowerCase()).not.toContain("barakah");
  });
  it("the perk matrix has no barakah perk to gate on", async () => {
    const perks = await import("@/lib/membership-perks");
    const keys = Object.keys(perks).join(" ").toLowerCase();
    expect(keys).not.toContain("barakah");
  });
});
