import { beforeEach, describe, expect, it, vi } from "vitest";
const auth=vi.hoisted(()=>({role:"none" as string,authenticated:false,extraRoles:[] as string[],unverified:false}));
// Exercise the production requireStaff and STORE_ROLES, mocking only its RLS RPC.
vi.mock("@/lib/mcp/tools/_admin",()=>({
  supabaseForUser:()=>({rpc:vi.fn(async(_name:string,args:{_role:string})=>({
    data:auth.authenticated&&[auth.role,...auth.extraRoles].includes(args._role),error:null,
  }))}),
  requireAdmin:vi.fn(async()=>["admin","super_admin"].includes(auth.role)
    ? {ok:true,userId:"user"}:{ok:false,code:"forbidden",error:"Admin required"}),
  guardError:vi.fn((g)=>({isError:true,structuredContent:{error:{code:g.code}},
    content:[{type:"text",text:g.error}]})),
  errorResult:vi.fn((msg,code)=>({isError:true,structuredContent:{error:{code,message:msg}},
    content:[{type:"text",text:msg}]})),
  jsonResult:vi.fn((data,key)=>({content:[{type:"text",text:JSON.stringify(data)}],
    structuredContent:{[key]:data}})),
}));
vi.mock("@/lib/mcp/domains/principal.server",()=>({
  resolveVerifiedPrincipal:vi.fn(async()=>({
    authenticated:auth.authenticated&&!auth.unverified,
    staffRole:auth.role==="none"?null:auth.role,
    staffRoles:auth.role==="none"?[]:[auth.role,...auth.extraRoles],isHost:false,
  })),
}));
import discovery from "@/lib/mcp/tools/omni-discover-capabilities";
import guide from "@/lib/mcp/tools/omni-get-workflow-guide";
import playbook from "@/lib/mcp/tools/omni-get-error-playbook";
import { registerOmniRuntimeTools } from "@/lib/mcp/domains/registry";

const fake=(name:string)=>({name,title:name,description:"Safe domain tool information",
  annotations:{readOnlyHint:true},inputSchema:{},
  handler:()=>({content:[{type:"text",text:"ok"}]})});
const ctx=()=>({isAuthenticated:()=>auth.authenticated,
  getUserId:()=>auth.authenticated?"verified":null,
  getToken:()=>auth.authenticated?"test-token":null,getScopes:()=>[]}) as any;
