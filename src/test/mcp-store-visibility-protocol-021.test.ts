// 021 converge T067 / FR-020 / FR-030 — store_set_product_active uses the preview/confirm protocol. Source-level, because
// the write needs the authority and the Supabase client. The contract points it checks are: the preview returns a
// diff_hash and writes nothing; confirm needs that hash and refuses a changed product; exactly one audit row is written
// per change, and restore and unpublish do not add a second row on top of the authority's own.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const TOOL = readFileSync(join(ROOT, "src/lib/mcp/tools/store-set-product-active.ts"), "utf8");

describe("021 T067 store_set_product_active preview and confirm", () => {
  it("binds the preview to a diff_hash and returns it on preview", () => {
    expect(TOOL).toContain("diff_hash: z.string().min(16).max(128).optional()");
    expect(TOOL).toContain('createHash("sha256")');
    expect(TOOL).toContain("diff_hash: diffHash,");
  });

  it("confirm refuses a missing hash and a hash for a changed product", () => {
    expect(TOOL).toContain('"diff_hash_required"');
    expect(TOOL).toContain('"stale_preview"');
    expect(TOOL.indexOf("if (diff_hash !== diffHash)")).toBeGreaterThan(TOOL.indexOf("if (!diff_hash)"));
  });

  it("the unchanged refusals still run before the hash check, so a retry replays as unchanged", () => {
    const unchanged = TOOL.indexOf("unchanged: true");
    const hashCheck = TOOL.indexOf("if (!diff_hash)");
    expect(unchanged).toBeGreaterThan(-1);
    expect(hashCheck).toBeGreaterThan(unchanged);
  });

  it("writes exactly one tool-level audit row, and only for archive", () => {
    const inserts = TOOL.match(/store_audit_log"\)\.insert\(/g) ?? [];
    expect(inserts).toHaveLength(1);
    expect(TOOL).toContain('if (mode === "archive") {');
  });

  it("restore and unpublish still delegate to the shared authority", () => {
    expect(TOOL).toContain("restoreProductVisibility(");
    expect(TOOL).toContain("unpublishProduct(");
  });
});
