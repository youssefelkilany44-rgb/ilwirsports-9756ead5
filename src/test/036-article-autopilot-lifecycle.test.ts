const compactSource = (text: string) =>
  text.replace(/\s+/g, "").replaceAll(",)", ")").replaceAll(",]", "]").replaceAll(",}", "}");
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = readFileSync(resolve(__dirname, "../lib/article-autopilot.server.ts"), "utf8");

describe("Spec036 Article Autopilot archived product lifecycle", () => {
  it("loads actual product gallery images in discovery and final readiness checks", () => {
    expect(src.split("product_images(url,position)").length - 1).toBeGreaterThanOrEqual(2);
  });
  it("does not spend the daily AI slot on an empty product scan and only reclaims a never-charged skip", () => {
    const empty = src.indexOf("if (!target) {");
    const dailyClaim = src.indexOf(
      'claimDailyArticleSlot(db, "product", malaysiaDate(), policy.maxAiGenerationsPerDay)',
    );
    const budget = readFileSync(
      resolve(__dirname, "../lib/article-agent-budget.server.ts"),
      "utf8",
    );
    expect(empty).toBeGreaterThan(-1);
    expect(dailyClaim).toBeGreaterThan(empty);
    expect(compactSource(budget)).toContain(
      compactSource(
        '.eq("run_day", day).eq("kind", kind).eq("slot", slot).eq("status", "skipped")',
      ),
    );
    expect(compactSource(budget)).toContain(
      compactSource(
        'if (prior.error) throw new Error("Unspent AI slot could not be safely reclaimed")',
      ),
    );
  });
  it("repairs an eligible old authored product draft in place with a private version backup", () => {
    const productWriter = readFileSync(
      resolve(__dirname, "../lib/product-article.functions.ts"),
      "utf8",
    );
    expect(compactSource(src)).toContain(compactSource("needsSourceRewrite"));
    expect(compactSource(src)).toContain(compactSource("m.manual_lock !== true"));
    expect(compactSource(src)).toContain(compactSource("m.auto === true"));
    expect(compactSource(src)).toContain(
      compactSource("repairExistingProductArticle(target.id, existingDraftId"),
    );
    expect(compactSource(productWriter)).toContain(compactSource('"article_agent_revisions"'));
    expect(compactSource(productWriter)).toContain(
      compactSource('revision_reason: "autonomous_source_rewrite"'),
    );
    expect(compactSource(productWriter)).toContain(
      compactSource('.eq("status", "draft").eq("updated_at", existing.updated_at)'),
    );
    expect(compactSource(productWriter)).toContain(
      compactSource("agent_revision_count: attempt + 1"),
    );
    expect(compactSource(productWriter)).toContain(
      compactSource("const unsupported = unsupportedProductClaims("),
    );
    expect(compactSource(productWriter)).toContain(
      compactSource(
        'if (metadata.manual_lock === true || metadata.auto !== true || metadata.article_agent !== "product")',
      ),
    );
  });
  it("repairs unsupported sizing-chart promises only in unlocked agent-owned drafts with private version history", () => {
    expect(compactSource(src)).toContain(
      compactSource("correctUnverifiedSizingPromises(article.body_md"),
    );
    expect(compactSource(src)).toContain(
      compactSource('revision_reason: "autonomous_fact_repair"'),
    );
    expect(compactSource(src)).toContain(
      compactSource("if (!dryRun && metaForRepair.auto === true"),
    );
    expect(compactSource(src)).toContain(compactSource('eq("updated_at", article.updated_at)'));
    expect(compactSource(src)).toContain(compactSource('"fact_repair_backup_unavailable"'));
    expect(compactSource(src)).toContain(compactSource('"fact_repair_conflict"'));
  });
  it("rechecks live agent-owned product articles on every tick", () => {
    expect(compactSource(src)).toContain(compactSource("const { data: liveAuto"));
    expect(compactSource(src)).toContain(compactSource('.eq("status", "published")'));
    expect(compactSource(src)).toContain(
      compactSource('.contains("metadata", { auto: true, article_agent: "product" })'),
    );
    expect(compactSource(src)).toContain(compactSource('source.status === "published"'));
    expect(compactSource(src)).toContain(
      compactSource("source.is_active && source.catalog_visible && !source.archived_at"),
    );
  });
  it("withdraws an unsellable article without touching manually locked copy", () => {
    expect(compactSource(src)).toContain(compactSource("if (meta.manual_lock === true) continue;"));
    expect(compactSource(src)).toContain(compactSource('reason: "manual_content_protected"'));
    expect(compactSource(src)).toContain(compactSource('reason: "article_version_unavailable"'));
    expect(compactSource(src)).toContain(compactSource('reason: "blocker_receipt_write_failed"'));
    expect(compactSource(src)).toContain(compactSource("withdrawal_conflict"));
    expect(compactSource(src)).toContain(compactSource('status: "draft",'));
    expect(compactSource(src)).toContain(compactSource("published_at: null,"));
    expect(compactSource(src)).toContain(compactSource("indexable: false,"));
    expect(compactSource(src)).toContain(
      compactSource('autopilot_status: staleBound ? "blocked" : "withdrawn_source_unavailable"'),
    );
    expect(compactSource(src)).toContain(
      compactSource(
        '.eq("id", article.id).eq("status", "published").eq("product_id", article.product_id)',
      ),
    );
  });
  it("clears outdated blockers from successful published metadata without changing the original", () => {
    expect(compactSource(src)).toContain(
      compactSource("const publishMetadata = { ...originalMeta }"),
    );
    expect(compactSource(src)).toContain(
      compactSource("delete publishMetadata.autopilot_blockers;"),
    );
    expect(compactSource(src)).toContain(compactSource("...publishMetadata,"));
    expect(compactSource(src)).toContain(compactSource('autopilot_status: "published"'));
  });
  it("repairs stale blockers on already-published agent articles without bypassing editor protection", () => {
    expect(compactSource(src)).toContain(
      compactSource('.select("id,slug,product_id,metadata,updated_at")'),
    );
    expect(compactSource(src)).toContain(compactSource('meta.autopilot_status === "published"'));
    expect(compactSource(src)).toContain(compactSource("delete cleanMeta.autopilot_blockers;"));
    expect(compactSource(src)).toContain(
      compactSource('.eq("product_id", article.product_id).eq("updated_at", article.updated_at)'),
    );
    expect(compactSource(src)).toContain(
      compactSource("if (!policy.dryRun && meta.manual_lock !== true"),
    );
  });
  it("records verified product provenance on a passing draft and safely backfills older published agent content", () => {
    expect(compactSource(src)).toContain(
      compactSource("const verifiedSource = verifiedProductSource(product);"),
    );
    expect(compactSource(src)).toContain(
      compactSource(
        "if (!hasRecordedSources(publishMetadata.sources)) publishMetadata.sources = [verifiedSource];",
      ),
    );
    expect(compactSource(src)).toContain(
      compactSource("const needsSource = !!sourceReference && !hasRecordedSources(meta.sources);"),
    );
    expect(compactSource(src)).toContain(
      compactSource("if (needsSource && sourceReference) cleanMeta.sources = [sourceReference];"),
    );
    expect(compactSource(src)).toContain(
      compactSource('meta.autopilot_status === "published" && needsCleanup'),
    );
    expect(compactSource(src)).toContain(compactSource("meta.manual_lock !== true"));
  });
  it("keeps its audit reason when dry-run disables public mutations", () => {
    expect(compactSource(src)).toContain(compactSource("if (policy.dryRun)"));
    expect(compactSource(src)).toContain(
      compactSource("source_product_no_longer_sellable_dry_run"),
    );
  });
});
