// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  isHostSessionFeatured,
  computeSpotlightExpiresAt,
  assertHostProToolsAccess,
  getMemberBonusMissions,
  resolveAllowedCoachVoices,
} from "@/lib/membership-perks-runtime.server";
import {
  buildCanonicalArticleUrl,
  notifySearchEnginesOnArticlePublish,
} from "@/lib/article-indexing-ping.server";

const ROOT = resolve(process.cwd());

describe("R149 Built ILWIR+ Perks Server Gates & Article Brain Instant Indexing", () => {
  it("enforces server-side gates for host.featured, host.spotlight7d, host.proTools, missions.membersOnly & voices.all", () => {
    expect(isHostSessionFeatured("free")).toBe(false);
    expect(isHostSessionFeatured("plus")).toBe(true);

    const now = new Date("2026-11-30T00:00:00.000Z");
    expect(computeSpotlightExpiresAt("free", now)).toBeNull();
    expect(computeSpotlightExpiresAt("plus", now)).toBe("2026-12-07T00:00:00.000Z");

    expect(() => assertHostProToolsAccess("free")).toThrow("membership_perk_required:host.proTools");
    expect(() => assertHostProToolsAccess("pro")).not.toThrow();

    expect(getMemberBonusMissions("free")).toHaveLength(0);
    expect(getMemberBonusMissions("plus").length).toBeGreaterThanOrEqual(2);

    const voices = ["v1", "v2", "v3", "v4"];
    expect(resolveAllowedCoachVoices("free", voices)).toEqual(["v1", "v2"]);
    expect(resolveAllowedCoachVoices("plus", voices)).toEqual(voices);
  });

  it("pings Google Indexing API & IndexNow for allowlisted ilwirsports.app blog URLs and skips cleanly when unconfigured", async () => {
    expect(buildCanonicalArticleUrl("futsal-shoes-malaysia")).toBe(
      "https://ilwirsports.app/blog/futsal-shoes-malaysia",
    );
    expect(() => buildCanonicalArticleUrl("https://evil.example/x")).toThrow("invalid_article_slug");

    const mockFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const sent = await notifySearchEnginesOnArticlePublish({
      slug: "futsal-shoes-malaysia",
      indexNowKey: "test-key",
      googleAccessToken: "test-token",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(sent.canonicalUrl).toBe("https://ilwirsports.app/blog/futsal-shoes-malaysia");
    expect(sent.results.every((r) => r.status === "sent")).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    const skipped = await notifySearchEnginesOnArticlePublish({
      slug: "futsal-shoes-malaysia",
      indexNowKey: "",
      googleAccessToken: "",
    });
    expect(skipped.results.every((r) => r.status === "skipped_unconfigured")).toBe(true);
  });

  it("includes owner-scoped RLS for host_session_templates in R149 SQL migration", () => {
    const sql = readFileSync(
      resolve(ROOT, "supabase/migrations/20261130054500_r149_membership_perks_v1.sql"),
      "utf8",
    );
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS spotlight_expires_at timestamptz");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.host_session_templates");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS coach_voice_uri text");
  });
});
