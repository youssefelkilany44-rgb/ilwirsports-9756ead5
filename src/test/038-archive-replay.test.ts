// @vitest-environment node
import {beforeEach,describe,it,expect,vi} from "vitest";
const h=vi.hoisted(()=>({row:{} as Record<string,unknown>,audits:new Map<string,any>(),clash:false,allowed:true,rpc:vi.fn(),unpublished:vi.fn()}));
vi.mock("@/lib/staff-guard.server",()=>{
 class StaffAccessError extends Error {}
 return {StaffAccessError,STORE_WRITE_ROLES:["admin","store_manager"],assertStaff:async()=>{if(!h.allowed)throw new StaffAccessError();return ["admin"];}};
});
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{
 from:(table:string)=>{
  let key="",clash=false;
  const q={select:()=>q,eq:(name:string,value:string)=>{if(name==="idempotency_key")key=value;return q;},neq:()=>{clash=true;return q;},limit:()=>q,
   maybeSingle:async()=>({data:table==="store_audit_log"?h.audits.get(key)??null:clash?h.clash?{id:"other"}:null:structuredClone(h.row),error:null})};
  return q;
 },rpc:(...args:unknown[])=>h.rpc(...args)
}}));
vi.mock("@/lib/store/publish-effects.server",()=>({onProductUnpublished:h.unpublished}));
import {previewVisibilityChange,confirmVisibilityChange,previewMutation} from "@/lib/store/product-authority.server";
const productId="11111111-1111-4111-8111-111111111111",ctx={userId:"22222222-2222-4222-8222-222222222222",supabase:{} as never};
const stamp="2026-11-25T03:00:00.000Z";
beforeEach(()=>{
 h.row={id:productId,slug:"kit",status:"published",catalog_visible:true,is_active:true,archived_at:null};
 h.audits.clear();h.clash=false;h.allowed=true;h.unpublished.mockReset().mockResolvedValue(undefined);
 h.rpc.mockReset().mockImplementation(async(name:string,args:any)=>{
   if(name!=="confirm_store_product_mutation")throw new Error("unexpected RPC");
   const before=structuredClone(h.row);
   Object.assign(h.row,args.p_patch,args.p_patch.status==="archived"?{archived_at:stamp}:{});
   h.audits.set(args.p_key,{id:"audit-one",actor:args.p_actor,entity_id:args.p_product_id,entity:"products",action:"mcp."+args.p_tool,before,after:structuredClone(h.row),omni_product_request:structuredClone(args.p_patch)});
   return {data:{changed:true,audit_id:"audit-one"},error:null};
 });
});
describe("archive intent and restore receipt",()=>{
 it("sends no client timestamp and replays committed archive without repeating effects",async()=>{
  const input={productId,mode:"archive" as const};
  const p=await previewVisibilityChange(input,ctx);
  await confirmVisibilityChange({...input,diffHash:p.diffHash},ctx);
  expect(h.rpc.mock.calls[0][1].p_patch).toEqual({status:"archived",is_active:false,catalog_visible:false});
  expect((await confirmVisibilityChange({...input,diffHash:p.diffHash},ctx)).changed).toBe(false);
  expect(h.rpc).toHaveBeenCalledTimes(1);
  expect(h.unpublished).toHaveBeenCalledTimes(1);
  await expect(confirmVisibilityChange({productId,mode:"unpublish",diffHash:p.diffHash},ctx)).rejects.toThrow("idempotency_conflict");
 });
 it("uses original collision suffix on restore replay, even after the collision disappears",async()=>{
  Object.assign(h.row,{status:"archived",is_active:false,catalog_visible:false,archived_at:stamp});
  h.clash=true;
  const input={productId,mode:"restore" as const};
  const p=await previewVisibilityChange(input,ctx);
  const first=await confirmVisibilityChange({...input,diffHash:p.diffHash},ctx);
  expect(first.slugSuffixed).toBe("kit-111111");
  h.clash=false;
  const replay=await confirmVisibilityChange({...input,diffHash:p.diffHash},ctx);
  expect(replay).toMatchObject({changed:false,audit_id:"audit-one",slugSuffixed:"kit-111111",row:{status:"draft",is_active:false,catalog_visible:false}});
  expect(h.rpc).toHaveBeenCalledTimes(1);
 });
 it("refuses changed legacy timestamp and revoked actor",async()=>{
  const input={productId,mode:"archive" as const};
  const p=await previewVisibilityChange(input,ctx);
  await confirmVisibilityChange({...input,diffHash:p.diffHash},ctx);
  const a=[...h.audits.values()][0];
  a.omni_product_request.archived_at=stamp;
  expect((await confirmVisibilityChange({...input,diffHash:p.diffHash},ctx)).changed).toBe(false);
  a.omni_product_request.archived_at="2000-01-01T00:00:00Z";
  await expect(confirmVisibilityChange({...input,diffHash:p.diffHash},ctx)).rejects.toThrow("idempotency_conflict");
  a.omni_product_request.archived_at=stamp;
  a.after.is_active=true;
  await expect(confirmVisibilityChange({...input,diffHash:p.diffHash},ctx)).rejects.toThrow("idempotency_conflict");
  h.allowed=false;
  await expect(confirmVisibilityChange({...input,diffHash:p.diffHash},ctx)).rejects.toThrow("Staff access required");
 });
 it("does not allow unpublish to restore an archived product or reuse an unrelated preview",async()=>{
  const live=await previewVisibilityChange({productId,mode:"unpublish"},ctx);
  Object.assign(h.row,{status:"archived",is_active:false,catalog_visible:false,archived_at:stamp});
  await expect(previewVisibilityChange({productId,mode:"unpublish"},ctx)).rejects.toThrow("restore_required");
  await expect(confirmVisibilityChange({productId,mode:"restore",diffHash:live.diffHash},ctx)).rejects.toThrow("stale_preview");
  const restore=await previewVisibilityChange({productId,mode:"restore"},ctx);
  await expect(confirmVisibilityChange({productId,mode:"unpublish",diffHash:restore.diffHash},ctx)).rejects.toThrow("restore_required");
  expect(h.rpc).not.toHaveBeenCalled();
 });
 it("rejects arbitrary visibility patches and non-visibility stamps",async()=>{
  await expect(previewMutation({productId,tool:"store_set_product_active",visibilityMode:"unpublish",patch:{is_active:true,status:"published",catalog_visible:true}},ctx)).rejects.toThrow("invalid_visibility_intent");
  await expect(previewMutation({productId,tool:"store_set_product_active",patch:{status:"draft"}},ctx)).rejects.toThrow("visibility_intent_required");
  expect(h.rpc).not.toHaveBeenCalled();
 });
 it("rejects generic payment rail preferences before preview",async()=>{
  await expect(previewMutation({productId,tool:"store_update_product_draft",patch:{payment_rails:{hitpay:false}}},ctx)).rejects.toThrow("protected_field");
  expect(h.rpc).not.toHaveBeenCalled();
 });
});