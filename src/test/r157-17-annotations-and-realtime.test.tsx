import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  VERIFIED_SALAH_QUOTES,
  formatPrayerTime12h,
  pickDailySalahQuote,
} from "@/lib/salah-quotes";
import { isInternalQaProfile } from "@/lib/social-extras.functions";

const ROOT = process.cwd();

function readSrc(rel: string) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

describe("R157 — 17 Annotations, MapLibre v6 Worker & Realtime Guardrails", () => {
  it("uses maplibre-gl v6 worker (.mjs?url) instead of removed v5 csp-worker.js", () => {
    const mapSrc = readSrc("src/components/map/MapLibreDiscoveryMap.tsx");
    expect(mapSrc).toContain("maplibre-gl/dist/maplibre-gl-worker.mjs?url");
    expect(mapSrc).not.toContain("maplibre-gl-csp-worker.js");
  });

  it("formats prayer times cleanly in 12-hour AM/PM and provides 6 authentic Salah quotes", () => {
    expect(formatPrayerTime12h("05:52")).toBe("5:52 AM");
    expect(formatPrayerTime12h("13:05")).toBe("1:05 PM");
    expect(formatPrayerTime12h("00:15")).toBe("12:15 AM");
    expect(formatPrayerTime12h("12:00")).toBe("12:00 PM");
    expect(formatPrayerTime12h("07:10 AM")).toBe("7:10 AM");

    expect(VERIFIED_SALAH_QUOTES.length).toBeGreaterThanOrEqual(6);
    const q = pickDailySalahQuote("2026-11-30");
    expect(q.arabic.length).toBeGreaterThan(10);
    expect(q.translation.length).toBeGreaterThan(10);
    expect(q.source).toMatch(/Qur'an|Sahih/i);
  });

  it("hides PlaybookPill on /deen so Adhkar is never overlapped", () => {
    const pillSrc = readSrc("src/components/membership/PlaybookPill.tsx");
    expect(pillSrc).toContain('pathname.startsWith("/deen")');
  });

  it("adds playable Arabic speech synthesis control to AdhkarSection", () => {
    const adhkarSrc = readSrc("src/components/deen/AdhkarSection.tsx");
    expect(adhkarSrc).toContain("adhkar-speak-");
    expect(adhkarSrc).toContain("speechSynthesis");
  });

  it("preserves real player hamano_mcpe while filtering internal QA/E2E accounts", () => {
    expect(isInternalQaProfile({ username: "hamano_mcpe", display_name: "Hamano" })).toBe(false);
    expect(isInternalQaProfile({ username: "qa_buyer_elite", display_name: "QA Buyer" })).toBe(true);
    expect(isInternalQaProfile({ username: "e2e_player_1", display_name: "E2E Player" })).toBe(true);
    expect(isInternalQaProfile({ username: "ilwir_test_9", display_name: "Test" })).toBe(true);
    expect(isInternalQaProfile({ username: "throwaway_acc", display_name: "Throwaway User" })).toBe(true);
    const socialSrc = readSrc("src/lib/social-extras.functions.ts");
    expect(socialSrc).toContain(".slice(0, 12)");
  });

  it("supports 5-Monday calendar months in Weekly Mission plan cap", () => {
    const profileSrc = readSrc("src/lib/profile.functions.ts");
    expect(profileSrc).toContain("MAX_PLANS_PER_MONTH = 5");
  });

  it("upgrades SessionHeatmap with semantic theme surface and interactive day readout", () => {
    const heatmapSrc = readSrc("src/components/profile/SessionHeatmap.tsx");
    expect(heatmapSrc).toContain("session-heatmap-readout");
    expect(heatmapSrc).toContain("color-mix(in oklab, var(--border)");
  });

  it("redesigned LiveBadge and admin-controlled HomeCompeteCard lock state", () => {
    const liveSrc = readSrc("src/components/leaderboards/LiveBadge.tsx");
    expect(liveSrc).toContain("leaderboard-live-badge");

    const competeSrc = readSrc("src/components/home/HomeCompeteCard.tsx");
    expect(competeSrc).toContain("home-compete-locked-card");
    expect(competeSrc).toContain('useFeatureFlag("tournaments")');
    expect(competeSrc).toContain("competeFlag.enabled");
  });

  it("wires 12h prayer times, daily Salah quote, Qibla spacing & 5-pillar streak on /deen", () => {
    const deenSrc = readSrc("src/routes/_tabs.deen.tsx");
    expect(deenSrc).toContain("formatPrayerTime12h");
    expect(deenSrc).toContain("deen-daily-salah-quote");
    expect(deenSrc).toContain("deen-spiritual-streak-card");
  });

  it("guards R157 realtime SQL migration with lock_timeout and rowsecurity = true", () => {
    const sql = readSrc("supabase/migrations/20261130203000_r157_realtime_progression_social_v1.sql");
    expect(sql).toContain("SET lock_timeout = '3s'");
    expect(sql).toContain("rowsecurity = true");
    expect(sql).toContain("supabase_realtime");
    expect(sql).toContain("prayer_logs");
    expect(sql).toContain("user_streaks");
    expect(sql).toContain("feature_flags");
  });
});
