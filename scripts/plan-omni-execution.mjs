// Execution planning only. This never upgrades implementation or acceptance stages.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const root = resolve(import.meta.dirname, "..");
const dir = resolve(root, "specs/038-omnicommerce");
const path = resolve(dir, "requirements.json");
const rows = JSON.parse(readFileSync(path, "utf8"));
const prior = new Map(rows.map(r => [r.requirement_id, JSON.stringify({ status:r.status, stages:r.stages, commit_sha:r.commit_sha, test_path:r.test_path, review_evidence:r.review_evidence, migration_evidence:r.migration_evidence, deployment_receipt:r.deployment_receipt, live_acceptance_evidence:r.live_acceptance_evidence })]));
const additions = JSON.parse(readFileSync(resolve(dir, "round10-owner-requirements.json"), "utf8"));
const families = JSON.parse(readFileSync(resolve(dir, "round10-execution-families.json"), "utf8"));
const assessed = execFileSync("git", ["rev-parse", "HEAD"], { cwd:root, encoding:"utf8" }).trim();
const stages = ["implementation","tests","independent_review","integration","migration","deployment","live_acceptance"];
for (const item of additions) if (!rows.some(r => r.requirement_id === item.requirement_id)) {
  rows.push({ ...item, shopify_reference:null, tool_name:null, existing_implementation:null, handler_path:null,
    status:"NOT_STARTED", database_dependency:null, test_path:null, commit_sha:null, deployment_receipt:null,
    live_acceptance_evidence:null, blocker:null, stages:Object.fromEntries(stages.map(s=>[s,"NOT_STARTED"])),
    backend_service:null, frontend_interface:null, mcp_tool:null, review_evidence:null, integration_evidence:null, migration_evidence:null });
}
const supplementFamily = {
  "R5-01":"D11","R5-02":"D13","R5-03":"D15","R5-04":"D10","R5-05":"D09","R5-06":"UI",
  "R5-07":"D18","R5-08":"D04","R5-09":"D17","R5-10":"D10","R5-11":"D16","R5-12":"D16",
  "R5-13":"D07","R5-X1":"S8","R5-X2":"D18","R5-X3":"D16","R5-X4":"S10","R5-X5":"D20",
  "R10-UI":"UI","R10-PERF":"PERF","R10-ANALYTICS":"D17","R10-ARTICLE10":"D16","R10-FCM":"FCM"
};
const source = new Map();
const read = file => {
  assert.ok(existsSync(resolve(root,file)), "Execution source does not exist: "+file);
  if (!source.has(file)) source.set(file, readFileSync(resolve(root,file),"utf8"));
  return source.get(file);
};
const counts = {};
for (const r of rows) {
  const domain = /6\/Domain (\d+)/.exec(r.master_spec_section)?.[1];
  const key = supplementFamily[r.requirement_id] ?? (domain ? "D"+domain.padStart(2,"0") : "S"+r.master_spec_section.split(" ")[0]);
  const f = families[key];
  assert.ok(f, "Unmapped execution family: "+r.requirement_id);
  const primary = r.handler_path ?? r.backend_service ?? f.primary_path;
  const supporting = [...new Set([f.primary_path, ...f.supporting_paths, r.backend_service, r.frontend_interface, f.frontend_path].filter(Boolean))].filter(x=>x!==primary);
  const code = [primary,...supporting].map(read).join("\n");
  const tables = [...new Set([...code.matchAll(/\.from\(\s*["']([^"']+)["']/g)].map(m=>m[1]))].sort();
  const rpcs = [...new Set([...code.matchAll(/\.rpc\(\s*["']([^"']+)["']/g)].map(m=>m[1]))].sort();
  const label = r.tool_name ?? r.requirement_id;
  const mapped = Boolean(r.handler_path || r.existing_implementation);
  const gap = r.tool_name
    ? (mapped ? "Candidate "+primary+" is mapped to "+r.tool_name+", but requirement-specific semantics, authority and the remaining seven-stage evidence chain are not yet proven."
      : "No reviewed canonical or compatibility mapping for "+r.tool_name+" is recorded. Reuse candidate authority "+f.primary_path+"; absence of a mapping does not prove the underlying domain feature is absent.")
    : "The recorded stages do not yet prove this obligation: "+r.requirement_text;
  const action = r.tool_name
    ? "Agent "+r.assigned_agent+": "+(mapped?"exercise "+label+" through "+primary:"reconcile "+label+" with existing "+f.primary_path)
      +"; define its exact supported action/contract and implement only uncovered behavior in that authority"
      +(f.frontend_path?" and "+f.frontend_path:"")+". Prove: "+f.evidence_gate[0]
    : "Agent "+r.assigned_agent+": establish "+r.requirement_id+" against "+primary+" — "+r.requirement_text+" Required evidence: "+f.evidence_gate[0];
  const contracts = tables.length || rpcs.length
    ? "Direct source literals only (not live schema proof): tables ["+tables.join(", ")+"]; RPCs ["+rpcs.join(", ")+"]. Resolve dynamic/transitive calls and compare exact target definitions before activation."
    : "No direct database literal was found in the selected sources; inspect their transitive authority before deciding migration applicability.";
  r.execution_plan = {
    owner:r.assigned_agent, assessed_commit:assessed, family:key, assessment:"SOURCE_INVENTORY_ONLY; semantic coverage and live acceptance remain at their recorded stages",
    primary_path:primary, supporting_paths:supporting, missing_behavior:gap, next_action:action,
    dependencies:[...f.dependencies,contracts],
    evidence_gate:[...f.evidence_gate,"Retain separate implementation, tests, independent review, integration, migration, deployment and live acceptance receipts tied to the exact candidate."]
  };
  r.next_executable_task = action;
  if (!r.backend_service && /^src\/lib\//.test(f.primary_path)) r.backend_service = f.primary_path;
  if (!r.frontend_interface && f.frontend_path) r.frontend_interface = f.frontend_path;
  if (!r.database_dependency) r.database_dependency = contracts;
  counts[key] = (counts[key]??0)+1;
  if (prior.has(r.requirement_id)) assert.equal(JSON.stringify({status:r.status,stages:r.stages,commit_sha:r.commit_sha,test_path:r.test_path,review_evidence:r.review_evidence,migration_evidence:r.migration_evidence,deployment_receipt:r.deployment_receipt,live_acceptance_evidence:r.live_acceptance_evidence}),prior.get(r.requirement_id),"Planning changed completion evidence for "+r.requirement_id);
}
assert.equal(rows.length,783);
assert.equal(new Set(rows.map(r=>r.requirement_id)).size,783);
if (process.argv.includes("--write")) writeFileSync(path,JSON.stringify(rows,null,2)+"\n");
console.log(JSON.stringify({mode:process.argv.includes("--write")?"written":"preview",assessed_commit:assessed,rows:rows.length,original_and_round5_preserved:prior.size,source_paths:source.size,stages_unchanged:true,families:counts},null,2));
