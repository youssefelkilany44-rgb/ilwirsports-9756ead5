// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";
import { defineMcp } from "@lovable.dev/mcp-js";
import { createTanStackMcpHandler, createTanStackListToolsHandler } from "@lovable.dev/mcp-js/stacks/tanstack";
import mcp from "@/lib/mcp/index";
import { LEGACY_POLICIES } from "@/lib/mcp/domains/legacy-policies";
import { omniRegisteredSnapshot, getVisibleOmniTools } from "@/lib/mcp/domains/registry";
import { readFileSync } from "node:fs";
afterEach(()=>vi.unstubAllEnvs());

describe("full actual Omni MCP registry, not a one-tool transport fixture",()=>{
  it("matches source names, exact audience policy and manifest names",()=>{
    const names=mcp.tools.map(t=>t.name).sort();
    const manifest=JSON.parse(readFileSync(".lovable/mcp/manifest.json","utf8"));
    expect(names).toEqual(manifest.mcp.tools.map((t:{name:string})=>t.name).sort());
    expect(names).toEqual([...LEGACY_POLICIES.keys(), "store_get_release_status"].sort());
    expect(omniRegisteredSnapshot().filter(t=>t.access==="unclassified")).toEqual([]);
  });
  it("all tool definitions register, initialize, list and Echo with isolated SDK",async()=>{
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","");
    vi.stubEnv("LOVABLE_API_KEY","");
    // Deliberately isolated local definition; production auth is NOT modified.
    const server=defineMcp({...mcp,auth:undefined,metrics:false});
    const route=createTanStackMcpHandler(server,{resourcePath:"/mcp"});
    const sdkList=createTanStackListToolsHandler(server,{resourcePath:"/mcp"});
    const listing=await sdkList({request:new Request("https://ilwirsports.app/.mcp/list-tools")});
    expect(listing.status).toBe(200);
    const extracted=await listing.json();
    const manifest=JSON.parse(readFileSync(".lovable/mcp/manifest.json","utf8"));
    expect(extracted.tools).toEqual(manifest.mcp.tools);
    const invoke=async(method:string,params:unknown)=>{
      const response=await route({request:new Request("https://ilwirsports.app/mcp",{
        method:"POST",headers:{"content-type":"application/json","accept":"application/json, text/event-stream","mcp-protocol-version":"2025-06-18"},
        body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),
      })});
      const raw=await response.text();
      expect(response.status,raw.slice(0,500)).toBe(200);
      return JSON.parse(raw.startsWith("event:")||raw.startsWith("data:")?raw.split("\n").find(x=>x.startsWith("data:"))!.slice(5).trim():raw);
    };
    const init=await invoke("initialize",{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"local-full-registry",version:"1"}});
    expect(init.result.serverInfo.name).toBe(mcp.name);
    const list=await invoke("tools/list",{});
    expect(list.result.tools.map((t:{name:string})=>t.name).sort()).toEqual(mcp.tools.map(t=>t.name).sort());
    const echo=await invoke("tools/call",{name:"echo",arguments:{text:"full-registry-local-probe"}});
    expect(echo.result.content).toEqual([{type:"text",text:"full-registry-local-probe"}]);
  });
  it("role discovery maps multiple verified roles and keeps ownership-gated tools separate",()=>{
    const cat=omniRegisteredSnapshot();
    const customer=getVisibleOmniTools(cat,{authenticated:true,staffRole:null}).map(t=>t.name);
    expect(customer).toContain("host_create_session");
    expect(customer).not.toContain("host_get_roster");
    expect(customer).not.toContain("admin_select");
    const host=getVisibleOmniTools(cat,{authenticated:true,staffRole:null,isHost:true}).map(t=>t.name);
    expect(host).toContain("host_get_roster");
    const dual=getVisibleOmniTools(cat,{authenticated:true,staffRole:null,staffRoles:["store_manager","tournament_manager"]}).map(t=>t.name);
    expect(dual).toContain("store_list_orders");
    expect(dual).toContain("staff_flex_match_action");
    expect(dual).not.toContain("admin_select");
    const superAdmin=getVisibleOmniTools(cat,{authenticated:true,staffRole:"super_admin"}).map(t=>t.name);
    expect(superAdmin).toContain("admin_select");
  });
});
