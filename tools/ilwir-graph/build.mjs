// ILWIR graph engine — full-repo knowledge graph with incremental rebuilds.
// Zero dependencies. Usage:
//   node tools/ilwir-graph/build.mjs            (incremental; uses .graph-cache.json)
//   node tools/ilwir-graph/build.mjs --full     (rescan everything)
// Output: graphify-out-full/graph.json { nodes:[{id,group,label,size,mtime}], edges:[{from,to,kind}] }
import { readdirSync, statSync, readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, relative, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const FULL = process.argv.includes("--full");
const ROOT = dirname(dirname(fileURLToPath(new URL(".", import.meta.url))));
const OUT = join(ROOT, "graphify-out-full");
const CACHE_FILE = join(OUT, ".graph-cache.json");

const DIRS = ["src", "specs", "supabase/migrations", "e2e", "scripts", "docs", "tools/ilwir", "tools/ilwir-graph"];
const EXT = new Set([".ts", ".tsx", ".js", ".mjs", ".sql", ".md", ".json"]);
const SKIP = [/node_modules/, /\.git\//, /\/dist\//, /test-results\//, /\.storybook/, /\. grap/, /graphify-out/];

function groupFor(p) {
  if (p.startsWith("specs/")) return "spec";
  if (p.startsWith("supabase/migrations")) return "migration";
  if (p.startsWith("e2e/")) return "probe";
  if (p.startsWith("scripts/")) return "script";
  if (p.startsWith("docs/")) return "doc";
  if (p.includes("commerce-")) return "kernel";
  if (p.includes("/store") || p.includes("store-") || p.includes("cart") || p.includes("checkout") || p.includes("product")) return "store";
  if (p.includes("test")) return "test";
  return "src";
}

function walk(dir, out) {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const fp = join(dir, e.name);
    const rel = relative(ROOT, fp).replace(/\\/g, "/");
    if (SKIP.some((r) => r.test(rel))) continue;
    if (e.isDirectory()) { walk(fp, out); continue; }
    if (!EXT.has(extname(e.name))) continue;
    if (rel.split("/").length > 12) continue;
    let st;
    try { st = statSync(fp); } catch { continue; }
    if (st.size > 500_000) continue;
    out.push({ path: rel, mtime: st.mtimeMs, size: st.size });
  }
}

let cache = { files: {} };
if (!FULL && existsSync(CACHE_FILE)) {
  try { cache = JSON.parse(readFileSync(CACHE_FILE, "utf8")); } catch { cache = { files: {} }; }
}

const found = [];
for (const d of DIRS) walk(join(ROOT, d), found);
const foundSet = new Set(found.map((f) => f.path));
for (const k of Object.keys(cache.files)) if (!foundSet.has(k)) delete cache.files[k];

let parsed = 0;
for (const f of found) {
  const c = cache.files[f.path];
  if (c && c.mtime === f.mtime && c.size === f.size && c.node && c.outEdges) continue;
  let text = "";
  try { text = readFileSync(join(ROOT, f.path), "utf8"); } catch { continue; }
  const lines = text.split("\n").length;
  const node = { id: f.path, group: groupFor(f.path), label: f.path.split("/").pop(), size: Math.max(1, Math.round(f.size / 2000)), lines };
  const outEdges = [];
  const push = (to, kind) => { if (to !== f.path) outEdges.push({ from: f.path, to, kind }); };
  if (/\.(ts|tsx|js|mjs)$/.test(f.path)) {
    for (const m of text.matchAll(/from\s+["'](@\/[^"']+)["']/g)) {
      const base = m[1].slice(2); // "@/lib/x" -> "lib/x" (repo src/ lives under src/)
      for (const cand of [base, "src/" + base, base + ".ts", "src/" + base + ".ts",
                          base + ".tsx", "src/" + base + ".tsx", base + ".js", "src/" + base + ".js",
                          base + "/index.ts", "src/" + base + "/index.ts"]) {
        if (foundSet.has(cand)) { push(cand, "imports"); break; }
      }
    }
    for (const m of text.matchAll(/supabase\/migrations\/(\d+_[\w-]+\.sql)/g)) {
      const cand = "supabase/migrations/" + m[1];
      if (foundSet.has(cand)) push(cand, "references");
    }
  }
  if (f.path.endsWith(".md")) {
    for (const m of text.matchAll(/`?((?:src|supabase|specs|e2e|scripts|docs|tools)\/[\w./$@[\]-]+\.\w+)`?/g)) {
      if (foundSet.has(m[1])) push(m[1], "documents");
    }
  }
  cache.files[f.path] = { mtime: f.mtime, size: f.size, node, outEdges };
  parsed++;
}

const nodes = Object.values(cache.files).map((c) => c.node);
// Keep only edges whose target survived (import targets outside scope are dropped honestly)
const valid = new Set(nodes.map((n) => n.id));
const edges = [];
for (const c of Object.values(cache.files)) {
  for (const e of c.outEdges) if (valid.has(e.to)) edges.push(e);
}

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "graph.json"), JSON.stringify({ nodes, edges }));
writeFileSync(CACHE_FILE, JSON.stringify(cache));
console.log(JSON.stringify({ nodes: nodes.length, edges: edges.length, reparsed: parsed, mode: FULL ? "full" : "incremental" }));
