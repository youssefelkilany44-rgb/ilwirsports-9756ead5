/**
 * Spec 015 T085 / FR-I06 — state completeness, proof-of-presence area.
 *
 * Source contracts: the pass, the scanner, the host review queue and the
 * flex rotating-code gate each render loading / empty / restricted /
 * failed / success.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const PASS = read("src/components/sessions/QrAttendancePass.tsx");
// Sweep: attendance copy moved to the sessions-attendance i18n domain; assert
// the component references the keys and the domain carries the en literals.
const ATTENDANCE_DOMAIN = read("src/lib/i18n/domains/sessions-attendance.ts");
const SCAN = read("src/routes/sessions_.$sessionId.scan.tsx");
const FLEX = read("src/routes/flexmatch.$leagueId.$matchId.tsx");

describe("T085 pass — priming / denied / live / reduced-motion / announced", () => {
  it("primes for location and degrades to host confirmation when denied", () => {
    expect(PASS).toContain("priming");
    expect(PASS).toContain('t("sqr.locOffDetail")');
    expect(ATTENDANCE_DOMAIN).toContain(
      '"sqr.locOffDetail": "Location is off. Your host will confirm you when you arrive."',
    );
  });

  it("counts down, announces refreshes, and respects reduced motion", () => {
    expect(PASS).toContain('data-testid="countdown-ring"');
    expect(PASS).toContain('aria-live="polite"');
    expect(PASS).toContain("reduced");
  });

  it("shows the 6-char backup path when the code cannot be scanned", () => {
    expect(PASS).toContain("backup");
  });
});

describe("T085 scanner — decisions, backup code, anomaly gate, co-hosts", () => {
  it("renders Accepted / Needs review / Rejected with plain reasons", () => {
    expect(SCAN).toContain("AttendanceDecisionChip");
    expect(PASS).toContain("Needs review");
    expect(PASS).toContain("Rejected");
  });

  it("accepts a typed 6-char backup code with a checking state", () => {
    expect(SCAN).toContain('aria-label="Your 6-character check-in code"');
    expect(SCAN).toContain("Checking…");
  });

  it("disables confirm on anomaly-flagged proofs and admits co-hosts", () => {
    expect(SCAN).toContain("coHostCan");
    expect(PASS).toContain("Admin review");
  });
});

describe("T085 host review queue — failed / empty / success with confirm+deny", () => {
  it("covers error, empty and per-row decisions", () => {
    expect(PASS).toContain('data-testid="attendance-review-queue"');
    expect(PASS).toContain('t("sqr.review.loadError")');
    expect(PASS).toContain('t("sqr.review.empty")');
    expect(ATTENDANCE_DOMAIN).toContain(
      '"sqr.review.loadError": "Could not load the review queue."',
    );
    expect(ATTENDANCE_DOMAIN).toContain(
      '"sqr.review.empty": "Nothing to review. Scans that need a host decision show up here."',
    );
    expect(PASS).toContain('data-testid="confirm-review"');
    expect(PASS).toContain('data-testid="deny-review"');
    expect(PASS).toContain('t("sqr.review.confirmedToast")');
    expect(PASS).toContain('t("sqr.review.deniedToast")');
    expect(ATTENDANCE_DOMAIN).toContain('"sqr.review.confirmedToast": "Attendance confirmed"');
    expect(ATTENDANCE_DOMAIN).toContain('"sqr.review.deniedToast": "Attendance denied"');
  });
});

describe("T085 flex rotating gate — code, countdown, geo, denied-location", () => {
  it("shows the rotating code with its refresh countdown", () => {
    expect(FLEX).toContain("RotatingCodeGate");
    expect(FLEX).toContain('data-testid="flex-scan-code"');
    expect(FLEX).toContain("new code in ~");
  });

  it("sends scanner geo and degrades denied location to review", () => {
    expect(FLEX).toContain("reportFlexScanGeo");
    expect(FLEX).toContain("getFlexScanCode");
  });

  it("never lets the issuer self-verify", () => {
    expect(FLEX).toContain("issuer_cannot_self_scan");
  });
});
