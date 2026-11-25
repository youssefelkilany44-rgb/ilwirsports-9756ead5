// @vitest-environment node
import {describe,it,expect,vi} from "vitest";
import {readCustomerOrderNotes} from "@/lib/store/customer-order-notes.server";
const actor="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",id="33333333-3333-4333-8333-333333333333";
const row={id,order_id:id,body:"Your parcel is ready.",created_at:"2026-11-25T00:00:00Z",is_internal:false,orders:{user_id:actor}};
function client(data:unknown,error:unknown=null){
 const chain={select:vi.fn(),eq:vi.fn(),order:vi.fn(),limit:vi.fn().mockResolvedValue({data,error})};
 chain.select.mockReturnValue(chain);chain.eq.mockReturnValue(chain);chain.order.mockReturnValue(chain);
 return {from:vi.fn().mockReturnValue(chain),chain};
}
describe("customer order updates",()=>{
 it("selects only public owner-scoped notes and strips ownership metadata",async()=>{
  const c=client([row]);expect(await readCustomerOrderNotes(c as never,actor,id)).toEqual({notes:[{id,body:row.body,created_at:row.created_at}],has_more:false});
  expect(c.from).toHaveBeenCalledWith("order_notes");
  expect(c.chain.eq.mock.calls).toEqual([["order_id",id],["is_internal",false],["orders.user_id",actor]]);
  expect(c.chain.limit).toHaveBeenCalledWith(21);
 });
 it("does not disclose a returned internal or foreign note even if the query is wrong",async()=>{
  for(const r of [{...row,is_internal:true},{...row,orders:{user_id:other}},{...row,order_id:other}]){
   await expect(readCustomerOrderNotes(client([r]) as never,actor,id)).rejects.toThrow("Order updates unavailable");
  }
 });
 it("bounds the result and reports truncation",async()=>{
  expect(await readCustomerOrderNotes(client(Array.from({length:21},()=>row)) as never,actor,id)).toMatchObject({has_more:true,notes:Array.from({length:20},()=>({id,body:row.body,created_at:row.created_at}))});
 });
 it("fails closed without returning raw DB errors",async()=>{
  await expect(readCustomerOrderNotes(client(null,{message:"private SQL details"}) as never,actor,id)).rejects.toThrow("Order updates unavailable. Try again.");
  const c=client([]);await expect(readCustomerOrderNotes(c as never,"bad",id)).rejects.toThrow();expect(c.from).not.toHaveBeenCalled();
 });
});
