// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
const state=vi.hoisted(()=>({role:"store_manager",authenticated:true,fail:false}));
vi.mock("@/lib/mcp/domains/principal.server",()=>({resolveVerifiedPrincipal:vi.fn(async()=>{
 if(state.fail)throw Error("private failure");
 return {authenticated:true,staffRole:state.role||null,staffRoles:state.role?[state.role]:[],isHost:false};
})}));
vi.mock("@/lib/mcp/tools/_admin",()=>({
 errorResult:(message:string,code:string)=>({isError:true,structuredContent:{error:{message,code}}}),
 jsonResult:(value:unknown,key:string)=>({structuredContent:{[key]:value}}),
}));
import { registerOmniRuntimeTools } from "@/lib/mcp/domains/registry";
import tool from "@/lib/mcp/tools/validate-store-schema";
import { parseProductCreateInput } from "@/lib/store/product-contract";
const never=vi.fn(()=>{throw Error("mutation invoked");});
const ctx=()=>({isAuthenticated:()=>state.authenticated}) as any;
const call=(input:unknown)=>tool.handler({payload_json:JSON.stringify(input)},ctx()) as Promise<any>;
beforeEach(()=>{
 Object.assign(state,{role:"store_manager",authenticated:true,fail:false});never.mockClear();
 registerOmniRuntimeTools([{name:"store_create_product_draft",description:"product draft",inputSchema:{title:z.string()},handler:never},tool] as any);
});
describe("Canonical merchant product contract preflight",()=>{
 it.each([
 {title:"Fixture",price_cents:100},
 {title:"Fixture",product_kind:"digital_download",billing_model:"free"},
 {title:"Fixture",billing_model:"free",price_cents:10},
 {title:"Fixture",billing_model:"one_time"},
 {title:"Fixture",product_kind:"external_link",external_url:"http://example.invalid",price_cents:100},
 {title:"Fixture",product_kind:"power_up",power_up:{multiplier:2,duration_hours:24},price_cents:100},
 {title:"Fixture",product_kind:"power_up",power_up:{multiplier:99,duration_hours:24},price_cents:100},
 {title:"Fixture",billing_model:"subscription",price_cents:100},
 {title:"Fixture",currency:"BTC",price_cents:100},
 {title:"Fixture",price_cents:100,external_url:"https://example.invalid"},
 ])("matches canonical product contract for %j",async input=>{
  const r=await call(input);
  expect(r.structuredContent.result.valid).toBe(parseProductCreateInput(input).ok);
  expect(r.structuredContent.result.executed).toBe(false);
  expect(tool.outputSchema?.result.safeParse(r.structuredContent.result).success).toBe(true);
  expect(never).not.toHaveBeenCalled();
 });
 it("denies customers and unauthenticated callers",async()=>{
  state.role="";
  expect((await call({title:"Fixture",price_cents:100})).structuredContent.error.code).toBe("not_found");
  state.authenticated=false;
  expect((await call({})).structuredContent.error.code).toBe("unauthenticated");
 });
 it("fails closed and hides backend errors",async()=>{
  state.fail=true;const r=await call({});
  expect(r.structuredContent.error.code).toBe("backend_unavailable");expect(JSON.stringify(r)).not.toContain("private failure");
 });
 it("rejects unsafe and unknown fields without returning supplied content",async()=>{
  const r=await call({title:"Fixture",price_cents:100,private_field:"PRIVATE"});
  expect(r.structuredContent.result.valid).toBe(false);expect(JSON.stringify(r)).not.toContain("private_field");expect(JSON.stringify(r)).not.toContain("PRIVATE");
  const unsafe=await tool.handler({payload_json:'{"__proto__":{"polluted":true}}'},ctx()) as any;
  expect(unsafe.structuredContent.result.issues[0].code).toBe("unsafe_property");
 });
});