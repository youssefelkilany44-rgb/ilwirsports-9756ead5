#!/usr/bin/env node
/**
 * Spec 026 T064 — generate the MCP D9 smoke list from the registration surface.
 *
 * The source of truth is `src/lib/mcp/index.ts` `tools: wrapTools([...])`, not a
 * directory listing: a tool file on disk that is not registered is not reachable
 * and must not appear in a smoke list. Everything else here is read out of the
 * tool module so the table cannot drift from the code:
 *   - name        -> `name:` in `defineTool({...})`
 *   - role        -> `requireAdmin(` / `requireStaff(` in the same file
 *   - kind        -> `annotations.readOnlyHint`
 *   - required in -> top-level `inputSchema` keys without `.optional()`/`.default(`
 *   - expected    -> the tool's own first description sentence
 *
 * Usage: node scripts/mcp-d9-smoke-list.mjs [--check]
 *   --check exits 1 when the committed table differs from a fresh generation.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const INDEX = resolve(ROOT, "src/lib/mcp/index.ts");
const DOC = resolve(ROOT, "docs/agentic/bus/MCP_D9_SMOKE.md");
const START = "<!-- D9:TABLE:START -->";
const END = "<!-- D9:TABLE:END -->";

const index = readFileSync(INDEX, "utf8");

const fileByIdentifier = new Map();
for (const m of index.matchAll(/^import\s+(\w+)\s+from\s+"\.\/tools\/([\w-]+)"/gm)) {
  fileByIdentifier.set(m[1], m[2]);
}

const block = /tools:\s*wrapTools\(\[([\s\S]*?)\]\)/.exec(index);
if (!block) throw new Error("tools: wrapTools([...]) not found in src/lib/mcp/index.ts");
const registered = [...block[1].matchAll(/\b(\w+),/g)].map((m) => m[1]);

/** Index of the closing quote for the string starting at `i`. */
function endOfString(source, i) {
  const quote = source[i];
  for (i++; i < source.length; i++) {
    if (source[i] === "\\") i++;
    else if (source[i] === quote) return i;
  }
  return source.length;
}

