// @vitest-environment node
import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

describe("store QR server import boundary", () => {
  const source = ts.createSourceFile(
    "hitpay-settings.functions.ts",
    readFileSync("src/lib/hitpay-settings.functions.ts", "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );

  for (const action of ["uploadStoreDuitNowQr", "confirmStoreDuitNowQr", "restoreStoreDuitNowQr"]) {
    it(`${action} imports decoding inside its server handler, not a shared helper`, () => {
      const imports: ts.CallExpression[] = [];
      function visit(node: ts.Node) {
        if (
          ts.isCallExpression(node) &&
          node.expression.kind === ts.SyntaxKind.ImportKeyword &&
          node.arguments.some(
            (arg) => ts.isStringLiteral(arg) && arg.text === "@/lib/store-duitnow-qr.server",
          )
        )
          imports.push(node);
        ts.forEachChild(node, visit);
      }
      visit(source);
      const matching = imports.filter((node) => {
        let ancestor: ts.Node | undefined = node.parent;
        let insideHandler = false;
        while (ancestor) {
          if (
            ts.isCallExpression(ancestor) &&
            ts.isPropertyAccessExpression(ancestor.expression) &&
            ancestor.expression.name.text === "handler"
          )
            insideHandler = true;
          if (ts.isVariableDeclaration(ancestor) && ancestor.name.getText(source) === action) {
            return insideHandler;
          }
          ancestor = ancestor.parent;
        }
        return false;
      });
      expect(matching).toHaveLength(1);
    });
  }

  it("leaves no shared QR verifier import in the client-reachable module", () => {
    const paths: string[] = [];
    function visit(node: ts.Node) {
      if (ts.isStringLiteral(node) && /payment-qr-verify|@cf-wasm\/photon/.test(node.text))
        paths.push(node.text);
      ts.forEachChild(node, visit);
    }
    visit(source);
    expect(paths).toEqual([]);
  });
});
