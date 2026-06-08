#!/usr/bin/env node
/**
 * Re-audit reachability of every SECURITY DEFINER function in `public`.
 * Fails (exit 1) if any function is executable by PUBLIC or `anon`.
 *
 * Usage: node scripts/audit-secdef-reachability.mjs
 * Requires PG* env vars (managed by the Lovable sandbox).
 */
import { execSync } from "node:child_process";

const sql = `
  SELECT json_build_object(
    'total', (SELECT count(*) FROM pg_proc p
              JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname='public' AND p.prosecdef),
    'public_or_anon', (
      SELECT COALESCE(json_agg(p.proname ORDER BY p.proname), '[]'::json)
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname='public' AND p.prosecdef
        AND (has_function_privilege('public', p.oid, 'EXECUTE')
          OR has_function_privilege('anon',   p.oid, 'EXECUTE'))
    )
  )::text;
`;

const out = execSync(`psql -tA -c "${sql.replace(/\n/g, " ")}"`, {
  encoding: "utf8",
}).trim();
const report = JSON.parse(out);
console.log(`SECDEF total: ${report.total}`);
console.log(`PUBLIC/anon-reachable: ${report.public_or_anon.length}`);
if (report.public_or_anon.length > 0) {
  console.error("FAIL — reachable:", report.public_or_anon);
  process.exit(1);
}
console.log("OK — lockdown intact.");
