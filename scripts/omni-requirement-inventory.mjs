// Derive a traceable inventory from the exact owner master; a name match is not acceptance.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import {deriveMasterRequirements} from "./omni-master-requirements.mjs";
const root = resolve(import.meta.dirname, "..");
const dir = resolve(root, "specs/038-omnicommerce");
const master = readFileSync(resolve(dir, "master-specification.md"), "utf8");
const manifest = JSON.parse(readFileSync(resolve(root, ".lovable/mcp/manifest.json"), "utf8"));
const names = new Set(manifest.mcp.tools.map(t => t.name));
const registry = readFileSync(resolve(root, "src/lib/mcp/index.ts"), "utf8");
const handlers = new Map();
for (const match of registry.matchAll(/import\s+\w+\s+from\s+["'](\.\/tools\/[^"']+)["']/g)) {
  const path = "src/lib/mcp/" + match[1].slice(2) + ".ts";
  if (!existsSync(resolve(root, path))) continue;
  const code = readFileSync(resolve(root, path), "utf8");
  const def = code.match(/defineTool\(\s*\{\s*name:\s*(?:["']([^"']+)["']|(\w+))/);
  if (!def) continue;
  const name = def[1] || code.match(new RegExp("const\\s+" + def[2] + "\\s*=\\s*[\\\"']([^\\\"']+)[\\\"']"))?.[1];
  if (name) handlers.set(name, path);
}
const equivalents = new Map([
  ["list_store_capabilities", "omni_discover_capabilities"],
  ["list_tools_by_domain", "omni_discover_capabilities"],
  ["diagnose_tool_error", "omni_get_error_playbook"],
  ["get_tool_examples", "omni_get_workflow_guide"],
]);
const curated=JSON.parse(readFileSync(resolve(dir,"candidate-equivalents.v1.json"),"utf8").replace(/^\uFEFF/,""));
for(const [name, entry] of Object.entries(curated)){
  assert.ok(names.has(entry.tool), "unknown candidate handler "+entry.tool);
  equivalents.set(name,entry.tool);
}
const rows=deriveMasterRequirements(master).map(requirement=>{
 const name=requirement.tool_name;
 const candidate=name&&(names.has(name)?name:equivalents.get(name));
 const present=candidate&&names.has(candidate);
 return {...requirement,existing_implementation:present?`Candidate source registration: ${candidate}; semantic and permission coverage requires review${curated[name]?.scope?"; "+curated[name].scope:""}`:null,
  handler_path:present?handlers.get(candidate)??null:null,
  status:present?"IN_PROGRESS":"NOT_STARTED",database_dependency:null,test_path:null,commit_sha:null,
  deployment_receipt:null,live_acceptance_evidence:null,blocker:null,stages:{implementation:present?"IN_PROGRESS":"NOT_STARTED",tests:"NOT_STARTED",independent_review:"NOT_STARTED",integration:"NOT_STARTED",migration:"NOT_STARTED",deployment:"NOT_STARTED",live_acceptance:"NOT_STARTED"}};
});
const round5=JSON.parse(readFileSync(resolve(dir,"round5-requirements.json"),"utf8"));
const round10=JSON.parse(readFileSync(resolve(dir,"round10-owner-requirements.json"),"utf8"));
for(const item of [...round5,...round10]){
  rows.push({...item,shopify_reference:null,tool_name:null,existing_implementation:null,handler_path:null,backend_service:null,frontend_interface:null,mcp_tool:null,status:"NOT_STARTED",database_dependency:null,test_path:null,review_evidence:null,commit_sha:null,integration_evidence:null,migration_evidence:null,deployment_receipt:null,live_acceptance_evidence:null,blocker:null,stages:{implementation:"NOT_STARTED",tests:"NOT_STARTED",independent_review:"NOT_STARTED",integration:"NOT_STARTED",migration:"NOT_STARTED",deployment:"NOT_STARTED",live_acceptance:"NOT_STARTED"}});
}
const r5Evidence=JSON.parse(readFileSync(resolve(dir,"round5-source-candidates.v1.json"),"utf8").replace(/^\uFEFF/,""));
for(const [id,e] of Object.entries(r5Evidence)){
 const r=rows.find(x=>x.requirement_id===id);
 assert.ok(r&&id.startsWith("R5-"),id);
 for(const k of ["backend_service","frontend_interface","test_path"])if(e[k])assert.ok(existsSync(resolve(root,e[k])),e[k]);
 if(e.mcp_tool)assert.ok(names.has(e.mcp_tool),e.mcp_tool);
 for(const k of ["backend_service","frontend_interface","mcp_tool","test_path"])if(e[k])r[k]=e[k];
 r.existing_implementation="Partial source evidence: "+e.scope;
 r.status="IN_PROGRESS";
 r.stages.implementation="IN_PROGRESS";
}
const expectedCount=760+round5.length+round10.length;
assert.equal(rows.length,expectedCount);
assert.equal(new Set(rows.map(r=>r.requirement_id)).size,expectedCount);
for(const r of rows)for(const k of ["backend_service","frontend_interface","mcp_tool","review_evidence","integration_evidence","migration_evidence","next_executable_task"])if(!(k in r))r[k]=k==="next_executable_task"?"Inspect authoritative existing implementation, establish evidence and complete assigned scope.":null;
const target=resolve(dir,"requirements.json");
if(existsSync(target)){
  const prior=JSON.parse(readFileSync(target,"utf8"));
  // Flatten the initial PowerShell import representation; preserve recorded evidence, never promote by name.
  const prev=new Map(prior.flat(Infinity).filter(r=>r && r.requirement_id).map(r=>[r.requirement_id,r]));
  for (const r of rows) {
    const old=prev.get(r.requirement_id);
    if(!old)continue;
    for(const k of ["database_dependency","test_path","commit_sha","deployment_receipt","live_acceptance_evidence","blocker","stages","backend_service","frontend_interface","mcp_tool","review_evidence","integration_evidence","migration_evidence","next_executable_task","execution_plan"]) if(old[k]!=null && !(r5Evidence[r.requirement_id]?.[k]))r[k]=old[k];
    if(r.existing_implementation && r.stages.implementation==="NOT_STARTED")r.stages.implementation="IN_PROGRESS";
    if(["IN_PROGRESS","CODED","TESTED","REVIEWED","MERGED","DEPLOYED","LIVE_VERIFIED","BLOCKED"].includes(old.status))r.status=old.status;
  }
}
writeFileSync(target, JSON.stringify(rows,null,2)+"\n");
console.log(JSON.stringify({named:rows.filter(r=>r.tool_name).length,narrative:rows.filter(r=>!r.tool_name).length,candidates:rows.filter(r=>r.existing_implementation).length,unique:rows.length,manifest:names.size}));
