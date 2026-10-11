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

describe("membership webhook topic mapping — pending/failed grant nothing", () => {
  const webhook = readFileSync("src/routes/api.public.webhooks.hitpay.ts", "utf8");

  it("maps success topics to active, failure topics to past_due, cancel topics to cancelled", () => {
    const idx = webhook.indexOf("const intent = (intentRows ?? [])[0];");
    expect(idx).toBeGreaterThan(-1);
    // Anchor on the mapping itself: Spec 019 inserted the payment-mode hold
    // between the intent read and the mapping, which pushed a fixed-size
    // window past it. The hold must stay BEFORE the mapping.
    const mapIdx = webhook.indexOf("const status =", idx);
    expect(mapIdx).toBeGreaterThan(idx);
    expect(webhook.indexOf("webhook_mode_mismatch", idx)).toBeLessThan(mapIdx);
    const branch = webhook.slice(mapIdx, mapIdx + 600);
    expect(branch).toMatch(/eventType === "completed"[\s\S]*\? "active"/);
    expect(branch).toContain('"charged"');
    expect(branch).toMatch(/eventType === "failed"[\s\S]*\? "past_due"/);
    expect(branch).toContain('"past_due"');
    expect(branch).toMatch(/eventType === "cancelled"[\s\S]*\? "cancelled"/);
    // A failed payment must never map to active.
    expect(branch).not.toMatch(/eventType === "failed"[\s\S]{0,120}\? "active"/);
  });

  it("pending and unrecognized topics map to null and skip the entitlement RPC", () => {
    const idx = webhook.indexOf("const intent = (intentRows ?? [])[0];");
    const mapIdx = webhook.indexOf("const status =", idx);
    expect(mapIdx).toBeGreaterThan(idx);
    const branch = webhook.slice(mapIdx, mapIdx + 600);
    expect(branch).toContain(": null;");
    const rpcIdx = webhook.indexOf('rpc("apply_membership_event"');
    expect(rpcIdx).toBeGreaterThan(idx);
    // The RPC sits inside `if (status)` — a null mapping grants nothing.
    const guard = webhook.slice(idx, rpcIdx);
    expect(guard).toContain("if (status) {");
  });

  it("initial activation shares one event id between webhook and return page; renewals key to the provider delivery", () => {
    expect(webhook).toContain("`hitpay:membership-initial:${intent.id}`");
    expect(webhook).toContain("`hitpay:${dedupeRef}:${eventType}`");
  });
});
