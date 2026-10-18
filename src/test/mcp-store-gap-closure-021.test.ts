// 021 T047 / FR-030 / SC-008 — the serial contract gate over G1–G10. For each gap this checks the structure that makes the
// preview/confirm contract hold: the tool is registered; it writes only through the product authority or a database-owned
// confirm; the database confirm exists in a migration; and the gap's behaviour proof file exists. The behaviour itself
// (preview writes 0 rows, a stale confirm is refused, a revoked role is denied, one audit row per confirm, a retry writes
// 0) is asserted in those proof files, which the same serial pass runs.
// Disposition: G8 (digital upload) issues a storage grant rather than a row, so it has no confirm RPC and writes its own
// audit row before the grant (fail closed). G10 (packages) is owner-decided (2026-10-19) and its proof is the PGlite suite.
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const INDEX = read("src/lib/mcp/index.ts");
const MIGRATIONS = readdirSync(join(ROOT, "supabase/migrations"))
  .map((f) => read(`supabase/migrations/${f}`))
  .join("\n");

const GAPS = [
  {
    gap: "G1 restore/archive/unpublish",
    tool: "store-set-product-active",
    writes: ["confirmVisibilityChange(", "previewVisibilityChange("],
    rpc: "confirm_store_product_mutation",
    proof: "src/test/021-t067-visibility-durable-audit.test.ts",
    directAudit: false,
  },
  {
    gap: "G2 safe delete",
    tool: "store-delete-product",
    writes: ["confirmDelete(", "previewDelete("],
    rpc: "delete_store_product_if_unordered",
    proof: "src/test/mcp-store-delete-concurrency.test.ts",
    directAudit: false,
  },
  {
    gap: "G3/G4/G5/G9 typed draft patch",
    tool: "store-update-product-draft",
    writes: ["previewMutation(", "confirmMutation("],
    rpc: "confirm_store_product_mutation",
    proof: "src/test/mcp-store-typed-patch-021.test.ts",
    directAudit: false,
  },
  {
    gap: "G6 media (video, spin, primary, photo rows)",
    tool: "store-manage-product-media",
    writes: ["previewMutation(", "previewProductImages(", "confirmProductImages("],
    rpc: "confirm_store_product_images",
    proof: "src/test/mcp-store-media-021.test.ts",
    directAudit: false,
  },
  {
    gap: "G7 typed variants",
    tool: "store-set-variants",
    writes: ["confirmVariants("],
    rpc: "confirm_store_variant_set",
    proof: "src/test/mcp-store-variants-021.test.ts",
    directAudit: false,
  },
  {
    gap: "G8 signed upload grant",
    tool: "store-create-digital-upload",
    writes: ["createSignedUploadUrl("],
    rpc: null,
    proof: "src/test/mcp-store-upload-grant-021.test.ts",
    directAudit: true,
  },
  {
    gap: "G10 packages (owner decision 2026-10-19)",
    tool: "store-manage-product-packages",
    writes: ["confirmVariantPackages(", "previewVariantPackages("],
    rpc: "confirm_store_variant_packages",
    proof: "src/test/021-t044-variant-packages-durable-audit.test.ts",
    directAudit: false,
  },
];

describe("021 T047 G1–G10 contract gate", () => {
  it.each(GAPS)("$gap: registered, writes through the protocol, has its confirm and its proof", (g) => {
    const src = read(`src/lib/mcp/tools/${g.tool}.ts`);
    expect(INDEX, `${g.tool} must be imported by the registry`).toContain(`./tools/${g.tool}"`);
    expect(
      g.writes.some((m) => src.includes(m)),
      `${g.tool} must write through one of: ${g.writes.join(", ")}`,
    ).toBe(true);
    if (g.rpc) {
      expect(MIGRATIONS, `${g.rpc} must exist in a migration`).toMatch(new RegExp(`function public\\.${g.rpc}\\(`));
    }
    expect(existsSync(join(ROOT, g.proof)), `${g.proof} must exist`).toBe(true);
  });

  it.each(GAPS.filter((g) => !g.directAudit))("$gap: the tool writes no audit row of its own", (g) => {
    const src = read(`src/lib/mcp/tools/${g.tool}.ts`);
    expect(src).not.toMatch(/from\("store_audit_log"\)\s*\.insert\(/);
    expect(src).not.toMatch(/store_audit_log"\)\.insert\(/);
  });

  it("G8 writes its audit row before the grant and refuses to grant when the audit fails", () => {
    const src = read("src/lib/mcp/tools/store-create-digital-upload.ts");
    const auditAt = src.indexOf("logAdminMutation(");
    const grantAt = src.indexOf("createSignedUploadUrl(");
    expect(auditAt).toBeGreaterThan(-1);
    expect(grantAt).toBeGreaterThan(auditAt);
    expect(src).toContain('"audit_failed"');
  });

  it("the gate covers all ten gaps: G1, G2, G3/G4/G5/G9, G6, G7, G8, G10 map to seven tool groups", () => {
    // G3/G4/G5/G9 share one tool, so seven groups cover the ten gap IDs.
    expect(GAPS).toHaveLength(7);
    expect(GAPS.map((g) => g.gap).join(" | ")).toMatch(/G1.*G2.*G3\/G4\/G5\/G9.*G6.*G7.*G8.*G10/);
  });
});
