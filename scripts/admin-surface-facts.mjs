#!/usr/bin/env node
/**
 * Spec 014 T-014-050 — mechanical extraction for the admin surface matrix.
 *
 * READ-ONLY. Reads route files and prints facts. Writes nothing, changes nothing.
 *
 * Why a script: 24 surfaces x (reads, controls, class) is ~200 hand-observations,
 * and hand-observation at that volume is how invented verdicts get recorded.
 * Every number in evidence/admin/surface-matrix.md comes from this output.
 *
 * WHY THE FIRST VERSION WAS WRONG (kept as a warning):
 * It scanned only the route file. 15 surfaces reported `tables(0): none`, which
 * looked like a finding and was an artifact. Most admin routes do not call
 * `.from()` directly — they go `useServerFn(getX) -> @/lib/x.functions.ts ->
 * .from()`. A grep returning zero is usually a naming mismatch, not an absence.
 * This version follows local imports one hop into src/lib and labels every read
 * with where it was found, so nothing is recorded as "none" without proof.
 *
 * The negative control is built in: a surface named in the task that does NOT
 * exist on disk is reported MISSING. Existence is decided by fs.statSync, never
 * by trusting a navigation array.
 */
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";

const ROUTES = "src/routes";

// The surfaces exactly as T-014-050 names them.
const SURFACES = [
  ["admin.store.tsx", "Shell / landing"],
  ["admin.store.products.tsx", "Product list"],
  ["admin.store.products", "Product list (components dir)"],
  ["admin.store.preview.tsx", "Preview index"],
  ["admin.store.preview.product.$slug.tsx", "Preview — product"],
  ["admin.store.preview.cart.tsx", "Preview — cart"],
  ["admin.store.preview.checkout.tsx", "Preview — checkout"],
  ["admin.store.preview.order.$id.tsx", "Preview — order"],
  ["admin.store.collections.tsx", "Collections"],
  ["admin.store.offers.tsx", "Offers"],
  ["admin.store.boosts.tsx", "Boosts"],
  ["admin.store.homepage.tsx", "Homepage"],
  ["admin.store.settings.tsx", "Settings"],
  ["admin.store.versions.tsx", "Versions"],
  ["admin.store.import.tsx", "Import"],
  ["admin.store.audit.tsx", "Audit"],
  ["admin.store.audit-trail.tsx", "Audit trail"],
  ["admin.store.audit-events.$productId.tsx", "Audit events (per product)"],
  ["admin.store.health.tsx", "Health"],
  ["admin.store.pdp-check.tsx", "PDP check"],
  ["admin.store.jsonld-check.tsx", "JSON-LD check"],
  ["admin.store.feed-diff.tsx", "Feed diff"],
  ["admin.store.analytics.tsx", "Analytics"],
  ["admin.store.automation.tsx", "Automation"],
  ["admin.store.brain.tsx", "Brain"],
  ["admin.store.mcp-audit.tsx", "MCP audit"],
  ["admin.store.mcp-control.tsx", "MCP control"],
  ["admin.store.wishlist.tsx", "Wishlist"],
];

