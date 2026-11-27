import type { ToolContext } from "@lovable.dev/mcp-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import adminFeatureFlagsTool from "@/lib/mcp/tools/admin-feature-flags";

const state = vi.hoisted(() => ({
  usedNonces: new Set<string>(),
  auditFails: false,
  contextMatches: true,
  requireAdmin: vi.fn(),
  supabaseServiceRole: vi.fn(),
  setFeatureFlags: vi.fn(),
  flagRows: [] as Array<Record<string, unknown>>,
  flagCount:null as number|null,
  policyError:false,
  auditRows: [] as Array<{ table: string; row: Record<string, unknown> }>,
}));

vi.mock("@/lib/feature-flags.functions", () => ({
  setFeatureFlags: state.setFeatureFlags,
}));

vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: state.requireAdmin,
  supabaseServiceRole: state.supabaseServiceRole,
  guardError: (guard: { code: string; error: string }) => ({
    content: [{ type: "text", text: `[${guard.code}] ${guard.error}` }],
    structuredContent: { error: { code: guard.code, message: guard.error } },
    isError: true,
  }),
  errorResult: (message: string, code = "tool_error") => ({
    content: [{ type: "text", text: `[${code}] ${message}` }],
    structuredContent: { error: { code, message } },
    isError: true,
  }),
  jsonResult: (payload: unknown) => ({
    content: [{ type: "text", text: JSON.stringify(payload) }],
    structuredContent: payload,
  }),
}));

vi.mock("@/lib/mcp/tools/_admin-pulse", () => ({
  requestMatchesStaffContext: () => state.contextMatches,
}));

function ctx(userId = "admin-user-1"): ToolContext {
  return {
    isAuthenticated: () => true,
    getUserId: () => userId,
    getToken: () => "token-admin",
  } as unknown as ToolContext;
}

const invokeFeatureFlagsTool = (
  input: Record<string, unknown>,
  context: ToolContext = ctx(),
) => (adminFeatureFlagsTool.handler as any)(input, context);

