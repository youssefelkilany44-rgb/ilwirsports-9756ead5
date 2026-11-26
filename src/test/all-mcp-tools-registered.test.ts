/**
 * Every exported defineTool in a public tool module must be imported and registered
 * exactly once, including modules exporting several distinct tools.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { inspectMcpRegistry, readMcpRegistryEvidence } from "./support/mcp-registry-boundary";

describe("MCP tool registration guard (Spec 005 Reconciliation)", () => {
  const evidence = readMcpRegistryEvidence();
  const indexSrc = readFileSync("src/lib/mcp/index.ts", "utf8");
  it("control: index.ts reads cleanly and contains anchor tools", () => {
    expect(indexSrc).toContain("echoTool");
    expect(indexSrc).toContain("adminStaffRecoveryTool");
    expect(evidence.moduleCount).toBeGreaterThanOrEqual(150);
  });
  it("control: required helper modules exist", () => {
    expect(evidence.helperFiles.length).toBeGreaterThanOrEqual(10);
    expect(evidence.helperFiles).toEqual(
      expect.arrayContaining([
        "_admin.ts",
        "_admin-pulse.ts",
        "_confirm-token.ts",
        "_safe-store-error.ts",
        "_staff.ts",
      ]),
    );
  });
  it("every exported tool is imported and registered exactly once; helpers stay isolated", () => {
    expect(evidence.issues).toEqual([]);
    expect(evidence.names.length).toBeGreaterThanOrEqual(evidence.moduleCount);
    expect([...evidence.registryNames].sort()).toEqual([...evidence.names].sort());
  });
  it("the actual SDK manifest lists exactly the registered names without duplicates", () => {
    expect(new Set(evidence.manifestNames).size).toBe(evidence.manifestNames.length);
    expect([...evidence.manifestNames].sort()).toEqual([...evidence.registryNames].sort());
  });
  it("negative controls: omitted, duplicate, unknown and helper registrations fail", () => {
    const modules = [
      {
        file: "one.ts",
        source: 'const NAME = "one" as const; export default defineTool({ name: NAME });',
      },
      {
        file: "multi.ts",
        source:
          'export const two = defineTool({ name: "two" }); export const three = defineTool({ name: "three" });',
      },
      { file: "_helper.ts", source: 'export default defineTool({ name: "private" });' },
    ];
    const imports =
      'import one from "./tools/one"; import { two, three as third } from "./tools/multi";';
    const registry = (ids: string) => imports + " defineMcp({ tools: wrapTools([" + ids + "]) });";
    expect(inspectMcpRegistry(registry("one, two, third"), modules).issues).toEqual([]);
    expect(inspectMcpRegistry(registry("one, two"), modules).issues).toContain(
      "Tool registration count must be one: multi:three",
    );
    expect(inspectMcpRegistry(registry("one, two, third, two"), modules).issues).toContain(
      "Duplicate registered MCP tool name",
    );
    expect(inspectMcpRegistry(registry("one, two, missing"), modules).issues).toContain(
      "Unknown or nonliteral registry entry: missing",
    );
    expect(
      inspectMcpRegistry(
        'import privateTool from "./tools/_helper";' + registry("one, two, third, privateTool"),
        modules,
      ).issues,
    ).toContain("Helper imported into registry: _helper");
  });
});