function walk(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

/** Resolve an import specifier like "@/lib/x.functions" to a real file. */
function resolveImport(spec, fromFile) {
  let base;
  if (spec.startsWith("@/")) base = join("src", spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(fromFile), spec);
  else return null; // package import — not our source
  for (const ext of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    if (existsSync(base + ext)) return base + ext;
  }
  if (existsSync(base) && statSync(base).isFile()) return base;
  return null;
}

function extract(src) {
  return {
    tables: [...new Set([...src.matchAll(/\.from\(\s*["'`]([a-z_][a-z0-9_]*)["'`]/g)].map((m) => m[1]))].sort(),
    rpcs: [...new Set([...src.matchAll(/\.rpc\(\s*["'`]([a-z_][a-z0-9_]*)["'`]/g)].map((m) => m[1]))].sort(),
    writes: [...new Set([...src.matchAll(/\.(insert|update|upsert|delete)\(/g)].map((m) => m[1]))].sort(),
  };
}

function factsFor(path) {
  if (!existsSync(path)) return { missing: true };
  const files = statSync(path).isDirectory() ? walk(path) : [path];
  if (files.length === 0) return { missing: true };

  // Layer 1 — the route file(s) themselves.
  const routeSrc = files.map((f) => readFileSync(f, "utf8")).join("\n");
  const direct = extract(routeSrc);

  // Layer 2 — local imports, TWO hops (server fns, hooks, lib helpers, and the
  // components those helpers in turn import). One hop was not enough: preview.cart
  // -> Cart.tsx -> cart.functions.ts, so a one-hop scan still reported "reads
  // nothing" for a surface that reads plenty.
  const imported = [];
  const seen = new Set(files.map((f) => resolve(f)));
  let frontier = files.slice();
  for (let hop = 0; hop < 2; hop++) {
    const next = [];
    for (const f of frontier) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/from\s+["']([^"']+)["']/g)) {
        const target = resolveImport(m[1], f);
        if (!target || seen.has(target)) continue;
        seen.add(target);
        imported.push(target);
        next.push(target);
      }
    }
    frontier = next;
  }
  const indirect = { tables: [], rpcs: [], writes: [] };
  for (const f of imported) {
    const e = extract(readFileSync(f, "utf8"));
    indirect.tables.push(...e.tables);
    indirect.rpcs.push(...e.rpcs);
    indirect.writes.push(...e.writes);
  }
  indirect.tables = [...new Set(indirect.tables)].sort();
  indirect.rpcs = [...new Set(indirect.rpcs)].sort();
  indirect.writes = [...new Set(indirect.writes)].sort();

  const all = routeSrc + "\n" + imported.map((f) => readFileSync(f, "utf8")).join("\n");
  const lines = routeSrc.split(/\r?\n/).length;

  return {
    files: files.length,
    lines,
    imported,
    direct,
    indirect,
    tables: [...new Set([...direct.tables, ...indirect.tables])].sort(),
    rpcs: [...new Set([...direct.rpcs, ...indirect.rpcs])].sort(),
    writes: [...new Set([...direct.writes, ...indirect.writes])].sort(),
    hasEmptyState: /empty|no results|nothing (here|yet)|belum ada|Nothing yet/i.test(all),
    hasDemoBanner: /class-d-demo-banner|data-demo=|DEMO_MODE|mockData|MOCK_/i.test(all),
    hasOutlet: /<Outlet\s*\/?>/.test(routeSrc),
  };
}

const results = [];
for (const [rel, label] of SURFACES) {
  results.push({ rel, label, ...factsFor(join(ROUTES, rel)) });
}

let missing = 0, present = 0, zeroRead = 0;
for (const r of results) {
  if (r.missing) {
    missing++;
    console.log(`\nMISSING   ${r.rel}  (${r.label})`);
    continue;
  }
  present++;
  if (r.tables.length === 0 && r.rpcs.length === 0) zeroRead++;
  console.log(`\n=== ${r.rel}  (${r.label}) ===`);
  console.log(`  routeFiles=${r.files} routeLines=${r.lines} importedHelpers=${r.imported.length} outlet=${r.hasOutlet}`);
  // DIRECT vs INHERITED kept apart: a merged count makes a surface look like it
  // reads 14 tables when 12 of them arrive through one shared admin helper.
  console.log(`  DIRECT tables(${r.direct.tables.length}): ${r.direct.tables.join(", ") || "none"}`);
  console.log(`  DIRECT rpcs(${r.direct.rpcs.length}): ${r.direct.rpcs.join(", ") || "none"}`);
  console.log(`  HELPER tables(${r.indirect.tables.length}): ${r.indirect.tables.join(", ") || "none"}`);
  console.log(`  HELPER rpcs(${r.indirect.rpcs.length}): ${r.indirect.rpcs.join(", ") || "none"}`);
  console.log(`  DIRECT writes: ${r.direct.writes.join(", ") || "none"}`);
  console.log(`  HELPER writes: ${r.indirect.writes.join(", ") || "none"}`);
  console.log(`  signals: emptyState=${r.hasEmptyState} demoBanner=${r.hasDemoBanner}`);
  if (r.imported.length) {
    console.log(`  helpers: ${r.imported.map((f) => f.replace(/\\/g, "/")).join(", ")}`);
  }
}

console.log(`\n===== TOTALS =====`);
console.log(`present=${present} missing=${missing} total=${results.length} zeroReadSurfaces=${zeroRead}`);
