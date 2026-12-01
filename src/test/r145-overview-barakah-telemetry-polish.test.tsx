// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { customerCommerceInvalidation } from "@/lib/store/customer-commerce-refresh";

const ROOT = resolve(process.cwd());
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("R145: Membership Overview Luxury Grouping, Light-Mode Dark-Spot Fixes, Barakah Surface & Telemetry Split", () => {
  it("membership.overview uses unique per-perk Lucide icons in grouped sections, theme-safe cards, and links weather/streak", () => {
    const src = read("src/routes/membership.overview.tsx");
    expect(src).toContain("Hosting & Visibility");
    expect(src).toContain("Matchday & Progress");
    expect(src).toContain("Store & Identity");
    expect(src).toContain("const PERK_ICON:");
    expect(src).not.toContain("<DiamondIcon className=\"h-3.5 w-3.5\" />");
    expect(src).toContain('to: "/sessions"');
    expect(src).toContain('to: "/profile"');
    expect(src).toContain("pb-32");
  });

  it("HomeCompeteCard, PlayerCard, Storefront, and styles.css eliminate dark-mode-only slabs and add High-Clarity mode", () => {
    expect(read("src/components/home/HomeCompeteCard.tsx")).toContain('background: "var(--surface-card-emerald)"');
    expect(read("src/components/profile/PlayerCard.tsx")).toContain('background: "var(--surface-hero-radar)"');
    expect(read("src/components/store/Storefront.tsx")).toContain("bg-transparent text-foreground");
    const css = read("src/styles.css");
    expect(css).toContain('html[data-clarity="high"]');
    expect(css).toContain('html.light[data-clarity="high"]');
  });

  it("TelemetryHeader splits Today's Payments into Live vs Sandbox counts", () => {
    const src = read("src/components/admin/payments/TelemetryHeader.tsx");
    expect(src).toContain("livePaymentsToday");
    expect(src).toContain("sandboxPaymentsToday");
    expect(src).toContain("Live: {counters.livePaymentsToday}");
    expect(src).toContain("Sandbox: {counters.sandboxPaymentsToday}");
  });

  it("customerCommerceInvalidation also refreshes waiting-payment Orders badge and league eligibility", () => {
    const keys: (readonly unknown[])[] = [];
    const inv = customerCommerceInvalidation("u1", 1, () => true, (k) => keys.push(k));
    inv.notify();
    expect(keys).toContainEqual(["customer-waiting-orders-count"]);
    expect(keys).toContainEqual(["flex-me-in-season"]);
  });
});
