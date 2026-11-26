/**
 * Every MCP tool file in src/lib/mcp/tools/ (excluding internal _-prefixed helpers)
 * must be registered in src/lib/mcp/index.ts.
 *
 * Modelled on src/test/all-routes-mounted.test.ts including its controls.
 * Registering an _-prefixed helper would introduce a bug / security hole.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const TOOLS_DIR = "src/lib/mcp/tools";
const INDEX_PATH = "src/lib/mcp/index.ts";
const manifestNames: string[] = JSON.parse(readFileSync(".lovable/mcp/manifest.json","utf8")).mcp.tools.map((tool: {name:string})=>tool.name);

const allEntries = readdirSync(TOOLS_DIR);
const helperFiles = allEntries.filter((f) => f.startsWith("_") && f.endsWith(".ts"));
const toolFiles = allEntries.filter((f) => !f.startsWith("_") && f.endsWith(".ts"));

const indexSrc = readFileSync(INDEX_PATH, "utf8");

// Extract the tools: wrapTools([ ... ]) array from index.ts
const toolsArrayMatch = indexSrc.match(/tools:\s*wrapTools\(\[\s*([\s\S]*?)\s*\]\)/);
const registeredIdentifiers = toolsArrayMatch
  ? toolsArrayMatch[1]
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  : [];

describe("MCP tool registration guard (Spec 005 Reconciliation)", () => {
  it("control: index.ts reads cleanly and contains anchor tools", () => {
    // Failure to read index.ts would make vacuously passing tests; enforce anchors.
    expect(indexSrc).toContain("echoTool");
    expect(indexSrc).toContain("adminStaffRecoveryTool");
    expect(registeredIdentifiers.length).toBeGreaterThan(50);
  });

  it("control: helper modules exist and are explicitly isolated", () => {
    // Known required helpers and the exhaustive isolation check below protect the boundary.
    expect(helperFiles.length).toBeGreaterThanOrEqual(10);
    expect(helperFiles).toContain("_admin.ts");
    expect(helperFiles).toContain("_admin-pulse.ts");
    expect(helperFiles).toContain("_confirm-token.ts");
    expect(helperFiles).toContain("_safe-store-error.ts");
    expect(helperFiles).toContain("_staff.ts");
  });

  // 021 T039/G2: store_delete_product is a tool file and is now registered, then T043/T044 add store_create_digital_upload + store_manage_product_packages: 110. Spec 022 T051-T066 adds 22 admin/staff/store/SEO tools and T147/T183 adds 6 review/article tools: 138.
  it("all tool files, registry identifiers and manifest entries agree without duplicates", () => {
    const netToolCount = allEntries.length - helperFiles.length;
    expect(toolFiles.length).toBeGreaterThanOrEqual(150);
    expect(netToolCount).toBe(toolFiles.length);
    expect(registeredIdentifiers.length).toBe(toolFiles.length);
    expect(new Set(registeredIdentifiers).size).toBe(toolFiles.length);
    expect(manifestNames.length).toBe(toolFiles.length);
    expect(new Set(manifestNames).size).toBe(toolFiles.length);
  });

  it("every non-helper tool file is imported and registered in src/lib/mcp/index.ts", () => {
    // Extract imported paths: import xyz from "./tools/abc"
    const importRegex = /import\s+(\w+)\s+from\s+["']\.\/tools\/([^"']+)["']/g;
    const importedTools = new Map<string, string>(); // filename -> identifier
    let m;
    while ((m = importRegex.exec(indexSrc)) !== null) {
      const identifier = m[1];
      const filename = m[2].endsWith(".ts") ? m[2] : `${m[2]}.ts`;
      importedTools.set(filename, identifier);
    }

    const unimported: string[] = [];
    const unregistered: string[] = [];

    for (const f of toolFiles) {
      if (!importedTools.has(f)) {
        unimported.push(f);
      } else {
        const identifier = importedTools.get(f)!;
        if (!registeredIdentifiers.includes(identifier)) {
          unregistered.push(`${f} (imported as ${identifier} but omitted from tools array)`);
        }
      }
    }

    expect(unimported, "Orphaned tool files found with no import in index.ts").toEqual([]);
    expect(unregistered, "Tool files imported but omitted from wrapTools array").toEqual([]);
  });

  it("none of the _-prefixed helper modules are registered as public tools", () => {
    for (const h of helperFiles) {
      const stem = h.replace(/\.ts$/, "");
      expect(indexSrc).not.toContain(`./tools/${stem}`);
    }
  });
});
