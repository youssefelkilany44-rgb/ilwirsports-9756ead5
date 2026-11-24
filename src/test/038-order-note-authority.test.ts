// @vitest-environment node
import {beforeEach,afterEach,describe,it,expect,vi} from "vitest";
const h=vi.hoisted(()=>({guard:vi.fn(),rpc:vi.fn(),read:vi.fn()}));
vi.mock("@/lib/staff-guard.server",()=>({assertStaff:h.guard,STORE_WRITE_ROLES:["admin","store_manager"]}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{rpc:h.rpc,from:()=>({select:()=>({eq:()=>({maybeSingle:h.read})})})}}));
import {appendMerchantOrderNote,manageMerchantOrderNote} from "@/lib/store/order-note.server";
const actor="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",order_id="33333333-3333-4333-8333-333333333333",operation_id="44444444-4444-4444-8444-444444444444";
const note={order_id,operation_id,body:" note ",is_internal:false};
beforeEach(()=>{vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","test-only");h.guard.mockReset().mockResolvedValue(["admin"]);h.read.mockReset().mockResolvedValue({data:{id:order_id},error:null});h.rpc.mockReset().mockResolvedValue({data:{note_id:operation_id,order_id,audit_id:other,is_internal:false,created_at:"2026-11-25T00:00:00+00:00",replayed:false},error:null});});
afterEach(()=>vi.unstubAllEnvs());
describe("merchant note authority",()=>{
 it("binds exact text, visibility, actor and operation with no preview mutation",async()=>{const p=await manageMerchantOrderNote(actor,note);expect(p.state).toBe("preview");expect(h.rpc).not.toHaveBeenCalled();if(p.state!=="preview")throw new Error("preview required");const c={...note,confirm_token:p.confirm_token};await expect(manageMerchantOrderNote(other,c)).rejects.toThrow("confirm_token_invalid");await expect(manageMerchantOrderNote(actor,{...c,is_internal:true})).rejects.toThrow("confirm_token_stale");expect(h.rpc).not.toHaveBeenCalled();expect(await manageMerchantOrderNote(actor,c)).toMatchObject({state:"confirmed",receipt:{note_id:operation_id}});expect(h.rpc).toHaveBeenCalledWith("append_merchant_order_note_v1",{p_actor:actor,p_order:order_id,p_operation:operation_id,p_body:"note",p_internal:false});});
 it("refuses before database access if staff check fails",async()=>{h.guard.mockRejectedValueOnce(new Error("Staff access required"));await expect(appendMerchantOrderNote(actor,note)).rejects.toThrow("Staff");expect(h.rpc).not.toHaveBeenCalled();});
 it("does not report success for a mismatched receipt",async()=>{h.rpc.mockResolvedValueOnce({data:{note_id:other,order_id,audit_id:other,is_internal:false,created_at:"2026-11-25T00:00:00+00:00",replayed:false},error:null});await expect(appendMerchantOrderNote(actor,note)).rejects.toThrow("could not be verified");});
 it("rejects whitespace before writing",async()=>{await expect(appendMerchantOrderNote(actor,{...note,body:"  "})).rejects.toThrow();expect(h.rpc).not.toHaveBeenCalled();});
});
