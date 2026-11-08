import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/routes/admin.analytics.tsx", "utf8");
const wizard = readFileSync("src/routes/onboarding.tsx", "utf8");
const truth = readFileSync("src/lib/admin-truth.functions.ts", "utf8");
const sql = readFileSync(
  "supabase/migrations/20261017091000_admin_aggregates_journey_audit.sql",
  "utf8",
);

describe("Spec036 N02: completion-event telemetry is not all browser-event coverage", () => {
  it("matches the production aggregate definition of observed cohort users", () => {
    expect(sql).toContain("observed as (");
    expect(sql).toContain("e.name = 'onboarding_completed'");
    expect(sql).toContain("'observed_onboarding_users', (select count(*) from observed)");
    expect(truth).toContain("const observedEvents = truth.observed_onboarding_users");
    expect(truth).toContain("telemetry_gap: telemetryGap");
  });
  it("labels what is actually counted without claiming no step events", () => {
    expect(source).toContain('label="Completion-event coverage"');
    expect(source).toContain("fewer completion events than completed profiles");
    expect(source).toContain("Completion-event gap detected.");
    expect(source).toContain("onboarding_completed</code>");
    expect(source).not.toContain('label="Browser event coverage"');
    expect(source).not.toContain("onboarded users with no event");
  });
  it("starts a best-effort flush for true completion before navigating", () => {
    expect(wizard).toContain('import { flushAnalytics, track, trackOnce } from "@/lib/analytics"');
    const completions = wizard.split('trackOnce(`onboarding_completed:${userId}`');
    expect(completions).toHaveLength(3);
    for (const branch of completions.slice(1)) {
      expect(branch.slice(0, 600)).toContain("void flushAnalytics();");
    }
    expect(wizard.match(/void flushAnalytics\(\);/g)).toHaveLength(2);
  });
  it("preserves no synthetic backfill and actionable diagnostics", () => {
    expect(source).toContain("Check event delivery, cohort filters and timezone boundaries");
    expect(source).toContain("do NOT emit synthetic events");
    expect(source).toContain("These bars measure browser onboarding events only");
  });
});