// SDK's ShapeOutput includes optional Zod keys as explicit undefined fields.
function discover(input:Partial<Parameters<typeof discovery.handler>[0]>,
  context:Parameters<typeof discovery.handler>[1]){
  return discovery.handler({domain:undefined,query:undefined,cursor:undefined,
    limit:20,...input},context);
}
beforeEach(()=>{
  auth.role="none";auth.authenticated=false;auth.extraRoles=[];auth.unverified=false;
  registerOmniRuntimeTools(["echo","get_my_profile","admin_select",
    "store_manage_kit_prices","omni_discover_capabilities","omni_get_workflow_guide",
    "omni_get_error_playbook"].map(fake) as any);
});
describe("OmniCommerce Domain 5 registered tools and security",()=>{
  it("guest discovery requires authentication and does not expose merchant names",async()=>{
    const r=await discover({limit:40},ctx()) as any;
    expect(r.structuredContent.error.code).toBe("unauthenticated");
    expect(JSON.stringify(r)).not.toContain("admin_select");
  });
  it("authenticated customer sees only self and public tools",async()=>{
    auth.authenticated=true;
    const r=await discover({limit:40},ctx()) as any;
    expect(r.structuredContent.result.items.map((x:any)=>x.name)).toContain("get_my_profile");
    expect(JSON.stringify(r)).not.toContain("store_manage_kit_prices");
  });
  it("store manager sees merchant tools but not admin generic SQL",async()=>{
    auth.authenticated=true;auth.role="store_manager";
    const r=await discover({limit:40},ctx()) as any;
    expect(r.structuredContent.result.items.map((x:any)=>x.name)).toContain("store_manage_kit_prices");
    expect(JSON.stringify(r)).not.toContain("admin_select");
  });
  it("invalid cursor fails as structured invalid_input and skips pagination",async()=>{
    auth.authenticated=true;
    const r=await discover({cursor:"../../../../",limit:2},ctx()) as any;
    expect(r.isError).toBe(true);
    expect(r.structuredContent.error.code).toBe("invalid_input");
  });
  it("page cursors are bounded and make next page available",async()=>{
    auth.authenticated=true;
    const first=await discover({limit:2},ctx()) as any;
    expect(first.structuredContent.result.items).toHaveLength(2);
    const next=first.structuredContent.result.next_cursor;
    expect(next).toMatch(/^omni-v1:/);
    const second=await discover({cursor:next,limit:3},ctx()) as any;
    expect(second.structuredContent.result.complete).toBe(true);
    expect(new Set([...first.structuredContent.result.items,
      ...second.structuredContent.result.items].map((x:any)=>x.name)).size).toBe(5);
  });
  it("rejects cursor reuse after a filter or role change and impossible offsets",async()=>{
    auth.authenticated=true;
    const first=await discover({limit:2},ctx()) as any;
    const cursor=first.structuredContent.result.next_cursor;
    expect((await discover({limit:2,cursor,query:"echo"},ctx()) as any).isError).toBe(true);
    expect((await discover({limit:2,cursor:cursor.replace(/:[0-9]+$/,":99999")},ctx()) as any).isError).toBe(true);
    auth.authenticated=true;auth.role="store_manager";
    expect((await discover({limit:2,cursor},ctx()) as any).isError).toBe(true);
  });
  it("refuses merchant workflow for a customer without exposing internal tools",async()=>{
    auth.authenticated=true;
    const r=await guide.handler({workflow:"pricing_checkout"},ctx()) as any;
    expect(r.isError).toBe(true);
  });
  it("workflow guide reports only actual source-registered names",async()=>{
    auth.authenticated=true;auth.role="store_manager";
    const r=await guide.handler({workflow:"pricing_checkout"},ctx()) as any;
    const data=r.structuredContent.result;
    expect(data.registered_tools).toEqual(["store_manage_kit_prices"]);
    expect(data.unavailable_tools).toEqual([]);
    expect(JSON.stringify(data)).not.toContain("admin_payments_health");
    expect(JSON.stringify(data)).not.toMatch(/secret_key|password/i);
  });
  it("reconnect guidance includes staff health only after role verification",async()=>{
    registerOmniRuntimeTools(["echo","store_remote_health","omni_discover_capabilities"].map(fake) as any);
    const guest=await guide.handler({workflow:"oauth_reconnect"},ctx()) as any;
    expect(guest.structuredContent.result.registered_tools).not.toContain("store_remote_health");
    auth.authenticated=true;auth.role="store_manager";
    const manager=await guide.handler({workflow:"oauth_reconnect"},ctx()) as any;
    expect(manager.structuredContent.result.registered_tools).toContain("store_remote_health");
  });
  it("errors are pure guidance and timeout does not tell an agent to repeat a write",async()=>{
    const r=await playbook.handler({code:"timeout"},ctx()) as any;
    expect(r.structuredContent.result.retryable).toBe(false);
    expect(r.structuredContent.result.steps.join(" ")).toMatch(/status|receipt/);
  });
  it("declares output validation for all new tool surfaces",()=>{
    expect(discovery.outputSchema).toBeDefined();
    expect(guide.outputSchema).toBeDefined();
    expect(playbook.outputSchema).toBeDefined();
  });
});

