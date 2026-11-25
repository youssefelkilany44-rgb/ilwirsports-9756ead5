import { readFileSync, existsSync } from "node:fs";
import assert from "node:assert/strict";
import { deriveMasterRequirements } from "./omni-master-requirements.mjs";
import { resolve } from "node:path";
const root = resolve(import.meta.dirname, "..");
const stages = ["implementation", "tests", "independent_review", "integration", "migration", "deployment", "live_acceptance"];
const allowed = ["NOT_STARTED", "IN_PROGRESS", "CODED", "TESTED", "REVIEWED", "MERGED", "DEPLOYED", "LIVE_VERIFIED", "BLOCKED", "NOT_APPLICABLE"];
const present = x => typeof x === "string" && x.trim().length > 0;
export function verify(rows, exists = path => existsSync(resolve(root, path))) {
  const master = deriveMasterRequirements(readFileSync(resolve(root, "specs/038-omnicommerce/master-specification.md"), "utf8"));
  const r5 = JSON.parse(readFileSync(resolve(root, "specs/038-omnicommerce/round5-requirements.json"), "utf8"));
  const r10 = JSON.parse(readFileSync(resolve(root, "specs/038-omnicommerce/round10-owner-requirements.json"), "utf8"));
  assert.equal(r5.length, 18, "all Round 5 obligations retained");
  assert.equal(r10.length, 5, "all five explicit Round 10 owner obligations retained");
  const expected = [...master, ...r5, ...r10];
  const actualById = new Map(rows.map(r => [r.requirement_id, r]));
  for (const source of master) {
    const actual = actualById.get(source.requirement_id);
    assert.ok(actual, source.requirement_id + " missing master obligation");
    for (const key of ["requirement_text", "master_spec_section", "assigned_agent", "tool_name", "shopify_reference"])
      assert.equal(actual[key], source[key], source.requirement_id + " changed " + key);
  }
  for (const source of [...r5, ...r10]) {
    const actual = actualById.get(source.requirement_id);
    assert.ok(actual, source.requirement_id + " missing supplemental obligation");
    for (const key of ["requirement_text", "master_spec_section", "assigned_agent"])
      assert.equal(actual[key], source[key], source.requirement_id + " changed " + key);
    if (source.source_provenance) {
      assert.deepEqual(actual.source_provenance, source.source_provenance, source.requirement_id + " changed owner provenance");
      assert.equal(actual.acceptance, source.acceptance, source.requirement_id + " changed acceptance");
      assert.match(actual.source_provenance.sha256, /^[a-f0-9]{64}$/, source.requirement_id + " missing exact owner source");
    }
  }
  assert.equal(rows.length, expected.length, "760 original + 18 Round 5 + 5 Round 10 obligations");
  assert.equal(new Set(rows.map(r => r.requirement_id)).size, expected.length, "unique requirement IDs");
  const expectedIds = new Set(expected.map(r => r.requirement_id));
  const named = master.filter(r => r.tool_name).length;
  assert.equal(rows.filter(r => r.tool_name).length, named, "original named obligations retained");
  for (const r of rows) {
    const id = r.requirement_id, s = r.stages, p = r.execution_plan;
    assert.ok(expectedIds.has(id), id + " unexpected obligation");
    assert.ok([1, 2, 3, 4, 5].includes(r.assigned_agent), id + " missing owner");
    assert.ok(present(r.requirement_text) && present(r.master_spec_section), id + " missing source");
    assert.ok(present(r.next_executable_task) && !/Inspect authoritative existing implementation, establish evidence/.test(r.next_executable_task), id + " generic next task");
    assert.ok(p && p.owner === r.assigned_agent && /^[a-f0-9]{40}$/.test(p.assessed_commit ?? ""), id + " missing owned assessment");
    assert.ok(present(p.primary_path) && exists(p.primary_path), id + " missing existing execution path");
    assert.ok(Array.isArray(p.supporting_paths) && p.supporting_paths.every(path => present(path) && exists(path)), id + " invalid supporting path");
    assert.ok(present(p.missing_behavior) && present(p.next_action) && p.next_action === r.next_executable_task, id + " missing concrete gap/task");
    assert.ok(Array.isArray(p.dependencies) && p.dependencies.length > 0 && p.dependencies.every(present), id + " missing dependency assessment");
    assert.ok(Array.isArray(p.evidence_gate) && p.evidence_gate.length > 0 && p.evidence_gate.every(present), id + " missing evidence gate");
    assert.ok(s && stages.every(k => allowed.includes(s[k])) && Object.keys(s).length === 7, id + " invalid stage");
    if (s.implementation === "CODED") assert.ok(present(r.handler_path) && exists(r.handler_path) && present(r.commit_sha), id + " no code evidence");
    if (s.tests === "TESTED") assert.ok(present(r.test_path) && r.test_path.split(";").every(path => exists(path.trim())), id + " no test source");
    if (s.independent_review === "REVIEWED") assert.ok(present(r.review_evidence), id + " no review receipt");
    if (s.integration === "MERGED") assert.ok(/^[a-f0-9]{40}$/i.test(r.commit_sha ?? ""), id + " no merge evidence");
    if (s.migration === "LIVE_VERIFIED") assert.ok(present(r.migration_evidence), id + " no migration receipt");
    if (s.deployment === "DEPLOYED") assert.ok(present(r.deployment_receipt), id + " no deployment receipt");
    if (s.live_acceptance === "LIVE_VERIFIED" || r.status === "LIVE_VERIFIED") {
      assert.ok(s.implementation === "CODED" && s.tests === "TESTED" && s.independent_review === "REVIEWED" && s.integration === "MERGED" && ["LIVE_VERIFIED", "NOT_APPLICABLE"].includes(s.migration) && s.deployment === "DEPLOYED" && s.live_acceptance === "LIVE_VERIFIED" && present(r.live_acceptance_evidence), id + " premature acceptance");
      if (s.migration === "NOT_APPLICABLE") assert.ok(present(r.migration_evidence), id + " no migration applicability rationale");
    }
  }
  return { rows: rows.length, named, narrative: master.length - named, round5: r5.length, round10: r10.length, source_candidates: rows.filter(r => r.existing_implementation).length, live_verified: rows.filter(r => r.status === "LIVE_VERIFIED").length };
}
if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const rows = JSON.parse(readFileSync(resolve(root, "specs/038-omnicommerce/requirements.json"), "utf8"));
  console.log("Spec038 evidence guard OK", JSON.stringify(verify(rows)));
}
