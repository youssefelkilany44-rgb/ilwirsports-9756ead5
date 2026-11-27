#!/usr/bin/env node
/**
 * T090: read-only payment deployment dependency gate.
 *
 * Run against the exact intended database using libpq's PG* environment.
 * Does NOT establish provider readiness, migration byte parity, or permission
 * to remove the incident freeze. Missing/unknown evidence blocks deployment.
 * No secrets, customer rows, provider calls, schema writes or role changes.
 */
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const requiredFunctions = [
  ["public.hitpay_config_revision_v1()", "service_issuer"],
  ["public.admin_payment_readiness_v2()", "service"],
  ["public.hitpay_confirm_config_v1(uuid,text,text,jsonb,text)", "service"],
  ["public.admin_product_rail_snapshot_v1(uuid)", "service"],
  [
    "public.admin_confirm_product_payment_rails_v1(uuid,uuid,jsonb,text,text,text,jsonb)",
    "service",
  ],
  ["public.get_public_payment_methods()", "public"],
  ["public.record_payment_fallback_readiness_v2(text,text,timestamptz,text)", "issuer"],
  ["public.invalidate_payment_fallback_readiness_v2()", "issuer"],
  [
    "public.create_store_checkout_once_v1(uuid,uuid,text,text,text,text,jsonb,jsonb,jsonb,uuid,jsonb)",
    "service",
  ],
  ["public.recover_store_checkout_creation_v1(uuid,uuid,text,text,text)", "service"],
  [
    "public.claim_membership_checkout_slot_v2(uuid,public.membership_tier,text,integer,text,text)",
    "service",
  ],
  ["public.resolve_membership_checkout_slot_v2(uuid,uuid,text,text,text,text)", "service"],
  [
    "public.apply_membership_charge_v2(text,text,uuid,text,integer,text,timestamptz,text)",
    "service",
  ],
  ["public.membership_paid_return_v2(uuid,uuid)", "service"],
  ["public.membership_begin_cancel_v2(uuid,public.membership_tier,text,text)", "service"],
  ["public.membership_finalize_cancel_v2(uuid,uuid,text,text)", "service"],
];
export const requiredTables = [
  ["payment_authority_epoch_v2", "private"],
  ["payment_fallback_evidence_v2", "private"],
  ["payment_authority_context_v2", "private"],
  ["payment_authority_receipts_v2", "private"],
  ["store_checkout_creation_receipts", "private"],
  ["membership_charge_receipts_v2", "service_read"],
  ["membership_cancel_operations_v2", "service_read"],
];
export const requiredVersions = ["20261124223400", "20261124223500", "20261124223700"];
const coreRoles = ["anon", "authenticated", "service_role", "ilwir_payment_readiness_issuer"];
const legacy = [
  "hitpay_admin_set_mode",
  "admin_update_payment_rail",
  "admin_update_domain_rule",
  "admin_set_product_payment_rails_atomic",
];
const quote = (s) => "'" + s.replaceAll("'", "''") + "'";
const values = (rows) => rows.map((row) => "(" + row.map(quote).join(",") + ")").join(",\n");
export const requiredCheckIds = [
  ...requiredFunctions.map(([sig]) => "function:" + sig),
  ...requiredTables.map(([name]) => "table:" + name),
  ...requiredVersions.map((v) => "history:" + v),
  ...coreRoles.map((r) => "role:" + r),
  ...legacy.map((n) => "legacy:" + n),
  "issuer:isolation",
  "public:authority-projection",
];

