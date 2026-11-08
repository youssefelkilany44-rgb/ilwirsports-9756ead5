import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (f: string) => readFileSync(join(process.cwd(), f), "utf8");
const server = read("src/lib/admin-truth.functions.ts");
const view = read("src/routes/admin.analytics.tsx");

describe("Spec036: admin onboarding telemetry obeys user-RLS boundary", () => {
  it("requires authenticated server authority and explicit admin role", () => {
    const start = server.indexOf("export const getAdminOnboardingEvents");
    expect(start).toBeGreaterThan(-1);
    const fragment = server.slice(start);
    expect(fragment).toContain("requireSupabaseAuth");
    expect(fragment).toContain('assertAdmin(userId, "onboarding_analytics_events")');
    expect(fragment).toContain('from("analytics_events")');
    expect(fragment).toContain('await import("@/integrations/supabase/client.server")');
  });
  it("never reads all users' events with an RLS-constrained browser client", () => {
    expect(view).toContain("useServerFn(getAdminOnboardingEvents)");
    expect(view).toContain('queryKey: ["admin-onboarding-events-v2"]');
    expect(view).not.toContain('.from("analytics_events")');
    expect(view).not.toContain("fetchAllRows<Row>(build)");
  });
  it("keeps the all-history first-entry cohort algorithm and exact stable order", () => {
    expect(server).toContain('order("created_at", { ascending: false })');
    expect(server).toContain('order("id", { ascending: false })');
    expect(server).toContain("fetchAllRows<");
    expect(server).toContain("if (!complete)");
    expect(view).toContain("buildCohort(rows, fromMs, toMs)");
  });
  it("sends only required analytics props to staff UI, not arbitrary captured contents", () => {
    const s = server.slice(server.indexOf("export const getAdminOnboardingEvents"));
    expect(s).toContain('["step", "sport", "session_id", "onboarding_version", "version"]');
    expect(s).toContain("props: safeProps(row.props)");
    expect(s).not.toContain("props: row.props,");
  });
  it("shows accurate failure/retry, never equating RLS/transport failure to no registrations", () => {
    expect(view).toContain("Onboarding analytics temporarily unavailable");
    expect(view).toContain("Retry admin analytics");
    expect(view).toContain("This is not evidence of zero registrations.");
    expect(view).toContain("refetchInterval: 60_000");
  });
});
