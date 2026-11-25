// @vitest-environment node
import { describe, expect, it } from "vitest";
import { inspectMcpSourceManifestParity, readMcpSourceManifestParity, type McpParityInput } from "./support/mcp-source-manifest-parity";

function fixture(): McpParityInput {
  return {
    indexSource: 'import echo from "./tools/echo"; import health from "./tools/health"; export default defineMcpServer({tools:wrapTools([echo,health,])});',
    modules: new Map([
      ["echo.ts", 'export default defineTool({name:"echo",inputSchema:{},handler:async()=>({})});'],
      ["health.ts", 'const TOOL = "store_health" as const; export default defineTool({name:TOOL,inputSchema:{},handler:async()=>({})});'],
    ]),
    manifestNames: ["echo", "store_health"],
  };
}

describe("MCP source and committed manifest identity parity", () => {
  it("matches every authored module, explicit registration, and committed tool name", () => {
    const result = readMcpSourceManifestParity();
    expect(result.errors, result.errors.join("\n")).toEqual([]);
    expect(result.authoredNames).toEqual(result.registeredNames);
    expect(result.registeredNames).toEqual(result.manifestNames);
    expect(result.registeredNames).toContain("echo");
  });

  it("control: resolves literals and constants with no hardcoded catalog count", () => {
    const result = inspectMcpSourceManifestParity(fixture());
    expect(result.errors).toEqual([]);
    expect(result.authoredNames).toEqual(["echo", "store_health"]);
  });

  it("negative control: detects equal-count manifest name drift", () => {
    const input = fixture();
    input.manifestNames = ["echo", "wrong_health"];
    expect(inspectMcpSourceManifestParity(input).errors).toEqual(expect.arrayContaining([
      "missing_manifest_tool:store_health", "unexpected_manifest_tool:wrong_health",
    ]));
  });

  it("negative control: detects duplicate manifest and authored names", () => {
    const input = fixture();
    input.modules = new Map(input.modules).set("health.ts", 'export default defineTool({name:"echo"});');
    input.manifestNames = ["echo", "echo"];
    expect(inspectMcpSourceManifestParity(input).errors).toEqual(expect.arrayContaining([
      "duplicate_authored_name:echo", "duplicate_registered_name:echo", "duplicate_manifest_name:echo",
    ]));
  });

  it("negative control: detects a duplicate array registration", () => {
    const input = fixture();
    input.indexSource = input.indexSource.replace("[echo,health,]", "[echo,health,echo,]");
    expect(inspectMcpSourceManifestParity(input).errors).toContain("duplicate_registration:echo");
  });

  it("negative control: detects an orphan file without treating disk presence as exposure", () => {
    const input = fixture();
    input.modules = new Map(input.modules).set("unwired.ts", 'export default defineTool({name:"unwired"});');
    expect(inspectMcpSourceManifestParity(input).errors).toContain("orphan_file:unwired.ts");
  });

  it("negative control: detects an imported tool omitted from the registration array", () => {
    const input = fixture();
    input.indexSource = input.indexSource.replace("[echo,health,]", "[echo,]");
    expect(inspectMcpSourceManifestParity(input).errors).toContain("unregistered_file:health.ts");
  });

  it("negative control: rejects helper registration and unsupported registry shapes", () => {
    const input = fixture();
    input.indexSource = 'import admin from "./tools/_admin"; export default defineMcpServer({tools:wrapTools([admin])});';
    expect(inspectMcpSourceManifestParity(input).errors).toContain("helper_import:_admin.ts");
    expect(inspectMcpSourceManifestParity({ ...fixture(), indexSource: "" }).errors)
      .toContain("registry_shape:expected_one_wrapTools_array");
  });
});
