import test from "node:test";
import assert from "node:assert/strict";
import {collectInventory,currentInventory} from "./omni-mcp-inventory.mjs";
const policy='const CUSTOMER=["customer"] as const; add(["echo"],{domain:"customer",access:"customer",authority:"ctx",resource_scope:"own",audience:CUSTOMER});';
const source='export default defineTool({name:"echo",description:"test",handler:async()=>({})});';
const fixture=()=>({indexSource:'import echo from "./tools/echo"; // import phantom from "./tools/phantom";\nwrapTools([echo]);',readTool:()=>source,files:["echo.ts"],manifest:{mcp:{tools:[{name:"echo",description:"test",inputSchema:{type:"object"}}]}},policySource:policy});
test("exact names and explicit audience; no comment phantom",()=>{const x=collectInventory(fixture());assert.deepEqual(x.problems,[]);assert.deepEqual(x.tools[0].policy.audience,["customer"]);});
test("equal count substituted name fails",()=>{const f=fixture();f.manifest.mcp.tools[0].name="other";assert.match(collectInventory(f).problems.join("\n"),/missing manifest tool: echo/);});
test("duplicate registration fails",()=>{const f=fixture();f.indexSource=f.indexSource.replace("[echo]","[echo,echo]");assert.match(collectInventory(f).problems.join("\n"),/duplicate registrations/);});
test("missing policy fails",()=>{const f=fixture();f.policySource="";assert.match(collectInventory(f).problems.join("\n"),/missing explicit audience policy/);});
test("duplicate policy fails",()=>{const f=fixture();f.policySource+=policy.slice(policy.indexOf("add("));assert.match(collectInventory(f).problems.join("\n"),/duplicate policy/);});
test("orphan source fails",()=>{const f=fixture();f.files.push("other.ts");assert.match(collectInventory(f).problems.join("\n"),/orphan tool/);});
test("missing schema fails",()=>{const f=fixture();delete f.manifest.mcp.tools[0].inputSchema;assert.match(collectInventory(f).problems.join("\n"),/missing object input schema/);});

const registration='tool:release,domain:"merchant",version:"1.0.0",audience:["admin","super_admin"],enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",ownerLane:"agent5",description:"Read release evidence"';
const domain=`import release from "../tools/echo"; export const operations={domain:"merchant",version:"1.0.0",tools:[{${registration}}]} as const;`;
function composedFixture(domainSource=domain){
  const f=fixture();
  f.indexSource='import echo from "./tools/echo"; import { composeOmniDomainModules as compose } from "./domains/registry"; import { operations as owned } from "./domains/ops"; compose([owned]); wrapTools([echo]);';
  f.readTool=()=>source.replace('description:"test",','description:"test",annotations:{readOnlyHint:true},');
  f.manifest.mcp.tools[0].annotations={readOnlyHint:true};
  f.readDomain=file=>{assert.equal(file,"ops.ts");return domainSource;};
  return f;
}
const problems=f=>collectInventory(f).problems.join("\n");

