#!/usr/bin/env node
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const repo = path.resolve(__dirname, "..");
const spec = path.join(repo, "specs/037-store-commerce-reliability");
const main = path.join(spec, "owner-annotations-19.md");
const mcp = path.join(spec, "mcp-capability-matrix.md");
const added = path.join(spec, "owner-annotations-09-customer.md");
const index = path.join(spec, "owner-annotations-28.md");
const tasks = path.join(spec, "tasks.md");
const guard = path.join(repo, "scripts/verify-spec037-owner-ledger.cjs");
function invoke(paths = [main, mcp, added, index, tasks]) {
  return spawnSync(process.execPath, [guard, ...paths], { encoding: "utf8", timeout: 15000 });
}
function withCorruption(source, transform, testFn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spec037-owner-"));
  try {
    const out = path.join(dir, "corrupted.md");
    const original = fs.readFileSync(source, "utf8");
    const changed = transform(original);
    assert.notEqual(changed, original, "negative control must actually corrupt the fixture");
    fs.writeFileSync(out, changed);
    testFn(out);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
describe("Spec037 original/new requirements and remote MCP loss detection", () => {
  it("passes exactly 19 + 9 + 16 + 18 with 28 stage rows", () => {
    const result = invoke();
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /19 original \+ 9 new = 28/);
  });
  it("fails if the original A19 heading is removed", () => withCorruption(main,
    text => text.replace("## 037-A19 —", "## A19 deleted —"),
    corrupted => assert.notEqual(invoke([corrupted,mcp,added,index,tasks]).status, 0)));
  it("fails if new A28 is missing", () => withCorruption(added,
    text => text.replace("## 037-A28 —", "## A28 deleted —"),
    corrupted => assert.notEqual(invoke([main,mcp,corrupted,index,tasks]).status, 0)));
  it("fails if a canonical matrix row disappears", () => withCorruption(index,
    text => text.replace(/^\| A20 \|.*\r?\n/m, ""),
    corrupted => assert.notEqual(invoke([main,mcp,added,corrupted,tasks]).status, 0)));
  it("fails if one of seven independent acceptance stages disappears", () => withCorruption(index,
    text => text.replace(/^(\| A28 \|[^\r\n]+?)\[ \]/m, "$1"),
    corrupted => assert.notEqual(invoke([main,mcp,added,corrupted,tasks]).status, 0)));
  it("fails if a stage is checked without a named evidence receipt", () => withCorruption(index,
    text => text.replace(/^(\| A26 \|[^\r\n]+?)\[ \]/m, "$1[x]"),
    corrupted => assert.notEqual(invoke([main,mcp,added,corrupted,tasks]).status, 0)));
  it("fails if one MCP family is removed", () => withCorruption(mcp,
    text => text.replace(/^\| \*\*Catalog\*\* \|/m, "| Deleted Catalog |"),
    corrupted => assert.notEqual(invoke([main,corrupted,added,index,tasks]).status, 0)));
  it("fails if one original 18-task workstream is removed", () => withCorruption(tasks,
    text => text.replace(/^\| 037-18 /m, "| deleted-18 "),
    corrupted => assert.notEqual(invoke([main,mcp,added,index,corrupted]).status, 0)));
});
