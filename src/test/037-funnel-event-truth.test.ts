import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const page = readFileSync("src/routes/admin.store.analytics.tsx", "utf8");

describe("Spec 037-11: event-count semantics, not invented unique conversions", () => {
  it("labels live view and cart data as recorded events", () => {
    expect(page).toContain("Store activity · ${rangeLabel}");
    expect(page).toContain("Sandbox activity · ${rangeLabel}");
    expect(page).toContain("Store-view events");
    expect(page).toContain("Cart-add events");
    expect(page).toContain("Payment-success events");
    expect(page).toContain("store-view events");
    expect(page).not.toContain("Live Conversion Funnel");
  });

  it("shows historical date-window labels separately from 20s live map", () => {
    expect(page).toContain('"24h": "past 24 hours"');
    expect(page).toContain('"7d": "past 7 days"');
    expect(page).toContain('"30d": "past 30 days"');
    expect(page).toContain('all: "all recorded time"');
    expect(page).toContain("refetchInterval: 60_000");
    expect(page).toContain("Live map · historical totals below");
  });

  it("discloses that events are not unique visitors or customer conversion rates", () => {
    expect(page).toContain("Store views and cart adds count recorded events, not unique visitors or sessions.");
    expect(page).toContain("event counts and are not customer conversion rates");
    expect(page).toContain("opening checkout alone is not counted");
  });

  it("does not display a false 0-percent conversion when no denominator exists", () => {
    expect(page).toContain('funnel.views > 0 ? `${funnel.conversion_pct}%` : "N/A"');
    expect(page).toContain('funnel.checkout_start > 0 ? `${funnel.checkout_completion_pct}%` : "N/A"');
    expect(page).toContain('row.checkout_start > 0 ? `${conv}%` : "N/A"');
    expect(page).toContain('v.cart_add > 0 ? `${v.conversion_pct}%` : "N/A"');
  });

  it("preserves server money and checkout values, only relabeling UI", () => {
    expect(page).toContain("value={funnel.checkout_start}");
    expect(page).toContain("value={funnel.payment_success}");
    expect(page).toContain("Pay / cart events");
    expect(page).toContain("Pay / order events");
  });
});