test("composed named-export aliases override legacy using exact source identity",()=>{
  const result=collectInventory(composedFixture());
  assert.deepEqual(result.problems,[]);
  assert.deepEqual(result.tools[0].policy,{domain:"merchant",access:"staff",authority:"handler",resource_scope:"handler",audience:["admin","super_admin"]});
  assert.equal(result.tools[0].live_acceptance,"not_verified");
  assert.equal(result.tools[0].confirmation_contract,"handler_specific_review_required");
});
test("a composed registration requires no fabricated legacy fallback",()=>{
  const f=composedFixture();f.policySource="";
  assert.deepEqual(collectInventory(f).problems,[]);
  assert.deepEqual(collectInventory(f).tools[0].policy.audience,["admin","super_admin"]);
});
test("only composed modules count; unused imports do not override legacy",()=>{
  const f=composedFixture();f.indexSource=f.indexSource.replace('compose([owned]);','');
  f.readDomain=()=>{throw new Error("unused domain must not be read");};
  assert.deepEqual(collectInventory(f).problems,[]);
  assert.deepEqual(collectInventory(f).tools[0].policy.audience,["customer"]);
  f.policySource="";assert.match(problems(f),/missing explicit audience policy: echo/);
});
test("local const spreads and pure object-returning helpers preserve source order",()=>{
  const body=`import release from "../tools/echo";
    const audience=["customer"] as const;
    const base={domain:"merchant",audience,enforcement:"handler",ownerLane:"agent3",version:"1.0.0"} as const;
    const read=(tool: unknown,description: string)=>({...base,tool,audience:["admin","super_admin"],risk:"read",confirmation:"none",idempotency:"read_only",description} as const);
    export const operations={domain:"merchant",version:"1.0.0",tools:[read(release,"Read actual tool")]} as const;`;
  const result=collectInventory(composedFixture(body));
  assert.deepEqual(result.problems,[]);
  assert.deepEqual(result.tools[0].policy.audience,["admin","super_admin"]);
});
test("helper parameters do not dynamically shadow top-level constant initializers",()=>{
  const body=`import release from "../tools/echo";
    const audience=["admin"] as const;
    const base={domain:"merchant",audience,enforcement:"handler",ownerLane:"agent3",version:"1.0.0"} as const;
    const read=(audience:readonly string[])=>({...base,tool:release,risk:"read",confirmation:"none",idempotency:"read_only",description:"Lexical scope"} as const);
    export const operations={domain:"merchant",version:"1.0.0",tools:[read(["customer"])]} as const;`;
  const result=collectInventory(composedFixture(body));
  assert.deepEqual(result.problems,[]);
  assert.deepEqual(result.tools[0].policy.audience,["admin"]);
});
for(const [audience,access] of [[['anonymous','customer'],'public'],[['customer'],'customer'],[['host','admin'],'host'],[['admin','super_admin'],'staff']]){
  test("explicit access follows runtime precedence: "+access,()=>{
    const f=composedFixture(domain.replace('["admin","super_admin"]',JSON.stringify(audience)));
    const result=collectInventory(f);assert.deepEqual(result.problems,[]);
    assert.equal(result.tools[0].policy.access,access);
  });
}
test("same public name from a different imported source cannot inherit policy",()=>{
  const f=composedFixture(domain.replace('../tools/echo','../tools/substitute'));
  assert.match(problems(f),/unregistered domain tool identity: substitute.ts/);
});
test("a manufactured same-name object is not the registered tool identity",()=>{
  const f=composedFixture(domain.replace('tool:release','tool:{name:"echo"}'));
  assert.match(problems(f),/unregistered domain tool identity/);
});
test("a cloned tool cannot be treated as the same object",()=>{
  const f=composedFixture(domain.replace('tool:release','tool:{...release}'));
  assert.match(problems(f),/unresolved domain object spread/);
});
test("wrong named export and unsupported source imports fail closed",()=>{
  assert.match(problems(composedFixture(domain.replace('export const operations','export const other'))),/missing named module export/);
  assert.match(problems(composedFixture(domain.replace('../tools/echo','../services/echo'))),/unsupported domain import/);
});
test("a duplicate composed module fails even through two named aliases",()=>{
  const f=composedFixture();
  f.indexSource=f.indexSource.replace('operations as owned','operations as owned, operations as again').replace('compose([owned])','compose([owned,again])');
  assert.match(problems(f),/duplicate composed module/);
});
test("duplicate explicit tool registrations fail",()=>{
  const f=composedFixture(domain.replace(`tools:[{${registration}}]`,`tools:[{${registration}},{${registration}}]`));
  assert.match(problems(f),/duplicate domain tool identity/);
});
test("orphan legacy entries still fail when explicit policy exists",()=>{
  const f=composedFixture();f.policySource+='add(["orphan"],{domain:"customer",access:"customer",authority:"ctx",resource_scope:"own",audience:["customer"]});';
  assert.match(problems(f),/orphan policy: orphan/);
});
test("unreadable domain source cannot silently fall back to legacy",()=>{
  const f=composedFixture();f.readDomain=()=>{throw new Error("source unavailable");};
  assert.match(problems(f),/domain policy unresolved/);
});
for(const [from,to] of [
  ['audience:["admin","super_admin"]','audience:[]'],
  ['audience:["admin","super_admin"]','audience:["invented_role"]'],
  ['audience:["admin","super_admin"]','audience:["admin","admin"]'],
  ['enforcement:"handler"','enforcement:"unverified"'],
  ['risk:"read"','risk:"invented_risk"'],
  ['description:"Read release evidence"','description:""'],
])test("invalid explicit metadata is never ignored: "+to,()=>{
  assert.match(problems(composedFixture(domain.replace(from,to))),/incomplete explicit domain contract/);
});
test("module/domain mismatches and runtime risk constraints remain failures",()=>{
  assert.match(problems(composedFixture(domain.replace('tool:release,domain:"merchant"','tool:release,domain:"customer"'))),/domain registration mismatch/);
  assert.match(problems(composedFixture(domain.replace('risk:"read"','risk:"financial"'))),/high-risk domain tool lacks confirmation/);
  const anonymous=domain.replace('["admin","super_admin"]','["anonymous"]').replace('risk:"read"','risk:"reversible_write"');
  assert.match(problems(composedFixture(anonymous)),/anonymous domain tool is not read-only/);
  const f=composedFixture();f.manifest.mcp.tools[0].annotations.readOnlyHint=false;
  assert.match(problems(f),/domain read-only annotation mismatch/);
});
for(const replacement of [
  'if(false) compose([owned]);',
  'function configure(){compose([owned]);}',
  'const configure=compose; configure([owned]);',
  'compose([owned]); compose([owned]);',
  'const owners=[owned]; compose(owners);',
  'owned.tools.push({}); compose([owned]);',
])test("indirect, conditional or mutated composition is rejected: "+replacement,()=>{
  const f=composedFixture();f.indexSource=f.indexSource.replace('compose([owned]);',replacement);
  assert.notDeepEqual(collectInventory(f).problems,[]);
});
test("composition after wrapTools is rejected",()=>{
  const f=composedFixture();f.indexSource=f.indexSource.replace('compose([owned]); wrapTools([echo]);','wrapTools([echo]); compose([owned]);');
  assert.match(problems(f),/late domain composition/);
});
test("namespace and member composer access cannot silently use legacy policy",()=>{
  const f=composedFixture();
  f.indexSource=f.indexSource.replace('{ composeOmniDomainModules as compose }','* as registry').replace('compose([owned])','registry.composeOmniDomainModules([owned])');
  assert.match(problems(f),/unsupported domain registry import|indirect domain composition/);
});
for(const path of ['@/lib/mcp/domains/registry','./domains/policy-barrel']){
  test("unsupported aliased composer import fails before legacy fallback: "+path,()=>{
    const f=composedFixture();f.indexSource=f.indexSource.replace('"./domains/registry"',JSON.stringify(path));
    assert.match(problems(f),/unsupported domain composer import/);
  });
}
for(const append of ['operations.tools.push({});','operations.tools=[];','let changed=1;','const unsafe=runBusinessService();']){
  test("module mutation or unsupported execution fails: "+append,()=>{
    assert.match(problems(composedFixture(domain+append)),/domain policy unresolved/);
  });
}
test("helper calls require exact arity and a pure supported object expression",()=>{
  const helper='const make=(tool,description)=>({'+registration.replace('tool:release','tool')+'});';
  const f=composedFixture('import release from "../tools/echo";'+helper+'export const operations={domain:"merchant",version:"1.0.0",tools:[make(release)]};');
  assert.match(problems(f),/arity/);
  assert.match(problems(composedFixture(domain.replace('audience:["admin","super_admin"]','audience:loadAudience()'))),/unsupported.*domain call/);
});
test("malformed source is rejected before recovered AST can claim policy",()=>{
  const f=composedFixture();f.indexSource+=' const = ;';
  assert.match(problems(f),/invalid registry source/);
  assert.match(problems(composedFixture(domain+'const = ;')),/invalid domain source/);
});
test("current owner modules supply the real ops policy and all supported module forms",()=>{
  const inventory=currentInventory();assert.deepEqual(inventory.problems,[]);
  const byName=new Map(inventory.tools.map(tool=>[tool.name,tool]));
  assert.equal(inventory.tools.filter(tool=>tool.policy.authority==="handler"&&tool.policy.resource_scope==="handler").length,40);
  for(const name of ['store_get_release_status','store_adjust_inventory','store_get_page','store_media_library_get','store_get_brain_finance']){
    const tool=byName.get(name);assert.ok(tool,"registered owner tool missing: "+name);
    assert.equal(tool.policy.authority,"handler");assert.equal(tool.policy.resource_scope,"handler");
  }
  assert.deepEqual(byName.get('store_get_release_status').policy,{domain:"merchant",access:"staff",authority:"handler",resource_scope:"handler",audience:["store_manager","admin","super_admin"]});
  assert.deepEqual(byName.get('store_get_brain_finance').policy,{domain:"ai_operations",access:"staff",authority:"handler",resource_scope:"handler",audience:["admin","super_admin"]});
});
