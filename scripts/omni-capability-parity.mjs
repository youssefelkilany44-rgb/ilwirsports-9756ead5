import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const root=resolve(import.meta.dirname,".."), dir=resolve(root,"specs/038-omnicommerce");
const read=p=>JSON.parse(readFileSync(resolve(root,p),"utf8").replace(/^\uFEFF/,""));
const requirements=read("specs/038-omnicommerce/requirements.json");
const evidence=read("docs/omnicommerce/tool-evidence.v1.json");
const tools=new Map(evidence.tools.map(t=>[t.name,t]));
const references={
  merchant:{url:"https://shopify.dev/docs/api/admin-graphql/2026-10",surface:"Admin GraphQL API; not an MCP tool catalog"},
  storefront:{url:"https://shopify.dev/docs/agents/ucp",surface:"UCP storefront commerce; not merchant administration"},
  themes:{url:"https://shopify.dev/docs/storefronts/themes",surface:"Theme architecture; not a merchant MCP CRUD contract"},
  accounts:{url:"https://shopify.dev/docs/apps/build/customer-accounts-mcp",surface:"Customer Accounts MCP; not merchant CRM"},
  webmcp:{url:"https://shopify.dev/docs/apps/build/storefronts/webmcp",surface:"Browser commerce interface; distinct from merchant API"}
};
const rows=requirements.filter(r=>r.tool_name).map(r=>{
  const match=r.existing_implementation?.match(/^Candidate source registration: ([a-z0-9_]+);/);
  const t=match&&tools.get(match[1]);
  if(match)assert.ok(t,"missing tool evidence "+match[1]);
  const domain=Number(r.master_spec_section.match(/Domain (\d+)/)?.[1]||0);
  const reference=domain===10?"storefront":domain===6?"themes":domain===14?"accounts":"merchant";
  return {requirement_id:r.requirement_id,domain,proposed_ilwir_name:r.tool_name,
    owner:r.assigned_agent,comparison_surface:reference,official_shopify_tool_equivalence:"NOT_ESTABLISHED",
    candidate:t?{name:t.name,source:"src/lib/mcp/tools/"+t.file,source_sha256:t.source_sha256,input_schema_sha256:t.input_schema_sha256,output_schema_sha256:t.output_schema_sha256,policy:t.policy,scope:r.existing_implementation}:null,
    implementation_state:t?"CANDIDATE_SOURCE_MATCH":"UNMAPPED",live_acceptance:"NOT_VERIFIED"};
});
assert.equal(rows.length,484);
assert.equal(new Set(rows.map(r=>r.requirement_id)).size,484);
for(const r of rows)if(r.candidate)assert.ok(existsSync(resolve(root,r.candidate.source)),r.candidate.source);
const matrix={version:1,scope:"484 owner-proposed named requirements; 294 narrative and Round 5 obligations remain in requirements.json",warning:"Source candidates are not official Shopify MCP tools, semantic parity, permission acceptance, deployment or live verification. Reference categories are starting points, not proof of operation-level parity.",references,rows};
const out=JSON.stringify(matrix,null,2)+"\n";
const target=resolve(dir,"capability-parity.v1.json");
if(process.argv.includes("--check"))assert.equal(readFileSync(target,"utf8"),out,"matrix stale");
else writeFileSync(target,out);
console.log(JSON.stringify({rows:rows.length,mapped:rows.filter(r=>r.candidate).length,unmapped:rows.filter(r=>!r.candidate).length,liveVerified:0}));
