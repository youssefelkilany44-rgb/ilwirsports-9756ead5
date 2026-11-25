/**
 * Every MCP tool file in src/lib/mcp/tools/ (excluding internal _-prefixed helpers)
 * must be registered in src/lib/mcp/index.ts.
 *
 * Modelled on src/test/all-routes-mounted.test.ts including its controls.
 * Registering an _-prefixed helper would introduce a bug / security hole.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {readMcpSourceManifestParity} from "./support/mcp-source-manifest-parity";

const TOOLS_DIR = "src/lib/mcp/tools";
const INDEX_PATH = "src/lib/mcp/index.ts";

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
    expect(registeredIdentifiers).toContain("echoTool");
    expect(registeredIdentifiers).toContain("adminStaffRecoveryTool");
  });

  it("control: helper modules exist and are explicitly isolated", () => {
    // Anchor real internal helpers without freezing the number of helper modules.
    expect(helperFiles).toContain("_admin.ts");
    expect(helperFiles).toContain("_admin-pulse.ts");
    expect(helperFiles).toContain("_confirm-token.ts");
    expect(helperFiles).toContain("_safe-store-error.ts");
    expect(helperFiles).toContain("_staff.ts");
  });

  it("authored modules, registered names and manifest names are the exact same set", () => {
    const parity = readMcpSourceManifestParity();
    // Orphans, duplicate names and equal-count substitutions are real failures.
    expect(parity.errors, parity.errors.join("\n")).toEqual([]);
    expect(parity.authoredNames).toEqual(parity.registeredNames);
    expect(parity.registeredNames).toEqual(parity.manifestNames);
    expect(toolFiles).toHaveLength(parity.registeredNames.length);
    expect(registeredIdentifiers).toHaveLength(toolFiles.length);
    expect(new Set(registeredIdentifiers).size).toBe(toolFiles.length);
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
