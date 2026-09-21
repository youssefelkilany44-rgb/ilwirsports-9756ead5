import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

/**
 * Spec 009 T016/T017 + Spec 014 T-014-057.
 * Authorization is not inferred from guard source text. A missing member token
 * is a SKIP, never a success; evidence records the separately run LIVE_DB probe.
 */
const IN_SCOPE_91_ROUTES = [
  "admin.diagnostics.tsx", "admin.debug.tsx", "admin.errors.tsx", "admin.perf.tsx",
  "admin.audit.tsx", "admin.audit-log.tsx", "admin.webhook-logs.tsx", "admin.installs.tsx",
  "admin.pwa.tsx", "admin.push-diagnostics.tsx", "admin.prayer-tz-debug.tsx",
  "admin.onboarding-diagnostics.tsx", "admin.auth-email-diagnostics.tsx", "admin.auth-emails.tsx",
  "admin.session-edit-emails.tsx", "admin.email-health.tsx", "admin.email-domains.tsx",
  "admin.security-findings.tsx", "admin.sandbox-checklist.tsx", "admin.entity-backfill.tsx",
  "admin.import-audit.tsx", "admin.import-verify.tsx", "admin.operations-coverage.tsx",
  "admin.notifications.tsx", "admin.notifications.audit.tsx", "admin.notifications.campaigns.tsx",
  "admin.notifications.campaigns.$campaignId.tsx", "admin.notifications.campaigns.status.tsx",
  "admin.notifications.deep-link-tester.tsx", "admin.notifications.monitoring.tsx",
  "admin.notifications.sw-failures.tsx", "admin.articles.tsx", "admin.articles.$id.tsx",
  "admin.article-clusters.tsx", "admin.seo-audit.tsx", "admin.seo-dispatch.tsx",
  "admin.seo-findings.tsx", "admin.seo-hub-qa.tsx", "admin.seo-insights.tsx",
  "admin.seo-scan.tsx", "admin.announcements.tsx", "admin.branding.tsx",
  "admin.users.tsx", "admin.roles.tsx", "admin.permissions-test.tsx",
  "admin.authorization-outcomes.tsx", "admin.dm-security.tsx", "admin.invite-tokens.tsx",
  "admin.invite-analytics.tsx", "admin.invite.$token.tsx", "admin.memberships.tsx",
  "admin.payments.tsx", "admin.payments-health.tsx", "admin.payouts.tsx",
  "admin.orders.tsx", "admin.orders.$id.tsx", "admin.orders_.$id.slip.tsx",
  "admin.shipping.tsx", "admin.competitions.tsx", "admin.competitions-queue.tsx",
  "admin.leagues.tsx", "admin.leagues.$leagueId.tsx", "admin.leagues.index.tsx",
  "admin.mvp.tsx", "admin.flex-disputes.$matchId.tsx", "admin.organizers.tsx",
  "admin.venues.tsx", "admin.venue-signals.tsx", "admin.venue-coverage.tsx",
  "admin.venue-coverage-reports.tsx", "admin.mosque-metrics.tsx", "admin.analytics.tsx",
  "admin.funnel.tsx", "admin.permission-denied-analytics.tsx", "admin.reports.tsx",
  "admin.xp-audit.tsx", "admin.ai-calls.tsx", "admin.tsx", "admin.index.tsx",
  "admin.login.tsx", "admin.forgot-password.tsx", "admin.reset-password.tsx",
  "admin.features.tsx", "admin.qr.tsx", "admin.sponsors.tsx", "admin.splash.tsx",
  "admin.support.tsx", "admin.personal-motivation-errors.tsx", "admin.play-page-audit.tsx",
  "admin.reputation-verify.tsx", "admin.wishlist-alerts-preview.tsx",
];

const memberTokenFile = process.env.AUTHENTICATED_TOKEN_FILE;

describe("Spec 009/014: Admin denial evidence", () => {
  it("covers exactly 91 non-store admin route files", () => {
    expect(IN_SCOPE_91_ROUTES).toHaveLength(91);
    const routesDir = resolve(process.cwd(), "src/routes");
    for (const filename of IN_SCOPE_91_ROUTES) {
      expect(existsSync(resolve(routesDir, filename)), `Route file missing: ${filename}`).toBe(true);
    }
  });

  it.skipIf(!memberTokenFile)(
    "runs the live authenticated-member mutation probe and requires zero accepted writes",
    () => {
      const out = execFileSync(process.execPath, ["scripts/probe-admin-denied-side.mjs"], {
        cwd: process.cwd(),
        encoding: "utf8",
        env: { ...process.env, AUTHENTICATED_TOKEN_FILE: memberTokenFile },
        timeout: 60_000,
      });
      expect(out).toContain("jwt.role=authenticated");
      expect(out).toContain("ACCEPTED=0");
      expect(out).toContain("GET /products -> 200");
      expect(out).not.toContain("*** ACCEPTED — FINDING ***");
    },
    70_000,
  );

  it("keeps the runtime probe strict instead of passing on source text or offline return", () => {
    const testSource = readFileSync("src/test/admin-91-tabs-denied-side.test.ts", "utf8");
    const probeSource = readFileSync("scripts/probe-admin-denied-side.mjs", "utf8");
    // Build forbidden source patterns in pieces so this test cannot match itself.
    expect(testSource).not.toContain(["expect(adminShell)", 'toContain("requireAdminSession")'].join("."));
    expect(testSource).not.toContain(["if (!isNetwork", "Reachable())"].join(""));
    expect(probeSource).toContain("if (acceptedN > 0) process.exitCode = 5");
    expect(probeSource).toContain("noop (200 empty — RLS hid rows)");
  });

  it("keeps evidence private and labels the legacy residue honestly", () => {
    const legacyPath = "specs/009-admin-operating-surface/evidence/denied-side.md";
    const currentPath = "specs/014-final-public-release-closure/evidence/admin/denied-side.md";
    expect(existsSync(legacyPath)).toBe(true);
    expect(existsSync(currentPath)).toBe(true);
    const legacy = readFileSync(legacyPath, "utf8");
    const current = readFileSync(currentPath, "utf8");
    expect(legacy).toContain("Total rows in matrix: **91**");
    expect(legacy).toContain("UNVERIFIED — Inferred from shell guard");
    for (const evidence of [legacy, current]) {
      expect(evidence).not.toMatch(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      expect(evidence).not.toMatch(/eyJ[a-zA-Z0-9_-]{20,}/);
    }
  });
});
