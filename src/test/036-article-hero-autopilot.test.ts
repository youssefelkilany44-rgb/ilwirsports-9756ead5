import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { heroAutoEligible, HERO_LEASE_MS, staleHeroProcessing } from "@/lib/article-hero-autopilot.server";

const base = {
  id: "d8c677d1-f938-499e-a4bc-e3aa117798d8",
  slug: "ilwir-obsidian-energy-unyielding-performance-modesty",
  title: "ILWIR Obsidian Energy apparel guide",
  status: "draft",
  body_md: ("A fact-backed article that describes the public store catalog and links its source. ").repeat(30),
  product_id: "fcab8016-5601-4470-92fe-851983087dfb",
  session_id: null,
  hero_url: null,
  hero_job_status: "failed",
  hero_job_started_at: new Date().toISOString(),
  sport_slug: "football",
  city: "Kuala Lumpur",
  metadata: {},
  updated_at: new Date().toISOString(),
};

describe("Spec036 R18 autonomous hero maintenance", () => {
  it("automatically finds a source-backed product draft with a recently failed job", () => {
    expect(heroAutoEligible(base)).toBe(true);
  });
  it("never overwrites manually locked photos or completed heroes", () => {
    expect(heroAutoEligible({ ...base, metadata: { manual_hero_lock: true } })).toBe(false);
    expect(heroAutoEligible({ ...base, hero_url: "https://ilwirsports.app/store/signal.png" })).toBe(false);
  });
  it("skips QA fixtures, event stories and empty recap shells", () => {
    expect(heroAutoEligible({ ...base, title: "QA D3 Lifecycle Probe" })).toBe(false);
    expect(heroAutoEligible({ ...base, metadata: { session_article: true } })).toBe(false);
    expect(heroAutoEligible({ ...base, body_md: "" })).toBe(false);
  });
  it("enforces bounded expensive AI retry attempts and only eligible draft statuses", () => {
    expect(heroAutoEligible({ ...base, metadata: { hero_auto_attempts: 3 } })).toBe(false);
    expect(heroAutoEligible({ ...base, status: "published" })).toBe(false);
    expect(heroAutoEligible({ ...base, hero_job_status: "processing" })).toBe(false);
  });
  it("identifies expired processing leases without touching active or completed jobs", () => {
    const now = Date.parse("2026-11-24T09:00:00Z");
    const at = (age: number) => new Date(now - age).toISOString();
    expect(staleHeroProcessing("processing", at(HERO_LEASE_MS - 1), now)).toBe(false);
    expect(staleHeroProcessing("processing", at(HERO_LEASE_MS), now)).toBe(true);
    expect(staleHeroProcessing("processing", null, now)).toBe(true);
    expect(staleHeroProcessing("processing", "invalid", now)).toBe(true);
    expect(staleHeroProcessing("completed", null, now)).toBe(false);
    expect(staleHeroProcessing("failed", at(HERO_LEASE_MS + 1), now)).toBe(false);
  });
  it("uses the authenticated publisher, daily private hero claim, CAS and original product photos", () => {
    const job = readFileSync(resolve(__dirname, "../lib/article-hero-autopilot.server.ts"), "utf8");
    const tick = readFileSync(resolve(__dirname, "../lib/article-autopilot.server.ts"), "utf8");
    const migration = readFileSync(resolve(__dirname, "../../supabase/migrations/20261110031000_article_auto_hero_budget.sql"), "utf8");
    expect(tick).toContain("await maintainArticleHeroAssets(db, env, globalThis.fetch, work)");
    expect(job).toContain('kind: "hero"');
    expect(job).toContain("verifiedProductHero(source)");
    expect(job).toContain('hero_source: "verified_product_gallery"');
    expect(job).toContain('.eq("hero_job_started_at", startedAt)');
    expect(job).toContain('.is("hero_url", null)');
    expect(job).toContain("hero_auto_attempts: attempt");
    expect(job).toContain('.eq("id", row.id).eq("updated_at", row.updated_at)');
    expect(job).toContain("expired_hero_lease");
    expect(job).toContain('.eq("updated_at", claimedRow.updated_at)');
    expect(migration).toContain("'hero'");
    expect(migration).not.toMatch(/(?:TRUNCATE|DELETE FROM)\s+public\.(?:articles|session_reviews)/i);
  });
});
