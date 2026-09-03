/**
 * T018-T021 scope guard (spec 009 Phase 5).
 *
 * Rule: presentation work is permitted on the 62 class-A tabs ONLY. A class-B
 * tab must keep its data reads intact until its data is fixed (T035) — a
 * restyle that strips or breaks a tab's reads is a regression this test
 * must catch.
 *
 * Method: the 27 class-B route files (W0 inventory/README.md @ 6ba3ff3db)
 * each keep at least one data-read wiring marker (server fn, query, direct
 * client read, or fetch). Four files whose read path could not be resolved
 * from the route source are pinned as existence-only with their T035 row as
 * the tracking reference — resolving them is admin-lane work, not a reason
 * to weaken this guard.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROUTES_DIR = join(__dirname, "..", "routes");

// 23 files with a traced data read: file -> marker that must survive restyles.
const WIRED_TABS: Array<[string, RegExp[]]> = [
  ["admin.auth-emails.tsx", [/listAuthEmailSendLog/]],
  ["admin.authorization-outcomes.tsx", [/listAuthorizationOutcomes/]],
  ["admin.diagnostics.tsx", [/getStaffDiagnostics|verifyAdminAccess|getDataAccessChecks/]],
  ["admin.email-health.tsx", [/session-reminders-test/]],
  ["admin.errors.tsx", [/getErrorOccurrences|getErrorPipelineHealth|client_errors/]],
  ["admin.flex-disputes.$matchId.tsx", [/getFlexMatchDisputeTimeline/]],
  ["admin.import-audit.tsx", [/supabase/]],
  ["admin.leagues.$leagueId.tsx", [/adminGetLeague/]],
  ["admin.leagues.index.tsx", [/adminListLeagues/]],
  ["admin.login.tsx", [/getStaffRole/]],
  ["admin.mosque-metrics.tsx", [/getMosqueMetrics/]],
  ["admin.notifications.audit.tsx", [/mcp_tool_calls/]],
  ["admin.notifications.campaigns.$campaignId.tsx", [/listCampaignDeliveries/]],
  ["admin.notifications.campaigns.status.tsx", [/push_campaigns/]],
  ["admin.notifications.campaigns.tsx", [/getFcmStatus|dispatchCampaignNow/]],
  ["admin.notifications.monitoring.tsx", [/listMonitoring|listRecentFailures/]],
  ["admin.notifications.sw-failures.tsx", [/fcm_sw_failures/]],
  ["admin.orders_.$id.slip.tsx", [/getOrderDetailAdmin/]],
  ["admin.permissions-test.tsx", [/\.from\(/]],
  ["admin.push-diagnostics.tsx", [/listUserFcmTokens|listPushDispatchAttempts/]],
  ["admin.qr.tsx", [/getDuitnowQrUrl/]],
  ["admin.seo-findings.tsx", [/listSeoFindings/]],
  ["admin.venue-signals.tsx", [/listVenueSignalsRunsFn/]],
];

// 4 files whose read path is unresolved from the route source (T035 rows
// "A2: trace first"). Guard pins existence; weakening to removal must be
// a deliberate, reviewed change, not restyle collateral.
const UNRESOLVED_TABS = [
  "admin.auth-email-diagnostics.tsx",
  "admin.competitions.tsx",
  "admin.notifications.tsx",
  "admin.operations-coverage.tsx",
];

describe("admin presentation scope guard (009 T018-T021)", () => {
  it("all 27 class-B route files still exist (none removed by a restyle)", () => {
    const all = [...WIRED_TABS.map(([f]) => f), ...UNRESOLVED_TABS];
    expect(all).toHaveLength(27);
    for (const f of all) {
      expect(existsSync(join(ROUTES_DIR, f)), `${f} is missing`).toBe(true);
    }
  });

  it.each(WIRED_TABS)("%s keeps its data-read wiring", (file, markers) => {
    const src = readFileSync(join(ROUTES_DIR, file), "utf-8");
    expect(
      markers.some((m) => m.test(src)),
      `${file} lost its data read — a presentation pass must not strip reads from a class-B tab`,
    ).toBe(true);
  });

  it("unresolved-read set stays exactly the 4 T035 rows (shrinks only by a traced fix)", () => {
    expect([...UNRESOLVED_TABS].sort()).toEqual(
      [
        "admin.auth-email-diagnostics.tsx",
        "admin.competitions.tsx",
        "admin.notifications.tsx",
        "admin.operations-coverage.tsx",
      ].sort(),
    );
  });
});
