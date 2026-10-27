/**
 * Spec 026 T063 — product photos through MCP.
 *
 * The path already exists: `store-manage-product-media` previews the diff, and
 * only at confirm does it fetch the public image URL and re-host it as WebP in
 * ILWIR storage. This pins that shape so a future edit cannot move the fetch into
 * the preview (which would hit the owner's URL on every read) or drop the
 * confirm token.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const TOOL = readFileSync(
  resolve(process.cwd(), "src/lib/mcp/tools/store-manage-product-media.ts"),
  "utf8",
);
const PIPELINE = readFileSync(resolve(process.cwd(), "src/lib/brand-image.server.ts"), "utf8");

describe("026 T063 product photos through MCP", () => {
  it("fetches and re-hosts the URL only inside rehostImage", () => {
    const rehost = TOOL.slice(TOOL.indexOf("async function rehostImage"), TOOL.indexOf("async function photoProtocol"));
    expect(rehost).toContain("brandImageAssetForStore");
    // The dynamic import lives inside the function, so the tool stays client-safe.
    expect(rehost).toContain('await import("@/lib/brand-image-asset.server")');
  });

  it("materialises the image only on the confirm path, never in the preview", () => {
    const previewAt = TOOL.indexOf("if (!input.confirm)");
    const confirmAt = TOOL.indexOf("if (!input.diff_hash)");
    const materialiseAt = TOOL.indexOf("materialize: () => rehostImage(");
    expect(previewAt).toBeGreaterThan(-1);
    expect(confirmAt).toBeGreaterThan(previewAt);
    expect(materialiseAt).toBeGreaterThan(confirmAt);
  });

  it("refuses confirm without the preview's diff_hash", () => {
    expect(TOOL).toContain("diff_hash_required");
    expect(TOOL).toContain("confirmation_required: true");
  });

  it("stores the photo as WebP under products/", () => {
    expect(PIPELINE).toContain('"image/webp"');
    expect(PIPELINE).toContain(".webp");
    expect(PIPELINE).toMatch(/products\/\$\{suffix\}/);
  });
});
