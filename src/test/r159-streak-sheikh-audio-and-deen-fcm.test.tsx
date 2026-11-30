import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { calculateStreakMechanic } from "@/lib/streak-mechanic";
import {
  ADHKAR_CATALOG,
  HISN_AL_MUSLIM_SHEIKH,
  QURAN_SHEIKHS,
  resolveAdhkarAudio,
} from "@/lib/adhkar-catalog";

const ROOT = process.cwd();
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("R159 — Streak Modal, Official Sheikh Audio, Sticky Reminders & Closed-App Deen FCM", () => {
  it("computes real remaining time in today's local day for inactive/broken streaks (never 0h 0m)", () => {
    // 2026-11-30 14:30:00 Asia/Kuala_Lumpur (06:30:00Z) -> ~9h 29m left today
    const now = new Date("2026-11-30T06:30:00.000Z");
    const inactive = calculateStreakMechanic({
      current_days: 0,
      longest_days: 0,
      freezes_available: 1,
      last_active_date: null,
      tier: "free",
      timezone: "Asia/Kuala_Lumpur",
      now,
    });
    expect(inactive.streak_status).toBe("inactive");
    expect(inactive.hours_remaining).toBeGreaterThanOrEqual(8);
    expect(inactive.expires_at).toBeTruthy();

    const broken = calculateStreakMechanic({
      current_days: 3,
      longest_days: 5,
      freezes_available: 0,
      last_active_date: "2026-11-20",
      tier: "pro",
      timezone: "Asia/Kuala_Lumpur",
      now,
    });
    expect(broken.streak_status).toBe("broken");
    expect(broken.hours_remaining).toBeGreaterThanOrEqual(8);
    expect(broken.expires_at).toBeTruthy();
  });

  it("renders Active Pass celebration + luxury Go Plus (Silver) & Go Pro (Gold) CTAs in StreakMechanicCard", () => {
    const src = readSrc("src/components/profile/StreakMechanicCard.tsx");
    expect(src).toContain("streak-active-pass-banner");
    expect(src).toContain("streak-go-plus-btn");
    expect(src).toContain("streak-go-pro-btn");
    expect(src).toContain("Ready to Start");
    expect(src).toContain("2 Streak Freezes Protected");
  });

  it("resolves verified HTTPS official Sheikh MP3 URLs for all 9 Adhkar entries across all 4 Quran Sheikhs", () => {
    expect(QURAN_SHEIKHS.length).toBe(4);
    for (const sheikh of QURAN_SHEIKHS) {
      const kursi = resolveAdhkarAudio("ayat-al-kursi", sheikh.id);
      expect(kursi.urls).toHaveLength(1);
      expect(kursi.urls[0]).toMatch(/^https:\/\/everyayah\.com\/data\/.*\/002255\.mp3$/);
      expect(kursi.reciter).toBe(sheikh.name);

      const quls = resolveAdhkarAudio("three-quls", sheikh.id);
      expect(quls.urls).toHaveLength(15);
      expect(quls.urls.every((u) => u.startsWith("https://everyayah.com/"))).toBe(true);
    }

    for (const entry of ADHKAR_CATALOG) {
      const audio = resolveAdhkarAudio(entry.id, "alafasy");
      if (audio.audioMode === "evening-text-only") {
        expect(audio.urls).toEqual([]);
        continue;
      }
      expect(audio.urls.length).toBeGreaterThanOrEqual(1);
      expect(audio.urls.every((u) => u.startsWith("https://"))).toBe(true);
      if (
        entry.id !== "ayat-al-kursi" &&
        entry.id !== "three-quls" &&
        entry.id !== "evening-amanar-rasulu"
      ) {
        expect(audio.reciter).toBe(HISN_AL_MUSLIM_SHEIKH);
        expect(audio.urls[0]).toMatch(/^https:\/\/www\.hisnmuslim\.com\/audio\/ar\/\d+\.mp3$/);
      }
    }
  });

  it("wires Sheikh selector, sticky Save reminders footer, Qibla Du'a strip & closed-app FCM push", () => {
    const adhkarSrc = readSrc("src/components/deen/AdhkarSection.tsx");
    expect(adhkarSrc).toContain("adhkar-sheikh-selector");
    expect(adhkarSrc).toContain("adhkar-reciter-badge");
    expect(adhkarSrc).toContain("new Audio(");

    const deenSrc = readSrc("src/routes/_tabs.deen.tsx");
    expect(deenSrc).toContain("deen-save-reminders-footer");
    expect(deenSrc).toContain("sendTestPushToSelf");
    expect(deenSrc).toContain("deen-closing-alert-");

    const qiblaSrc = readSrc("src/components/deen/QiblaCompass.tsx");
    expect(qiblaSrc).toContain("qibla-dua-strip");
    expect(qiblaSrc).toContain("Sahih Muslim #771a");

    const hookSrc = readSrc("src/routes/api.public.hooks.deen-push-dispatch.ts");
    expect(hookSrc).toContain("requireCronAuth");
    expect(hookSrc).toContain("notifyUser(");
    expect(hookSrc).toContain("deen_push:");

    const sql = readSrc("supabase/migrations/20261130234500_r159_deen_fcm_push_and_closing_alerts_v1.sql");
    expect(sql).toContain("prayer_closing_alert_minutes");
    expect(sql).toContain("SET lock_timeout = '3s'");

    const hapticsSrc = readSrc("src/lib/haptics.ts");
    expect(hapticsSrc).toContain("userActivation");
  });
});
