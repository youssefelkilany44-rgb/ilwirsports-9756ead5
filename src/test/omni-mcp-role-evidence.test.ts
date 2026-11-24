// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireAdmin } from "@/lib/mcp/tools/_admin";
import { requireStaff, STORE_ROLES } from "@/lib/mcp/tools/_staff";
import { resolveVerifiedPrincipal } from "@/lib/mcp/domains/principal.server";
const h=vi.hoisted(()=>({create:vi.fn(),rpc:vi.fn(),host:vi.fn()}));
vi.mock("@supabase/supabase-js",()=>({createClient:h.create}));
const user="11111111-1111-4111-8111-111111111111";
const ctx={isAuthenticated:()=>true,getUserId:()=>user,getToken:()=>"fixture-token"} as any;
function backend(){
  return {rpc:h.rpc,from:()=>({select:()=>({eq:()=>({limit:()=>({abortSignal:()=>h.host()})})})})};
}
beforeEach(()=>{
  vi.resetAllMocks();
  h.create.mockImplementation(backend);
  h.rpc.mockImplementation(()=>Promise.resolve({data:false,error:null}));
  h.host.mockResolvedValue({data:[],error:null});
});
describe("fail closed on malformed authorization evidence",()=>{
  it.each([null,undefined,"false","true",1,{},[]])("rejects malformed role result %j in both guards",async data=>{
    h.rpc.mockResolvedValue({data,error:null});
    expect(await requireAdmin(ctx)).toMatchObject({ok:false,code:"role_check_failed"});
    expect(await requireStaff(ctx,STORE_ROLES)).toMatchObject({ok:false,code:"role_check_failed"});
    expect(h.rpc).toHaveBeenCalledTimes(2);
  });
  it("checks super admin only after an explicit false admin result",async()=>{
    h.rpc.mockResolvedValueOnce({data:false,error:null}).mockResolvedValueOnce({data:true,error:null});
    expect(await requireAdmin(ctx)).toEqual({ok:true,userId:user});
    expect(h.rpc.mock.calls).toEqual([["has_role",{_user_id:user,_role:"admin"}],["has_role",{_user_id:user,_role:"super_admin"}]]);
    h.rpc.mockResolvedValueOnce({data:false,error:null}).mockResolvedValueOnce({data:"false",error:null});
    expect(await requireAdmin(ctx)).toMatchObject({ok:false,code:"role_check_failed"});
  });
  it("denies missing actor or token without a backend call",async()=>{
    for(const bad of [{...ctx,getUserId:()=>null},{...ctx,getUserId:()=>" "},{...ctx,getToken:()=>""}]){
      expect(await requireAdmin(bad)).toMatchObject({ok:false,code:"unauthenticated"});
      expect(await requireStaff(bad)).toMatchObject({ok:false,code:"unauthenticated"});
      await expect(resolveVerifiedPrincipal(bad,true)).rejects.toThrow("verified principal required");
    }
    expect(h.create).not.toHaveBeenCalled();
  });
  it("classifies thrown RPC and client initialization errors without returning details",async()=>{
    h.rpc.mockRejectedValue(new Error("PRIVATE_RPC"));
    for(const guard of [requireAdmin,requireStaff]){
      const res=await guard(ctx);
      expect(res).toMatchObject({ok:false,code:"role_check_failed"});
      expect(JSON.stringify(res)).not.toContain("PRIVATE_RPC");
    }
    h.create.mockImplementation(()=>{throw new Error("PRIVATE_CLIENT")});
    for(const guard of [requireAdmin,requireStaff]){
      const res=await guard(ctx);
      expect(res).toMatchObject({ok:false,code:"role_check_failed"});
      expect(JSON.stringify(res)).not.toContain("PRIVATE_CLIENT");
    }
  });
  it("sanitizes principal backend failures at their source",async()=>{
    h.create.mockImplementationOnce(()=>{throw new Error("PRIVATE_INIT")});
    await expect(resolveVerifiedPrincipal(ctx,true)).rejects.toThrow(/^principal backend unavailable$/);
    h.rpc.mockImplementation(()=>({abortSignal:async()=>{throw new Error("PRIVATE_ROLE")}}));
    await expect(resolveVerifiedPrincipal(ctx,true)).rejects.toThrow(/^role resolution unavailable$/);
    h.rpc.mockImplementation(()=>({abortSignal:async()=>({data:false,error:null})}));
    h.host.mockRejectedValue(new Error("PRIVATE_HOST"));
    await expect(resolveVerifiedPrincipal(ctx,true)).rejects.toThrow(/^host resolution unavailable$/);
  });
  it("does not translate malformed full role or host responses into an ordinary customer",async()=>{
    h.rpc.mockImplementation(()=>({abortSignal:async()=>({data:"false",error:null})}));
    await expect(resolveVerifiedPrincipal(ctx,true)).rejects.toThrow("role resolution unavailable");
    h.rpc.mockImplementation(()=>({abortSignal:async()=>({data:false,error:null})}));
    for(const data of [null,{},[null],[{}]]){
      h.host.mockResolvedValue({data,error:null});
      await expect(resolveVerifiedPrincipal(ctx,true)).rejects.toThrow("host resolution unavailable");
    }
    h.host.mockResolvedValue({data:[],error:null});
    expect(await resolveVerifiedPrincipal(ctx,true)).toMatchObject({authenticated:true,staffRoles:[],isHost:false});
  });
});