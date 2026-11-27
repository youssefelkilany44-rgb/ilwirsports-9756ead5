import { beforeEach, describe, expect, it, vi } from "vitest";
import { inventoryAdjustmentInputSchema, validateInventoryTarget } from "@/lib/store/inventory-adjustment-contract";
const G=vi.hoisted(()=>({rpc:vi.fn(),staff:vi.fn()}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{rpc:G.rpc}}));
vi.mock("@/lib/staff-guard.server",()=>({assertStaff:G.staff,STORE_WRITE_ROLES:["admin","store_manager"]}));
import {executeInventoryAdjustment} from "@/lib/store/inventory-adjustment.server";
const actor="11111111-1111-4111-8111-111111111111";
const variant="22222222-2222-4222-8222-222222222222";
const product="33333333-3333-4333-8333-333333333333";
const snapshot={variant_id:variant,product_id:product,version:"20",stock:4,reserved:2,available:2};
const request={mode:"preview",variant_id:variant,new_stock:5,reason:"received"} as const;
const receipt={audit_id:"44444444-4444-4444-8444-444444444444",variant_id:variant,changed:true,already_applied:false,
before:{product_id:product,version:"20",stock:4,reserved:2},after:{product_id:product,stock:5,reserved:2,reason:"received"}};
beforeEach(()=>{vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","unit-test-signing-only");G.rpc.mockReset().mockResolvedValue({data:snapshot,error:null});G.staff.mockReset().mockResolvedValue(["admin"]);});
async function confirmInput(){const preview=await executeInventoryAdjustment(actor,request);if(preview.mode!=="preview")throw Error("preview expected");return {...request,mode:"confirm",snapshot:preview.snapshot,confirmation_token:preview.confirmation_token};}
describe("signed manual inventory correction",()=>{
 it("validates held floor, integer and adjustment reason",()=>{
  expect(validateInventoryTarget(snapshot,1,"lost")).not.toBeNull();
  expect(validateInventoryTarget(snapshot,3,"received")).not.toBeNull();
  expect(validateInventoryTarget(snapshot,5,"damaged")).not.toBeNull();
  expect(validateInventoryTarget(snapshot,5,"received")).toBeNull();
  expect(inventoryAdjustmentInputSchema.safeParse({...request,new_stock:1.5}).success).toBe(false);
 });
 it("denies unauthorized actor before database",async()=>{G.staff.mockRejectedValueOnce(Error("Forbidden"));await expect(executeInventoryAdjustment(actor,request)).rejects.toThrow("Forbidden");expect(G.rpc).not.toHaveBeenCalled();});
 it("preview reads only; exact confirmation binds one operation key for replay",async()=>{
  const input=await confirmInput();expect(G.rpc).toHaveBeenCalledTimes(1);expect(G.rpc.mock.calls[0][0]).toBe("store_inventory_adjustment_snapshot_v1");
  G.rpc.mockResolvedValueOnce({data:receipt,error:null}).mockResolvedValueOnce({data:{...receipt,changed:false,already_applied:true},error:null});
  expect(await executeInventoryAdjustment(actor,input)).toMatchObject({mode:"confirmed",receipt});
  expect(await executeInventoryAdjustment(actor,input)).toMatchObject({mode:"confirmed",receipt:{already_applied:true}});
  expect(G.rpc.mock.calls[1][1].p_key).toBe(G.rpc.mock.calls[2][1].p_key);
 });
 it("rejects changed target, changed actor and stale receipt",async()=>{
  const input=await confirmInput();
  await expect(executeInventoryAdjustment(actor,{...input,new_stock:6})).rejects.toMatchObject({code:"confirmation_stale"});
  await expect(executeInventoryAdjustment(product,input)).rejects.toMatchObject({code:"confirmation_stale"});
  expect(G.rpc).toHaveBeenCalledTimes(1);
  G.rpc.mockResolvedValueOnce({data:null,error:{message:"INVENTORY_STALE_PREVIEW",code:"P0001"}});
  await expect(executeInventoryAdjustment(actor,input)).rejects.toMatchObject({code:"confirmation_stale",attemptOutcome:"not_applied"});
  G.rpc.mockResolvedValueOnce({data:null,error:{message:"INVENTORY_STALE_PREVIEW",code:"08006"}});
  await expect(executeInventoryAdjustment(actor,input)).rejects.toMatchObject({code:"backend_unavailable",attemptOutcome:"unverified"});
 });
 it("fails closed on inconsistent database receipt",async()=>{
  const input=await confirmInput();G.rpc.mockResolvedValueOnce({data:{...receipt,after:{...receipt.after,stock:9}},error:null});
  await expect(executeInventoryAdjustment(actor,input)).rejects.toMatchObject({code:"backend_unavailable"});
 });
});
