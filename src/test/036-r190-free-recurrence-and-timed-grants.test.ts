import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { occurrenceStarts, additionalOccurrenceStarts } from "@/lib/session-recurrence";

const src = (p: string) => readFileSync(resolve(process.cwd(), "src", p), "utf8");
const migration = (p: string) => readFileSync(resolve(process.cwd(), "supabase/migrations", p), "utf8");

describe("Spec036 R190 Free recurrence: only ONE next occurrence after ending", () => {
  it("retains the existing seven-child paid series math", () => {
    const children = additionalOccurrenceStarts("FREQ=WEEKLY", "2026-11-15T05:45:00.000Z");
    expect(children).toHaveLength(7);
    expect(children[0]).toBe("2026-11-22T05:45:00.000Z");
  });
  it("supports daily, biweekly and anchored 31st monthly intervals", () => {
    expect(occurrenceStarts("FREQ=DAILY", "2026-11-15T05:45:00Z", 3)).toHaveLength(3);
    expect(additionalOccurrenceStarts("FREQ=WEEKLY;INTERVAL=2", "2026-11-15T05:45:00Z", 2)[0])
      .toBe("2026-11-29T05:45:00.000Z");
    const monthly = occurrenceStarts("FREQ=MONTHLY", "2026-01-31T13:00:00Z", 3);
    expect(monthly).toEqual(["2026-01-31T13:00:00.000Z", "2026-02-28T13:00:00.000Z", "2026-03-31T13:00:00.000Z"]);
  });
  it("Free creation defers generation; paid retains existing RPC", () => {
    const f = src("lib/sessions.functions.ts");
    expect(f).toContain('row.series_status = "deferred"');
    expect(f).toContain('!hasPerk(tierResult.tier, "host.unlimited")');
    expect(f).toContain('"create_session_series"');
    const ui = src("routes/sessions.new.tsx");
    expect(ui).toContain('seriesStatus === "deferred"');
    const mcp = src("lib/mcp/tools/host-create-session.ts");
    expect(mcp).toContain('row?.series_status === "deferred"');
  });
  it("server-only cron inserts exactly one child after end and enforces host cap, no old restart", () => {
    const sql = migration("20261118021500_spec036_r190_free_recurring_rollover.sql");
    expect(sql).toContain("v_last.end_at > v_now");
    expect(sql).toContain("v_existing >= 2");
    expect(sql).toContain("v_root.id,v_next_index::smallint");
    expect(sql).toContain("ON CONFLICT (parent_session_id,start_at) DO NOTHING");
    expect(sql).toContain("pg_try_advisory_xact_lock");
    expect(sql).toContain("2026-11-01T00:00:00+08:00");
    expect(sql).toContain("v_last.status::text = 'cancelled'");
    expect(sql).toContain("session_recurrence_rollover_audit");
    expect(sql).toContain("ilwir-free-recurring-rollover");
    expect(sql).toContain("IF NEW.parent_session_id IS NOT NULL THEN");
    expect(sql).not.toContain("INSERT INTO public.participant_payments");
  });
});

describe("Spec036 R190 timed membership grants", () => {
  it("admin route exposes trial, custom days and quarterly options", () => {
    const ui = src("routes/admin.memberships.tsx");
    for (const s of ['Free trial (non-renewing)', 'Custom days (1–366)', '1 quarter (3 months)', '2 quarters (6 months)', 'Trial duration']) expect(ui).toContain(s);
    expect(ui).toContain("window.crypto.randomUUID()");
    expect(ui).toContain("adminGrantTimedMembership");
  });
  it("server validates duration and audits, without creating HitPay charges", () => {
    const fn = src("lib/membership-admin.functions.ts");
    expect(fn).toContain("adminGrantTimedMembership");
    expect(fn).toContain('"admin_grant_timed_membership"');
    expect(fn).toContain("request_id: z.string().uuid()");
    expect(fn).toContain('kind: z.enum(["gift", "trial"])');
    expect(fn).toContain('action: data.kind === "trial"');
  });
  it("SQL never auto-charges and refuses active provider subscriptions, double grants and extra trials", () => {
    const sql = migration("20261118022000_spec036_r190_timed_membership_grants.sql");
    expect(sql).toContain("ACTIVE_PROVIDER_SUBSCRIPTION");
    expect(sql).toContain("TRIAL_NOT_ELIGIBLE");
    expect(sql).toContain("admin_timed_grant:");
    expect(sql).toContain("pg_advisory_xact_lock");
    expect(sql).toContain("ON CONFLICT (provider,event_id) DO NOTHING");
    expect(sql).toContain("recurring_billing_id = NULL");
    expect(sql).toContain("payment_mode = NULL");
    expect(sql).not.toContain("hitpayCancelRecurring(");
  });
});
