import { describe, expect, it } from "vitest";
import { buildHeroMcpPrompt, heroMcpConfirmState, heroMcpEligibility } from "@/lib/article-hero-mcp-plan";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ARTICLE = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "ilwir-community-football",
  title: "ILWIR Community Football in Ampang",
  status: "draft",
  updated_at: "2026-11-11T10:00:00.000Z",
  hero_url: null,
  sport_slug: "football",
  city: "Ampang",
  country_code: "MY",
};

describe("Spec036 A64 admin article hero MCP", () => {
  it("allows only saved editable article drafts and scheduled content", () => {
    expect(heroMcpEligibility(ARTICLE).allowed).toBe(true);
    expect(heroMcpEligibility({ ...ARTICLE, status: "scheduled" }).allowed).toBe(true);
    expect(heroMcpEligibility({ ...ARTICLE, status: "published" }).allowed).toBe(false);
    expect(heroMcpEligibility({ ...ARTICLE, status: "archived" }).allowed).toBe(false);
    expect(heroMcpEligibility({ ...ARTICLE, slug: "unsafe/path" }).allowed).toBe(false);
  });
  it("refuses a current job but allows a stale five-minute lease to be recovered", () => {
    const now = Date.parse("2026-11-11T10:10:00Z");
    expect(heroMcpEligibility({ ...ARTICLE, hero_job_status: "processing", hero_job_started_at: "2026-11-11T10:09:00Z" }, now).allowed).toBe(false);
    expect(heroMcpEligibility({ ...ARTICLE, hero_job_status: "processing", hero_job_started_at: "2026-11-11T10:04:00Z" }, now).allowed).toBe(true);
  });
  it("uses the saved article context, respectful kit and explicit not-a-photo disclaimer", () => {
    const prompt = buildHeroMcpPrompt(ARTICLE, "Sunset football");
    expect(prompt).toContain("Ampang");
    expect(prompt).toContain("Sunset football");
    expect(prompt).toContain("covering their knees");
    expect(prompt).toContain("Do not include text, words, logos");
    expect(prompt).toContain("never imply this is a real photograph");
  });
  it("binds confirmation to article version, replaced image, quality and direction", () => {
    const state = heroMcpConfirmState(ARTICLE, { quality: "low", angle: "Sunset", reason: "Complete article hero" });
    expect(state.id).toBe(ARTICLE.id);
    expect(heroMcpConfirmState({ ...ARTICLE, updated_at: "2026-11-11T11:00:00Z" }, { quality: "low", angle: "Sunset", reason: "Complete article hero" }))
      .not.toEqual(state);
    expect(heroMcpConfirmState(ARTICLE, { quality: "medium", angle: "Sunset", reason: "Complete article hero" })).not.toEqual(state);
  });
  it("is registered for all MCP clients, with admin authority, a single-use token and no auto publish", () => {
    const root = join(__dirname, "..", "..");
    const index = readFileSync(join(root, "src/lib/mcp/index.ts"), "utf8");
    const tool = readFileSync(join(root, "src/lib/mcp/tools/admin-article-generate-hero.ts"), "utf8");
    expect(index).toContain("adminArticleGenerateHeroTool,");
    expect(tool).toContain("requireAdmin(ctx)");
    expect(tool).toContain("redeemConfirmTokens");
    expect(tool).toContain("runArticleHeroJob");
    expect(tool).toContain("published: false");
    expect(tool).not.toContain('status: "published"');
  });
});
