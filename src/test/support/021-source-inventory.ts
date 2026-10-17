import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

export type SourceSite = { file: string; line: number; kind: string; expression: string };

export function productionFiles(root: string): string[] {
  const visit = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return /^(test|tests|__tests__|node_modules|generated)$/.test(entry.name) ? [] : visit(path);
    }
    return /\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec|stories)\./.test(entry.name) ? [path] : [];
  });
  return visit(join(root, "src")).sort();
}

export function sourceSites(file: string, text: string): SourceSite[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const sites: SourceSite[] = [];
  const localeBindings = new Set(["useLocaleStore"]);
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && statement.importClause?.namedBindings && ts.isNamedImports(statement.importClause.namedBindings)) {
      for (const binding of statement.importClause.namedBindings.elements) {
        if ((binding.propertyName ?? binding.name).text === "useLocaleStore") localeBindings.add(binding.name.text);
      }
    }
  }
  const stringIs = (node: ts.Node | undefined, value: string) => !!node && ts.isStringLiteralLike(node) && node.text === value;
  const add = (node: ts.Node, kind: string) => sites.push({ file,
    line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
    kind, expression: node.getText(source).replace(/\s+/g, " ") });
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text;
      if (method === "eq" && stringIs(node.arguments[0], "role") && stringIs(node.arguments[1], "admin")) add(node, "role-eq-admin");
      if (method === "in" && stringIs(node.arguments[0], "role") && node.arguments[1] && ts.isArrayLiteralExpression(node.arguments[1]) && node.arguments[1].elements.some((n) => stringIs(n, "admin"))) add(node, "role-in-admin");
      if (method === "includes" && stringIs(node.arguments[0], "admin")) add(node, "includes-admin");
      if (method === "limit") add(node, "limit");
      let owner: ts.Expression = node.expression.expression;
      while (ts.isPropertyAccessExpression(owner) || ts.isElementAccessExpression(owner)) owner = owner.expression;
      if (ts.isIdentifier(owner) && localeBindings.has(owner.text)) add(node, "locale-static-access");
    }
    if (ts.isBinaryExpression(node) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(node.operatorToken.kind) && (stringIs(node.left, "admin") || stringIs(node.right, "admin"))) add(node, "admin-comparison");
    if (ts.isArrayLiteralExpression(node) && node.elements.some((n) => stringIs(n, "admin"))) add(node, "admin-array");
    if (ts.isImportDeclaration(node) && node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings)) {
      for (const item of node.importClause.namedBindings.elements) {
        if (["useLocaleStore", "createLocaleStore", "LocaleStoreProvider"].includes((item.propertyName ?? item.name).text)) add(item, "locale-import");
      }
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "useLocaleStore" && node.initializer && ts.isCallExpression(node.initializer)) add(node, "locale-instance");
    ts.forEachChild(node, visit);
  };
  visit(source);
  return sites;
}

export function inventory(root: string): SourceSite[] {
  return productionFiles(root).flatMap((path) => sourceSites(relative(root, path).replace(/\\/g, "/"), readFileSync(path, "utf8")));
}
