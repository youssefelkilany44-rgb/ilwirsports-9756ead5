import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LOCALES, translate } from "@/lib/i18n";
import { reasonLabel } from "@/components/xp/XpRealtimeWatcher";

const profileSource = readFileSync(resolve(process.cwd(), "src/routes/_tabs.profile.tsx"), "utf8");
const realtimeWatcherSource = readFileSync(
  resolve(process.cwd(), "src/components/xp/XpRealtimeWatcher.tsx"),
  "utf8",
);

describe("review-attendance XP labels", () => {
  it("labels review attendance and includes it in the profile attendance filter", () => {
    const reasonMeta = /review_attendance:\s*\{([\s\S]*?)\}/.exec(profileSource)?.[1] ?? "";
    const attendanceFilter =
      /key: "attendance",[\s\S]*?reasons:\s*\[([^\]]*)\]/.exec(profileSource)?.[1] ?? "";

    expect(reasonMeta).toContain('labelKey: "xp.reason.reviewAttendance"');
    expect(attendanceFilter).toContain('"review_attendance"');
    expect(profileSource).toContain(
      "const displayLabel = meta.labelKey ? t(meta.labelKey) : meta.label;",
    );
  });

  it("provides a translated reason label in every app locale", () => {
    const english = translate("en", "xp.reason.reviewAttendance");
    expect(english).not.toBe("xp.reason.reviewAttendance");

    for (const locale of LOCALES) {
      const value = translate(locale, "xp.reason.reviewAttendance");
      expect(value.trim().length, locale).toBeGreaterThan(3);
      expect(value).not.toBe("xp.reason.reviewAttendance");
      if (locale !== "en") expect(value, locale).not.toBe(english);
    }
  });

  it("uses the translated review-attendance label in realtime XP notifications", () => {
    expect(realtimeWatcherSource).toMatch(
      /case "review_attendance":\s*return reviewAttendanceLabel;?/,
    );
    expect(realtimeWatcherSource).toContain(
      'reasonLabel(row.reason, tRef.current("xp.reason.reviewAttendance"))',
    );
    // The realtime channel must not be re-created on locale change (channel-storm guard).
    expect(realtimeWatcherSource).toContain("}, [userId, session?.access_token]);");
    expect(realtimeWatcherSource).not.toContain("}, [userId, session?.access_token, t]);");
  });

  it("returns the translated attendance label without changing existing reasons", () => {
    expect(reasonLabel("review_attendance", "Présence via un avis")).toBe("Présence via un avis");
    expect(reasonLabel("review_attendance")).toBe("Attendance from review");
    expect(reasonLabel("session_attended", "Présence via un avis")).toBe("Attended session");
  });
});
