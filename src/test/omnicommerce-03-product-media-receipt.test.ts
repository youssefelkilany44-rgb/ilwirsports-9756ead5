// @vitest-environment node
import {describe,it,expect,vi,beforeEach} from "vitest";
import {getProductMediaSlotReceipt,confirmProductMediaSlot} from "@/lib/store/product-media-slots.server";
import {issueConfirmToken,fingerprintConfirmState} from "@/lib/mcp/tools/_confirm-token";
import {canonicalJson} from "@/lib/store/mutation-protocol.server";
const state=vi.hoisted(()=>({owner:"03000000-0000-4000-8000-000000000001",other:"03000000-0000-4000-8000-000000000002",product:"03000000-0000-4000-8000-000000000003",request:"03000000-0000-4000-8000-000000000004",slotId:"03000000-0000-4000-8000-000000000005",result:null as any,rpcCount:0}));
vi.mock("@/lib/staff-guard.server",()=>({STORE_WRITE_ROLES:["admin"],assertStaff:async(actor:string)=>{if(![state.owner,state.other].includes(actor))throw new Error("denied")}}));
vi.mock("@/lib/store/media-library.server",()=>({readVerifiedMediaAsset:async()=>{throw new Error("unexpected source read")}}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{from:(table:string)=>{
 const filters:Record<string,string>={};
 const q={select:()=>q,eq:(k:string,v:string)=>{filters[k]=v;return q},maybeSingle:async()=>{
  if(table==="store_product_media_slot_receipts"){
   return {data:filters.request_id===state.request&&(!filters.actor||filters.actor===state.owner)&&(!filters.product_id||filters.product_id===state.product)?{actor:state.owner,result:state.result}:null,error:null};
  }
  throw new Error("readback unavailable");
 },order:()=>q};
 return q;
},rpc:async()=>{state.rpcCount++;return {data:state.result,error:null}}}}));
beforeEach(()=>{vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","test-only-confirmation-secret-0123456789");state.rpcCount=0;state.result={requestId:state.request,slot:{id:state.slotId,product_id:state.product,slot_key:"cart",variant_id:null,asset_id:null,gallery_image_id:null,asset_path:null,version:2,updated_at:"2026-11-25T00:00:00+00:00"}}});
const query={productId:state.product,requestId:state.request};
describe("exact artwork receipt recovery",()=>{
 it("restricts receipts to the actor and product and validates the stored result",async()=>{
  expect(await getProductMediaSlotReceipt(state.owner,query)).toEqual(state.result);
  expect(await getProductMediaSlotReceipt(state.other,query)).toBeNull();
  expect(await getProductMediaSlotReceipt(state.owner,{...query,productId:state.other})).toBeNull();
  await expect(getProductMediaSlotReceipt("outsider",query)).rejects.toThrow("denied");
  state.result.slot.asset_path="private/original.pdf";
  await expect(getProductMediaSlotReceipt(state.owner,query)).rejects.toThrow();
 });
 it("returns the committed receipt even if separate current-state read fails",async()=>{
  const request={...query,slot:"cart",expected:1,assetId:null,galleryImageId:null,sourceKey:null};
  const token=issueConfirmToken({actorId:state.owner,tool:"store_product_media_slot",target:state.product,fingerprint:fingerprintConfirmState(canonicalJson(request))});
  expect(await confirmProductMediaSlot(state.owner,request,token)).toEqual({receipt:state.result,state:null});
  expect(state.rpcCount).toBe(1);
  await expect(confirmProductMediaSlot(state.other,request,token)).rejects.toThrow();
  expect(state.rpcCount).toBe(1);
 });
});
