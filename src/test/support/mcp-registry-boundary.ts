import { readFileSync, readdirSync } from "node:fs";
import * as ts from "typescript";

type ToolModule = { file: string; source: string };
type ToolExport = { module: string; binding: string; name: string };

function moduleKey(file: string): string {
  return file.replace(/\.ts$/, "");
}

function sourceFile(file: string, source: string) {
  return ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function isToolCall(node: ts.Node | undefined): node is ts.CallExpression {
  return (
    !!node &&
    ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === "defineTool"
  );
}

export function inspectMcpRegistry(indexSource: string, modules: ToolModule[]) {
  const issues: string[] = [];
  const exports: ToolExport[] = [];
  const publicModules = modules.filter((m) => !m.file.startsWith("_") && m.file.endsWith(".ts"));
  const helperFiles = modules.filter((m) => m.file.startsWith("_") && m.file.endsWith(".ts"));
  for (const m of publicModules) {
    const ast = sourceFile(m.file, m.source);
    let declared = 0;
    let calls = 0;
    const literalConstants = new Map<string, string>();
    for (const statement of ast.statements) {
      if (
        !ts.isVariableStatement(statement) ||
        !(statement.declarationList.flags & ts.NodeFlags.Const)
      )
        continue;
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) continue;
        const value = declaration.initializer;
        const literal = value && ts.isAsExpression(value) ? value.expression : value;
        if (literal && ts.isStringLiteral(literal)) {
          literalConstants.set(declaration.name.text, literal.text);
        }
      }
    }
    function collect(binding: string, expr: ts.Node | undefined) {
      if (!isToolCall(expr)) return;
      declared++;
      const obj = expr.arguments[0];
      if (!obj || !ts.isObjectLiteralExpression(obj)) {
        issues.push("Nonliteral tool definition: " + m.file + ":" + binding);
        return;
      }
      const names = obj.properties.filter(
        (p): p is ts.PropertyAssignment =>
          ts.isPropertyAssignment(p) &&
          (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) &&
          p.name.text === "name",
      );
      const name = names[0]?.initializer;
      const resolved =
        name && ts.isStringLiteral(name)
          ? name.text
          : name && ts.isIdentifier(name)
            ? literalConstants.get(name.text)
            : undefined;
      if (names.length !== 1 || !resolved) {
        issues.push("Nonliteral or ambiguous tool name: " + m.file + ":" + binding);
        return;
      }
      exports.push({ module: moduleKey(m.file), binding, name: resolved });
    }
    for (const statement of ast.statements) {
      if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
        collect("default", statement.expression);
      }
      if (
        ts.isVariableStatement(statement) &&
        statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
      ) {
        for (const declaration of statement.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name))
            collect(declaration.name.text, declaration.initializer);
        }
      }
    }
    function count(node: ts.Node) {
      if (isToolCall(node)) calls++;
      ts.forEachChild(node, count);
    }
    count(ast);
    if (!declared || declared !== calls) issues.push("Unaccounted tool definition: " + m.file);
  }
  const ast = sourceFile("index.ts", indexSource);
  const bindings = new Map<string, ToolExport>();
  const imported = new Map<string, number>();
  const key = (tool: ToolExport) => tool.module + ":" + tool.binding;
  for (const statement of ast.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
      continue;
    const path = statement.moduleSpecifier.text;
    if (!path.startsWith("./tools/")) continue;
    const mod = moduleKey(path.slice("./tools/".length));
    if (mod.startsWith("_")) {
      issues.push("Helper imported into registry: " + mod);
      continue;
    }
    const clause = statement.importClause;
    if (!clause || clause.isTypeOnly) {
      issues.push("No runtime tool binding: " + mod);
      continue;
    }
    function bind(exported: string, local: string) {
      const matches = exports.filter((t) => t.module === mod && t.binding === exported);
      if (matches.length !== 1 || bindings.has(local)) {
        issues.push("Unknown or duplicate tool import: " + mod + ":" + exported);
        return;
      }
      const tool = matches[0];
      bindings.set(local, tool);
      imported.set(key(tool), (imported.get(key(tool)) ?? 0) + 1);
    }
    if (clause.name) bind("default", clause.name.text);
    if (clause.namedBindings) {
      if (ts.isNamedImports(clause.namedBindings)) {
        for (const element of clause.namedBindings.elements) {
          if (!element.isTypeOnly)
            bind(element.propertyName?.text ?? element.name.text, element.name.text);
        }
      } else {
        issues.push("Unverifiable namespace tool import: " + mod);
      }
    }
  }
  const arrays: ts.ArrayLiteralExpression[] = [];
  function visit(node: ts.Node) {
    if (
      ts.isPropertyAssignment(node) &&
      (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) &&
      node.name.text === "tools" &&
      ts.isCallExpression(node.initializer) &&
      ts.isIdentifier(node.initializer.expression) &&
      node.initializer.expression.text === "wrapTools"
    ) {
      const arg = node.initializer.arguments[0];
      if (node.initializer.arguments.length === 1 && arg && ts.isArrayLiteralExpression(arg))
        arrays.push(arg);
      else issues.push("Nonliteral tool registry");
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  if (arrays.length !== 1) issues.push("Expected exactly one literal tool registry");
  const registryNames: string[] = [];
  const registered = new Map<string, number>();
  for (const array of arrays) {
    for (const entry of array.elements) {
      const tool = ts.isIdentifier(entry) ? bindings.get(entry.text) : undefined;
      if (!tool) {
        issues.push("Unknown or nonliteral registry entry: " + entry.getText(ast));
        continue;
      }
      registryNames.push(tool.name);
      registered.set(key(tool), (registered.get(key(tool)) ?? 0) + 1);
    }
  }
  for (const tool of exports) {
    if (imported.get(key(tool)) !== 1) issues.push("Tool import count must be one: " + key(tool));
    if (registered.get(key(tool)) !== 1)
      issues.push("Tool registration count must be one: " + key(tool));
  }
  const names = exports.map((t) => t.name);
  if (new Set(names).size !== names.length) issues.push("Duplicate exported MCP tool name");
  if (new Set(registryNames).size !== registryNames.length)
    issues.push("Duplicate registered MCP tool name");
  return {
    issues,
    moduleCount: publicModules.length,
    helperFiles: helperFiles.map((m) => m.file),
    names,
    registryNames,
  };
}

export function readMcpRegistryEvidence() {
  const dir = "src/lib/mcp/tools";
  const modules = readdirSync(dir)
    .filter((file) => file.endsWith(".ts"))
    .map((file) => ({
      file,
      source: readFileSync(dir + "/" + file, "utf8"),
    }));
  const result = inspectMcpRegistry(readFileSync("src/lib/mcp/index.ts", "utf8"), modules);
  const manifest = JSON.parse(readFileSync(".lovable/mcp/manifest.json", "utf8")) as {
    mcp: { tools: { name: string }[] };
  };
  return { ...result, manifestNames: manifest.mcp.tools.map((tool) => tool.name) };
}
