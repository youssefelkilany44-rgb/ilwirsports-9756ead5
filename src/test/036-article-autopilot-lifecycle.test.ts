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
    const dailyClaim = src.indexOf('insert({ run_day: day, kind: "product", status: "claimed" }');
    expect(empty).toBeGreaterThan(-1);
    expect(dailyClaim).toBeGreaterThan(empty);
    expect(src).toContain('.eq("run_day", day).eq("kind", "product").eq("status", "skipped")');
    expect(src).toContain('if (prior.error) throw new Error("Cannot safely reclaim unspent daily AI budget")');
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
    expect(src).toContain('status: "draft",');
    expect(src).toContain('published_at: null,');
    expect(src).toContain('indexable: false,');
    expect(src).toContain('autopilot_status: "withdrawn_source_unavailable"');
    expect(src).toContain('.eq("id", article.id).eq("status", "published").eq("product_id", article.product_id)');
  });
  it("keeps its audit reason when dry-run disables public mutations", () => {
    expect(src).toContain("if (policy.dryRun)");
    expect(src).toContain("source_product_no_longer_sellable_dry_run");
  });
});
