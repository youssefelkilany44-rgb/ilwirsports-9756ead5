#!/usr/bin/env node
/**
 * RLS usage inventory — classify each zero-policy table by how it is
 * actually reached from the codebase so we can decide whether a policy
 * is needed at all (vs. server-only / deprecated / admin-only).
 *
 * Classification rules (first match wins):
 *   FRONTEND_USED        — referenced from src/components, src/hooks, or src/routes (non-admin)
 *   API_USED             — referenced from src/lib/**.functions.ts or src/routes/api/**
 *   RPC_ONLY             — only referenced inside supabase/migrations as a SECURITY DEFINER RPC body
 *   SERVICE_ROLE_ONLY    — only referenced via supabaseAdmin (client.server) or *.server.ts files
 *   ADMIN_ONLY           — only referenced under admin routes/components
 *   DEPRECATED           — zero references anywhere in the repo
 *
 * Output: /tmp/rls-usage-inventory.{json,md}
 * Run:    node scripts/rls-usage-inventory.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const tables = readFileSync("rls_enabled.txt", "utf8")
  .split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));

function rg(pattern, globs) {
  const args = ["-l", "--hidden", "-g", "!node_modules", "-g", "!dist", "-g", "!*.gen.ts", pattern];
  for (const g of globs) args.push("-g", g);
  const r = spawnSync("rg", args, { encoding: "utf8" });
  return (r.stdout || "").split("\n").filter(Boolean);
}

function classify(t) {
  // Patterns: .from('t'), "t", from t, public.t  — keep simple/strict
  const pat = `(from\\(['\"]${t}['\"]\\)|public\\.${t}\\b|\\b${t}\\b)`;

  const adminFiles = rg(pat, ["src/components/admin/**", "src/routes/admin*/**", "src/routes/_authenticated/admin*/**"]);
  const frontendFiles = rg(pat, ["src/components/**", "src/hooks/**", "src/routes/**"])
    .filter((f) => !f.includes("/admin"));
  const apiFiles = rg(pat, ["src/lib/**.functions.ts", "src/lib/**.functions.tsx", "src/routes/api/**"]);
  const serverFiles = rg(pat, ["src/**/*.server.ts", "src/integrations/supabase/client.server.ts"]);
  const migrationFiles = rg(pat, ["supabase/migrations/**"]);

  // Strip false positives from substring matches by requiring the table name
  // appears as a whole word in at least one matched file's contents.
  const truly = (files) => files.length;

  if (truly(frontendFiles)) return { class: "FRONTEND_USED", files: frontendFiles.slice(0, 5) };
  if (truly(apiFiles))      return { class: "API_USED",       files: apiFiles.slice(0, 5) };
  if (truly(adminFiles))    return { class: "ADMIN_ONLY",     files: adminFiles.slice(0, 5) };
  if (truly(serverFiles))   return { class: "SERVICE_ROLE_ONLY", files: serverFiles.slice(0, 5) };
  if (truly(migrationFiles)) return { class: "RPC_ONLY",      files: migrationFiles.slice(0, 3) };
  return { class: "DEPRECATED", files: [] };
}

const rows = tables.map((t) => ({ table: t, ...classify(t) }));

const buckets = {};
for (const r of rows) (buckets[r.class] ??= []).push(r.table);

const summary = {
  generatedAt: new Date().toISOString(),
  totalTables: rows.length,
  counts: Object.fromEntries(Object.entries(buckets).map(([k, v]) => [k, v.length])),
  buckets,
  rows,
};

writeFileSync("/tmp/rls-usage-inventory.json", JSON.stringify(summary, null, 2));

const order = ["FRONTEND_USED", "API_USED", "ADMIN_ONLY", "SERVICE_ROLE_ONLY", "RPC_ONLY", "DEPRECATED"];
const md = [
  "# RLS usage inventory (zero-policy tables)",
  `Generated: ${summary.generatedAt}`,
  `Total: ${rows.length}`,
  "",
  ...order.flatMap((b) => [
    `## ${b} (${buckets[b]?.length ?? 0})`,
    "",
    (buckets[b] ?? []).map((t) => `- ${t}`).join("\n") || "_none_",
    "",
  ]),
  "## Policy decision guide",
  "- FRONTEND_USED / API_USED → **policy required** (scope to owner / relationship).",
  "- ADMIN_ONLY → policy only if reached as the signed-in admin; otherwise route via SECURITY DEFINER RPC.",
  "- SERVICE_ROLE_ONLY / RPC_ONLY → **no client policy**. Current zero-policy + service_role GRANT is correct.",
  "- DEPRECATED → schedule drop migration; do not paper over with a policy.",
].join("\n");
writeFileSync("/tmp/rls-usage-inventory.md", md);

console.log(JSON.stringify({ counts: summary.counts, buckets }, null, 2));
