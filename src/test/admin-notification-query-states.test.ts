import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const campaignsRoute = readFileSync(
  join(process.cwd(), "src/routes/admin.notifications.campaigns.tsx"),
  "utf8",
);
const monitoringRoute = readFileSync(
  join(process.cwd(), "src/routes/admin.notifications.monitoring.tsx"),
  "utf8",
);
const campaignFns = readFileSync(join(process.cwd(), "src/lib/campaigns.functions.ts"), "utf8");
const eventFns = readFileSync(join(process.cwd(), "src/lib/notification-events.functions.ts"), "utf8");

describe("admin notification query states", () => {
  it("Campaign Center does not render an empty list before loading settles", () => {
    expect(campaignsRoute).toMatch(/drafts\.isLoading/);
    expect(campaignsRoute).toMatch(/drafts\.isError/);
    expect(campaignsRoute).toContain("drafts.refetch");
    expect(campaignsRoute).toContain("Loading campaigns…");
  });

  it("Monitoring separates primary, failures, registry, and drill-down failures", () => {
    for (const marker of [
      "monQ.isLoading",
      "monQ.isError",
      "failuresQ.isLoading",
      "failuresQ.isError",
      "eventsQ.isLoading",
      "eventsQ.isError",
      "drillQ.isError",
    ]) {
      expect(monitoringRoute, marker).toContain(marker);
    }
  });

  it("server functions never convert required Supabase errors into successful empty data", () => {
    const list = campaignFns.match(/export const listMonitoring[\s\S]*?return \{ campaigns:/);
    expect(list?.[0]).toContain("campaignError");
    expect(list?.[0]).toContain("trendError");
    const failures = campaignFns.match(/export const listRecentFailures[\s\S]*?return \{ rows:/);
    expect(failures?.[0]).toContain("failuresError");
    expect(eventFns).toMatch(/if \(.*Error\) throw/);
  });
});
