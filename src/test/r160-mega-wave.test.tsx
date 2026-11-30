import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  ADHKAR_CATALOG,
  getAdhkarForPeriod,
  resolveAdhkarAudio,
} from "@/lib/adhkar-catalog";
import { pickReferralTarget } from "@/lib/referral-link-target";

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("R160 Mega-Wave — Workstream A (SQL, Deen FCM, Profile Sync, Split-Halves)", () => {
  it("ships migration 20261201041500 with service_role split-halves grants, chat_kind video, host XP join gate, and deen cron", () => {
    const sql = read(
      "supabase/migrations/20261201041500_r160_split_halves_grants_chat_video_host_xp_and_deen_cron_v1.sql",
    );
    expect(sql).toContain("session_split_halves");
    expect(sql).toContain("session_split_halves_bookings");
    expect(sql).toContain("TO service_role");
    expect(sql).toContain("ADD VALUE IF NOT EXISTS 'video'");
    expect(sql).toContain("xp_on_session_hosted_first_join");
    expect(sql).toContain("ilwir_deen_push_dispatch");
  });

  it("uses canonical session_mvp_awards and session_attendance_claims in reputation-compute.server.ts", () => {
    const src = read("src/lib/reputation-compute.server.ts");
    expect(src).toContain("session_mvp_awards");
    expect(src).toContain("session_attendance_claims");
  });

  it("does not fall back to stale past_share in pickReferralTarget", () => {
    const target = pickReferralTarget({
      hostedUpcoming: [],
      joinedUpcoming: [],
      latestShare: {
        token: "tok_old",
        sessionId: "old-session",
        slug: "old-match",
        title: "Old Match",
        mood: null,
      },
    } as any);
    expect(target.source).toBe("none");
    expect(target.sessionId).toBeNull();
  });

  it("unlocks recurring sessions in split-halves-edit.server.ts and sets throwOnError: false in SplitHalvesEditView", () => {
    const srv = read("src/lib/sessions/split-halves-edit.server.ts");
    expect(srv).not.toContain("!session.recurrence_rule");
    const view = read("src/components/sessions/SplitHalvesEditView.tsx");
    expect(view).toContain("throwOnError: false");
  });

  it("hardens deen-push-dispatch with closing-soon alerts, category deen, wrap-safe window, limit(400), 503, and sanitized errorCount", () => {
    const src = read("src/routes/api.public.hooks.deen-push-dispatch.ts");
    expect(src).toContain("prayer_closing_alert_minutes");
    expect(src).toContain('category: "deen"');
    expect(src).toContain("isWithinFiveMinWindow");
    expect(src).toContain(".limit(400)");
    expect(src).toContain("status: 503");
    expect(src).toContain("errorCount");
  });
});

describe("R160 Mega-Wave — Workstream B (Profile, Chats, Video, PremiumSheet)", () => {
  it("keeps XpGuidanceCard permanent with updated Attend/Host copy and 5 award explanations", () => {
    const src = read("src/components/common/XpGuidanceCard.tsx");
    expect(src).not.toContain("dismissed");
    expect(src).toContain("host & at least 1 player joins");
    expect(src).toContain("Brotherhood");
  });

  it("removes 76px mobile cutout on /chats and enables horizontal scroll on chat-row-chips", () => {
    const src = read("src/routes/_tabs.chats.tsx");
    expect(src).not.toContain("max-w-[calc(100%-4.75rem)]");
    expect(src).toContain("overflow-x-auto");
  });

  it("supports video attachment in AttachmentMenu and inline video playback in ChatBubble", () => {
    const menu = read("src/components/chat/AttachmentMenu.tsx");
    expect(menu).toContain("onPickVideo");
    const bubble = read("src/components/chat/ChatBubble.tsx");
    expect(bubble).toContain('"video"');
    expect(bubble).toContain('data-testid="chat-video-bubble"');
    expect(bubble).toContain("playsInline");
  });

  it("portals PremiumSheet to document.body with Escape key support", () => {
    const src = read("src/components/ui/ilwir/PremiumSheet.tsx");
    expect(src).toContain("createPortal");
    expect(src).toContain("document.body");
    expect(src).toContain('"Escape"');
  });
});

