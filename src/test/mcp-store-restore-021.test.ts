// 021 T038 / FR-020 — G1 restore. store_set_product_active gains mode "restore": an archived
// product becomes a hidden inactive draft through the shared restorePatch(), never published.
// A non-archived product is refused with not_archived. A slug collision is resolved with a
// suffix and reported, so a restore never fails on the unique slug.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { restorePatch } from "@/lib/product-lifecycle";

const ROOT = join(__dirname, "..", "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");
const TOOL = read("src/lib/mcp/tools/store-set-product-active.ts");

describe("021 T038 G1 restore to a hidden draft", () => {
  it("restorePatch() yields an inactive, unarchived draft that is not publicly visible", () => {
    const patch = restorePatch();
    expect(patch.is_active).toBe(false);
    expect(patch.status).toBe("draft");
    expect(patch.archived_at).toBeNull();
    // Restore is not publish: catalogue visibility stays off until an explicit publish.
    expect(patch.catalog_visible).toBe(false);
  });

  it("the tool accepts mode 'restore' alongside unpublish and archive", () => {
    expect(TOOL).toMatch(/mode: z\.enum\(\["unpublish", "archive", "restore"\]\)/);
  });

  it("restore is delegated to the shared authority, not written by the tool", () => {
    // Disposition (021 converge T067): restore moved onto the preview/confirm authority. The tool asks the authority for
    // the diff and for the confirm; the authority owns restorePatch() and the single audit row the confirm RPC writes,
    // so the earlier restoreProductVisibility path and its JS audit call are gone.
    expect(TOOL).toContain("previewVisibilityChange");
    expect(TOOL).toContain("confirmVisibilityChange");
    expect(TOOL).not.toContain("restorePatch()");
    const AUTH = read("src/lib/store/product-authority.server.ts");
    expect(AUTH).toContain("export async function confirmVisibilityChange");
    expect(AUTH).toContain("restorePatch()");
    expect(AUTH).toContain("stamp: { archived_at: restore.archived_at }");
  });

  it("a product that is not archived is refused with not_archived", () => {
    expect(TOOL).toContain('"not_archived"');
    expect(TOOL).toMatch(/mode === "restore" && before\.status !== "archived"/);
  });

  it("a slug collision is resolved with a suffix and reported, never a failed restore", () => {
    // Disposition (T067): the collision is found before the write by a clash lookup, so the restore never raises a
    // unique violation. The suffix is part of the previewed diff and is returned by the confirm.
    const AUTH = read("src/lib/store/product-authority.server.ts");
    expect(AUTH).toContain("const slugSuffixed = clash ? `${before.slug}-${productId.slice(0, 6)}` : null;");
    expect(TOOL).toContain("...(confirmed.slugSuffixed ? { slug_suffixed: confirmed.slugSuffixed } : {})");
  });

  it("restore never publishes: the tool still refuses to publish", () => {
    expect(TOOL).toContain("this tool never publishes");
    expect(TOOL).not.toMatch(/status:\s*"published"/);
  });
});
