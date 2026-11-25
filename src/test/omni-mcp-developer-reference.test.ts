// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
const role = vi.hoisted(()=>({staff:"",authenticated:true,fail:false}));
vi.mock("@/lib/mcp/domains/principal.server",()=>({resolveVerifiedPrincipal:vi.fn(async()=>{
 if(role.fail)throw Error("private backend failure");
 return {authenticated:true,staffRole:role.staff||null,staffRoles:role.staff?[role.staff]:[],isHost:false};
})}));
vi.mock("@/lib/mcp/tools/_admin",()=>({
 errorResult:(message:string,code:string)=>({isError:true,structuredContent:{error:{message,code}}}),
 jsonResult:(data:unknown,key:string)=>({structuredContent:{[key]:data}}),
}));
import { registerOmniRuntimeTools } from "@/lib/mcp/domains/registry";
import search from "@/lib/mcp/tools/search-docs-chunks";
import fetchDoc from "@/lib/mcp/tools/fetch-full-docs";
import schema from "@/lib/mcp/tools/introspect-store-schema";
import learn from "@/lib/mcp/tools/learn-ilwir-api";
import version from "@/lib/mcp/tools/get-api-version";
import deprecations from "@/lib/mcp/tools/get-deprecations";
import examples from "@/lib/mcp/tools/get-tool-examples";
import echo from "@/lib/mcp/tools/echo";
const never=vi.fn(()=>{throw Error("target executed");});
const ctx=()=>({isAuthenticated:()=>role.authenticated}) as any;
const result=async(t:any,input:unknown)=>await t.handler(input,ctx());
const data=(r:any)=>r.structuredContent.result;
const fixture=(name:string,shape:Record<string,z.ZodTypeAny>)=>({name,description:"restricted fixture",inputSchema:shape,handler:never,annotations:{readOnlyHint:true}});
beforeEach(()=>{
 Object.assign(role,{staff:"",authenticated:true,fail:false});never.mockClear();
 registerOmniRuntimeTools([{...echo,handler:never},fixture("admin_select",{table:z.string()}),search,fetchDoc,schema,learn,version,deprecations,examples] as any);
});
describe("Spec038 registered developer reference",()=>{
 it("searches real visible descriptions and returns stable IDs",async()=>{
  const r=data(await result(search,{query:"echo input",limit:5}));
  expect(r.items.map((x:any)=>x.id)).toEqual(["tool:echo"]);
  expect(r.items[0].input_fields).toEqual(["text"]);
  expect(r.total).toBe(1);
 });
 it("limits results and filters domains",async()=>{
  const r=data(await result(search,{query:"tool",domain:"developer",limit:1}));
  expect(r.items).toHaveLength(1);expect(r.truncated).toBe(true);
 });
 it("fetches exact generated schema and reports undeclared outputs truthfully",async()=>{
  const r=data(await result(fetchDoc,{id:"tool:echo"}));
  expect(JSON.parse(r.input_schema_json).properties.text.type).toBe("string");
  expect(r.output_schema_json).toBeNull();
  const s=data(await result(schema,{name:"echo"}));
  expect(s.input_schema_json).toBe(r.input_schema_json);
  expect(never).not.toHaveBeenCalled();
 });
 it("does not disclose hidden or missing tools through any reference path",async()=>{
  for(const [t,key,prefix] of [[fetchDoc,"id","tool:"],[schema,"name",""],[examples,"name",""]] as const){
   expect(await result(t,{[key]:prefix+"admin_select"})).toEqual(await result(t,{[key]:prefix+"unknown"}));
  }
  expect(data(await result(search,{query:"admin_select",limit:10})).total).toBe(0);
 });
 it("fails closed on mismatched manifest fields",async()=>{
  role.staff="admin";
  const r=await result(schema,{name:"admin_select"});
  expect(r.structuredContent.error.code).toBe("backend_unavailable");
  expect(JSON.stringify(r)).not.toContain("manifest drift");
 });
 it("validates curated examples and never runs target handlers",async()=>{
  const r=data(await result(examples,{name:"echo"}));
  expect(r.coverage).toBe("validated_examples");
  expect(JSON.parse(r.examples_json[0])).toEqual({text:"connection-check"});
  expect(never).not.toHaveBeenCalled();
 });
 it("returns real version and explicit compatibility limitations",async()=>{
  expect(data(await result(learn,{})).merchant_resource).toBe("https://ilwirsports.app/mcp");
  expect(data(await result(version,{})).contract_version).toBe("1.0.0");
  expect(data(await result(deprecations,{})).known_deprecations).toEqual([]);
 });
 it("fails closed for missing authentication and failed role lookup",async()=>{
  for(const t of [search,fetchDoc,schema,learn,version,deprecations,examples]){
   role.authenticated=false;
   expect((await result(t,{})).structuredContent.error.code).toBe("unauthenticated");
   role.authenticated=true;role.fail=true;
   expect((await result(t,{})).structuredContent.error.code).toBe("backend_unavailable");
   role.fail=false;
  }
 });
});
