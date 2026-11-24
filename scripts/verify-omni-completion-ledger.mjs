import { readFileSync, existsSync } from "node:fs";
import assert from "node:assert/strict";
import {deriveMasterRequirements} from "./omni-master-requirements.mjs";
import { resolve } from "node:path";
const root=resolve(import.meta.dirname,"..");
const stages=["implementation","tests","independent_review","integration","migration","deployment","live_acceptance"];
const allowed=["NOT_STARTED","IN_PROGRESS","CODED","TESTED","REVIEWED","MERGED","DEPLOYED","LIVE_VERIFIED","BLOCKED","NOT_APPLICABLE"];
const present=x=>typeof x==="string"&&x.trim().length>0;
export function verify(rows,exists=path=>existsSync(resolve(root,path))) {
 const master=deriveMasterRequirements(readFileSync(resolve(root,"specs/038-omnicommerce/master-specification.md"),"utf8"));
 const actualById=new Map(rows.map(r=>[r.requirement_id,r]));
 for(const expected of master){
  const actual=actualById.get(expected.requirement_id);
  assert.ok(actual,expected.requirement_id+" missing master obligation");
  for(const key of ["requirement_text","master_spec_section","assigned_agent","tool_name","shopify_reference"])assert.equal(actual[key],expected[key],expected.requirement_id+" changed "+key);
 }
 const r5=JSON.parse(readFileSync(resolve(root,"specs/038-omnicommerce/round5-requirements.json"),"utf8"));
 assert.equal(rows.length,778,"760 original plus 18 Round 5 obligations");
 assert.equal(rows.filter(r=>!r.requirement_id.startsWith("R5-")).length,760,"original master row count");
 for(const expected of r5){const actual=rows.find(r=>r.requirement_id===expected.requirement_id);assert.ok(actual&&actual.requirement_text===expected.requirement_text&&actual.assigned_agent===expected.assigned_agent,expected.requirement_id+" missing or changed");}
 assert.equal(new Set(rows.map(r=>r.requirement_id)).size,778,"unique requirement IDs");
 assert.equal(rows.filter(r=>r.tool_name).length,484,"named obligations");
 for(const r of rows){
  const id=r.requirement_id,s=r.stages;
  assert.ok([1,2,3,4,5].includes(r.assigned_agent),id+" missing owner");
  assert.ok(present(r.requirement_text)&&present(r.master_spec_section),id+" missing source");
  assert.ok(present(r.next_executable_task),id+" missing next task");
  assert.ok(s&&stages.every(k=>allowed.includes(s[k]))&&Object.keys(s).length===7,id+" invalid stage");
  if(s.implementation==="CODED") assert.ok(present(r.handler_path)&&exists(r.handler_path)&&present(r.commit_sha),id+" no code evidence");
  if(s.tests==="TESTED") assert.ok(present(r.test_path)&&r.test_path.split(";").every(p=>exists(p.trim())),id+" no test source");
  if(s.independent_review==="REVIEWED") assert.ok(present(r.review_evidence),id+" no review receipt");
  if(s.integration==="MERGED") assert.ok(/^[a-f0-9]{40}$/i.test(r.commit_sha??""),id+" no merge evidence");
  if(s.migration==="LIVE_VERIFIED") assert.ok(present(r.migration_evidence),id+" no migration receipt");
  if(s.deployment==="DEPLOYED") assert.ok(present(r.deployment_receipt),id+" no deployment receipt");
  if(s.live_acceptance==="LIVE_VERIFIED"||r.status==="LIVE_VERIFIED"){
   assert.ok(s.implementation==="CODED"&&s.tests==="TESTED"&&s.independent_review==="REVIEWED"&&s.integration==="MERGED"&&["LIVE_VERIFIED","NOT_APPLICABLE"].includes(s.migration)&&s.deployment==="DEPLOYED"&&s.live_acceptance==="LIVE_VERIFIED"&&present(r.live_acceptance_evidence),id+" premature acceptance");
   if(s.migration==="NOT_APPLICABLE") assert.ok(present(r.migration_evidence),id+" no migration applicability rationale");
  }
 }
 return {rows:rows.length,named:484,narrative:276,round5:18,source_candidates:rows.filter(r=>r.existing_implementation).length,live_verified:rows.filter(r=>r.status==="LIVE_VERIFIED").length};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(import.meta.filename)){
 const rows=JSON.parse(readFileSync(resolve(root,"specs/038-omnicommerce/requirements.json"),"utf8"));
 console.log("Spec038 evidence guard OK",JSON.stringify(verify(rows)));
}
