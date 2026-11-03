import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const file = resolve(process.cwd(), "src/lib/duitnow-ocr.functions.ts");
const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);

describe("DuitNow receipt client/server boundary", () => {
  it("does not import the server request API into the client-reachable RPC module", () => {
    const imports = source.statements
      .filter(ts.isImportDeclaration)
      .map((statement) =>
        ts.isStringLiteral(statement.moduleSpecifier) ? statement.moduleSpecifier.text : "",
      );
    expect(imports).not.toContain("@tanstack/react-start/server");
  });

  it("does not expose raw privileged receipt helpers to client importers", () => {
    const helpers = source.statements
      .filter(ts.isFunctionDeclaration)
      .filter((statement) =>
        statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword),
      )
      .map((statement) => statement.name?.text);
    expect(helpers).not.toContain("resolveOptionalRequestUserId");
    expect(helpers).not.toContain("assertOrderBuyerAccess");
    expect(helpers).not.toContain("runDuitNowReceiptOcr");
  });
});
