#!/usr/bin/env bash
# Run the full SECDEF reachability + RLS + mapped-error suite locally.
# Mirrors .github/workflows/secdef-audit.yml so you can verify before pushing.
#
# Requires: PG* env vars (PGHOST/PGPORT/PGDATABASE/PGUSER/PGPASSWORD)
#           and `psql`, `node`, `bun` available on PATH.
#
# Usage:  bash scripts/audit-secdef-local.sh
#         npm run audit:secdef   # via package.json shortcut
set -euo pipefail

OUT="${OUT:-/tmp/secdef-local}"
mkdir -p "$OUT"
echo "→ writing reports to $OUT"

echo "[0/5] Validate tests/security/role-matrix.json"
node scripts/validate-role-matrix.mjs | tee "$OUT/role-matrix.txt"

echo "[1/5] Reachability (SECDEF in public, PUBLIC/anon callable)"
node scripts/audit-secdef-reachability.mjs | tee "$OUT/reachability.txt"

echo "[2/4] SECDEF grants regression"
psql -v ON_ERROR_STOP=1 -f tests/security/security-definer-grants.sql \
  | tee "$OUT/grants.txt"

echo "[3/4] Storage RLS policies"
psql -v ON_ERROR_STOP=1 -f tests/security/storage-policies.sql \
  | tee "$OUT/storage-policies.txt"
psql -v ON_ERROR_STOP=1 -f tests/security/storage-edge-cases.sql \
  | tee "$OUT/storage-edge.txt"

echo "[4/5] Mapped error regression (vitest)"
bunx vitest run src/test/secdef-error-mapping.test.ts \
  | tee "$OUT/mapped-errors.txt"

echo "[5/5] Regenerate audit/REPORT.md"
node scripts/regen-audit-report.mjs | tee "$OUT/report.txt"

echo
echo "✅ all SECDEF audits passed — safe to push"
echo "   reports: $OUT"
echo "✅ all SECDEF audits passed — safe to push"
echo "   reports: $OUT"