describe("Round5 protected workflow guidance",()=>{
  it.each([
    ["media_library","store_media_library_list","admin"],["visual_page","store_visual_page_mutate","admin"],
    ["inventory","store_get_inventory_levels","store_manager"],["order_refund","store_get_order","store_manager"],
    ["payment_settings","admin_set_product_payment_rails","store_manager"],["workflow_automation","store_manage_workflow","admin"],
    ["article_lifecycle","store_list_articles","admin"],["store_brain","store_get_brain_finance","admin"],
    ["marketing_campaign","admin_campaign_action","admin"],["collection_management","store_collection_drafts","store_manager"],
  ] as const)("returns actual eligible tools for %s, not invented availability",async(workflow,name,role)=>{
    auth.authenticated=true;auth.role=role;
    registerOmniRuntimeTools([fake(name),fake("echo")] as any);
    const r=await guide.handler({workflow},ctx()) as any;
    expect(r.structuredContent.result.registered_tools).toEqual([name]);
    expect(r.structuredContent.result.steps.length).toBeGreaterThanOrEqual(4);
    expect(guide.outputSchema?.result.safeParse(r.structuredContent.result).success).toBe(true);
  });
  it("covers twenty workflows and scopes integration and account guidance",async()=>{
    expect(guide.inputSchema?.workflow.options).toHaveLength(20);
    registerOmniRuntimeTools(["get_my_profile","get_my_orders_and_boosts","mark_notifications_read","store_list_integrations","store_get_webhook_deliveries","admin_select"].map(fake) as any);
    expect((await guide.handler({workflow:"customer_account"},ctx()) as any).isError).toBe(true);
    auth.authenticated=true;
    const own=await guide.handler({workflow:"customer_account"},ctx()) as any;
    expect(own.structuredContent.result.registered_tools).toEqual(["get_my_profile","get_my_orders_and_boosts","mark_notifications_read"]);
    expect(JSON.stringify(own)).not.toContain("admin_select");
    expect((await guide.handler({workflow:"integration_diagnostics"},ctx()) as any).isError).toBe(true);
    auth.role="store_manager";
    const integrations=await guide.handler({workflow:"integration_diagnostics"},ctx()) as any;
    expect(integrations.structuredContent.result.registered_tools).toEqual(["store_list_integrations"]);
    expect(JSON.stringify(integrations)).not.toContain("store_get_webhook_deliveries");
    auth.extraRoles=["admin"];
    const dual=await guide.handler({workflow:"integration_diagnostics"},ctx()) as any;
    expect(dual.structuredContent.result.registered_tools).toEqual(["store_list_integrations","store_get_webhook_deliveries"]);
    auth.role="moderator";auth.extraRoles=["store_manager"];
    const secondary=await guide.handler({workflow:"integration_diagnostics"},ctx()) as any;
    expect(secondary.structuredContent.result.registered_tools).toEqual(["store_list_integrations"]);
    auth.extraRoles=[];
    auth.role="admin";
    expect((await guide.handler({workflow:"integration_diagnostics"},ctx()) as any).structuredContent.result.registered_tools).toEqual(["store_list_integrations","store_get_webhook_deliveries"]);
    for(const role of ["moderator","tournament_manager"]){
      auth.role=role;
      expect((await guide.handler({workflow:"integration_diagnostics"},ctx()) as any).isError).toBe(true);
    }
    auth.role="admin";auth.unverified=true;
    const denied=await guide.handler({workflow:"integration_diagnostics"},ctx()) as any;
    expect(denied.structuredContent.error.code).toBe("backend_unavailable");
    expect((await discover({},ctx()) as any).structuredContent.error.code).toBe("backend_unavailable");
  });
  it("denies the new merchant and admin workflows to a customer",async()=>{
    auth.authenticated=true;auth.role="none";
    for(const workflow of ["media_library","visual_page","inventory","order_refund","payment_settings","workflow_automation","article_lifecycle","store_brain","marketing_campaign","collection_management"] as const){
      const r=await guide.handler({workflow},ctx()) as any;
      expect(r.isError).toBe(true);
    }
  });
});
