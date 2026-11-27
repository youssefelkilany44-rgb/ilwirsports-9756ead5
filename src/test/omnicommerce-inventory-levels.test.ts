import { beforeEach, describe, expect, it, vi } from "vitest";
import { inventoryPage,projectInventoryLevel } from "@/lib/store/inventory-levels";
const G=vi.hoisted(()=>({staff:vi.fn(),from:vi.fn(),rows:[] as unknown[],error:null as null|{message:string},filters:[] as unknown[][],count:null as number|null}));
vi.mock("@/lib/staff-guard.server",()=>({assertStaff:G.staff,STORE_WRITE_ROLES:["admin","store_manager"]}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{from:G.from}}));
import { readInventoryLevels } from "@/lib/store/inventory-levels.server";
import getLevels from "@/lib/mcp/tools/store-get-inventory-levels";
import lowStock from "@/lib/mcp/tools/store-list-low-stock";
vi.mock("@/lib/mcp/tools/_staff",()=>({STORE_ROLES:["admin","store_manager"],requireStaff:vi.fn(async(ctx:any)=>ctx.isAuthenticated()?{ok:true,userId:ctx.getUserId()}:{ok:false,code:"unauthenticated",error:"Sign in"}),guardStaffError:(g:any)=>({isError:true,structuredContent:{error:{code:g.code}}})}));
const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const actor=id(90),product=id(99);
function row(n:number,stock=20,reserved=0,overrides:Record<string,unknown>={}) {
 return {id:id(n),product_id:product,sku:"QA-"+n,size:"M",color:"Black",stock,reserved,
  products:{id:product,title:"QA jersey",product_kind:"physical",preorder:false,is_active:true,status:"published",
  fulfillment_type:null,inventory_policy:null,billing_model:null,delivery_method:null,payment_policy:null,
  archived_at:null,draft_of:null,catalog_visible:true,...overrides}};
}
beforeEach(()=>{
 G.rows=[];G.error=null;G.filters=[];G.count=null;G.staff.mockReset().mockResolvedValue(["admin"]);
 G.from.mockReset().mockImplementation(()=>{
 const q={select:vi.fn(()=>q),eq:(...a:unknown[])=>{G.filters.push(a);return q;},
 order:()=>q,limit:()=>q,gt:(...a:unknown[])=>{G.filters.push(a);return q;},
 then:(resolve:(x:unknown)=>unknown)=>Promise.resolve({data:G.rows,error:G.error,count:G.count??G.rows.length}).then(resolve)};
 return q;
 });
});
describe("OmniCommerce physical inventory availability",()=>{
 it("subtracts reservations and preserves invalid counts without inventing availability",()=>{
  expect(projectInventoryLevel(row(1,10,8))).toMatchObject({on_hand:10,reserved:8,available:2,finite:true});
  expect(projectInventoryLevel(row(2,3,4))).toMatchObject({available:null,reconciliation_required:true});
  expect(projectInventoryLevel(row(3,3,-1))).toMatchObject({available:null,reconciliation_required:true});
 });
 it("only lists live finite low stock, including zero and invalid stock",()=>{
  const rows=[row(1,10,8),row(2,0),row(3,1,2),row(4,1,0,{preorder:true}),row(5,1,0,{status:"draft"}),
  row(6,1,0,{catalog_visible:false}),row(7,10),row(8,1,0,{inventory_policy:"unlimited"}),row(9,1,0,{catalog_visible:null})];
  expect(inventoryPage(rows,20,10).items.map(r=>r.variant_id)).toEqual([id(1),id(2),id(3)]);
 });
 it("never ends pagination early on a page without low-stock matches",()=>{
  const page=inventoryPage([row(1),row(2),row(3,0)],2,10);
  expect(page).toMatchObject({items:[],next_cursor:id(2),complete:false,scanned:2});
  expect(inventoryPage([row(3,0)],2,10)).toMatchObject({complete:true,next_cursor:null,scanned:1});
 });
 it("validates row ownership and rejects nonphysical and malformed data",()=>{
  expect(()=>projectInventoryLevel({...row(1),product_id:id(123)})).toThrow("INVENTORY_PRODUCT_MISMATCH");
  expect(()=>projectInventoryLevel(row(1,1,0,{product_kind:"digital_download"}))).toThrow();
  expect(()=>projectInventoryLevel({...row(1),reserved:null})).toThrow();
 });
 it("denies role before the read, validates filter and uses bounded scope",async()=>{
  G.staff.mockRejectedValueOnce(Error("Forbidden"));
  await expect(readInventoryLevels(actor,{})).rejects.toThrow("Forbidden");
  expect(G.from).not.toHaveBeenCalled();
  await expect(readInventoryLevels(actor,{limit:101})).rejects.toThrow();
  expect(G.from).not.toHaveBeenCalled();
  G.rows=[row(5,8,2)];
  expect(await readInventoryLevels(actor,{product_id:product,cursor:id(4),limit:10},true)).toMatchObject({scope:"global_variant_inventory",items:[{available:6}]});
  expect(G.filters).toEqual([["products.product_kind","physical"],["product_id",product],["id",id(4)]]);
 });
 it("rejects hidden server clipping, duplicate and foreign-scope rows",async()=>{
  G.rows=[row(5)];G.count=4;
  await expect(readInventoryLevels(actor,{limit:10})).rejects.toThrow("Inventory read unavailable");
  G.count=null;G.rows=[row(5),row(5)];
  await expect(readInventoryLevels(actor,{})).rejects.toThrow("scope or order invalid");
  G.rows=[row(5)];
  await expect(readInventoryLevels(actor,{product_id:id(123)})).rejects.toThrow("scope or order invalid");
  await expect(readInventoryLevels(actor,{cursor:id(5)})).rejects.toThrow("scope or order invalid");
 });
 it("executes actual MCP success, role-denial and bounded-error handlers",async()=>{
  const ctx={isAuthenticated:()=>true,getUserId:()=>actor} as any;
  G.rows=[row(5,9,8)];
  const result=await getLevels.handler({product_id:undefined,cursor:undefined,limit:10},ctx);
  expect(result).toMatchObject({structuredContent:{result:{items:[{variant_id:id(5),available:1}],complete:true}}});
  const low=await lowStock.handler({product_id:undefined,cursor:undefined,limit:10,threshold:2},ctx);
  expect(low).toMatchObject({structuredContent:{result:{threshold:2,items:[{available:1}]}}});
  G.from.mockClear();
  expect(await lowStock.handler({product_id:undefined,cursor:undefined,limit:10,threshold:2},{isAuthenticated:()=>false} as any)).toMatchObject({isError:true});
  expect(G.from).not.toHaveBeenCalled();
  G.error={message:"private raw db error"};
  const denied=await getLevels.handler({product_id:undefined,cursor:undefined,limit:10},ctx);
  expect(denied).toMatchObject({isError:true,structuredContent:{error:{code:"backend_unavailable"}}});
  expect(JSON.stringify(denied)).not.toContain("private raw db error");
 });
 it("returns an error, not fabricated empty stock, on database failure",async()=>{
  G.error={message:"network"};
  await expect(readInventoryLevels(actor,{})).rejects.toThrow("Inventory read unavailable");
 });
});
