import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = (name: string) => readFileSync(join(process.cwd(),name),"utf8");
const joinView=source("src/routes/admin.funnel.tsx");
const joinServer=source("src/lib/admin-truth.functions.ts");
const onboarding=source("src/routes/admin.analytics.tsx");
const users=source("src/components/admin/UsersEngagementAnalytics.tsx");
const branding=source("src/routes/admin.branding.tsx");
const root=source("src/routes/__root.tsx");

describe("Spec036 new annotations — session funnel state truth", () => {
  it("uses canonical participant payments and does not derive paid from a payment row", () => {
    expect(joinServer).toContain('.from("session_participants")');
    expect(joinServer).toContain('.from("participant_payments")');
    expect(joinServer).toContain('.select("id, fee_cents")');
    expect(joinServer).toContain('fee > 0');
  });
  it("does not draw misleading consecutive drop arrows across independent payment states", () => {
    expect(joinView).toContain('const showSequentialDrop = s.key === "on_roster_or_waitlist";');
    expect(joinView).toContain("if (isPaymentRowForFree) return null");
    expect(joinView).toContain("alternative current states");
    expect(joinView).toContain('data-testid="join-funnel-state-explanation"');
    expect(joinView).not.toContain('i > 0 && !isPaymentRowForFree && (');
  });
});

describe("Spec036 new annotations — telemetry coverage, admin error, branding", () => {
  it("zero browser onboarding events never claim real users did not finish", () => {
    expect(onboarding).toContain("No wizard-step events in this range");
    expect(onboarding).toContain("Check the profile-based truth cards");
    expect(onboarding).not.toContain("Class A Empty State — Real Telemetry Active");
    expect(onboarding).toContain("onboarding_step_viewed");
    expect(onboarding).toContain("ONBOARDING_OUTCOME.source");
  });
  it("Users tab distinguishes failed request from genuinely empty user rows and retries", () => {
    expect(users).toContain('data-testid="admin-users-engagement-error"');
    expect(users).toContain("This is a data-request failure, not proof that there are no users");
    expect(users).toContain("onClick={() => q.refetch()}");
    expect(users).toContain('getAdminUserEngagement');
  });
  it("icon UI no longer falsely promises app login/PWA icon replacement on storage success alone", () => {
    expect(branding).toContain("Icon published.");
    expect(branding).toContain("Installed PWA launcher icons still");
    expect(root).toContain('/manifest.webmanifest');
    expect(root).toContain("branding.icon512");
    expect(branding).not.toContain("variants are generated automatically and published immediately");
  });
});