describe("T063 MCP admin_feature_flags", () => {
  beforeEach(() => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-secret-key";
    state.auditRows = [];
    state.flagCount=null;state.policyError=false;
    state.flagRows = [
      {
        key: "tournaments",
        enabled: true,
        status: "coming_soon",
        title: "Tournaments",
        message: null,
      },
      {
        key: "ai_calls",
        enabled: false,
        status: "coming_soon",
        title: "AI Confirm Calls",
        message: "Coming soon",
      },
    ].map(row=>({...row,updated_at:"2026-11-25T00:00:00Z",updated_by:null}));

    state.usedNonces = new Set();
    state.auditFails = false;
    state.contextMatches = true;
    state.requireAdmin.mockReset().mockResolvedValue({
      ok: true,
      userId: "admin-user-1",
    });

    state.supabaseServiceRole.mockReset().mockImplementation(() => ({
      from: (table: string) => ({
        select: () => {
          let limit=101,after="",key="";const q:any={order:()=>q,limit:(n:number)=>{limit=n;return q;},gt:(_:string,v:string)=>{after=v;return q;},eq:(_:string,v:string)=>{key=v;return q;},maybeSingle:async()=>({data:state.flagRows.filter(r=>r.key===key).map(r=>({key:r.key,enabled:r.enabled}))[0]??null,error:state.policyError?{message:"private"}:null}),then:(resolve:any)=>{const rows=state.flagRows.filter(r=>String(r.key)>after).sort((a,b)=>String(a.key).localeCompare(String(b.key)));return Promise.resolve({data:rows.slice(0,limit),error:null,count:state.flagCount??rows.length}).then(resolve);}};return q;
        },
        insert: (row: Record<string, unknown>) => {
          if (table === "mcp_confirm_token_uses") {
            const nonce = String(row.nonce);
            if (state.usedNonces.has(nonce)) {
              return Promise.resolve({ data: null, error: { code: "23505", message: "duplicate key" } });
            }
            state.usedNonces.add(nonce);
            return Promise.resolve({ data: null, error: null });
          }
          if (table === "store_audit_log" && state.auditFails) {
            return Promise.resolve({ data: null, error: { code: "XX000", message: "audit down" } });
          }
          state.auditRows.push({ table, row });
          return Promise.resolve({ data: null, error: null });
        },
      }),
    }));

    state.setFeatureFlags.mockReset().mockResolvedValue({
      ok: true,
      updated: 1,
      keys: ["tournaments"],
    });
  });

  it("refuses a non-admin player before reading or setting feature flags", async () => {
    state.requireAdmin.mockResolvedValueOnce({
      ok: false,
      code: "forbidden",
      error: "Admin access required (role='admin')",
    });

    const res = await invokeFeatureFlagsTool(
      {
        action: "set",
        key: "tournaments",
        enabled: false,
        reason: "Player trying to disable tournaments",
      },
      ctx("player-user-1"),
    );

    expect(res.isError).toBe(true);
    expect((res.structuredContent as any)?.error?.code).toBe("forbidden");
    expect(state.setFeatureFlags).not.toHaveBeenCalled();
    expect(state.auditRows).toHaveLength(0);
  });

  it("lists current feature flags for an admin", async () => {
    const res = await invokeFeatureFlagsTool(
      {
        action: "list",
        reason: "Audit current production feature flags",
      },
      ctx(),
    );

    expect(res.isError).toBeFalsy();
    const body = res.structuredContent as any;
    expect(body.ok).toBe(true);
    expect(body.count).toBe(2);
    expect(body.flags[0].key).toBe("ai_calls");
    expect(body.has_more).toBe(false);
  });

  it("preserves complete legacy lists beyond 100 and rejects silent truncation",async()=>{
    state.flagRows=Array.from({length:125},(_,i)=>({key:"flag."+String(i).padStart(3,"0"),enabled:false,status:"coming_soon",title:null,message:null,updated_at:"2026-11-25T00:00:00Z",updated_by:null}));
    const complete=await invokeFeatureFlagsTool({action:"list",reason:"Audit all current flags"});
    expect(complete.structuredContent).toMatchObject({count:125,has_more:false,next_after_key:null});
    state.flagRows=Array.from({length:1001},(_,i)=>({...state.flagRows[0],key:"flag."+String(i).padStart(4,"0")}));
    const clipped=await invokeFeatureFlagsTool({action:"list",reason:"Audit all current flags"});
    expect(clipped.structuredContent.error.code).toBe("complete_list_unavailable");
    const explicit=await invokeFeatureFlagsTool({action:"list",reason:"Audit current flags",limit:100});
    expect(explicit.structuredContent).toMatchObject({count:100,has_more:true,next_after_key:"flag.0099"});
  });

  it("pages flags without inferring policy from the page and refuses hidden clipping", async()=>{
    state.flagRows.push({key:"store_early_access_promo",enabled:true,status:"coming_soon",title:null,message:null,updated_at:"2026-11-25T00:00:00Z",updated_by:null});
    const first=await invokeFeatureFlagsTool({action:"list",reason:"Audit current flags",limit:1});
    expect(first.structuredContent).toMatchObject({count:1,has_more:true,next_after_key:"ai_calls",available_policy_controls:[{configured:true,current_enabled:true}]});
    const second=await invokeFeatureFlagsTool({action:"list",reason:"Audit current flags",limit:1,after_key:"ai_calls"});
    expect(second.structuredContent).toMatchObject({flags:[{key:"store_early_access_promo"}],has_more:true});
    state.flagCount=50;
    expect((await invokeFeatureFlagsTool({action:"list",reason:"Audit current flags",limit:10})).structuredContent.error.code).toBe("backend_contract_error");
    state.flagCount=null;state.policyError=true;
    const failed=await invokeFeatureFlagsTool({action:"list",reason:"Audit current flags"});
    expect(failed.isError).toBe(true);expect(JSON.stringify(failed)).not.toContain("private");
  });

  it("requires preview -> confirm_token before calling setFeatureFlags and writes an audit row", async () => {
    const previewRes = await invokeFeatureFlagsTool(
      {
        action: "set",
        key: "tournaments",
        enabled: true,
        status: "coming_soon",
        reason: "Unlock tournaments flag after QA verification",
      },
      ctx(),
    );

    expect(previewRes.isError).toBeFalsy();
    const previewBody = previewRes.structuredContent as any;
    expect(previewBody.mode).toBe("preview");
    expect(previewBody.confirm_token).toEqual(expect.any(String));
    expect(state.setFeatureFlags).not.toHaveBeenCalled();
    expect(state.auditRows).toHaveLength(0);

    const confirmRes = await invokeFeatureFlagsTool(
      {
        action: "set",
        key: "tournaments",
        enabled: true,
        status: "coming_soon",
        reason: "Unlock tournaments flag after QA verification",
        confirm_token: previewBody.confirm_token,
      },
      ctx(),
    );

    expect(confirmRes.isError).toBeFalsy();
    const confirmBody = confirmRes.structuredContent as any;
    expect(confirmBody.ok).toBe(true);
    expect(confirmBody.mode).toBe("confirmed");
    expect(state.setFeatureFlags).toHaveBeenCalledWith({
      data: {
        flags: [{ key: "tournaments", enabled: true, status: "coming_soon" }],
      },
    });
    expect(state.auditRows).toHaveLength(1);
    expect(state.auditRows[0]?.table).toBe("store_audit_log");
    expect(state.auditRows[0]?.row).toMatchObject({
      actor: "admin-user-1",
      action: "feature_flags.set",
    });
  });

  it("allows a dotted flag key (store.checkout) to round-trip through preview -> confirm", async () => {
    const input = { action: "set", key: "store.checkout", enabled: false, reason: "Pause checkout while payment provider is reviewed" };
    const preview = await invokeFeatureFlagsTool(input);
    expect(preview.isError).toBeFalsy();
    const res = await invokeFeatureFlagsTool({ ...input, confirm_token: (preview.structuredContent as any).confirm_token });
    expect(res.isError).toBeFalsy();
    expect((res.structuredContent as any).ok).toBe(true);
    expect(state.setFeatureFlags).toHaveBeenCalledTimes(1);
  });

  it("refuses a replayed confirm_token for a feature flag write", async () => {
    const input = { action: "set", key: "tournaments", enabled: true, reason: "Enable tournaments for the spring league" };
    const preview = await invokeFeatureFlagsTool(input);
    const confirmed = { ...input, confirm_token: (preview.structuredContent as any).confirm_token };
    expect(((await invokeFeatureFlagsTool(confirmed)).structuredContent as any).ok).toBe(true);
    const replay = await invokeFeatureFlagsTool(confirmed);
    expect((replay.structuredContent as any).error.code).toBe("confirm_token_used");
    expect(state.setFeatureFlags).toHaveBeenCalledTimes(1);
  });

  it("refuses a token whose flag payload changed after preview", async () => {
    const input = { action: "set", key: "tournaments", enabled: true, reason: "Enable tournaments for the spring league" };
    const preview = await invokeFeatureFlagsTool(input);
    const res = await invokeFeatureFlagsTool({
      ...input,
      enabled: false,
      confirm_token: (preview.structuredContent as any).confirm_token,
    });
    expect((res.structuredContent as any).error.code).toBe("confirm_token_stale");
    expect(state.setFeatureFlags).not.toHaveBeenCalled();
  });

  it("reports ok with audit_failed:true when the audit write fails after the flag write", async () => {
    state.auditFails = true;
    const input = { action: "set", key: "tournaments", enabled: true, reason: "Enable tournaments for the spring league" };
    const preview = await invokeFeatureFlagsTool(input);
    const res = await invokeFeatureFlagsTool({ ...input, confirm_token: (preview.structuredContent as any).confirm_token });
    expect(res.isError).toBeFalsy();
    expect((res.structuredContent as any).audit_failed).toBe(true);
    expect(state.setFeatureFlags).toHaveBeenCalledTimes(1);
  });

  it("A31 exposes store_early_access_promo as default-OFF marketing policy, not a fake DB row", async () => {
    const result = await invokeFeatureFlagsTool({
      action:"list", reason:"Inspect early-access marketing policy before a release",
    });
    const body:any = result.structuredContent;
    expect(body.count).toBe(2); // No synthetic production feature_flags row is inserted.
    const policy = body.available_policy_controls.find((row:any)=>row.key==="store_early_access_promo");
    expect(policy).toMatchObject({
      configured:false,current_enabled:false,default_enabled:false,
    });
    expect(policy.unaffected).toContain("Checkout");
    expect(state.setFeatureFlags).not.toHaveBeenCalled();
    expect(state.auditRows).toHaveLength(0);
  });

  it("A31 writes use the exact existing actor-bound confirm path; never toggle from preview alone", async () => {
    const input = {
      action:"set", key:"store_early_access_promo",enabled:false,
      reason:"Keep unverified member marketing disabled",
    };
    const first:any = await invokeFeatureFlagsTool(input);
    expect(first.structuredContent.policy_context.default_enabled).toBe(false);
    expect(first.structuredContent.mode).toBe("preview");
    expect(state.setFeatureFlags).not.toHaveBeenCalled();
    const approved:any = await invokeFeatureFlagsTool({
      ...input,confirm_token:first.structuredContent.confirm_token,
    });
    expect(approved.structuredContent.mode).toBe("confirmed");
    expect(approved.structuredContent.policy_context.key).toBe("store_early_access_promo");
    expect(state.setFeatureFlags).toHaveBeenCalledWith({
      data:{flags:[{key:"store_early_access_promo",enabled:false}]},
    });
    expect(state.auditRows).toHaveLength(1);
  });

  it("refuses when the MCP identity does not match the active request", async () => {
    state.contextMatches = false;
    const res = await invokeFeatureFlagsTool({ action: "list", reason: "Review flag state before release" });
    expect((res.structuredContent as any).error.code).toBe("auth_context_mismatch");
  });

  it("throws when the service signing secret is missing", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    await expect(
      invokeFeatureFlagsTool({ action: "set", key: "tournaments", enabled: true, reason: "Enable tournaments for the spring league" }),
    ).rejects.toThrow(/service key not configured/);
  });
});
