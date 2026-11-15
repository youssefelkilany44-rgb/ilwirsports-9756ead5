import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  mergeRecapXpRows,
  summarizeRecapXp,
  summarizePlayerXp,
} from "@/lib/session-recap-activity.functions";

const YOU = "yusuf";
const x = (id: string, user_id: string, reason: string, ref_type: string, amount: number) => ({
  id,
  user_id,
  reason,
  ref_type,
  amount,
});

describe("Spec036 R168 — review_attendance XP in session recap", () => {
  const direct = [
    ...Array.from({ length: 16 }, (_, i) =>
      x("join" + i, i === 0 ? YOU : "player" + i, "session_joined", "session", 20),
    ),
    x("host", "host", "session_hosted", "session", 80),
    ...Array.from({ length: 6 }, (_, i) =>
      x("vote" + i, i === 0 ? YOU : "player" + i, "mvp_award", "mvp_vote", 5),
    ),
    x("review", YOU, "review_submitted", "session_review", 10),
  ];
  const claim = x("review-attendance-event", YOU, "review_attendance", "session_review", 40);

  it("adds already-awarded +40 to the 24 direct events, preserving labels and counts", () => {
    const combined = mergeRecapXpRows(direct, [claim]);
    const rollup = summarizeRecapXp(combined);
    expect(rollup.totalXp).toBe(480);
    expect(rollup.events.reduce((sum, e) => sum + e.count, 0)).toBe(25);
    expect(rollup.events).toContainEqual({
      reason: "Attendance claimed through review · not QR verified",
      count: 1,
      xp: 40,
    });
    const players = summarizePlayerXp(combined, [
      { id: YOU, is_public: true, display_name: "YUSUF", display_tier: "pro" },
    ]);
    const yusuf = players.find((p) => p.profile?.display_name === "YUSUF");
    expect(yusuf?.totalXp).toBe(75);
    expect(yusuf?.acceptedAttendance).toBe(false);
    expect(JSON.stringify(yusuf)).not.toMatch(/\bverified_attendance\s*:\s*true/);
  });

  it("deduplicates a future event that matches ref_id and metadata queries", () => {
    const combined = mergeRecapXpRows([...direct, claim], [claim]);
    expect(combined).toHaveLength(25);
    expect(summarizeRecapXp(combined).totalXp).toBe(480);
  });

  it("does not conflate review attendance with QR verification or official winner MVP XP", () => {
    const source = readFileSync(
      resolve(process.cwd(), "src/lib/session-recap-activity.functions.ts"),
      "utf8",
    );
    expect(source).toContain('.eq("metadata->>session_id", data.session_id)');
    expect(source).toContain('.eq("reason", "review_attendance")');
    expect(source).toContain("mergeRecapXpRows(direct.data, reviewClaims.data)");
    expect(source).toContain("acceptedAttendanceUserIds(proofs.data)");
    expect(source).toContain('reason === "mvp_award"');
    expect(source).not.toMatch(/session_attended.*review_attendance.*synonym/);
  });
});
