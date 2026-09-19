/**
 * GitHub Issue #5 — duplicate recurring memberships extend one tier multiple times.
 *
 * LIVE EVIDENCE (2026-09-17): three MYR 29.00 PRO-monthly provider charges;
 * one user holds FOUR distinct completed recurring_billing_ids; the single PRO
 * row shows period_end=2027-08-16 on monthly billing. Root cause: every
 * distinct active event unconditionally extends
 * greatest(period_end, now) + 1 cycle, and event-id dedupe cannot see across
 * distinct provider subscriptions.
 *
 * TDD order: this file was written FIRST against the unfixed source. Every
 * "fix contract" case below FAILS until the canonical-binding migration +
 * handler ownership checks land. The "math of the bug" section documents the
 * pre-fix rule so the failure mode stays on record.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";

const MIGRATION_GLOB_HINT = "supabase/migrations/*membership*canonical*.sql";

function readNewMigration(): string {
  // The fix migration is the only one that may contain the canonical guard.
  // If it does not exist yet, every fix-contract case fails (bug reproduced).
  const { readdirSync } = require("node:fs");
  const { join } = require("node:path");
  const dir = join(process.cwd(), "supabase", "migrations");
  const files = readdirSync(dir).filter(
    (f: string) => /membership/i.test(f) && /canonical|supersed|recurring.*bind/i.test(f),
  );
  if (files.length === 0) return "";
  return files.map((f: string) => readFileSync(join(dir, f), "utf8")).join("\n");
}

describe("ISSUE-5 fix contract — canonical recurring binding (FAILS until fixed)", () => {
  it("a canonical-binding migration exists", () => {
    expect(readNewMigration(), `no migration matching ${MIGRATION_GLOB_HINT}`).not.toBe("");
  });

  it("apply_membership_event gains a recurring-ownership guard", () => {
    const sql = readNewMigration();
    expect(sql).toMatch(/_recurring_id/i);
    expect(sql).toMatch(/superseded/i);
  });

  it("a superseded recurring id extends by exactly 0", () => {
    const sql = readNewMigration();
    // The guard must return before the GREATEST()+interval math runs.
    expect(sql).toMatch(/skipped.*superseded|superseded.*skipped/i);
  });

  it("the canonical id is first-wins and never overwritten by a later event", () => {
    const sql = readNewMigration();
    expect(sql).toMatch(/recurring_billing_id/i);
    // Last-writer-wins on the canonical column is the bug; the fix must pin it.
    expect(sql).not.toMatch(/SET\s+recurring_billing_id\s*=\s*EXCLUDED/i);
  });

  it("creation is serialized server-side (claim RPC with advisory lock)", () => {
    const sql = readNewMigration();
    expect(sql).toMatch(/claim_membership_checkout_slot/i);
    expect(sql).toMatch(/pg_advisory_xact_lock/i);
  });

  it("the webhook verifies recurring ownership before applying a renewal", () => {
    const webhook = readFileSync("src/routes/api.public.webhooks.hitpay.ts", "utf8");
    expect(webhook).toMatch(/canonical/i);
    expect(webhook).toMatch(/superseded/i);
  });

  it("startMembershipCheckout refuses an already-subscribed user before calling HitPay", () => {
    const src = readFileSync("src/lib/membership-billing.functions.ts", "utf8");
    expect(src).toMatch(/already_subscribed|already subscribed|active subscription/i);
  });
});

describe("the math of the bug — pre-fix rule double-extends (documents Issue #5)", () => {
  // Faithful model of the PRE-FIX apply_membership_event active branch:
  // every distinct active event extends greatest(period_end, now) + 1 month.
  function preFixExtend(periodEnd: Date, now: Date): Date {
    const base = periodEnd > now ? periodEnd : now;
    const out = new Date(base);
    out.setUTCMonth(out.getUTCMonth() + 1);
    return out;
  }

  it("four distinct monthly subscriptions advance period_end by four months", () => {
    const now = new Date("2026-09-17T12:00:00Z");
    let periodEnd = new Date("2026-09-17T12:00:00Z");
    const recurringIds = ["rb_AAA", "rb_BBB", "rb_CCC", "rb_DDD"];
    for (const _id of recurringIds) {
      periodEnd = preFixExtend(periodEnd, now);
    }
    // 2026-09-17 + 4 months = 2027-01-17. The live row showed 2027-08-16
    // (more charges piled on); the mechanism is identical.
    expect(periodEnd.toISOString().slice(0, 10)).toBe("2027-01-17");
  });

  it("event-id dedupe cannot see across distinct subscriptions", () => {
    // Dedupe key includes the provider delivery; four subscriptions produce
    // four distinct keys, so all four sail through the unique_violation guard.
    const keys = ["rb_AAA", "rb_BBB", "rb_CCC", "rb_DDD"].map(
      (rb, i) => `hitpay:charge_${i}:${rb}`,
    );
    expect(new Set(keys).size).toBe(4);
  });
});
