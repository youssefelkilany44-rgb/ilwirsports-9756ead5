// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  buildArticleReflections,
  parseGoogleTrendsRss,
} from "@/lib/article-trends-and-reflection.server";
import {
  evaluateFreeReward14dLoop,
  FREE_REWARD_DEFAULT_PERCENT,
  FREE_REWARD_MARKETING_CYCLE_DAYS,
} from "@/lib/store/free-reward-reminder-loop";

const ROOT = resolve(process.cwd());

describe("R154 — Article Brain Google Trends + GSC/GA4 Reflection & 14-Day Same-Code 10% Reward Loop", () => {
  it("parses Google Trends Malaysia RSS and filters strictly to ILWIR sports/community keywords", () => {
    const sampleXml = `
      <rss><channel>
        <item>
          <title><![CDATA[Harimau Malaya Futsal Cup]]></title>
          <ht:approx_traffic>20,000+</ht:approx_traffic>
          <ht:news_item_title>Malaysia futsal squad advances</ht:news_item_title>
        </item>
        <item>
          <title>Random Stock Ticker XYZ</title>
          <ht:approx_traffic>5,000+</ht:approx_traffic>
        </item>
        <item>
          <title>KL Pickleball Open 2026</title>
          <ht:approx_traffic>10,000+</ht:approx_traffic>
        </item>
      </channel></rss>
    `;
    const topics = parseGoogleTrendsRss(sampleXml);
    expect(topics).toHaveLength(2);
    expect(topics[0].keyword).toBe("Harimau Malaya Futsal Cup");
    expect(topics[0].matchedSport).toBe("futsal");
    expect(topics[1].matchedSport).toBe("pickleball");
  });

  it("reflects across GSC CTR, GA4 views, GEO/AEO readiness, and trending keyword gaps", () => {
    const recs = buildArticleReflections({
      articles: [
        {
          slug: "old-thin-post",
          title: "Thin Post",
          body_md: "Short draft without tables.",
          faq: [],
        },
      ],
      gscBySlug: new Map([["old-thin-post", { impressions: 120, clicks: 1 }]]),
      ga4BySlug: new Map([["old-thin-post", 18]]),
      trends: [
        {
          keyword: "KL Pickleball Open 2026",
          traffic: "10,000+",
          matchedSport: "pickleball",
          headline: null,
        },
      ],
    });
    expect(recs.some((r) => r.reason === "low_ctr_high_impressions" && r.ga4Views === 18)).toBe(true);
    expect(recs.some((r) => r.reason === "geo_aeo_below_80")).toBe(true);
    expect(recs.some((r) => r.reason === "trending_gap" && r.suggestedAction.includes("KL Pickleball Open 2026"))).toBe(true);
  });

  it("loops 10% free-product reward reminders every 14 days keeping the exact same code per user", () => {
    expect(FREE_REWARD_DEFAULT_PERCENT).toBe(10);
    expect(FREE_REWARD_MARKETING_CYCLE_DAYS).toBe(14);

    const baseGrant = {
      grantId: "g-1",
      userId: "u-1",
      code: "IFR-KL10-ALPHA",
      discountPercent: 10,
      status: "available" as const,
      issuedAt: "2026-11-01T00:00:00.000Z",
      reminderCycleCount: 0,
    };

    // Day 10: still inside 14-day window
    const day10 = evaluateFreeReward14dLoop(baseGrant, new Date("2026-11-11T00:00:00.000Z"));
    expect(day10.shouldSend).toBe(false);
    expect(day10.skipReason).toBe("within_14d_cycle");

    // Day 15: cycle 1 fires with SAME code
    const day15 = evaluateFreeReward14dLoop(baseGrant, new Date("2026-11-16T00:00:00.000Z"));
    expect(day15.shouldSend).toBe(true);
    expect(day15.sameCodePreserved).toBe(true);
    expect(day15.code).toBe("IFR-KL10-ALPHA");
    expect(day15.nextCycleNumber).toBe(1);
    expect(day15.subject).toContain("You still have a chance");

    // Day 30 (after cycle 1 sent on Nov 16): cycle 2 loops with SAME code
    const day30 = evaluateFreeReward14dLoop(
      { ...baseGrant, lastReminderSentAt: "2026-11-16T00:00:00.000Z", reminderCycleCount: 1 },
      new Date("2026-11-30T01:00:00.000Z"),
    );
    expect(day30.shouldSend).toBe(true);
    expect(day30.code).toBe("IFR-KL10-ALPHA");
    expect(day30.nextCycleNumber).toBe(2);

    // Redeemed: stops immediately
    const redeemed = evaluateFreeReward14dLoop(
      { ...baseGrant, status: "redeemed" },
      new Date("2026-12-15T00:00:00.000Z"),
    );
    expect(redeemed.shouldSend).toBe(false);
    expect(redeemed.skipReason).toBe("already_redeemed");
  });

  it("wires Trends/Reflection + Search Engine Indexing ping into article-autopilot and secures SQL RPC", () => {
    const autopilotSrc = readFileSync(
      resolve(ROOT, "src/lib/article-autopilot.server.ts"),
      "utf8",
    );
    const sql = readFileSync(
      resolve(ROOT, "supabase/migrations/20261130073000_r154_free_reward_14d_loop_v1.sql"),
      "utf8",
    );
    expect(autopilotSrc).toContain("notifySearchEnginesOnArticlePublish");
    expect(autopilotSrc).toContain("runTrendsAndReflectionPulse");
    expect(sql).toContain("send_free_reward_14d_loop_reminders");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.send_free_reward_14d_loop_reminders() TO service_role");
  });
});
