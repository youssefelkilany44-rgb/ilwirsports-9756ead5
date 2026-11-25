/**
 * Test-only source inventory. Explicit imports and registration determine the
 * exposed API; equal counts do not prove equal tools. Dynamic registrations fail
 * with a diagnostic so a new registry form cannot silently weaken the check.
 */
import ts from "typescript";
import {readFileSync, readdirSync} from "node:fs";
import {join} from "node:path";

export type McpParityInput = {
  indexSource: string;
  /** Map of non-helper tool filename (including .ts) to its actual source. */
  modules: ReadonlyMap<string, string>;
  manifestNames: readonly string[];
};

export type McpParityResult = {
  errors: string[];
  authoredNames: string[];
  registeredNames: string[];
  manifestNames: string[];
};

/** Shared actual-source inventory for every registry/manifest contract suite. */
export function readMcpSourceManifestParity(root = process.cwd()): McpParityResult {
  const directory = join(root, "src/lib/mcp/tools");
  const modules = new Map(readdirSync(directory)
    .filter((file) => file.endsWith(".ts") && !file.startsWith("_"))
    .map((file) => [file, readFileSync(join(directory, file), "utf8")]));
  const manifest = JSON.parse(readFileSync(join(root, ".lovable/mcp/manifest.json"), "utf8")) as {
    mcp: {tools: Array<{name: string}>};
  };
  return inspectMcpSourceManifestParity({
    indexSource: readFileSync(join(root, "src/lib/mcp/index.ts"), "utf8"),
    modules,
    manifestNames: manifest.mcp.tools.map((tool) => tool.name),
  });
}

function propertyName(node: ts.PropertyName): string | undefined {
  return ts.isIdentifier(node) || ts.isStringLiteral(node) ? node.text : undefined;
}

function unwrapped(node: ts.Expression): ts.Expression {
  while (ts.isAsExpression(node) || ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node)) {
    node = node.expression;
  }
  return node;
}

function declaredToolName(file: string, source: string): string {
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const constants = new Map<string, ts.Expression>();
  for (const statement of parsed.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && declaration.initializer) {
        constants.set(declaration.name.text, declaration.initializer);
      }
    }
  }
  const definitions: ts.ObjectLiteralExpression[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "defineTool") {
      const candidate = node.arguments[0];
      if (candidate && ts.isObjectLiteralExpression(candidate)) definitions.push(candidate);
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);
  if (definitions.length !== 1) throw new Error(`${file}: expected one explicit defineTool object`);
  const name = definitions[0].properties.find((property) =>
    ts.isPropertyAssignment(property) && propertyName(property.name) === "name");
  if (!name || !ts.isPropertyAssignment(name)) throw new Error(`${file}: tool name is missing`);
  let expression = unwrapped(name.initializer);
  const resolving = new Set<string>();
  while (ts.isIdentifier(expression)) {
    const identifier = expression.text;
    const value = constants.get(identifier);
    if (!value || resolving.has(identifier)) throw new Error(`${file}: tool name is not a resolvable constant`);
    resolving.add(identifier);
    expression = unwrapped(value);
  }
  if (!ts.isStringLiteral(expression) && !ts.isNoSubstitutionTemplateLiteral(expression)) {
    throw new Error(`${file}: tool name is not a string literal`);
  }
  if (!/^[a-z0-9_]+$/.test(expression.text)) throw new Error(`${file}: invalid tool name`);
  return expression.text;
}

function duplicates(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) repeated.add(value);
    seen.add(value);
  }
  return [...repeated].sort();
}

export function inspectMcpSourceManifestParity(input: McpParityInput): McpParityResult {
  const errors: string[] = [];
  const parsed = ts.createSourceFile("index.ts", input.indexSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const imports = new Map<string, string>();
  const importedFiles: string[] = [];
  for (const statement of parsed.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const match = /^\.\/tools\/([^/]+?)(?:\.ts)?$/.exec(statement.moduleSpecifier.text);
    if (!match) continue;
    const file = `${match[1]}.ts`;
    const identifier = statement.importClause?.name?.text;
    if (!identifier) {
      errors.push(`unsupported_tool_import:${file}`);
      continue;
    }
    if (imports.has(identifier)) errors.push(`duplicate_import_identifier:${identifier}`);
    imports.set(identifier, file);
    importedFiles.push(file);
    if (file.startsWith("_")) errors.push(`helper_import:${file}`);
    else if (!input.modules.has(file)) errors.push(`missing_tool_file:${file}`);
  }
  for (const file of duplicates(importedFiles)) errors.push(`duplicate_file_import:${file}`);

  const registrationArrays: ts.ArrayLiteralExpression[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isPropertyAssignment(node) && propertyName(node.name) === "tools") {
      const expression = unwrapped(node.initializer);
      if (ts.isCallExpression(expression) && ts.isIdentifier(expression.expression)
        && expression.expression.text === "wrapTools" && expression.arguments[0]
        && ts.isArrayLiteralExpression(expression.arguments[0])) {
        registrationArrays.push(expression.arguments[0]);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);
  if (registrationArrays.length !== 1) errors.push("registry_shape:expected_one_wrapTools_array");
  const identifiers: string[] = [];
  for (const element of registrationArrays[0]?.elements ?? []) {
    if (ts.isIdentifier(element)) identifiers.push(element.text);
    else errors.push(`unsupported_registration:${element.getText(parsed)}`);
  }
  if (!identifiers.length) errors.push("registry_empty");
  for (const identifier of duplicates(identifiers)) errors.push(`duplicate_registration:${identifier}`);

  const nameByFile = new Map<string, string>();
  for (const [file, source] of input.modules) {
    if (file.startsWith("_")) continue;
    try { nameByFile.set(file, declaredToolName(file, source)); }
    catch (error) { errors.push(`unresolved_tool_name:${error instanceof Error ? error.message : file}`); }
    const importedIdentifiers = [...imports].filter(([, imported]) => imported === file).map(([identifier]) => identifier);
    if (!importedIdentifiers.length) errors.push(`orphan_file:${file}`);
    else if (!importedIdentifiers.some((identifier) => identifiers.includes(identifier))) {
      errors.push(`unregistered_file:${file}`);
    }
  }
  const registeredNames: string[] = [];
  for (const identifier of identifiers) {
    const file = imports.get(identifier);
    if (!file) {
      errors.push(`unbound_registration:${identifier}`);
      continue;
    }
    const name = nameByFile.get(file);
    if (name) registeredNames.push(name);
  }
  const authoredNames = [...nameByFile.values()];
  for (const name of duplicates(authoredNames)) errors.push(`duplicate_authored_name:${name}`);
  for (const name of duplicates(registeredNames)) errors.push(`duplicate_registered_name:${name}`);
  for (const name of duplicates(input.manifestNames)) errors.push(`duplicate_manifest_name:${name}`);
  const registeredSet = new Set(registeredNames);
  const manifestSet = new Set(input.manifestNames);
  for (const name of registeredSet) if (!manifestSet.has(name)) errors.push(`missing_manifest_tool:${name}`);
  for (const name of manifestSet) if (!registeredSet.has(name)) errors.push(`unexpected_manifest_tool:${name}`);
  return {
    errors: errors.sort(),
    authoredNames: authoredNames.sort(),
    registeredNames: registeredNames.sort(),
    manifestNames: [...input.manifestNames].sort(),
  };
}
