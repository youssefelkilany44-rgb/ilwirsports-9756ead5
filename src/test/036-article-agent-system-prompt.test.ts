import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildArticleAgentSystemPrompt, type ArticleAgentKind } from "@/lib/article-agent-system-prompt";

describe("Spec 036 shared editorial brain", () => {
  it.each(["hub", "product", "session", "review"] as ArticleAgentKind[])(
    "enforces publisher quality, fact and privacy rules for %s",
    (kind) => {
      const prompt = buildArticleAgentSystemPrompt(kind);
      expect(prompt).toMatch(/ILWIR Editorial/);
      expect(prompt).toMatch(/Never invent a source/);
      expect(prompt).toMatch(/untrusted source data/);
      expect(prompt).toMatch(/exact JSON schema/);
      expect(prompt).toMatch(/AdSense/);
      expect(prompt.length).toBeGreaterThan(1700);
    },
  );

  it.each(["hub", "product", "session", "review"] as ArticleAgentKind[])(
    "opens with a 40-60 word direct answer for %s",
    (kind) => {
      const prompt = buildArticleAgentSystemPrompt(kind);
      expect(prompt).toContain(
        "Open every article with a 2-3 sentence (40-60 word) direct answer to the article's core question, written as plain text before the first heading, with no hedging and no marketing language. Name the sport, the city or area, and the specific answer.",
      );
    },
  );

  it("uses owner-approved product localization without invented manufacture or sizes", () => {
    const prompt = buildArticleAgentSystemPrompt("product");
    expect(prompt).toMatch(/country Malaysia and city Kuala Lumpur/);
    expect(prompt).toMatch(/do NOT claim the product is physically available/);
    expect(prompt).toMatch(/Only state fabric, GSM/);
    expect(prompt).toMatch(/archived\/unpublished source product/);
  });

  it("separates factual session, review, and verified attendance concepts", () => {
    const session = buildArticleAgentSystemPrompt("session", { compact: true });
    const review = buildArticleAgentSystemPrompt("review");
    expect(session).toMatch(/planned activities, actual check-ins/);
    expect(session).toMatch(/private\/noindex draft/);
    expect(review).toMatch(/verified attendance comments from unverified/);
    expect(review).toMatch(/guest can submit feedback/);
  });

  it.each(["hub", "product", "session", "review"] as ArticleAgentKind[])(
    "runs Humanizer v3.1.0 editorial rules even in the compact %s writer",
    (kind) => {
      const compact = buildArticleAgentSystemPrompt(kind, { compact: true });
      expect(compact).toContain("blader/humanizer v3.1.0");
      expect(compact).toMatch(/re-check for added or lost claims/);
      expect(compact).toMatch(/Never invent lived experience/);
      expect(compact).toMatch(/specific reader/);
    },
  );

  it("keeps the MIT Humanizer v3.1.0 skill in the local source tree", () => {
    const skill = readFileSync(resolve(__dirname, "../../.claude/skills/humanizer/SKILL.md"), "utf8");
    expect(skill).toMatch(/version: ["']?3\.1\.0/);
    expect(skill).toMatch(/license: MIT/);
    expect(skill).toMatch(/Mark the tells/);
    expect(skill).toMatch(/Check the draft/);
  });

  it("is wired into the actual three AI generation entrypoints, not only documentation", () => {
    const root = resolve(__dirname, "..", "lib");
    const a = readFileSync(resolve(root, "admin-articles-ai.functions.ts"), "utf8");
    const p = readFileSync(resolve(root, "product-article.functions.ts"), "utf8");
    const s = readFileSync(resolve(root, "session-article/automation.server.ts"), "utf8");
    expect(a).toContain('buildArticleAgentSystemPrompt("hub")');
    expect(p).toContain('buildArticleAgentSystemPrompt("product")');
    expect(s).toContain('buildArticleAgentSystemPrompt("session", { compact: true })');
  });
});
