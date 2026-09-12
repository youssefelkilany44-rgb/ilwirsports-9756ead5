// Packet D0: pending store-schema migration readiness check.
// Hermetic and read-only: reads three migration files from disk, computes
// SHA256 hashes, and asserts strictly non-destructive invariants.
// Never connects to Supabase or production.
//
// Usage:
//   node scripts/verify-pending-migrations.mjs
//   node scripts/verify-pending-migrations.mjs --json
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const MIGRATIONS = [
  "supabase/migrations/20260912090000_admin_public_schema_metadata.sql",
  "supabase/migrations/20260912100000_public_catalogue_boundary_reconcile.sql",
  "supabase/migrations/20260912120000_orders_paid_at.sql",
];

const root = new URL("../", import.meta.url);
const asJson = process.argv.includes("--json");

function sha256(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

// Strip single-line SQL comments so commented-out DDL cannot trip the gate.
function stripLineComments(sql) {
  return sql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n");
}

function checkDestructive(sql) {
  const failures = [];
  const body = stripLineComments(sql);
  if (/\bDROP\s+TABLE\b/i.test(body)) {
    failures.push("forbidden statement: DROP TABLE");
  }
  if (/\bDROP\s+COLUMN\b/i.test(body)) {
    failures.push("forbidden statement: DROP COLUMN");
  }
  if (/\bDROP\s+SCHEMA\b/i.test(body)) {
    failures.push("forbidden statement: DROP SCHEMA");
  }
  // "truncate" also appears as a privilege name in REVOKE statements
  // (e.g. `REVOKE ... truncate ON ...`), which is non-destructive. Only flag
  // a real TRUNCATE statement: a TRUNCATE keyword on a non-REVOKE line.
  const truncateHit = body.split("\n").some((line) => {
    if (/^\s*revoke\b/i.test(line.trimStart())) return false;
    if (/\brevoke\b/i.test(line) && /\btruncate\b/i.test(line)) return false;
    return /\bTRUNCATE\b/i.test(line);
  });
  if (truncateHit) {
    failures.push("forbidden statement: TRUNCATE");
  }
  return failures;
}

const results = [];
let failed = false;

for (const file of MIGRATIONS) {
  const url = new URL(file, root);
  let sql;
  try {
    sql = await readFile(url, "utf8");
  } catch (e) {
    failed = true;
    results.push({ file, sha256: null, ok: false, errors: [`cannot read migration: ${e.message}`] });
    continue;
  }
  const errors = checkDestructive(sql);

  if (file.includes("20260912090000_admin_public_schema_metadata")) {
    const hasAdmin = /has_role\([\s\S]*?['"]admin['"]/i.test(sql);
    const hasSuperAdmin = /has_role\([\s\S]*?['"]super_admin['"]/i.test(sql);
    if (!hasAdmin || !hasSuperAdmin) {
      errors.push("metadata RPC must grant has_role check to BOTH admin and super_admin");
    }
  }

  if (file.includes("20260912120000_orders_paid_at")) {
    if (!/ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+paid_at/i.test(sql)) {
      errors.push("orders migration must use ADD COLUMN IF NOT EXISTS paid_at");
    }
  }

  const ok = errors.length === 0;
  if (!ok) failed = true;
  results.push({ file, sha256: sha256(sql), ok, errors });
}

if (asJson) {
  console.log(JSON.stringify({ success: !failed, migrations: results }, null, 2));
} else {
  for (const r of results) {
    if (r.ok) {
      console.log(`PASS ${r.file} sha256=${r.sha256} non-destructive`);
      if (r.file.includes("20260912090000")) {
        console.log("PASS 20260912090000 grants has_role to admin + super_admin");
      }
      if (r.file.includes("20260912120000")) {
        console.log("PASS 20260912120000 uses ADD COLUMN IF NOT EXISTS paid_at");
      }
    } else {
      console.error(`FAIL ${r.file} sha256=${r.sha256 ?? "n/a"}`);
      for (const e of r.errors) console.error(`  - ${e}`);
    }
  }
  console.log(failed ? "FAIL pending migrations safety" : "PASS pending migrations safety: 3/3 migrations non-destructive");
}

process.exit(failed ? 1 : 0);
