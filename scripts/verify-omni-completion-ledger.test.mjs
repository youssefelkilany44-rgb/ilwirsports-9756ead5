import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { verify } from "./verify-omni-completion-ledger.mjs";
const fresh=()=>JSON.parse(readFileSync(new URL("../specs/038-omnicommerce/requirements.json",import.meta.url),"utf8"));
test("current ledger preserves 778 obligations and five owner additions",()=>assert.equal(verify(fresh()).rows,783));
test("missing row fails",()=>assert.throws(()=>verify(fresh().slice(1))));
test("duplicate row fails",()=>{const r=fresh();r[1]=r[0];assert.throws(()=>verify(r));});
test("unassigned requirement fails",()=>{const r=fresh();r[0].assigned_agent=null;assert.throws(()=>verify(r));});
test("false live acceptance fails",()=>{const r=fresh();r[0].status="LIVE_VERIFIED";assert.throws(()=>verify(r));});
test("false deployment fails",()=>{const r=fresh();r[0].stages.deployment="DEPLOYED";assert.throws(()=>verify(r));});
test("false review fails",()=>{const r=fresh();r[0].stages.independent_review="REVIEWED";assert.throws(()=>verify(r));});

test("round 5 ID replacement fails",()=>{const r=fresh();r.find(x=>x.requirement_id==="R5-X5").requirement_id="R5-X99";assert.throws(()=>verify(r));});

test("master ID substitution with unchanged total fails",()=>{const r=fresh();r[0].requirement_id="L999";assert.throws(()=>verify(r),/missing master obligation/);});
test("master wording or owner alteration fails",()=>{const r=fresh();r[0].requirement_text="weakened";assert.throws(()=>verify(r),/changed requirement_text/);const q=fresh();q[0].assigned_agent=1;assert.throws(()=>verify(q),/changed assigned_agent/);});
test("master capability renamed without count change fails",()=>{const r=fresh();r.find(x=>x.tool_name).tool_name="other_tool";assert.throws(()=>verify(r),/changed tool_name/);});

test("Round 10 owner obligation cannot disappear",()=>{const r=fresh().filter(x=>x.requirement_id!=="R10-ARTICLE10");assert.throws(()=>verify(r),/missing supplemental obligation/);});
test("owner publication policy and provenance cannot be weakened",()=>{const r=fresh();r.find(x=>x.requirement_id==="R10-ARTICLE10").requirement_text="Five per UTC day";assert.throws(()=>verify(r),/changed requirement_text/);const q=fresh();q.find(x=>x.requirement_id==="R10-ARTICLE10").source_provenance.sha256="0".repeat(64);assert.throws(()=>verify(q),/changed owner provenance/);});
test("execution owner, real path, dependencies and evidence gates are required",()=>{for(const patch of [{owner:1},{primary_path:"missing/path.ts"},{dependencies:[]},{evidence_gate:[]}]){const r=fresh();Object.assign(r[0].execution_plan,patch);assert.throws(()=>verify(r));}});
test("generic placeholder next task is rejected",()=>{const r=fresh();r[0].next_executable_task="Inspect authoritative existing implementation, establish evidence and complete assigned scope.";assert.throws(()=>verify(r),/generic next task/);});
