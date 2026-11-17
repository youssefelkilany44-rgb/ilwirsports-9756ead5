// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { sessionsReviewNudgeCopy } from "@/lib/i18n/domains/sessions-review-nudge";
import { reviewReminderMessage, buildReviewWhatsAppMessage } from "@/lib/session-review/copy";
import type { DueReminder, ReviewReminderKind } from "@/lib/session-review/reminders";

const read = (path: string): string => readFileSync(path, "utf8");

describe("Spec036 R198: latest owner A89/A95 attendance-by-review policy wins", () => {
  it("supersedes the earlier Nov 10 hard-stop; no later migration silently reverts the owner's Nov 12 rule", () => {
    const a89 = read("specs/036-storefront-admin-confidence/owner-91-annotations-20261112.md");
    const a95 = read("specs/036-storefront-admin-confidence/owner-95-annotations-20261113.md");
    expect(a89).toContain("automatically validates and earns +40 attendance XP");
    expect(a89).toContain("supersedes previous");
    expect(a95).toContain("one review claim");
    expect(a95).toContain("+40 review attendance XP");
    const migrations = readdirSync("supabase/migrations").filter((name) => /^\d{14}.*\.sql$/.test(name)).sort();
    const latest = migrations.filter((filename) =>
      /CREATE OR REPLACE FUNCTION public\.apply_review_attendance\s*\(/.test(read("supabase/migrations/" + filename)),
    ).at(-1);
    expect(latest).toBe("20261112205000_spec036_joined_review_attendance.sql");
    const ownerRule = read("supabase/migrations/" + latest);
    expect(ownerRule).toMatch(/v_grant_xp constant integer := 40/);
    expect(ownerRule).toContain("'review_attendance'::public.xp_reason");
    expect(ownerRule).toContain("v_qr_attended");
    const old = read("supabase/migrations/20261111143000_spec036_review_attendance_hard_stop.sql");
    expect(old).toContain("separate_attendance_proof_required");
    expect(latest! > "20261111143000_spec036_review_attendance_hard_stop.sql").toBe(true);
  });

  it("communicates +40 community-attested XP separately from QR proof in every supported language", () => {
    for (const [lang, translations] of Object.entries(sessionsReviewNudgeCopy)) {
      const t: Record<string, string> = translations;
      for (const key of ["sessions.reviewNudge.earnsXp", "sessions.reviewNudge.host.step3",
        "sessions.reviewNudge.share.message", "sessions.reviewNudge.share.messageNoTitle"]) {
        const value = t[key];
        expect(value, lang + " " + key).toBeTruthy();
        expect(value, lang + " " + key).toContain("+40 XP");
        expect(value, lang + " " + key).toMatch(/QR/i);
      }
      expect(t["sessions.reviewNudge.earnsXp"], lang).toMatch(/\b10\b/);
      expect(t["sessions.reviewNudge.share.message"]).toContain("{title}");
      expect(t["sessions.reviewNudge.share.message"]).toContain("{url}");
      expect(t["sessions.reviewNudge.share.messageNoTitle"]).not.toContain("{title}");
      expect(t["sessions.reviewNudge.share.messageNoTitle"]).toContain("{url}");
    }
  });

  it("keeps every scheduled reminder and host MCP response consistent with owner-approved separate provenances", () => {
    const kinds: ReviewReminderKind[] = [
      "host_headsup", "player_headsup", "host_share_prompt",
      "host_followup", "player_review_prompt", "player_final_reminder",
    ];
    const example = {
      sessionId: "11111111-1111-4111-8111-111111111111",
      userId: "player-1", dedupeKey: "r198", windowOpensAt: "2026-11-08T04:00:00.000Z",
      channels: { inApp: true, push: true, email: true }, sessionTitle: "Friendly match",
      publicStory: true, sessionStartAt: "2026-11-08T04:00:00.000Z",
      sessionEndAt: "2026-11-08T06:00:00.000Z",
    } satisfies Omit<DueReminder, "kind" | "audience">;
    for (const kind of kinds) {
      const result = reviewReminderMessage({ ...example, kind, audience: kind.startsWith("host_") ? "host" : "player" });
      const visible = result.body + " " + Object.values(result.templateData).join(" ");
      expect(visible, kind).toContain("+40 XP");
      expect(visible, kind).toMatch(/QR/i);
      expect(visible, kind).not.toMatch(/reviews do not confirm attendance|feedback does not confirm attendance|attendance XP require separate verification/i);
    }
    const whatsApp = buildReviewWhatsAppMessage({ title: "Friendly match", reviewUrl: "https://ilwirsports.app/sessions/abc/review" });
    expect(whatsApp).toContain("+40 attendance XP");
    expect(whatsApp).toContain("10 review XP");
    expect(whatsApp).toContain("not QR verification");
    const mcp = read("src/lib/mcp/tools/host-request-reviews.ts");
    expect(mcp).toContain("joined non-host");
    expect(mcp).toContain("+40 XP");
    expect(mcp).not.toContain("attendance XP require separate verification");
  });
});
