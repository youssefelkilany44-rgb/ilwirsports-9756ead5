import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  ADHKAR_CATALOG,
  getAdhkarForPeriod,
  resolveAdhkarAudio,
} from "@/lib/adhkar-catalog";
import { pickReferralTarget } from "@/lib/referral-link-target";
import { PRODUCT_5_PILLAR_SKILLS } from "@/lib/mcp/tools/store-get-product-skills";

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("R160b Mega-Wave — Workstream A (Safe SQL, Deen FCM, Profile Sync, Split-Halves)", () => {
  it("ships migration 20261201041500 with least-privilege split-halves grants, enum-safe status, uuid ref_id, R190 parent_session_id guard, and fail-closed cron", () => {
    const sql = read(
      "supabase/migrations/20261201041500_r160_split_halves_grants_chat_video_host_xp_and_deen_cron_v1.sql",
    );
    expect(sql).toContain("GRANT SELECT, INSERT, UPDATE, DELETE");
    expect(sql).toContain("ON TABLE public.session_split_halves");
    expect(sql).toContain("GRANT SELECT\n  ON TABLE public.session_split_halves_bookings");
    expect(sql).toContain("ADD VALUE IF NOT EXISTS 'video'");
    expect(sql).toContain("s.status IS DISTINCT FROM 'cancelled'::public.session_status");
    expect(sql).not.toContain("COALESCE(s.status, 'open')");
    expect(sql).toContain("AND s.parent_session_id IS NULL");
    expect(sql).toContain("AND ref_type = 'session'");
    expect(sql).toContain("PERFORM public.award_xp(v_host_id, 80, 'session_hosted', 'session', NEW.session_id);");
    expect(sql).not.toContain("NEW.session_id::text");
    expect(sql).toContain("RAISE EXCEPTION 'ilwir_deen_push_dispatch requires cron_secret");
  });

  it("uses canonical session_mvp_awards (user_id) and session_attendance_claims in reputation-compute.server.ts", () => {
    const src = read("src/lib/reputation-compute.server.ts");
    expect(src).toContain("session_mvp_awards");
    expect(src).toContain('.eq("user_id", userId)');
    expect(src).not.toContain("winner_user_id");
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

describe("R160b Mega-Wave — Workstream B (Profile, Chats, Video, PremiumSheet)", () => {
  it("keeps XpGuidanceCard permanent with updated Attend/Host copy and 5 award explanations", () => {
    const src = read("src/components/common/XpGuidanceCard.tsx");
    expect(src).not.toContain("STORAGE_PREFIX");
    expect(src).toContain("host & at least 1 player joins");
    expect(src).toContain("Brotherhood");
  });

  it("removes 76px mobile cutout on /chats and uses .no-scrollbar on horizontal chat-row-chips", () => {
    const src = read("src/routes/_tabs.chats.tsx");
    expect(src).not.toContain("max-w-[calc(100%-4.75rem)]");
    expect(src).toContain("overflow-x-auto");
    expect(src).toContain("no-scrollbar");
    expect(src).not.toContain("scrollbar-hide");
  });

  it("wires video upload in sessions chat, AttachmentMenu, and inline playback in ChatBubble", () => {
    const menu = read("src/components/chat/AttachmentMenu.tsx");
    expect(menu).toContain("onPickVideo");
    const chat = read("src/routes/sessions_.$sessionId.chat.tsx");
    expect(chat).toContain("onPickVideo={sendVideo}");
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

describe("R160b Mega-Wave — Workstream C (Auth Sheet, Ask ILWIR Light Mode, Adhkar & Green Crystal Diamond)", () => {
  it("adds Apple OAuth, WebView banner, and safe semantic hover to SessionExpiredSheet", () => {
    const src = read("src/components/auth/SessionExpiredSheet.tsx");
    expect(src).toContain("Continue with Apple");
    expect(src).toContain("isInAppWebView");
    expect(src).toContain("hover:bg-secondary");
    expect(src).not.toContain("hover:bg-accent");
  });

  it("replaces hardcoded dark hex backgrounds in FloatingAskPill/AskMessageList and detects Radix dialogs for FAB auto-hide", () => {
    const pill = read("src/components/ask-ilwir/FloatingAskPill.tsx");
    expect(pill).not.toContain("bg-[#070d0c]");
    expect(pill).not.toContain("bg-[#08110f]");
    expect(pill).toContain("--ask-sheet");
    expect(pill).toContain("modalActive");
    expect(pill).toContain('[role="dialog"][data-state="open"]');
    const list = read("src/components/ask-ilwir/AskMessageList.tsx");
    expect(list).toContain("--ask-well");
    expect(list).not.toContain("bg-neutral-900/60");
  });

  it("maps exact verified Hisn al-Muslim IDs (79/84/86/87/88/91/92/97), gates evening wording truthfully, and completes full texts", () => {
    expect(resolveAdhkarAudio("sayyid-al-istighfar").urls[0]).toContain("/79.mp3");
    expect(resolveAdhkarAudio("allahumma-innee-asaluka-al-afiyah").urls[0]).toContain("/84.mp3");
    expect(resolveAdhkarAudio("bismillah-protection").urls[0]).toContain("/86.mp3");
    expect(resolveAdhkarAudio("radiytu-billahi-rabban").urls[0]).toContain("/87.mp3");
    expect(resolveAdhkarAudio("ya-hayyu-ya-qayyum").urls[0]).toContain("/88.mp3");
    expect(resolveAdhkarAudio("subhanallah-wa-bihamdihi").urls[0]).toContain("/91.mp3");
    expect(resolveAdhkarAudio("la-ilaha-illallahu-wahdahu").urls[0]).toContain("/92.mp3");
    expect(resolveAdhkarAudio("audhu-bikalimatillah").urls[0]).toContain("/97.mp3");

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

describe("R161 — 24/7 MCP Auth Resilience, 5-Pillar Product Skills, Closed-App FCM Push & Shopify-Parity Customers", () => {
  it("registers store_get_product_skills, store_list_customers, admin_send_fcm_push, and clockToleranceSeconds in src/lib/mcp/index.ts", () => {
    expect(PRODUCT_5_PILLAR_SKILLS).toHaveLength(5);
    const mcpIdx = read("src/lib/mcp/index.ts");
    expect(mcpIdx).toContain("clockToleranceSeconds: 60");
    expect(mcpIdx).toContain("storeGetProductSkillsTool");
    expect(mcpIdx).toContain("storeListCustomersTool");
    expect(mcpIdx).toContain("adminSendFcmPushTool");

    const fcmTool = read("src/lib/mcp/tools/admin-send-fcm-push.ts");
    expect(fcmTool).toContain("fcmStatus.serviceAccount");
    expect(fcmTool).toContain("profiles_private");
    expect(fcmTool).toContain("isSafeIlwirDeepLink");
    expect(fcmTool).toContain("tokenIds");
    expect(fcmTool).not.toContain("fcmStatus.configured");
  });
});
