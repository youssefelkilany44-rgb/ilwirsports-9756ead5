import { describe, expect, it } from "vitest";
import {
  buildOmniRegistry, getVisibleOmniTools, composeOmniDomainModules, type OmniRuntimeTool,
} from "@/lib/mcp/domains/registry";

const sample=(name:string,readOnly=true) => ({
  name,title:name,description:"A safe and documented operation",
  inputSchema:{},annotations:{readOnlyHint:readOnly},
  handler:()=>({content:[{type:"text",text:"ok"}]}),
});
describe("OmniCommerce MCP registry: fail closed and self-documenting",()=>{
  it("rejects duplicate tool names across legacy and domain modules",()=>{
    expect(()=>buildOmniRegistry([sample("echo"),sample("echo")] as any))
      .toThrow(/duplicate/i);
  });
  it("rejects malformed tool names and missing descriptions",()=>{
    expect(()=>buildOmniRegistry([sample("../sql")] as any)).toThrow(/invalid tool name/i);
    expect(()=>buildOmniRegistry([{...sample("valid"),description:""}] as any))
      .toThrow(/description/i);
  });
  it("preserves existing tool order and never invents business implementations",()=>{
    const a=buildOmniRegistry([sample("echo"),sample("admin_select"),sample("get_my_profile")] as any);
    expect(a.map(x=>x.name)).toEqual(["echo","admin_select","get_my_profile"]);
  });
  it("hides all admin and merchant tools from signed-in customer discovery",()=>{
    const a=buildOmniRegistry([
      sample("echo"),sample("admin_select"),sample("store_manage_kit_prices",false),
      sample("get_my_profile"),sample("host_delete_session",false),
      sample("omni_discover_capabilities"),
    ] as any);
    const visible=getVisibleOmniTools(a,{authenticated:true,staffRole:null});
    expect(visible.map(x=>x.name)).toEqual(["echo","get_my_profile","omni_discover_capabilities"]);
  });
  it("does not confuse a store manager with an administrator",()=>{
    const a=buildOmniRegistry([
      sample("admin_select"),sample("store_manage_kit_prices",false),
      sample("get_my_profile"),
    ] as any);
    const visible=getVisibleOmniTools(a,{authenticated:true,staffRole:"store_manager"});
    expect(visible.map(x=>x.name)).toEqual(["store_manage_kit_prices","get_my_profile"]);
  });
  it("rejects future cross-domain ownership and unconfirmed financial tools",()=>{
    const highRisk={tool:sample("quote_money",false),domain:"merchant",
      audience:["admin"],enforcement:"handler",risk:"financial",
      confirmation:"none",idempotency:"provider_ref",ownerLane:"agent2",
      version:"1.0.0",description:"Money operation"};
    expect(()=>composeOmniDomainModules([{
      domain:"merchant",version:"1.0.0",tools:[highRisk],
    }] as any)).toThrow(/confirmation/);
    expect(()=>composeOmniDomainModules([{
      domain:"buyer",version:"1.0.0",tools:[{...highRisk,confirmation:"signed_one_use"}],
    }] as any)).toThrow(/domain mismatch/);
  });
  it("never grants discovery by privileged-looking or developer prefixes",()=>{
    const a=buildOmniRegistry(["omni_future_admin","staff_unknown","host_unknown","admin_unknown",
      "staff_club_action","staff_flex_match_action"].map(n=>sample(n,false)) as any);
    expect(getVisibleOmniTools(a,{authenticated:false,staffRole:null})).toEqual([]);
    expect(getVisibleOmniTools(a,{authenticated:true,staffRole:"store_manager"}).map(x=>x.name)).toEqual(["staff_club_action"]);
    expect(getVisibleOmniTools(a,{authenticated:true,staffRole:"tournament_manager"}).map(x=>x.name)).toEqual(["staff_club_action","staff_flex_match_action"]);
    expect(a[0].risk).toBe("unknown");
  });
  it("retains explicit financial risk, audience and confirmation on composed tools",()=>{
    const tool=sample("future_payment",false);
    const tools=composeOmniDomainModules([{domain:"merchant",version:"1.0.0",tools:[{
      tool,domain:"merchant",audience:["admin"],enforcement:"handler",risk:"financial",
      confirmation:"signed_one_use",idempotency:"provider_ref",ownerLane:"agent2",
      version:"1.0.0",description:"Payment contract",
    }]}] as any);
    const a=buildOmniRegistry(tools);
    expect(a[0]).toMatchObject({risk:"financial",confirmation:"signed_one_use",audience:["admin"]});
    expect(getVisibleOmniTools(a,{authenticated:true,staffRole:"store_manager"})).toEqual([]);
    expect(getVisibleOmniTools(a,{authenticated:true,staffRole:"admin"})).toHaveLength(1);
  });
  it("allows only explicitly safe public metadata in anonymous discovery",()=>{
    const a=buildOmniRegistry([sample("echo"),sample("admin_select"),
      sample("find_sessions"),sample("get_my_profile")] as any);
    const visible=getVisibleOmniTools(a,{authenticated:false,staffRole:null});
    expect(visible.map(x=>x.name)).toEqual(["echo"]);
    expect(getVisibleOmniTools(a,{authenticated:true,staffRole:null}).map(x=>x.name))
      .toContain("find_sessions");
  });
});
