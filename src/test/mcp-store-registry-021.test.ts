// 021 T045 / FR-030 — the three store tools added by the gap closure are imported, registered in the MCP index, and guarded
// by the staff check. Source-level on the registry (the index), with the tool names read from each module's definition.
// Disposition: the registry count is pinned in mcp-registry-count (110); store_manager admission is pinned in
// mcp-store-manager-lane (12 store tools).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const INDEX = readFileSync(join(ROOT, "src/lib/mcp/index.ts"), "utf8");
const NEW_TOOLS = [
  { file: "store-delete-product", name: "store_delete_product", binding: "storeDeleteProductTool" },
  { file: "store-create-digital-upload", name: "store_create_digital_upload", binding: "storeCreateDigitalUploadTool" },
  { file: "store-manage-product-packages", name: "store_manage_product_packages", binding: "storeManageProductPackagesTool" },
];

describe("021 T045 the three gap-closure store tools are registered", () => {
  it.each(NEW_TOOLS)("$name is imported and in the registered array", ({ file, binding }) => {
    expect(INDEX).toContain(`import ${binding} from "./tools/${file}";`);
    // The index may use CRLF line endings, so the line break is matched as \r?\n.
    expect(INDEX).toMatch(new RegExp(`\\r?\\n\\s+${binding},\\r?\\n`));
  });

  it.each(NEW_TOOLS)("$name is defined under its own name and guarded by requireStaff", ({ file, name }) => {
    const src = readFileSync(join(ROOT, "src/lib/mcp/tools", `${file}.ts`), "utf8");
    expect(src).toContain(`name: "${name}"`);
    expect(src).toContain("requireStaff(ctx, STORE_ROLES)");
  });
});
