import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { effectiveTier } from "@/lib/membership-transitions";

const now = new Date("2026-09-16T12:00:00Z");

describe("effectiveTier — highest wins, no double-grant", () => {
  it("duplicate active rows resolve to the highest tier once", () => {
    expect(
      effectiveTier(
        [
          { tier: "plus", status: "active", period_end: "2026-10-01T00:00:00Z" },
          { tier: "pro", status: "active", period_end: "2026-10-01T00:00:00Z" },
        ],
        now,
      ),
    ).toBe("pro");
  });

  it("two active rows of the same tier still resolve once", () => {
    expect(
      effectiveTier(
        [
          { tier: "pro", status: "active", period_end: "2026-10-01T00:00:00Z" },
          { tier: "pro", status: "active", period_end: "2026-11-01T00:00:00Z" },
        ],
        now,
      ),
    ).toBe("pro");
  });

  it("past_due and expired never grant", () => {
    expect(
      effectiveTier(
        [
          { tier: "elite", status: "past_due", period_end: "2026-10-01T00:00:00Z" },
          { tier: "pro", status: "expired", period_end: "2026-08-01T00:00:00Z" },
        ],
        now,
      ),
    ).toBe("free");
  });

  it("cancelled keeps access only until period_end", () => {
    expect(
      effectiveTier(
        [{ tier: "pro", status: "cancelled", period_end: "2026-10-01T00:00:00Z" }],
        now,
      ),
    ).toBe("pro");
    expect(
      effectiveTier(
        [{ tier: "pro", status: "cancelled", period_end: "2026-09-01T00:00:00Z" }],
        now,
      ),
    ).toBe("free");
  });
});

describe("apply_membership_event — webhook retries cannot duplicate entitlement", () => {
  const sql = readFileSync(
    "supabase/migrations/20260614205225_b763bc5e-ac43-4c7c-9578-f01be0cfeaa2.sql",
    "utf8",
  );

  it("dedupes on (provider, event_id) and returns duplicate=true", () => {
    expect(sql).toContain("membership_billing_events_event_uq");
    expect(sql).toContain("ON public.membership_billing_events (provider, event_id)");
    expect(sql).toContain("EXCEPTION WHEN unique_violation THEN");
    expect(sql).toContain("'duplicate', true");
  });

  it("is service_role only — browser cannot grant membership", () => {
    expect(sql).toMatch(
      /REVOKE EXECUTE ON FUNCTION public\.apply_membership_event[\s\S]*FROM PUBLIC, anon, authenticated/,
    );
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.apply_membership_event[\s\S]*TO service_role/,
    );
  });
});
