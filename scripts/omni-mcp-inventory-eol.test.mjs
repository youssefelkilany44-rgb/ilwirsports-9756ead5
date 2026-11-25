import assert from "node:assert/strict";
import test from "node:test";
import { collectInventory } from "./omni-mcp-inventory.mjs";

const tool = [
  "export default defineTool({",
  '  name: "echo",',
  '  description: "Read an echo.",',
  '  handler: async (_, ctx) => { await ctx.getUserId(); return { message: "allowed" }; },',
  "});",
].join("\n");

function inventory(source) {
  const result = collectInventory({
    indexSource: 'import echo from "./tools/echo"; wrapTools([echo]);',
    readTool: () => source,
    files: ["echo.ts"],
    manifest: {
      mcp: {
        tools: [
          {
            name: "echo",
            description: "Read an echo.",
            inputSchema: { type: "object" },
          },
        ],
      },
    },
    policySource:
      'const CUSTOMER = ["customer"] as const; add(["echo"], { domain: "customer", access: "customer", authority: "ctx", resource_scope: "own", audience: CUSTOMER });',
  });
  assert.deepEqual(result.problems, []);
  return result;
}

test("LF and CRLF checkouts produce identical source evidence and guard locations", () => {
  assert.deepEqual(inventory(tool), inventory(tool.replace(/\n/g, "\r\n")));
});

test("a real handler mutation still changes source evidence", () => {
  const before = inventory(tool).tools[0];
  const after = inventory(tool.replace('"allowed"', '"denied"')).tools[0];
  assert.notEqual(before.source_sha256, after.source_sha256);
  assert.equal(before.input_schema_sha256, after.input_schema_sha256);
  assert.deepEqual(before.policy, after.policy);
});

test("escaped CRLF string content remains distinct from escaped LF content", () => {
  const crlfLiteral = tool.replace('"allowed"', '"line\\r\\nnext"');
  const lfLiteral = tool.replace('"allowed"', '"line\\nnext"');
  assert.notEqual(
    inventory(crlfLiteral).tools[0].source_sha256,
    inventory(lfLiteral).tools[0].source_sha256,
  );
});