function schemaKeys(source) {
  const input = /\binputSchema\s*:\s*/.exec(source);
  if (!input) return { required: [], optional: [], literal: false };
  // Only a direct object literal is inspectable here. Searching forward can
  // mistake output fields or a factory argument for the tool input schema.
  const open = input.index + input[0].length;
  if (source[open] !== "{") return { required: [], optional: [], literal: false };

  let depth = 0;
  let end = -1;
  for (let i = open; i < source.length; i++) {
    const ch = source[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      i = endOfString(source, i);
      continue;
    }
    if (ch === "/" && source[i + 1] === "/") {
      const nl = source.indexOf("\n", i);
      i = nl === -1 ? source.length : nl;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end === -1) return { required: [], optional: [], literal: false };

  const body = source.slice(open + 1, end);
  const lines = body.split("\n");
  const keyLines = [];
  lines.forEach((line, idx) => {
    const m = /^(\s+)([A-Za-z_]\w*)\s*:/.exec(line);
    if (m) keyLines.push({ idx, indent: m[1].length, key: m[2] });
  });

  if (!keyLines.length) {
    // A one-line schema (`inputSchema: { payment_id: z.string().uuid() }`).
    const inline = /^\s*([A-Za-z_]\w*)\s*:/.exec(body);
    if (!inline) return { required: [], optional: [], literal: false };
    const value = body.slice(inline[0].length);
    return {
      required: /\.optional\(\)|\.default\(/.test(value) ? [] : [inline[1]],
      optional: /\.optional\(\)|\.default\(/.test(value) ? [inline[1]] : [],
      literal: true,
    };
  }

  // Top-level keys are the least-indented ones; deeper `x:` lines are either
  // nested object fields or text inside `.describe("...")`, which is skipped
  // above because the scanner jumps over string literals.
  const indent = Math.min(...keyLines.map((k) => k.indent));
  const top = keyLines.filter((k) => k.indent === indent);
  const required = [];
  const optional = [];
  top.forEach((k, i) => {
    const stop = i + 1 < top.length ? top[i + 1].idx : lines.length;
    const value = lines.slice(k.idx, stop).join("\n");
    (/\.optional\(\)|\.default\(/.test(value) ? optional : required).push(k.key);
  });
  return { required, optional, literal: true };
}

function firstSentence(text) {
  // Template placeholders cannot be evaluated here; show them as an ellipsis
  // rather than printing source code into the doc.
  let clean = text
    .replace(/\$\{[^}]*\}/g, "…")
    .replace(/\s+/g, " ")
    .trim();
  // Many descriptions open with the role ("Staff/Admin.", "Host (or admin) only.")
  // which is already the Role column; the useful expectation is the next sentence.
  const roleLead = /^(?:signed[- ]in|super[ _]?admin|admin|staff|host|user|member)[^.]{0,40}\.\s+/i;
  if (roleLead.test(clean) && clean.replace(roleLead, "").trim().length > 0) {
    clean = clean.replace(roleLead, "");
  }
  const cut = /^(.+?[.!?])(?:\s|$)/.exec(clean);
  const sentence = (cut ? cut[1] : clean).replace(/\|/g, "\\|");
  return sentence.length > 220 ? `${sentence.slice(0, 217)}…` : sentence;
}

function roleFromDescription(description) {
  const lead = /^\s*([^.]{0,60})\./.exec(description.replace(/\s+/g, " "))?.[1] ?? "";
  if (/^\s*super[ _]?admin/i.test(lead)) return "Admin";
  if (/^\s*admin\b/i.test(lead)) return "Admin";
  if (/^\s*staff/i.test(lead)) return "Staff";
  if (/^\s*host/i.test(lead)) return "Host";
  if (/^\s*signed[- ]in/i.test(lead)) return "User";
  return null;
}

const rows = [];
const missing = [];
for (const identifier of registered) {
  const file = fileByIdentifier.get(identifier);
  if (!file) {
    missing.push(identifier);
    continue;
  }
  const src = readFileSync(resolve(ROOT, "src/lib/mcp/tools", `${file}.ts`), "utf8");
  const nameConst = /name:\s*([A-Z][A-Z0-9_]*)\s*,/.exec(src)?.[1];
  const name =
    /name:\s*"([^"]+)"/.exec(src)?.[1] ??
    (nameConst ? new RegExp(`const\\s+${nameConst}\\s*=\\s*"([^"]+)"`).exec(src)?.[1] : null) ??
    file;
  const description = /description:\s*\n?\s*[`"]((?:[^`"\\]|\\.)*)[`"]/.exec(src)?.[1] ?? "";
  // The description is written by the tool author and names the caller; the
  // guard is a fallback because some tools delegate the check to a server fn.
  const role =
    name === "omni_get_workflow_guide"
      ? "Workflow-specific"
      : (roleFromDescription(description) ??
        (/requireAdmin\(/.test(src) ? "Admin" : /requireStaff\(/.test(src) ? "Staff" : "User"));
  const kind = /readOnlyHint:\s*true/.test(src) ? "Read" : "Write";
  const { required, literal } = schemaKeys(src);
  const call = !literal
    ? "schema defined in code"
    : required.length
      ? required.map((k) => `\`${k}\``).join(", ")
      : "no required fields";
  rows.push({ name, role, kind, call, expected: firstSentence(description) || "—" });
}

const table = [
  "| # | Tool | Role | Kind | Call with | Pass looks like |",
  "| --: | --- | --- | --- | --- | --- |",
  ...rows.map(
    (r, i) => `| ${i + 1} | \`${r.name}\` | ${r.role} | ${r.kind} | ${r.call} | ${r.expected} |`,
  ),
].join("\n");

const doc = readFileSync(DOC, "utf8");
const before = doc.indexOf(START);
const after = doc.indexOf(END);
if (before === -1 || after === -1) throw new Error(`markers ${START} / ${END} not found in ${DOC}`);
const next = `${doc.slice(0, before + START.length)}\n\n_${rows.length} tools registered in \`src/lib/mcp/index.ts\`. Generated by \`scripts/mcp-d9-smoke-list.mjs\`._\n\n${table}\n\n${doc.slice(after)}`;

if (process.argv.includes("--check")) {
  if (next !== doc) {
    console.error("D9 smoke table is stale — run: node scripts/mcp-d9-smoke-list.mjs");
    process.exit(1);
  }
  console.log(`D9 smoke table is current (${rows.length} tools).`);
} else {
  writeFileSync(DOC, next);
  console.log(`Wrote ${rows.length} tools to docs/agentic/bus/MCP_D9_SMOKE.md`);
}

if (missing.length) {
  console.error(`Registered identifiers with no tool file: ${missing.join(", ")}`);
  process.exit(1);
}

// The reverse direction matters just as much: a tool file on disk that the
// server never registers is unreachable, and a smoke list that omitted it would
// look complete while leaving the tool dead.
const toolFiles = readdirSync(resolve(ROOT, "src/lib/mcp/tools"))
  .filter((f) => f.endsWith(".ts") && !f.startsWith("_"))
  .map((f) => f.slice(0, -3));
const importedFiles = new Set(fileByIdentifier.values());
const orphans = toolFiles.filter((f) => !importedFiles.has(f));
if (orphans.length) {
  console.error(`Tool files never imported by src/lib/mcp/index.ts: ${orphans.join(", ")}`);
  process.exit(1);
}
console.log(`${toolFiles.length} tool files, ${importedFiles.size} registered, 0 orphans.`);
