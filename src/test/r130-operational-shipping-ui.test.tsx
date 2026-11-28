// @vitest-environment happy-dom
import React from "react";
import {render,screen,fireEvent,waitFor,cleanup} from "@testing-library/react";
import {afterEach,it,expect,vi} from "vitest";
import {OrderShippingAssignment} from "@/components/admin/OrderShippingAssignment";
const order={id:"20000000-0000-4000-8000-000000000001",status:"paid",currency:"MYR",shipping_cents:0,commerce_quote:{quote_hash:"a".repeat(64),shipping_region:"MY",lines:[{product_kind:"physical"}]},operational_shipping:{state:"ready" as const,assignment:null}};
const rate={id:"40000000-0000-4000-8000-000000000001",region:"MY",currency:"MYR",label:"Malaysia delivery"};
afterEach(cleanup);
it("shows original charge, filters region and saves only on explicit action",async()=>{
 const save=vi.fn().mockResolvedValue({});
 render(<OrderShippingAssignment order={order} rates={[rate,{...rate,id:"40000000-0000-4000-8000-000000000002",region:"SG",label:"Singapore"}]} pending={false} onSave={save}/>);
 expect(screen.getByText("Original shipping charge")).toBeTruthy();
 expect(screen.queryByRole("option",{name:"Singapore"})).toBeNull();
 fireEvent.change(screen.getByLabelText("Operational shipping choice"),{target:{value:rate.id}});
 expect(save).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Save shipping choice"}));
 await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));
 expect(save.mock.calls[0][0]).toMatchObject({order_id:order.id,shipping_rate_id:rate.id,expected_id:null});
});
it("retries exact operation on uncertain outcome",async()=>{
 const save=vi.fn().mockRejectedValueOnce(Error("network")).mockResolvedValueOnce({});
 render(<OrderShippingAssignment order={order} rates={[rate]} pending={false} onSave={save}/>);
 fireEvent.change(screen.getByLabelText("Operational shipping choice"),{target:{value:rate.id}});
 fireEvent.click(screen.getByRole("button",{name:"Save shipping choice"}));
 await screen.findByRole("alert");
 fireEvent.click(screen.getByRole("button",{name:"Retry exact choice"}));
 await waitFor(()=>expect(save).toHaveBeenCalledTimes(2));
 expect(save.mock.calls[0][0]).toEqual(save.mock.calls[1][0]);
});
it("hides editor for unverified and non-editable orders",()=>{
 const save=vi.fn();
 const {rerender}=render(<OrderShippingAssignment order={{...order,commerce_quote:null}} rates={[rate]} pending={false} onSave={save}/>);
 expect(screen.queryByLabelText("Operational shipping choice")).toBeNull();
 rerender(<OrderShippingAssignment order={{...order,status:"shipped"}} rates={[rate]} pending={false} onSave={save}/>);
 expect(screen.queryByLabelText("Operational shipping choice")).toBeNull();
 rerender(<OrderShippingAssignment order={{...order,operational_shipping:{state:"unavailable",assignment:null}}} rates={[rate]} pending={false} onSave={save}/>);
 expect(screen.queryByLabelText("Operational shipping choice")).toBeNull();
});
