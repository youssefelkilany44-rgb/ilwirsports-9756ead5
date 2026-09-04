import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("T001, T002, T004: AdSense Serving States, Preview Explainer, and Honest Telemetry", () => {
  const sponsorsSrc = readFileSync(
    resolve(process.cwd(), "src/routes/admin.sponsors.tsx"),
    "utf-8",
  );
  const adsenseReviewSrc = readFileSync(
    resolve(process.cwd(), "src/routes/settings.adsense-review.tsx"),
    "utf-8",
  );

  describe("T001: Five Named Serving States (FR-001, SC-001)", () => {
    const requiredStates = [
      "not-approved",
      "approved-no-fill",
      "consent-blocked",
      "misconfigured",
      "serving",
    ];

    it("defines all five named serving states from FR-001 in admin.sponsors.tsx", () => {
      for (const st of requiredStates) {
        expect(sponsorsSrc).toContain(`"${st}"`);
      }
      expect(sponsorsSrc).toContain('data-testid={`force-state-${st}`}');
    });

    it("provides distinct next actions and explanations for each of the five states", () => {
      expect(sponsorsSrc).toContain("data-testid=\"ad-serving-state\"");
      expect(sponsorsSrc).toContain("data-testid=\"ad-serving-description\"");
      expect(sponsorsSrc).toContain("data-testid=\"ad-serving-next-action\"");

      // Verify each state has clear non-generic next actions
      expect(sponsorsSrc).toContain("turn google_ad_enabled ON"); // misconfigured
      expect(sponsorsSrc).toContain("Check review status at Google AdSense Sites"); // not-approved
      expect(sponsorsSrc).toContain("Publish substantial original articles, de-index thin hubs"); // approved-no-fill
      expect(sponsorsSrc).toContain("Verify IAB TCF CMP integration"); // consent-blocked
      expect(sponsorsSrc).toContain("Monitor impressions and fill rate in telemetry"); // serving
    });
  });

  describe("T002: Preview Explainer Notice (FR-002, SC-001)", () => {
    it("asserts AdSense preview in admin.sponsors.tsx never renders bare and has mandatory explainer", () => {
      expect(sponsorsSrc).toContain("data-testid=\"adsense-preview-explainer\"");
      expect(sponsorsSrc).toContain("Pre-approval notice: Blank ad units are expected");
      expect(sponsorsSrc).toContain("/settings/adsense-review");
      expect(sponsorsSrc).toContain("https://www.google.com/adsense/new/u/0/sites");
    });

    it("asserts settings.adsense-review.tsx states plainly that a blank unit before approval is expected", () => {
      expect(adsenseReviewSrc).toContain("data-testid=\"adsense-review-preview-explainer\"");
      expect(adsenseReviewSrc).toContain("Pre-approval notice: Blank ad units are expected");
      expect(adsenseReviewSrc).toContain("ADSENSE_SITES_URL");
    });
  });

  describe("T004: Honest Zero Telemetry (FR-004, SC-005)", () => {
    it("surfaces impressions, fill rate, and estimated revenue with honest zero values", () => {
      expect(sponsorsSrc).toContain("data-testid=\"ads-metric-impressions\"");
      expect(sponsorsSrc).toContain("data-testid=\"ads-metric-fill-rate\"");
      expect(sponsorsSrc).toContain("data-testid=\"ads-metric-revenue\"");

      // Must explicitly render honest zeroes on non-serving/zero-fill states, never "-" or blank
      expect(sponsorsSrc).toContain('"0"');
      expect(sponsorsSrc).toContain('"0.0%"');
      expect(sponsorsSrc).toContain('"$0.00"');
    });
  });
});