export const PAYMENT_RELEASE_PREFLIGHT_SQL = `
WITH expected_functions(signature, audience) AS (VALUES ${values(requiredFunctions)}),
expected_tables(name, audience) AS (VALUES ${values(requiredTables)}),
expected_history(version) AS (VALUES ${values(requiredVersions.map((v) => [v]))}),
expected_roles(name) AS (VALUES ${values(coreRoles.map((r) => [r]))}),
legacy(name) AS (VALUES ${values(legacy.map((n) => [n]))}),
roles AS (
 SELECT oid, rolname, rolcanlogin, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls
 FROM pg_catalog.pg_roles WHERE rolname IN ('anon','authenticated','service_role','sandbox_exec','authenticator','ilwir_payment_readiness_issuer')
),
f AS (
 SELECT e.*, p.oid, p.proname, p.prosecdef, p.proowner
 FROM expected_functions e
 LEFT JOIN pg_catalog.pg_proc p ON p.oid = pg_catalog.to_regprocedure(e.signature)
),
t AS (
 SELECT e.*, c.oid, c.relowner, c.relrowsecurity
 FROM expected_tables e
 LEFT JOIN pg_catalog.pg_class c ON c.oid = pg_catalog.to_regclass('public.' || e.name)
),
checks AS (
 SELECT 'function:' || signature AS id,
  COALESCE(f.oid IS NOT NULL AND f.prosecdef
    AND (SELECT count(*) FROM pg_catalog.pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = f.proname) = 1
    AND NOT EXISTS (
      SELECT 1 FROM roles r WHERE r.rolname <> 'authenticator'
       AND pg_catalog.has_function_privilege(r.oid, f.oid, 'EXECUTE') IS DISTINCT FROM
         CASE WHEN f.audience = 'public' THEN r.rolname IN ('anon','authenticated','service_role')
              WHEN f.audience = 'service_issuer' THEN r.rolname IN ('service_role','ilwir_payment_readiness_issuer')
              WHEN f.audience = 'issuer' THEN r.rolname = 'ilwir_payment_readiness_issuer'
              ELSE r.rolname = 'service_role' END
    )
    AND NOT EXISTS (SELECT 1 FROM roles r WHERE r.rolname = 'authenticator' AND f.audience <> 'public' AND pg_catalog.has_function_privilege(r.oid, f.oid, 'EXECUTE')), false) AS ok
 FROM f
 UNION ALL
 SELECT 'table:' || name, COALESCE(t.oid IS NOT NULL AND t.relrowsecurity
    AND NOT EXISTS (
      SELECT 1 FROM roles r WHERE
       pg_catalog.has_table_privilege(r.oid,t.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
       OR pg_catalog.has_any_column_privilege(r.oid,t.oid,'INSERT,UPDATE,REFERENCES')
       OR (CASE WHEN t.audience='service_read' AND r.rolname='service_role'
          THEN NOT pg_catalog.has_table_privilege(r.oid,t.oid,'SELECT')
          ELSE pg_catalog.has_table_privilege(r.oid,t.oid,'SELECT') OR pg_catalog.has_any_column_privilege(r.oid,t.oid,'SELECT') END)
    ), false)
 FROM t
 UNION ALL
 SELECT 'history:' || e.version, EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations h WHERE h.version=e.version) FROM expected_history e
 UNION ALL
 SELECT 'role:' || e.name, EXISTS(SELECT 1 FROM roles r WHERE r.rolname=e.name) FROM expected_roles e
 UNION ALL
 SELECT 'legacy:' || l.name,
   EXISTS(SELECT 1 FROM pg_catalog.pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname=l.name)
   AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p CROSS JOIN roles r
     WHERE p.pronamespace='public'::regnamespace AND p.proname=l.name
       AND pg_catalog.has_function_privilege(r.oid,p.oid,'EXECUTE')) FROM legacy l
 UNION ALL
 SELECT 'issuer:isolation', EXISTS(
  SELECT 1 FROM roles i WHERE i.rolname='ilwir_payment_readiness_issuer'
   AND i.rolcanlogin AND NOT i.rolsuper AND NOT i.rolcreaterole AND NOT i.rolcreatedb AND NOT i.rolbypassrls
   AND NOT EXISTS (SELECT 1 FROM roles r WHERE r.oid<>i.oid AND
    (pg_catalog.pg_has_role(r.oid,i.oid,'MEMBER') OR pg_catalog.pg_has_role(i.oid,r.oid,'MEMBER'))))
 UNION ALL
 SELECT 'public:authority-projection', EXISTS(
 SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure('public.get_public_payment_methods()')
  AND p.prosrc LIKE '%admin_payment_readiness_v2%')
)
SELECT id, ok FROM checks ORDER BY id;`;

export function evaluatePaymentReleasePreflight(rows) {
  const expected = new Set(requiredCheckIds);
  const seen = new Map();
  const malformed = [];
  if (!Array.isArray(rows))
    return { ok: false, blocked: [...expected], malformed: ["result_not_array"] };
  for (const row of rows) {
    if (
      !row ||
      typeof row.id !== "string" ||
      !expected.has(row.id) ||
      typeof row.ok !== "boolean" ||
      seen.has(row.id)
    ) {
      malformed.push("unexpected_duplicate_or_invalid_row");
      continue;
    }
    seen.set(row.id, row.ok);
  }
  const blocked = [...expected].filter((id) => seen.get(id) !== true);
  return {
    ok: blocked.length === 0 && malformed.length === 0,
    blocked,
    malformed,
    checked: seen.size,
    expected: expected.size,
  };
}

function main() {
  if (process.argv.includes("--sql")) {
    console.log(PAYMENT_RELEASE_PREFLIGHT_SQL);
    return;
  }
  if (!process.env.PGHOST || !process.env.PGDATABASE) {
    console.error(
      "PGHOST and PGDATABASE must identify the intended target; use secure libpq environment.",
    );
    process.exitCode = 2;
    return;
  }
  const sql =
    "BEGIN READ ONLY; SET LOCAL statement_timeout='15s'; SET LOCAL lock_timeout='2s'; SELECT coalesce(jsonb_agg(to_jsonb(q)), '[]'::jsonb) FROM (" +
    PAYMENT_RELEASE_PREFLIGHT_SQL.trim().replace(/;$/, "") +
    ") q; ROLLBACK;";
  const result = spawnSync("psql", ["-X", "-Atq", "-v", "ON_ERROR_STOP=1", "-c", sql], {
    encoding: "utf8",
    timeout: 20000,
    windowsHide: true,
  });
  if (result.status !== 0) {
    // Do not echo psql output; it may contain connection identity/details.
    console.error("Payment release preflight unavailable or query refused. NO-GO.");
    process.exitCode = 2;
    return;
  }
  try {
    const verdict = evaluatePaymentReleasePreflight(JSON.parse(result.stdout.trim()));
    console.log(JSON.stringify(verdict, null, 2));
    process.exitCode = verdict.ok ? 0 : 1;
  } catch {
    console.error("Malformed payment release preflight result. NO-GO.");
    process.exitCode = 2;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
