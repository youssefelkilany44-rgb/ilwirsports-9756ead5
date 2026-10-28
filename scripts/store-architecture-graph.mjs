import fs from "node:fs";
import path from "node:path";

const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(e.name)) files.push(p.split(path.sep).join("/"));
  }
})("src");

const isStore = (p) =>
  /store|product|order|cart|checkout|refund|hitpay|payment|shipping|promo|bundle|offer|wishlist|collection|inventory|commerce|quote|catalog/i.test(p);
const mods = new Set(files.filter((p) => isStore(p) && !p.startsWith("src/test")));

const resolveSpec = (from, spec) => {
  if (!spec.startsWith("@/") && !spec.startsWith(".")) return null;
  let base = spec.startsWith("@/")
    ? "src/" + spec.slice(2)
    : path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
  for (const ext of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    if (fs.existsSync(base + ext)) return base + ext;
  }
  return null;
};

const edges = [];
for (const f of mods) {
  const src = fs.readFileSync(f, "utf8");
  for (const m of src.matchAll(/from\s+["']([^"']+)["']/g)) {
    const t = resolveSpec(f, m[1]);
    if (t && t !== f && mods.has(t)) edges.push([f, t]);
  }
}

const indeg = new Map();
const outdeg = new Map();
for (const [a, b] of edges) {
  indeg.set(b, (indeg.get(b) ?? 0) + 1);
  outdeg.set(a, (outdeg.get(a) ?? 0) + 1);
}

console.log(`modules=${mods.size} edges=${edges.length}`);
console.log("\n== TOP HUBS (imported by) ==");
for (const [m, n] of [...indeg].sort((a, b) => b[1] - a[1]).slice(0, 22)) console.log(String(n).padStart(3), m);

console.log("\n== TOP FAN-OUT (imports) ==");
for (const [m, n] of [...outdeg].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(String(n).padStart(3), m);

const cycles = [];
const state = new Map();
const stack = [];
function dfs(n) {
  state.set(n, 1);
  stack.push(n);
  for (const [a, b] of edges) {
    if (a !== n) continue;
    if (state.get(b) === 1) cycles.push([...stack.slice(stack.indexOf(b)), b].join(" -> "));
    else if (!state.get(b)) dfs(b);
  }
  stack.pop();
  state.set(n, 2);
}
for (const m of mods) if (!state.get(m)) dfs(m);
console.log("\n== CYCLES ==");
console.log(cycles.length ? [...new Set(cycles)].slice(0, 10).join("\n") : "none");
