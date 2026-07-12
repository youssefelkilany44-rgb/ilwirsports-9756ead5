#!/usr/bin/env node
/**
 * Fails CI when `supabase/migrations/` and
 * `docs/db-dump/supabase/migrations/` diverge.
 *
 * The dump must stay a faithful baseline — if a migration lands in one
 * place but not the other, future restores or audits drift silently.
 *
 * Usage: node scripts/check-migration-drift.mjs
 */
import { readdirSync } from "node:fs";

const live = new Set(readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")));
const dump = new Set(
  readdirSync("docs/db-dump/supabase/migrations").filter((f) => f.endsWith(".sql")),
);

const onlyLive = [...live].filter((f) => !dump.has(f)).sort();
const onlyDump = [...dump].filter((f) => !live.has(f)).sort();

if (onlyLive.length === 0 && onlyDump.length === 0) {
  console.log(`✓ migrations in sync (${live.size} files)`);
  process.exit(0);
}

console.error("✗ migration drift detected\n");
if (onlyLive.length) {
  console.error(`Missing from docs/db-dump/supabase/migrations (${onlyLive.length}):`);
  for (const f of onlyLive) console.error(`  - ${f}`);
  console.error(
    "\nFix: cp the file from supabase/migrations/ to docs/db-dump/supabase/migrations/.",
  );
}
if (onlyDump.length) {
  console.error(`\nMissing from supabase/migrations (${onlyDump.length}):`);
  for (const f of onlyDump) console.error(`  - ${f}`);
  console.error("\nFix: remove the stale dump file or restore the live migration.");
}
process.exit(1);
