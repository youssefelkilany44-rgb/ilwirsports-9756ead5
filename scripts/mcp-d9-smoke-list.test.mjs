import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

function generate(schema) {
  const root = mkdtempSync(join(tmpdir(), "ilwir-d9-schema-"));
  try {
    for (const dir of ["scripts", "src/lib/mcp/tools", "docs/agentic/bus"]) {
      mkdirSync(join(root, dir), { recursive: true });
    }
    copyFileSync(
      new URL("./mcp-d9-smoke-list.mjs", import.meta.url),
      join(root, "scripts/mcp-d9-smoke-list.mjs"),
    );
    writeFileSync(
      join(root, "src/lib/mcp/index.ts"),
      [
        'import exampleTool from "./tools/example";',
        "const server = { tools: wrapTools([exampleTool,]) };",
      ].join("\n"),
    );
    writeFileSync(
      join(root, "src/lib/mcp/tools/example.ts"),
      [
        "export default defineTool({",
        '  name: "example",',
        '  description: "Read an example.",',
        schema,
        "  outputSchema: { result: resultSchema },",
        "  annotations: { readOnlyHint: true },",
        "});",
      ].join("\n"),
    );
    const docPath = join(root, "docs/agentic/bus/MCP_D9_SMOKE.md");
    writeFileSync(docPath, "<!-- D9:TABLE:START -->\n\n<!-- D9:TABLE:END -->\n");
    execFileSync(process.execPath, [join(root, "scripts/mcp-d9-smoke-list.mjs")], {
      encoding: "utf8",
    });
    const doc = readFileSync(docPath, "utf8");
    execFileSync(process.execPath, [join(root, "scripts/mcp-d9-smoke-list.mjs"), "--check"], {
      encoding: "utf8",
    });
    return doc.split("\n").find((line) => line.startsWith("| 1 |"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("a referenced input schema never borrows required fields from the output schema", () => {
  const row = generate("  inputSchema: releaseStatusInputSchema.shape,");
  assert.ok(row.includes("| schema defined in code |"), row);
  assert.ok(!row.includes("`result`"), row);
});

test("a computed input schema never treats a nested object as the tool input", () => {
  const row = generate("  inputSchema: buildInputSchema({ internalOption: true }),");
  assert.ok(row.includes("| schema defined in code |"), row);
  assert.ok(!row.includes("`internalOption`"), row);
});

test("literal input schemas still report required input fields and exclude optional fields", () => {
  const row = generate(
    [
      "  inputSchema: {",
      "    payment_id: z.string().uuid(),",
      "    reason: z.string().optional(),",
      "  },",
    ].join("\n"),
  );
  assert.ok(row.includes("| `payment_id` |"), row);
  assert.ok(!row.includes("`reason`"), row);
  assert.ok(!row.includes("`result`"), row);
});

test("a tool without inputSchema does not borrow output fields", () => {
  const row = generate("");
  assert.ok(row.includes("| schema defined in code |"), row);
  assert.ok(!row.includes("`result`"), row);
});
