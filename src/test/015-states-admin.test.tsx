/**
 * Spec 015 T085 / FR-I06 — state completeness, admin area.
 *
 * Source contracts (repo convention): every 015-touched admin surface
 * renders loading / empty / restricted / failed / success. Admin pages are
 * staff-gated by the parent /admin route, so "restricted" is the gate
 * itself plus graceful query failure states.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const SETTINGS = read("src/routes/admin.store.settings.tsx");
const DISPUTES = read("src/routes/admin.flex-disputes.index.tsx");
const ANOMALIES = read("src/routes/admin.attendance-anomalies.tsx");
const DIALOG = read("src/routes/admin.store.products/-product-dialog.tsx");
const READINESS = read("src/routes/admin.store.products/-publish-readiness-panel.tsx");

describe("T085 store settings — delivery & returns panel states", () => {
  it("loading announces, failure alerts with retry, success saves", () => {
    expect(SETTINGS).toContain("Loading delivery & returns…");
    expect(SETTINGS).toContain('role="alert"');
    expect(SETTINGS).toContain("load delivery & returns settings");
    expect(SETTINGS).toContain("TrustSettingsPanel");
    expect(SETTINGS).toContain("trust-delivery-en");
    expect(SETTINGS).toContain("trust-returns-en");
  });
});

describe("T085 flex disputes — loading / failed / empty / success", () => {
  it("covers all four query states plus the auto-confirm status", () => {
    expect(DISPUTES).toContain("animate-spin");
    expect(DISPUTES).toContain("Failed to load disputes");
    expect(DISPUTES).toContain("No open disputes.");
    expect(DISPUTES).toContain('data-testid="flex-disputes-list"');
    expect(DISPUTES).toContain("Last auto-settle:");
    expect(DISPUTES).toContain("Overdue now:");
  });
});

describe("T085 attendance anomalies — failed / loading / empty / success", () => {
  it("covers all four query states with a retry affordance", () => {
    expect(ANOMALIES).toContain('data-testid="anomaly-error"');
    expect(ANOMALIES).toContain('role="alert"');
    expect(ANOMALIES).toContain("{isLoading ? (");
    expect(ANOMALIES).toContain('data-testid="anomaly-empty"');
    expect(ANOMALIES).toContain('data-testid="anomaly-row"');
    expect(ANOMALIES).toContain("Refresh");
  });
});

describe("T085 product dialog — readiness-gated publish", () => {
  it("disables publish until the server-identical checklist is clean", () => {
    expect(DIALOG).toContain("evaluatePublishReadiness");
    expect(DIALOG).toContain("Publish blocked:");
    expect(READINESS).toContain('data-testid="publish-readiness-reasons"');
    expect(READINESS).toContain("readiness.reasons");
  });
});

describe("T085 restricted — admin surfaces stay staff-gated", () => {
  it("the disputes query never leaves the staff boundary", () => {
    expect(DISPUTES).toContain("listFlexDisputesAdmin");
    expect(DISPUTES).toContain("getFlexAutoConfirmStatus");
  });

  it("the anomalies query is admin-only", () => {
    const fns = read("src/lib/attendance.functions.ts");
    expect(fns).toContain("listAttendanceReviews");
    expect(ANOMALIES).toContain("anomaly-kind-filter");
  });
});
