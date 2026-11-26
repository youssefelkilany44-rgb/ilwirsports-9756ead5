// @vitest-environment node
import {beforeEach,describe,expect,it,vi} from "vitest";
import {malaysiaWeekWindows,projectStoreBrainFinance,brainFinanceSchema} from "@/lib/store-brain-finance";
import type {MoneyRow} from "@/lib/store-sales-snapshot-reconcile";
const mock=vi.hoisted(()=>({rpc:vi.fn(),guard:vi.fn()}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{rpc:mock.rpc}}));
vi.mock("@/lib/staff-guard.server",()=>({assertAdmin:mock.guard}));
vi.mock("@/lib/mcp/tools/_admin",()=>({
  requireAdmin:async(ctx:any)=>ctx.isAuthenticated()?{ok:true,userId:"admin"}:{ok:false,code:"unauthenticated",error:"Sign in"},
  guardError:(g:any)=>({isError:true,structuredContent:{error:{code:g.code}}}),
  errorResult:(_:string,code:string)=>({isError:true,structuredContent:{error:{code}}}),
  jsonResult:(data:any,key:string)=>({structuredContent:{[key]:data}})
}));
import {readStoreBrainFinance} from "@/lib/store-brain-finance.server";
import financeTool from "@/lib/mcp/tools/store-get-brain-finance";
const now=new Date("2026-11-27T04:00:00Z");
const w=malaysiaWeekWindows(0,now);
const snap=(rows:unknown[],over:Record<string,unknown>={})=>({version:1,complete:true,statement_at:now.toISOString(),rows,...over});
function live(id:string,currency="MYR",created_at="2026-11-23T03:00:00Z",amount=2500):MoneyRow{
  return {id,created_at,status:"paid",payment_mode:"live",total_cents:amount,subtotal_cents:amount,shipping_cents:0,currency,
    order_items:[{product_title:"Jersey",quantity:1,unit_price_cents:amount}],order_item_count:1,entitlement_count:0,
    payment_rows:[{id:"p-"+id,order_id:id,status:"succeeded",amount_cents:amount,currency,provider:"hitpay",
      provider_ref:"hp-"+id,provider_ref_global_count:1,created_at}],
    payment_count:1,refund_rows:[],refund_count:0,refund_cross_order_conflict:false};
}
beforeEach(()=>{mock.rpc.mockReset();mock.guard.mockReset().mockResolvedValue(["admin"]);});
describe("R53 Store Brain V1 verified finance",()=>{
  it("uses comparable Malaysia Monday weeks including the same elapsed prior duration",()=>{
    expect(w).toEqual({start:"2026-11-22T16:00:00.000Z",end:"2026-11-27T04:00:00.000Z",
      previousStart:"2026-11-15T16:00:00.000Z",previousEnd:"2026-11-20T04:00:00.000Z",timezone:"Asia/Kuala_Lumpur"});
    const prev=malaysiaWeekWindows(1,now);
    expect(Date.parse(prev.end)-Date.parse(prev.start)).toBe(7*86400000);
    expect(()=>malaysiaWeekWindows(4,now)).toThrow();
  });
  it("keeps currency groups, refunds and comparable periods separate",()=>{
    const curr=live("curr");curr.refund_rows=[{id:"r",order_id:"curr",status:"refunded",amount_cents:500,
      provider_ref:"refund-1",provider_ref_global_count:1,payment_id:"p-curr",rail_id:"hitpay-online"}];curr.refund_count=1;
    const prior=live("prior","MYR","2026-11-16T03:00:00Z",1000);
    const usd=live("usd","USD","2026-11-23T03:00:00Z",3000);
    const gap=live("gap","MYR","2026-11-21T00:00:00Z",90000);
    const report=projectStoreBrainFinance(snap([curr,prior,usd,gap]),w);
    expect(report.rows).toEqual([
      {currency:"MYR",current:{orders:1,gross_cents:2500,confirmed_refunds_cents:500,net_cents:2000},
       previous:{orders:1,gross_cents:1000,confirmed_refunds_cents:0,net_cents:1000},net_delta_ratio:1,gross_aov_cents:2500},
      {currency:"USD",current:{orders:1,gross_cents:3000,confirmed_refunds_cents:0,net_cents:3000},
       previous:{orders:0,gross_cents:0,confirmed_refunds_cents:0,net_cents:0},net_delta_ratio:null,gross_aov_cents:3000}
    ]);
    expect(report.profit_cents).toBeNull();expect(report.repeat_account_buyers).toBeNull();
    expect(report.source_order_count).toBe(3);
    expect(JSON.stringify(report)).not.toContain("hp-curr");
  });
  it("returns explicit exclusions, not a fabricated currency or positive total",()=>{
    const rows=[{...live("sandbox"),payment_mode:"sandbox"},{...live("free"),payment_mode:"free"}];
    expect(projectStoreBrainFinance(snap(rows),w)).toMatchObject({state:"empty",rows:[],excluded:{sandbox:1,free:1}});
  });
  it("rejects incomplete, duplicate, malformed, out-of-window and stale snapshots",()=>{
    for(const raw of [snap([],{complete:false}),snap([],{version:2}),snap([],{statement_at:"bad"}),
      snap([],{statement_at:"2026-11-27T03:59:59.999999Z"}),snap([live("a"),live("a")]),
      snap([live("x","MYR","2026-11-15T15:59:59.999999Z")]),snap([live("x","MYR",w.end)])]){
      expect(()=>projectStoreBrainFinance(raw,w)).toThrow();
    }
  });
  it("refuses unknown-mode captures and missing payment evidence",()=>{
    expect(()=>projectStoreBrainFinance(snap([{...live("x"),payment_mode:null}]),w)).toThrow("report_capture_unverified");
    expect(()=>projectStoreBrainFinance(snap([{...live("x"),payment_rows:[],payment_count:0}]),w)).toThrow("report_capture_unverified");
  });
  it("uses one authorized bounded RPC and rejects read failure",async()=>{
    mock.rpc.mockResolvedValue({data:snap([]),error:null});
    expect(await readStoreBrainFinance("admin",0,now)).toMatchObject({state:"empty"});
    expect(mock.rpc).toHaveBeenCalledExactlyOnceWith("store_merchandise_sales_snapshot_v1",{p_from:w.previousStart,p_to:w.end});
    mock.rpc.mockClear();mock.guard.mockRejectedValueOnce(new Error("Forbidden"));
    await expect(readStoreBrainFinance("actor",0,now)).rejects.toThrow("Forbidden");expect(mock.rpc).not.toHaveBeenCalled();
    mock.rpc.mockResolvedValueOnce({data:null,error:{message:"private"}});
    await expect(readStoreBrainFinance("admin",0,now)).rejects.toThrow("finance_source_unavailable");
  });
  it("executes the real MCP handler and denies before touching the database",async()=>{
    const ctx={isAuthenticated:()=>true} as any;
    mock.rpc.mockImplementation(async(_name,params)=>({data:{version:1,complete:true,statement_at:new Date(Date.parse(params.p_to)+1000).toISOString(),rows:[]},error:null}));
    const ok=await financeTool.handler({weeks_ago:0},ctx);
    expect(brainFinanceSchema.safeParse((ok as any).structuredContent.brain_finance).success).toBe(true);
    mock.rpc.mockClear();
    expect(await financeTool.handler({weeks_ago:0},{isAuthenticated:()=>false} as any)).toMatchObject({isError:true});
    expect(mock.rpc).not.toHaveBeenCalled();
  });
});
