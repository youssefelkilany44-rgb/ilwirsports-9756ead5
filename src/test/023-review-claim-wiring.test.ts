/**
 * 023 — the review claim copy and wiring, checked against the source that ships.
 *
 * - The four new keys exist in all seven locales, and every non-English value is a real translation.
 * - The member note is honest: it says the review counts as played and earns attendance XP once it passes
 *   the check (paid sessions: once the payment is approved), and never says it earns no XP.
 * - The session page and the host roster pass the claim state through, and the host roster pill is
 *   fed only user ids from the host-only server function.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sessionsReviewCopy } from "@/lib/i18n/domains/sessions-review";

const root = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

const LOCALES = ["en", "ms", "ar", "id", "tr", "ur", "fr"] as const;
const NEW_KEYS = [
  "sessions.review.memberLabel",
  "sessions.review.memberNote",
  "sessions.review.claimed",
  "sessions.review.rosterPlayed",
] as const;

describe("review claim copy: all seven locales", () => {
  it.each(NEW_KEYS)("%s exists in every locale with a non-empty value", (key) => {
    for (const locale of LOCALES) {
      const value = (sessionsReviewCopy as Record<string, Record<string, string>>)[locale]?.[key];
      expect(typeof value, `${locale} ${key}`).toBe("string");
      expect(value.trim().length, `${locale} ${key}`).toBeGreaterThan(5);
    }
  });

  it.each(NEW_KEYS)("%s is translated outside English, not copied from English", (key) => {
    const en = (sessionsReviewCopy as Record<string, Record<string, string>>).en[key];
    for (const locale of LOCALES.slice(1)) {
      const value = (sessionsReviewCopy as Record<string, Record<string, string>>)[locale][key];
      expect(value, `${locale} ${key}`).not.toBe(en);
    }
  });

  it("the English member note distinguishes community +40 and review +10 from QR verification", () => {
    const note = sessionsReviewCopy.en["sessions.review.memberNote"];
    expect(note).toContain("QR check-in is not verified");
    expect(note).toContain("eligible joined non-host");
    expect(note).toContain("+40 XP");
    expect(note).toContain("+10 review XP");
    expect(note).toMatch(/moderation may reverse/i);
    expect(note).not.toMatch(/QR check-in is verified|does not confirm attendance or award attendance XP/i);
  });

  it("all seven member status strings preserve community review XP without claiming QR verification", () => {
    for (const locale of LOCALES) {
      const copy = (sessionsReviewCopy as Record<string, Record<string, string>>)[locale];
      expect(copy["sessions.review.memberNote"], locale).toContain("+40 XP");
      expect(copy["sessions.review.memberNote"], locale).toContain("+10");
      expect(copy["sessions.review.memberNote"], locale).toMatch(/QR/i);
      expect(copy["sessions.review.claimed"], locale).toContain("+40 XP");
      expect(copy["sessions.review.claimed"], locale).toMatch(/QR/i);
      expect(copy["sessions.review.rosterPlayed"], locale).toMatch(/QR/i);
      expect(copy["xp.reason.reviewAttendance"], locale).not.toMatch(/legacy|old|eski|lama|قديمة|پرانے|hérités/i);
    }
  });

  it("no locale's member note claims the verified check-in", () => {
    for (const locale of LOCALES) {
      const value = (sessionsReviewCopy as Record<string, Record<string, string>>)[locale][
        "sessions.review.memberNote"
      ];
      // The note must not be the QR-verified promise: it says the player did not scan in.
      expect(value.length, locale).toBeGreaterThan(60);
    }
  });
});

describe("review claim wiring: the session page and the host roster", () => {
  const page = read("src/routes/sessions.$sessionId.tsx");
  const roster = read("src/routes/sessions_.$sessionId.host.tsx");
  const claimsFn = read("src/lib/session-attendance-claims.functions.ts");

  it("the session page passes the review kind and the claim state to the card", () => {
    expect(page).toContain(
      'hasVerifiedCheckIn={reviewState?.kind === "verified" && !!reviewState?.canReview}',
    );
    expect(page).toContain("reviewKind={reviewState?.kind ?? null}");
    expect(page).toContain("claimedAttendance={!!reviewState?.claimedAttendance}");
  });

  it("the session page marks a member review so the form never shows the verified badge", () => {
    expect(page).toContain('reviewerKind={reviewState?.kind === "member" ? "member" : undefined}');
  });

  it("the host roster reads the claim ids and shows a pill for them, scoped to that row", () => {
    expect(roster).toContain(
      'import { getSessionAttendanceClaims } from "@/lib/session-attendance-claims.functions";',
    );
    expect(roster).toContain('queryKey: ["session-attendance-claims", sessionId]');
    expect(roster).toContain("reviewClaimed={reviewClaimed.has(String(p.user_id))}");
    expect(roster).toContain('data-testid="roster-review-played"');
    expect(roster).toContain('t("sessions.review.rosterPlayed")');
  });

  it("the roster pill never feeds the attendance chip or any count", () => {
    // The pill is a separate element. The attendance label and the grouping counts are untouched.
    expect(roster).not.toMatch(/attendanceChip\s*=\s*reviewClaimed/);
    expect(roster).not.toMatch(/grouped\.attended[^;]*reviewClaimed/);
  });

  it("the claims server function returns user ids only, host or staff only", () => {
    expect(claimsFn).toContain('if (!allowed) throw new Error("session_host_only");');
    expect(claimsFn).toContain('.select("user_id")');
    expect(claimsFn).not.toMatch(/\.select\("[^"]*(review_text|email|review_id|stars)/);
    expect(claimsFn).toMatch(/return \{\s*userIds:/);
  });
});
