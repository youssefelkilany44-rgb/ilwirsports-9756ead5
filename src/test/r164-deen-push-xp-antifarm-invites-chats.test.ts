import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  computeSolarClosingWindows,
  isWithinFiveMinWindow,
  shiftDateKey,
} from "@/routes/api.public.hooks.deen-push-dispatch";
import { buildInviteUrl, buildShortInviteUrl } from "@/lib/routes";
import { buildGoogleCalendarUrl } from "@/lib/ics";

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("R164 — P0 R163b Hotfixes + Prayer Push Overhaul + XP Anti-Farm + Invites + Chats", () => {
  it("P0 hotfixes: /deen passes Promise to withDeadline, PublicDeenView uses targetCount, /membership guards ended.tier", () => {
    const deen = read("src/routes/_tabs.deen.tsx");
    expect(deen).toContain("withDeadline(\n      getPublicDeenContent(),");
    expect(deen).not.toContain("() => getPublicDeenContent()");

    const pubDeen = read("src/components/deen/PublicDeenView.tsx");
    expect(pubDeen).toContain("{item.targetCount}×");

    const membership = read("src/routes/membership.tsx");
    expect(membership).toContain('ended && typeof ended.tier === "string"');
  });

  it("Prayer Closing Push: computes true Islamic Midnight (~00:21 AM KL) instead of hardcoded 23:55 and drops expired SW pushes", () => {
    const klTimings = {
      Fajr: "05:41",
      Syuruk: "07:02",
      Dhuhr: "13:05",
      Asr: "16:28",
      Maghrib: "19:01",
      Isha: "20:15",
    };
    const windows = computeSolarClosingWindows(klTimings, "islamic_midnight");
    const isha = windows.find((w) => w.key === "isha")!;
    // Midpoint of 19:01 (1141) and next Fajr 05:41 (+1440 = 1781) => 1461 => 00:21 AM (21 min past midnight)
    expect(isha.closesAtMin).toBe(21);
    expect(isha.closesAtDisplay).toBe("12:21 AM");
    expect(isha.rollsPastMidnight).toBe(true);
    expect(isWithinFiveMinWindow(6, 6)).toBe(true);
    expect(shiftDateKey("2026-12-02", -1)).toBe("2026-12-01");

    const fajrRule = computeSolarClosingWindows(klTimings, "fajr").find((w) => w.key === "isha")!;
    expect(fajrRule.closesAtDisplay).toBe("5:41 AM");

    const sw = read("public/firebase-messaging-sw.js");
    expect(sw).toContain("expiresAtMs");
    expect(sw).toContain("Date.now() > expiresAtMs");
  });

  it("Deen catalog & Qibla audio: official ayah numbers, 100x dhikr targets, human MP3 audio instead of speechSynthesis", () => {
    const catalog = read("src/lib/adhkar-catalog.ts");
    expect(catalog).toContain("﴿١﴾");
    expect(catalog).toContain("﴿٢٨٥﴾");
    expect(catalog).toContain("﴿٥﴾");
    expect(catalog).toContain("targetCount: 100");

    const qibla = read("src/components/deen/QiblaCompass.tsx");
    expect(qibla).not.toContain("SpeechSynthesisUtterance");
    expect(qibla).toContain("hisnmuslim.com/audio/ar/29.mp3");
    expect(qibla).toContain("everyayah.com/data/Alafasy_128kbps/002127.mp3");
  });

  it("SQL migrations 20261202015000 + 20261202020000 + 20261202021000 + 3D map pins fix", () => {
    const enumSql = read("supabase/migrations/20261202015000_r164b_add_prayer_unlog_enum_v1.sql");
    expect(enumSql).toContain("ALTER TYPE public.xp_reason ADD VALUE IF NOT EXISTS 'prayer_unlog'");
    expect(enumSql).not.toContain("BEGIN;");

    const sql = read("supabase/migrations/20261202020000_r164_xp_antifarm_prayer_push_short_invites_and_dm_v1.sql");
    expect(sql).toContain("isha_closing_rule");
    expect(sql).toContain("PRAYER_DATE_OUT_OF_WINDOW");
    expect(sql).toContain("trg_xp_prayer_delete");
    expect(sql).toContain("v_non_host_count >= 3");
    expect(sql).toContain("idx_session_invites_token_lower");

    const patchSql = read("supabase/migrations/20261202021000_r164b_prayer_xp_category_and_antifarm_patch_v1.sql");
    expect(patchSql).toContain("WHEN 'prayer_unlog' THEN 'barakah'::xp_category");
    expect(patchSql).toContain("COALESCE(metadata->>'prayer_date', metadata->>'date')");

    const map3d = read("src/components/map/MapLibreDiscoveryMap.tsx");
    expect(map3d).toContain("setMapReady(true)");
    expect(map3d).toContain("mapReady,");

    const xpGuide = read("src/components/common/XpGuidanceCard.tsx");
    expect(xpGuide).toContain("host & at least 3 players join");
  });

  it("Invites, Branded QR, Share Studio & Calendar: preserves token case, builds /invite/<slug>/<code>, delayed .ics revoke + Google Calendar URL", () => {
    expect(buildInviteUrl("AbCd1234")).toBe("https://ilwirsports.app/invite/AbCd1234");
    expect(buildShortInviteUrl("RSX 9PM Futsal!", "a7K9m2")).toBe(
      "https://ilwirsports.app/invite/rsx-9pm-futsal/a7K9m2",
    );

    const gcal = buildGoogleCalendarUrl({
      title: "Friday Futsal",
      location: "Kuala Lumpur",
      start: new Date("2026-12-05T13:00:00Z"),
    });
    expect(gcal).toContain("https://calendar.google.com/calendar/render?");
    expect(gcal).toContain("action=TEMPLATE");

    const qrRoute = read("src/routes/sessions_.$sessionId.qr.tsx");
    expect(qrRoute).toContain("ILWIR SPORTS");
    expect(qrRoute).toContain("IMAN · LEADERSHIP · WORKRATE · IKHLAS · RESPECT");
    expect(qrRoute).toContain("invite-qr-frame");

    const shareSheet = read("src/components/sessions/PlayerShareSheet.tsx");
    expect(shareSheet).not.toContain("Send to brotherhood");
    expect(shareSheet).toContain("Share to WhatsApp");
  });

  it("Chats & Profile Realtime: Club Chat BackButton + Realtime + Emoji Picker, /chats from state, Profile builder realtime", () => {
    const clubChat = read("src/routes/clubs_.$clubId.chat.tsx");
    expect(clubChat).toContain("<BackButton");
    expect(clubChat).toContain("club_chat_messages");
    expect(clubChat).not.toContain("refetchInterval: 10_000");

    const composer = read("src/components/clubs/chat/ChatMessageComposer.tsx");
    expect(composer).toContain("chat-emoji-picker-btn");

    const chats = read("src/routes/_tabs.chats.tsx");
    expect(chats).toContain('state={{ from: "/chats" } as never}');

    const profile = read("src/routes/_tabs.profile.tsx");
    expect(profile).toContain('table: "share_referral_joins"');
  });
});