describe("R160 Mega-Wave — Workstream C (Auth Sheet, Ask ILWIR Light Mode, Adhkar & Green Crystal Diamond)", () => {
  it("adds Apple OAuth, WebView banner, and safe semantic hover to SessionExpiredSheet", () => {
    const src = read("src/components/auth/SessionExpiredSheet.tsx");
    expect(src).toContain("Continue with Apple");
    expect(src).toContain("isInAppWebView");
    expect(src).toContain("hover:bg-secondary");
    expect(src).not.toContain("hover:bg-accent");
  });

  it("replaces hardcoded dark hex backgrounds in FloatingAskPill/AskMessageList with --ask-* tokens and adds modalActive auto-hide", () => {
    const pill = read("src/components/ask-ilwir/FloatingAskPill.tsx");
    expect(pill).not.toContain("bg-[#070d0c]");
    expect(pill).not.toContain("bg-[#08110f]");
    expect(pill).toContain("--ask-sheet");
    expect(pill).toContain("modalActive");
    expect(pill).toContain("MutationObserver");
    const list = read("src/components/ask-ilwir/AskMessageList.tsx");
    expect(list).toContain("--ask-well");
    expect(list).not.toContain("bg-neutral-900/60");
  });

  it("maps exact verified Hisn al-Muslim IDs (79/86/91 + new Sunnah entries), gates evening wording truthfully, and completes full texts", () => {
    expect(resolveAdhkarAudio("sayyid-al-istighfar").urls[0]).toContain("/79.mp3");
    expect(resolveAdhkarAudio("bismillah-protection").urls[0]).toContain("/86.mp3");
    expect(resolveAdhkarAudio("subhanallah-wa-bihamdihi").urls[0]).toContain("/91.mp3");
    expect(resolveAdhkarAudio("radiytu-billahi-rabban").urls[0]).toContain("/82.mp3");
    expect(resolveAdhkarAudio("ya-hayyu-ya-qayyum").urls[0]).toContain("/87.mp3");
    expect(resolveAdhkarAudio("allahumma-innee-asaluka-al-afiyah").urls[0]).toContain("/88.mp3");
    expect(resolveAdhkarAudio("la-ilaha-illallahu-wahdahu").urls[0]).toContain("/92.mp3");
    expect(resolveAdhkarAudio("audhu-bikalimatillah").urls[0]).toContain("/98.mp3");

    const eveningAmsayna = resolveAdhkarAudio("evening-amsayna");
    expect(eveningAmsayna.audioMode).toBe("evening-text-only");
    expect(eveningAmsayna.urls).toEqual([]);

    const eveningBika = resolveAdhkarAudio("evening-bika-amsayna");
    expect(eveningBika.audioMode).toBe("evening-text-only");
    expect(eveningBika.urls).toEqual([]);

    const amanar = resolveAdhkarAudio("evening-amanar-rasulu", "husary");
    expect(amanar.audioMode).toBe("sheikh");
    expect(amanar.urls).toEqual([
      "https://everyayah.com/data/Husary_128kbps/002285.mp3",
      "https://everyayah.com/data/Husary_128kbps/002286.mp3",
    ]);

    const kursi = ADHKAR_CATALOG.find((x) => x.id === "ayat-al-kursi")!;
    expect(kursi.transliteration).not.toContain("...");
    expect(kursi.translation).toContain("Most High, the Most Great");

    const quls = ADHKAR_CATALOG.find((x) => x.id === "three-quls")!;
    expect(quls.arabic).toContain("بِرَبِّ الْفَلَقِ");
    expect(quls.arabic).toContain("بِرَبِّ النَّاسِ");

    expect(getAdhkarForPeriod("evening").some((x) => x.id === "evening-amanar-rasulu")).toBe(true);
    expect(getAdhkarForPeriod("evening").some((x) => x.id === "audhu-bikalimatillah")).toBe(true);
  });

  it("applies Barakah-immune Green Crystal Diamond surfaces and font-arabic on Deen Adhkar & Quran Reflection", () => {
    const css = read("src/styles.css");
    expect(css).toContain("--color-gold-ink");
    expect(css).toContain("--color-emerald-ink");
    expect(css).toContain(".ilwir-emerald-crystal");
    expect(css).toContain(".ilwir-crystal-subcard");

    const adhkar = read("src/components/deen/AdhkarSection.tsx");
    expect(adhkar).toContain("ilwir-emerald-crystal");
    expect(adhkar).toContain("font-arabic");
    expect(adhkar).toContain("adhkar-evening-text-only-");

    const deen = read("src/routes/_tabs.deen.tsx");
    expect(deen).toContain('data-testid="deen-quran-reflection-card"');
    expect(deen).toContain("ilwir-emerald-crystal");
  });
});
