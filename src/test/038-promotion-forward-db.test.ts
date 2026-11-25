// @vitest-environment node
import {beforeEach,describe,it,expect,vi} from "vitest";
const h=vi.hoisted(()=>({rpc:vi.fn(),from:vi.fn(),select:vi.fn(),eq:vi.fn(),maybeSingle:vi.fn(),in:vi.fn()}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{rpc:h.rpc,from:h.from}}));
import {promotionRpc,readEmailPolicy,readEmailApprovalRows,emailDueSchema,emailQueueReceiptSchema,emailSettleReceiptSchema} from "@/lib/email/forward-promotion-db.server";
const id="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002";
const row={campaign_id:id,approved_count:1,cursor_pos:0,accepted:0,skipped:0,failed:0,ambiguous:0,lease_until:null};
beforeEach(()=>{
 vi.clearAllMocks();h.from.mockReturnValue({select:h.select});
 h.select.mockReturnValue({eq:h.eq,in:h.in});
 h.eq.mockReturnValue({maybeSingle:h.maybeSingle});
});
describe("Forward promotion database boundary",()=>{
 it("fails closed on absent/malformed policy and backend failures",async()=>{
  for(const data of [null,{enabled:false},{enabled:"true"}]){
   h.maybeSingle.mockResolvedValueOnce({data,error:null});expect(await readEmailPolicy()).toBe(false);
  }
  h.maybeSingle.mockResolvedValueOnce({data:{enabled:true},error:{code:"denied"}});expect(await readEmailPolicy()).toBe(false);
  h.maybeSingle.mockResolvedValueOnce({data:{enabled:true},error:null});expect(await readEmailPolicy()).toBe(true);
 });
 it("requires bounded approval rows belonging to the selected campaigns",async()=>{
  h.in.mockResolvedValueOnce({data:[row],error:null});expect(await readEmailApprovalRows([id])).toEqual([row]);
  h.in.mockResolvedValueOnce({data:[{...row,campaign_id:other}],error:null});await expect(readEmailApprovalRows([id])).rejects.toThrow("receipt_invalid");
  h.in.mockResolvedValueOnce({data:[row,row],error:null});await expect(readEmailApprovalRows([id])).rejects.toThrow("receipt_invalid");
  h.in.mockResolvedValueOnce({data:[{...row,accepted:-1}],error:null});await expect(readEmailApprovalRows([id])).rejects.toThrow();
 });
 it("only invokes the explicit RPC and preserves actual result",async()=>{
  h.rpc.mockResolvedValueOnce({data:{state:"disabled"},error:null});
  expect(await promotionRpc("omni_wishlist_alert_claim",{})).toEqual({data:{state:"disabled"},error:null});
  expect(h.rpc).toHaveBeenCalledWith("omni_wishlist_alert_claim",{});
 });
 it("rejects duplicate/invalid due IDs and invalid queue/provider receipts",()=>{
  expect(emailDueSchema.safeParse([id,other]).success).toBe(true);
  for(const ids of [[id,id],["bad"],[id,other,id,other]])expect(emailDueSchema.safeParse(ids).success).toBe(false);
  expect(emailQueueReceiptSchema.safeParse({campaign_id:id,status:"queued",approved_recipients:1,scheduled_for:"2026-11-25T04:00:00+08:00"}).success).toBe(true);
  expect(emailQueueReceiptSchema.safeParse({campaign_id:id,status:"sent",approved_recipients:1,scheduled_for:"bad"}).success).toBe(false);
  expect(emailSettleReceiptSchema.safeParse({state:"recorded",provider_accepted:true,device_or_inbox_delivered:true}).success).toBe(false);
 });
});
