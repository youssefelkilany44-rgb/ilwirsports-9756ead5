// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const state=vi.hoisted(()=>({role:"admin",authenticated:true,fail:false}));
vi.mock("@/lib/mcp/domains/principal.server",()=>({resolveVerifiedPrincipal:vi.fn(async()=>{
 if(state.fail)throw Error("private role detail");
 return {authenticated:true,staffRole:state.role||null,staffRoles:state.role?[state.role]:[],isHost:false};
})}));
vi.mock("@/lib/mcp/tools/_admin",()=>({
 errorResult:(message:string,code:string)=>({isError:true,structuredContent:{error:{message,code}}}),
 jsonResult:(value:unknown,key:string)=>({structuredContent:{[key]:value}}),
}));
import { registerOmniRuntimeTools } from "@/lib/mcp/domains/registry";
import component from "@/lib/mcp/tools/validate-component-schema";
import theme from "@/lib/mcp/tools/validate-theme";
import code from "@/lib/mcp/tools/validate-theme-codeblocks";
import workflow from "@/lib/mcp/tools/validate-workflow";
import { visualDocumentSchema, visualNodeSchema } from "@/lib/store/visual-page";
import { HomepageSectionSchema } from "@/lib/store/homepage-theme";
import { workflowCommand, validateConfig } from "@/lib/omni-workflow-policy";
const never=vi.fn(()=>{throw Error("target called");});
const fixture=(name:string)=>({name,description:"protected fixture",inputSchema:{},handler:never});
const ctx=()=>({isAuthenticated:()=>state.authenticated}) as any;
const id="00000000-0000-4000-8000-000000000001";
const second="00000000-0000-4000-8000-000000000002";
const node={id,parentId:null,kind:"rich_text",settings:{heading:"Test"}};
const doc={title:"Test page",nodes:[node]};
const command={op:"create",request_id:id,body:{name:"Test",trigger:"product.published",condition:"product_public",actions:["article_research"]}};
async function check(t:any,args:unknown){
 const r=await t.handler(args,ctx());const result=r.structuredContent.result;
 expect(t.outputSchema.result.safeParse(result).success).toBe(true);
 expect(result.executed).toBe(false);expect(never).not.toHaveBeenCalled();
 return result;
}
beforeEach(()=>{
 Object.assign(state,{role:"admin",authenticated:true,fail:false});never.mockClear();
 registerOmniRuntimeTools([fixture("store_visual_page_mutate"),fixture("store_manage_workflow"),component,theme,code,workflow] as any);
});
describe("Spec038 authoritative domain validation",()=>{
 it.each([node,{...node,settings:{image:"https://example.invalid/a.png",alt:"photo"}},{...node,settings:{javascript:"alert(1)"}},{...node,kind:"unsupported"}])("matches visual node contract %j",async input=>{
  expect((await check(component,{kind:"visual_node",payload_json:JSON.stringify(input)})).valid).toBe(visualNodeSchema.safeParse(input).success);
 });
 it.each([{kind:"rich_text",payload:{body:"Test"}},{kind:"hero_banner",payload:{image_url:"javascript:alert(1)"}},{kind:"scheduled",payload:{}},{kind:"countdown",status:"scheduled",payload:{}}])("matches homepage contract %j",async input=>{
  expect((await check(component,{kind:"homepage_section",payload_json:JSON.stringify(input)})).valid).toBe(HomepageSectionSchema.safeParse(input).success);
 });
 it.each([doc,{title:"Test",nodes:[node,node]},{title:"Test",nodes:[{...node,kind:"group",parentId:second},{...node,id:second,kind:"group",parentId:id}]},{title:"Test",nodes:[{...node,settings:{image:"https://example.invalid/a.png"}}]}])("matches full document contract %j",async input=>{
  expect((await check(theme,{payload_json:JSON.stringify(input),require_publishable:false})).valid).toBe(visualDocumentSchema.safeParse(input).success);
 });
 it("distinguishes schema-valid drafts from publish readiness",async()=>{
  expect((await check(theme,{payload_json:JSON.stringify({title:"Draft"}),require_publishable:false})).valid).toBe(true);
  expect((await check(theme,{payload_json:JSON.stringify({title:"Draft"}),require_publishable:true})).valid).toBe(false);
  expect((await check(theme,{payload_json:JSON.stringify(doc),require_publishable:true})).valid).toBe(true);
  expect((await check(theme,{payload_json:JSON.stringify({...doc,title:"[QA] private"}),require_publishable:true})).valid).toBe(false);
 });
 it("rejects executable languages and validates actual JSON instead",async()=>{
  for(const language of ["javascript","html","css","liquid"]){
   const r=await check(code,{language,kind:"visual_document",code:"private executable content"});
   expect(r.issues[0].code).toBe("unsupported_executable_code");expect(JSON.stringify(r)).not.toContain("private executable content");
  }
  expect((await check(code,{language:"json",kind:"visual_document",code:JSON.stringify(doc)})).valid).toBe(true);
 });
 it.each([command,{...command,body:{...command.body,trigger:"daily"}},{...command,body:{...command.body,actions:["send_money"]}},{op:"list"},{op:"activate",request_id:id,body:{id:second,version:2}}])("matches workflow command and policy %j",async input=>{
  const parsed=workflowCommand.safeParse(input);
  const expected=parsed.success&&parsed.data.op!=="list"&&((parsed.data.op!=="create"&&parsed.data.op!=="edit")||validateConfig(parsed.data.body));
  expect((await check(workflow,{payload_json:JSON.stringify(input)})).valid).toBe(expected);
 });
 it("rejects unsafe JSON without echoing input",async()=>{
  const r=await check(theme,{payload_json:'{"__proto__":{"private":"secret"}}',require_publishable:false});
  expect(r.issues[0].code).toBe("unsafe_property");expect(JSON.stringify(r)).not.toContain("secret");
 });
 it("all tools deny customer, anonymous and role lookup failures",async()=>{
  for(const [t,args] of [[component,{kind:"visual_node",payload_json:"{}"}],[theme,{payload_json:"{}",require_publishable:false}],[code,{language:"json",kind:"visual_document",code:"{}"}],[workflow,{payload_json:"{}"}]] as const){
   state.role="";expect((await (t as any).handler(args,ctx())).structuredContent.error.code).toBe("not_found");
   state.authenticated=false;expect((await (t as any).handler(args,ctx())).structuredContent.error.code).toBe("unauthenticated");
   state.authenticated=true;state.fail=true;expect((await (t as any).handler(args,ctx())).structuredContent.error.code).toBe("backend_unavailable");state.fail=false;
  }
 });
});