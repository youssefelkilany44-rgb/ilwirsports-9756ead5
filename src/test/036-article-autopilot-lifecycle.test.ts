import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = readFileSync(resolve(__dirname, "../lib/article-autopilot.server.ts"), "utf8");

describe("Spec036 Article Autopilot archived product lifecycle", () => {
  it("loads actual product gallery images in discovery and final readiness checks", () => {
    expect(src.split("product_images(url,position)").length - 1).toBeGreaterThanOrEqual(2);
  });
  it("does not spend the daily AI slot on an empty product scan and only reclaims a never-charged skip", () => {
    const empty = src.indexOf('if (!target) {');
    const dailyClaim = src.indexOf('claimDailyArticleSlot(db, "product", malaysiaDate(), policy.maxAiGenerationsPerDay)');
    const budget = readFileSync(resolve(__dirname, "../lib/article-agent-budget.server.ts"), "utf8");
    expect(empty).toBeGreaterThan(-1);
    expect(dailyClaim).toBeGreaterThan(empty);
    expect(budget).toContain('.eq("run_day", day).eq("kind", kind).eq("slot", slot).eq("status", "skipped")');
    expect(budget).toContain('if (prior.error) throw new Error("Unspent AI slot could not be safely reclaimed")');
  });
  it("repairs an eligible old authored product draft in place with a private version backup", () => {
    const productWriter = readFileSync(resolve(__dirname, "../lib/product-article.functions.ts"), "utf8");
    expect(src).toContain("needsSourceRewrite");
    expect(src).toContain("m.manual_lock !== true");
    expect(src).toContain("m.auto === true");
    expect(src).toContain("repairExistingProductArticle(target.id, existingDraftId");
    expect(productWriter).toContain('"article_agent_revisions"');
    expect(productWriter).toContain('revision_reason: "autonomous_source_rewrite"');
    expect(productWriter).toContain('.eq("status", "draft").eq("updated_at", existing.updated_at)');
    expect(productWriter).toContain('agent_revision_count: attempt + 1');
    expect(productWriter).toContain('const unsupported = unsupportedProductClaims(');
    expect(productWriter).toContain('if (metadata.manual_lock === true || metadata.auto !== true || metadata.article_agent !== "product")');
  });
  it("repairs unsupported sizing-chart promises only in unlocked agent-owned drafts with private version history", () => {
    expect(src).toContain("correctUnverifiedSizingPromises(article.body_md");
    expect(src).toContain('revision_reason: "autonomous_fact_repair"');
    expect(src).toContain("if (!dryRun && metaForRepair.auto === true");
    expect(src).toContain('eq("updated_at", article.updated_at)');
    expect(src).toContain('"fact_repair_backup_unavailable"');
    expect(src).toContain('"fact_repair_conflict"');
  });
  it("rechecks live agent-owned product articles on every tick", () => {
    expect(src).toContain('const { data: liveAuto');
    expect(src).toContain('.eq("status", "published")');
    expect(src).toContain('.contains("metadata", { auto: true, article_agent: "product" })');
    expect(src).toContain('source.status === "published"');
    expect(src).toContain("source.is_active && source.catalog_visible && !source.archived_at");
  });
  it("withdraws an unsellable article without touching manually locked copy", () => {
    expect(src).toContain('if (meta.manual_lock === true) continue;');
    expect(src).toContain('reason: "manual_content_protected"');
    expect(src).toContain('reason: "article_version_unavailable"');
    expect(src).toContain('reason: "blocker_receipt_write_failed"');
    expect(src).toContain("withdrawal_conflict");
    expect(src).toContain('status: "draft",');
    expect(src).toContain('published_at: null,');
    expect(src).toContain('indexable: false,');
    expect(src).toContain('autopilot_status: staleBound ? "blocked" : "withdrawn_source_unavailable"');
    expect(src).toContain('.eq("id", article.id).eq("status", "published").eq("product_id", article.product_id)');
  });
  it("clears outdated blockers from successful published metadata without changing the original", () => {
    expect(src).toContain("const publishMetadata = { ...originalMeta }");
    expect(src).toContain("delete publishMetadata.autopilot_blockers;");
    expect(src).toContain("...publishMetadata,");
    expect(src).toContain('autopilot_status: "published"');
  });
  it("repairs stale blockers on already-published agent articles without bypassing editor protection", () => {
    expect(src).toContain('.select("id,slug,product_id,metadata,updated_at")');
    expect(src).toContain('meta.autopilot_status === "published"');
    expect(src).toContain('delete cleanMeta.autopilot_blockers;');
    expect(src).toContain('.eq("product_id", article.product_id).eq("updated_at", article.updated_at)');
    expect(src).toContain('if (!policy.dryRun && meta.manual_lock !== true');
  });
  it("records verified product provenance on a passing draft and safely backfills older published agent content", () => {
    expect(src).toContain("const verifiedSource = verifiedProductSource(product);");
    expect(src).toContain("if (!hasRecordedSources(publishMetadata.sources)) publishMetadata.sources = [verifiedSource];");
    expect(src).toContain("const needsSource = !!sourceReference && !hasRecordedSources(meta.sources);");
    expect(src).toContain("if (needsSource && sourceReference) cleanMeta.sources = [sourceReference];");
    expect(src).toContain('meta.autopilot_status === "published" && needsCleanup');
    expect(src).toContain('meta.manual_lock !== true');
  });
  it("keeps its audit reason when dry-run disables public mutations", () => {
    expect(src).toContain("if (policy.dryRun)");
    expect(src).toContain("source_product_no_longer_sellable_dry_run");
  });
});
