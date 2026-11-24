// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  selectUnwrittenEligibleProduct, productPriorityHasBudget,
} from "@/lib/article-product-priority-policy";
import type { AutoProduct } from "@/lib/article-autopilot-policy";

const product = (id: string, patch: Partial<AutoProduct> = {}): AutoProduct => ({
  id,
  title: "Verified Signal Jersey",
  slug: "signal-jersey-" + id,
  description: "An individually verified published catalog description, explaining its intended use, the known product components, care and washing directions, and actual material facts in cautious language. Designed for community sport sessions.",
  status: "published",
  is_active: true,
  catalog_visible: true,
  archived_at: null,
  thumb_url: "https://cdn.example.test/jersey.jpg",
  ...patch,
});
const engine = readFileSync("src/lib/article-autopilot.server.ts", "utf8");
const preflight = readFileSync("src/lib/article-product-priority.server.ts", "utf8");
const productPolicy = readFileSync("src/lib/article-autopilot-policy.ts", "utf8");

describe("Spec036 R212 product-first SEO autopilot without editor adoption", () => {
  it("selects the newest real buyable item without any previously linked article", () => {
    expect(selectUnwrittenEligibleProduct([product("fresh"), product("older")], []))
      .toBe("fresh");
    expect(selectUnwrittenEligibleProduct([product("fresh"), product("older")], ["fresh"]))
      .toBe("older");
    expect(selectUnwrittenEligibleProduct([product("fresh")], ["fresh", null, undefined]))
      .toBeNull();
  });
  it("does not schedule a private, archived, hidden or thin/no-photo product", () => {
    const invalid = [
      product("draft", { status: "draft" }),
      product("hidden", { catalog_visible: false }),
      product("disabled", { is_active: false }),
      product("archived", { archived_at: "2026-11-18T00:00:00Z" }),
      product("weak", { description: "Unsubstantiated product." }),
      product("photo", { thumb_url: null }),
    ];
    expect(selectUnwrittenEligibleProduct(invalid, [])).toBeNull();
    expect(selectUnwrittenEligibleProduct([...invalid, product("good")], []))
      .toBe("good");
  });
  it("refuses to starve guides when product provider claims are exhausted", () => {
    expect(productPriorityHasBudget(0, 10)).toBe(true);
    expect(productPriorityHasBudget(9, 10)).toBe(true);
    expect(productPriorityHasBudget(10, 10)).toBe(false);
    expect(productPriorityHasBudget(5, 5)).toBe(false);
    expect(productPriorityHasBudget(0, 0)).toBe(false);
    expect(productPriorityHasBudget(-1, 5)).toBe(false);
    expect(productPriorityHasBudget(Number.NaN, 10)).toBe(false);
    expect(productPriorityHasBudget(2, 11)).toBe(false);
  });
  it("checks the durable product budget before it skips any guide AI", () => {
    expect(preflight).toContain('.eq("kind", "product").eq("run_day", malaysiaDate())');
    expect(preflight).toContain("productPriorityHasBudget((claimed ?? []).length, limit)");
    expect(preflight).toContain('if (ledgerError || !productPriorityHasBudget');
    expect(preflight).toContain('.eq("status", "published").eq("is_active", true)');
    expect(preflight).toContain('.is("archived_at", null)');
    expect(preflight).toContain('.select("product_id").in("product_id", ids)');
    expect(preflight).toContain("selectUnwrittenEligibleProduct(eligible");
    expect(preflight).not.toContain("claimDailyArticleSlot(");
  });
  it("uses only ONE AI lane in a tick, not paid hero + guide + product concurrency", () => {
    expect(engine).toContain("eligibleUnwrittenProductId(db, policy.maxAiGenerationsPerDay, backfillIds)");
    expect(engine).toContain('state: "deferred_for_product"');
    expect(engine).toContain('out.budget = "product_generation_deferred_for_hero"');
    expect(engine).toContain('out.budget = "product_generation_deferred_for_editorial"');
    expect(engine).toContain('claimDailyArticleSlot(db, "product", malaysiaDate(), policy.maxAiGenerationsPerDay)');
  });
  it("uses eligible backfill identities outside the recent window and respects deferred candidates", () => {
    expect(engine).toContain('rpc("omni_article_backfill_candidates"');
    expect(engine).toContain('backfillIds.filter(id=>!catalog.has(id))');
    expect(engine).toContain('backfillIds && !backfillIds.includes(product.id)');
    expect(preflight).toContain('if (backfillIds?.length === 0) return null');
  });
  it("never adopts legacy human drafts merely because manual_lock was unspecified", () => {
    expect(engine).toContain('m.auto === true && m.article_agent === "product"');
    expect(engine).toContain('m.manual_lock !== true && Number(m.agent_revision_count ?? 0) < 3');
    expect(engine).toContain('m.autopilot_status === "blocked"');
    expect(engine).not.toContain('m.article_agent !== "product" ||');
    expect(engine).not.toContain("m.auto !== false && Number(m.agent_revision_count");
    expect(engine).toContain("existingDraftId = existing.data.id");
    expect(engine).toContain("repairExistingProductArticle(target.id, existingDraftId");
  });
  it("retains existing product publication ownership, source and quality gates", () => {
    expect(engine).toContain("shouldAutoPublishProduct(article, product, score)");
    expect(engine).toContain('meta.manual_lock !== true');
    expect(engine).toContain('source.status === "published"');
    // The publisher uses the policy gate; source-bound hero verification lives
    // in that shared gate rather than being duplicated in the worker.
    expect(productPolicy).toContain("verifiedProductHero(product)");
    expect(engine).toContain("refreshProductDraft(db, created, policy.dryRun,canonicalEvents,skillReviewEnabled)");
    expect(engine).toContain("await submitArticleSitemap(env)");
    expect(engine).not.toContain(".upsert(");
  });
});
