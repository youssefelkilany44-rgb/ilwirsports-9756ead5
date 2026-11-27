// Read-only, connector-driven release gate. Does not connect, apply SQL, or publish.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
export const PROJECT_ID = "30f83fcd-12f5-4c50-9ee3-df47d5332543";
// Signature/return/role contract reviewed from R34, R45 and checkout candidate
// SQL, and the numbered configuration/product confirmation migrations.
// This is a minimum critical-path inventory, not full behavioral acceptance.
export const functions = [
  ["hitpay_config_revision_v1()", "text", "service_role,ilwir_payment_readiness_issuer"],
  ["hitpay_confirm_config_v1(uuid,text,text,jsonb,text)", "jsonb", "service_role"],
  ["admin_payment_readiness_v2()", "jsonb", "service_role"],
  ["_payment_authority_lock_v2()", "void", ""],
  ["record_payment_fallback_readiness_v2(text,text,timestamptz,text)", "void", "ilwir_payment_readiness_issuer"],
  ["invalidate_payment_fallback_readiness_v2()", "void", "ilwir_payment_readiness_issuer"],
  ["admin_confirm_product_payment_rails_v1(uuid,uuid,jsonb,text,text,text,jsonb)", "jsonb", "service_role"],
  ["create_store_checkout_once_v1(uuid,uuid,text,text,text,text,jsonb,jsonb,jsonb,uuid,jsonb)", "jsonb", "service_role"],
  ["recover_store_checkout_creation_v1(uuid,uuid,text,text,text)", "jsonb", "service_role"],
  ["claim_membership_checkout_slot_v2(uuid,public.membership_tier,text,integer,text,text)", "jsonb", "service_role"],
  ["resolve_membership_checkout_slot_v2(uuid,uuid,text,text,text,text)", "jsonb", "service_role"],
  ["apply_membership_charge_v2(text,text,uuid,text,integer,text,timestamptz,text)", "jsonb", "service_role"],
  ["membership_paid_return_v2(uuid,uuid)", "jsonb", "service_role"],
  ["membership_begin_cancel_v2(uuid,public.membership_tier,text,text)", "jsonb", "service_role"],
  ["membership_finalize_cancel_v2(uuid,uuid,text,text)", "boolean", "service_role"],
  ["approve_historical_membership_receipt_v2(uuid,uuid)", "jsonb", "service_role"],
];
export const versions = [
  "20261124102700","20261124182000","20261124183050","20261124183100",
  "20261124223000","20261124223100","20261124223200","20261124223300",
  "20261124223400","20261124223500","20261124223600","20261124223700",
  "20261124223750","20261124223800","20261124223900","20261124224300",
  "20261124224600","20261124224700",
  "20261127100000","20261127100100","20261127100200","20261127100300",
  "20261127100400","20261127100500","20261127100600","20261127100700",
  "20261127100800","20261127100900","20261127101000",
];
// These files are review candidates, not migration receipts. Deliberately
// block the complete cutover until approved forward versions replace them.
export const unallocated = ["checkout_creation_recovery","membership_authority_v2","payment_authority_v2"];
const lit = (v) => "'" + v.replaceAll("'", "''") + "'";
export const expectedIds = [
  ...functions.map(([s]) => "rpc:public." + s),
  ...versions.map(v => "migration:" + v),
  "roles:required",
  ...unallocated.map(v => "unallocated:" + v),
];
export const sql = `WITH expected(sig,ret,allowed) AS (VALUES
${functions.map(([s,r,a]) => "(" + [lit("public."+s),lit(r),lit(a)].join(",") + ")").join(",\n")}
), actual AS (
 SELECT e.*,p.oid,p.prosecdef,p.proconfig,pg_get_function_result(p.oid) AS actual_ret
 FROM expected e LEFT JOIN pg_proc p ON p.oid=to_regprocedure(e.sig)
), api_roles AS (
 SELECT oid,rolname FROM pg_roles WHERE rolname IN
 ('anon','authenticated','service_role','sandbox_exec','authenticator','ilwir_payment_readiness_issuer')
), required_versions(version) AS (VALUES ${versions.map(v=>"("+lit(v)+")").join(",")})
SELECT 'rpc:'||a.sig AS id,
 coalesce(a.oid IS NOT NULL AND a.prosecdef AND a.actual_ret=a.ret
  AND EXISTS(SELECT 1 FROM unnest(a.proconfig) cfg WHERE cfg LIKE 'search_path=%')
  AND NOT EXISTS(SELECT 1 FROM api_roles r WHERE
   has_function_privilege(r.oid,a.oid,'EXECUTE') IS DISTINCT FROM
   (r.rolname=ANY(string_to_array(a.allowed,',')))),false) AS ok,
 CASE WHEN a.oid IS NULL THEN 'missing signature' ELSE
  'return='||a.actual_ret||'; security_definer='||a.prosecdef::text||
  '; effective_execute='||coalesce((SELECT string_agg(r.rolname,',' ORDER BY r.rolname)
   FROM api_roles r WHERE has_function_privilege(r.oid,a.oid,'EXECUTE')),'none') END AS detail
FROM actual a
UNION ALL
SELECT 'migration:'||v.version,EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations m WHERE m.version=v.version),
 'history presence only; exact SQL/receipt comparison still required' FROM required_versions v
UNION ALL
SELECT 'roles:required',count(*)=4,'anon, authenticated, service_role and isolated issuer must exist'
FROM api_roles WHERE rolname IN ('anon','authenticated','service_role','ilwir_payment_readiness_issuer')
${unallocated.map(v=>"UNION ALL SELECT "+lit("unallocated:"+v)+",false,'approved forward version and receipt required'").join("\n")}
ORDER BY id;`;
export const queryHash = createHash("sha256").update(sql).digest("hex");
export function evaluate(receipt, expectedSha, now = Date.now()) {
  const errors = [];
  if (!/^[0-9a-f]{40}$/.test(expectedSha)) errors.push("invalid expected release SHA");
  if (receipt?.project_id !== PROJECT_ID) errors.push("wrong target project");
  if (receipt?.release_sha !== expectedSha) errors.push("wrong release revision");
  if (receipt?.query_sha256 !== queryHash) errors.push("wrong preflight query");
  const ts = Date.parse(receipt?.checked_at);
  if (!Number.isFinite(ts) || ts > now + 5000 || now - ts > 300000) errors.push("missing/stale connector evidence");
  const rows = Array.isArray(receipt?.rows) ? receipt.rows : [];
  const expected = new Set(expectedIds);
  const seen = new Set();
  for (const row of rows) {
    if (!expected.has(row?.id) || seen.has(row?.id)) errors.push("unexpected/duplicate check: " + row?.id);
    seen.add(row?.id);
    if (row?.ok !== true) errors.push("blocked: " + row?.id);
  }
  for (const id of expected) if (!seen.has(id)) errors.push("missing check: " + id);
  // Never accept a manufactured PASS for an unallocated review candidate.
  for (const lane of unallocated) errors.push("unallocated forward migration: " + lane);
  return {ok: errors.length === 0, errors, checks: rows.length};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === "--sql" && process.argv.length === 3) console.log(sql);
  else if (process.argv[2] === "--hash" && process.argv.length === 3) console.log(queryHash);
  else if (process.argv[2] === "--check" && process.argv.length === 4) {
    const sha = execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
    const result = evaluate(JSON.parse(readFileSync(process.argv[3],"utf8").replace(/^\uFEFF/,"")),sha);
    console.log(JSON.stringify(result,null,2));
    if (!result.ok) process.exitCode = 1;
  } else { console.error("Usage: --sql | --hash | --check <trusted connector receipt.json>"); process.exitCode = 2; }
}
