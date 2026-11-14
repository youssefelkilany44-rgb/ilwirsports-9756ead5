// @vitest-environment node
import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

describe("Split-Halves QR server boundary", () => {
  const source = ts.createSourceFile(
    "split-halves-edit.functions.ts",
    readFileSync("src/lib/sessions/split-halves-edit.functions.ts", "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );

  it("imports actor helpers exclusively inside stripped server handlers", () => {
    const imports: ts.CallExpression[] = [];
    function visit(node: ts.Node) {
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword)
        imports.push(node);
      ts.forEachChild(node, visit);
    }
    visit(source);
    expect(imports).toHaveLength(2);
    for (const node of imports) {
      expect(node.arguments[0]?.getText(source)).toBe('"@/lib/sessions/split-halves-edit.server"');
      let ancestor: ts.Node | undefined = node.parent;
      let insideHandler = false;
      while (ancestor) {
        if (ts.isCallExpression(ancestor) && ts.isPropertyAccessExpression(ancestor.expression) &&
            ancestor.expression.name.text === "handler") insideHandler = true;
        ancestor = ancestor.parent;
      }
      expect(insideHandler).toBe(true);
    }
    const declarations = source.statements.filter(ts.isFunctionDeclaration);
    expect(declarations).toHaveLength(0);
  });

  it("keeps the server-side MCP caller on the same authoritative helper", () => {
    const mcp = readFileSync("src/lib/mcp/tools/host-set-split-halves.ts", "utf8");
    expect(mcp).toContain('from "@/lib/sessions/split-halves-edit.server"');
    expect(mcp).not.toContain("split-halves-edit.functions");
  });
});