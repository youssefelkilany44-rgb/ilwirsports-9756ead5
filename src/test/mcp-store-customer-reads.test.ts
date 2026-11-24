import { beforeEach, describe, expect, it, vi } from "vitest";
import combined from "@/lib/mcp/tools/get-my-orders-and-boosts";
import rewards from "@/lib/mcp/tools/get-my-store-rewards-or-boosts";
import orders from "@/lib/mcp/tools/list-my-orders";
import {z} from "zod";
import * as adminModule from "@/lib/mcp/tools/_admin";
const ctx={isAuthenticated:()=>true,getToken:()=>"fixture",getUserId:()=>"user-123"} as any;
const row={id:"order-1",status:"paid",total_cents:100,currency:"MYR",created_at:"2026-11-24T12:00:00Z",tracking_number:null};
const boost={id:"boost-1",multiplier:2,source:"product",expires_at:"2027-01-01T00:00:00Z",order_id:"order-1"};
const result=(data:unknown,error:unknown=null)=>({data,error});
const calls:Array<{table:string,method:string,args:unknown[]}>=[];
function mockStoreClient(overrides:Record<string,unknown>={}){
  const from=vi.fn((table:string)=>{
    const response=overrides[table]??result([]);
    const q:any={};
    for(const method of ["select","eq","order","limit","gt"]){
      q[method]=(...args:unknown[])=>{calls.push({table,method,args});return q;};
    }
    q.then=(resolve:(v:unknown)=>unknown)=>Promise.resolve(response).then(resolve);
    return q;
  });
  const rpc=vi.fn(async(name:string)=>{calls.push({table:"rpc",method:name,args:[]});return overrides[name]??result(12345);});
  return {from,rpc} as any;
}
beforeEach(()=>{vi.restoreAllMocks();calls.length=0;});
describe("MCP customer store read contracts",()=>{
  it("does not turn an orders read failure into an empty success",async()=>{
    vi.spyOn(adminModule,"supabaseForUser").mockReturnValue(mockStoreClient({orders:result([],{message:"private orders unavailable"})}));
    const r=await combined.handler({},ctx) as any;
    expect(r.isError).toBe(true);expect(r.structuredContent.error.code).toBe("store_read_failed");expect(r.structuredContent.orders).toBeUndefined();expect(JSON.stringify(r)).not.toContain("private orders");
  });
  it("does not turn a reward RPC failure into a zero balance",async()=>{
    vi.spyOn(adminModule,"supabaseForUser").mockReturnValue(mockStoreClient({get_my_reward_points_balance:result(null,{message:"ledger unavailable"})}));
    const r=await rewards.handler({},ctx) as any;
    expect(r.isError).toBe(true);expect(r.structuredContent.error.code).toBe("store_read_failed");expect(r.structuredContent.reward_points_balance).toBeUndefined();
  });
  it("uses canonical whole-ledger balance, never the first 1000 rows, and explicit owner filters",async()=>{
    vi.spyOn(adminModule,"supabaseForUser").mockReturnValue(mockStoreClient({orders:result([row]),xp_boosts:result([boost])}));
    const r=await combined.handler({},ctx) as any;
    expect(r.structuredContent).toEqual({orders:[row],active_boosts:[boost],reward_points_balance:12345});
    expect(z.object(combined.outputSchema!).strict().safeParse(r.structuredContent).success).toBe(true);
    expect(calls).toContainEqual({table:"rpc",method:"get_my_reward_points_balance",args:[]});
    for(const table of ["orders","xp_boosts"])expect(calls).toContainEqual({table,method:"eq",args:["user_id","user-123"]});
    expect(calls.some(c=>c.table==="reward_points_ledger")).toBe(false);
  });
  it("validates the rewards-only and orders-only successful payloads",async()=>{
    vi.spyOn(adminModule,"supabaseForUser").mockReturnValue(mockStoreClient({orders:result([row]),xp_boosts:result([{...boost,created_at:row.created_at}])}));
    const a=await rewards.handler({},ctx) as any;const b=await orders.handler({limit:5},ctx) as any;
    expect(z.object(rewards.outputSchema!).strict().safeParse(a.structuredContent).success).toBe(true);
    expect(z.object(orders.outputSchema!).strict().safeParse(b.structuredContent).success).toBe(true);
    expect(calls).toContainEqual({table:"orders",method:"eq",args:["user_id","user-123"]});
  });
  it("rejects malformed or null balances rather than fabricating zero",async()=>{
    for(const bad of [null,"123",1.5]){
      vi.spyOn(adminModule,"supabaseForUser").mockReturnValue(mockStoreClient({get_my_reward_points_balance:result(bad)}));
      expect((await combined.handler({},ctx) as any).structuredContent.error.code).toBe("backend_contract_error");
    }
  });
  it("rejects unexpected raw fields and oversized boost results",async()=>{
    vi.spyOn(adminModule,"supabaseForUser").mockReturnValue(mockStoreClient({orders:result([{...row,private:"DO_NOT_LEAK"}])}));
    const r=await orders.handler({limit:5},ctx) as any;
    expect(r.structuredContent.error.code).toBe("backend_contract_error");expect(JSON.stringify(r)).not.toContain("DO_NOT_LEAK");
    vi.spyOn(adminModule,"supabaseForUser").mockReturnValue(mockStoreClient({xp_boosts:result(Array(1000).fill(boost))}));
    expect((await combined.handler({},ctx) as any).structuredContent.error.code).toBe("report_too_large");
  });
  it("refuses missing identity before any backend access",async()=>{
    const spy=vi.spyOn(adminModule,"supabaseForUser");
    for(const tool of [combined,rewards,orders])expect((await (tool as any).handler({}, {...ctx,getUserId:()=>null})).structuredContent.error.code).toBe("unauthenticated");
    expect(spy).not.toHaveBeenCalled();
  });
});