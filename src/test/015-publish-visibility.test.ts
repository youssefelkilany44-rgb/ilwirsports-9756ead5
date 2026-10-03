/**
 * Spec 015 T013 — FR-A04 publish visibility.
 *
 * Source-level assertions (no live DB): the only way a product reaches
 * `status='published'` is through the atomic `publish_product_atomic` RPC, and
 * no file in the publish/draft path can set `status='published'` without also
 * setting `catalog_visible` in the same statement.
 *
 * The SQL behaviour itself is proven by scripts/verify-publish-visibility-migration.cjs.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const AUTHORITY = "src/lib/store/product-authority.server.ts";
const LIFECYCLE = "src/lib/product-lifecycle.ts";
const IMPORT_DRAFT = "src/lib/import-draft.server.ts";
const ADMIN = "src/lib/admin.functions.ts";

const read = (file: string) => readFileSync(file, "utf8");

describe("T013 — publish visibility is atomic (FR-A04)", () => {
  it("publishProduct / unpublishProduct call the atomic RPCs", () => {
    const src = read(AUTHORITY);
    expect(src).toContain('"publish_product_atomic"');
    expect(src).toContain('"unpublish_product_atomic"');
    expect(src).toMatch(/\.rpc\(\s*"publish_product_atomic"/);
    expect(src).toMatch(/\.rpc\(\s*"unpublish_product_atomic"/);
    // The readiness gate still runs before the round trip, so reasons are local.
    const readinessIdx = src.indexOf("evaluatePublishReadiness(product)");
    const rpcIdx = src.indexOf('"publish_product_atomic"');
    expect(readinessIdx).toBeGreaterThan(-1);
    expect(rpcIdx).toBeGreaterThan(readinessIdx);
  });

  it("no owned publish/draft path sets status='published' without catalog_visible", () => {
    for (const file of [AUTHORITY, LIFECYCLE, IMPORT_DRAFT, ADMIN]) {
      const offenders = read(file)
        .split("\n")
        .filter(
          (line) => /status:\s*["']published["']/.test(line) && !line.includes("catalog_visible"),
        );
      expect(offenders, `${file} sets published without catalog_visible: ${offenders.join(" | ")}`)
        .toEqual([]);
    }
  });

  it("draft paths keep catalog_visible=false (never published)", () => {
    const lifecycle = read(LIFECYCLE);
    // archivePatch and restorePatch both keep the row out of the catalogue.
    expect(lifecycle).toMatch(/status:\s*"archived"[\s\S]*?catalog_visible:\s*false/);
    expect(lifecycle).toMatch(/status:\s*"draft"[\s\S]*?catalog_visible:\s*false/);

    const importDraft = read(IMPORT_DRAFT);
    expect(importDraft).toMatch(/is_active:\s*false[\s\S]*?status:\s*"draft"[\s\S]*?catalog_visible:\s*false/);

    // The admin duplicate path delegates to createProductDraft, which forces all
    // three flags off, and never inserts a live row itself.
    const admin = read(ADMIN);
    const dupStart = admin.indexOf("export const duplicateProduct");
    const dup = admin.slice(dupStart, admin.indexOf("const variantSchema", dupStart));
    expect(dup).toContain("createProductDraft");
    expect(dup).not.toMatch(/is_active:\s*true/);
  });

  it("migration defines both RPCs with a pinned search_path and service_role-only grants", () => {
    const sql = read("supabase/migrations/20261003103000_publish_visibility.sql");
    expect(sql).toContain("FUNCTION public.publish_product_atomic(_product_id uuid, _actor uuid)");
    expect(sql).toContain("FUNCTION public.unpublish_product_atomic(_product_id uuid, _actor uuid)");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("SET search_path = public, pg_temp");
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.publish_product_atomic\(uuid, uuid\) FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.unpublish_product_atomic\(uuid, uuid\) FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.publish_product_atomic\(uuid, uuid\) TO service_role/);
    expect(sql).toMatch(/RAISE NOTICE 'publish_visibility repair: % invisible published row\(s\)'/);
  });
});
