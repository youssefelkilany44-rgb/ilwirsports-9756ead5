import { describe, expect, it } from "vitest";
import { filterCustomerOrderHistory } from "@/lib/store/customer-order-views";
const orders = [
  { id:"pending", status:"pending" },
  { id:"review", status:"pending_review" },
  { id:"paid", status:"paid" },
  { id:"shipped", status:"shipped" },
  { id:"delivered", status:"delivered" },
  { id:"refund", status:"refund_requested" },
  { id:"unknown", status:"unknown" },
];
describe("Spec037 Agent2 customer post-purchase history", () => {
  it("keeps all server-authorized records visible in All", () => {
    expect(filterCustomerOrderHistory(orders,"all")).toEqual(orders);
    expect(filterCustomerOrderHistory(orders,"all")).not.toBe(orders);
  });
  it("filters by actual server order statuses without inventing fulfilment", () => {
    expect(filterCustomerOrderHistory(orders,"awaiting_payment").map(x=>x.id)).toEqual(["pending","review"]);
    expect(filterCustomerOrderHistory(orders,"active").map(x=>x.id)).toEqual(["paid","shipped"]);
    expect(filterCustomerOrderHistory(orders,"complete").map(x=>x.id)).toEqual(["delivered"]);
    expect(filterCustomerOrderHistory(orders,"refunds").map(x=>x.id)).toEqual(["refund"]);
  });
  it("does not silently recategorize an unknown legacy transaction", () => {
    expect(filterCustomerOrderHistory(orders,"active").some(x=>x.id==="unknown")).toBe(false);
    expect(filterCustomerOrderHistory(orders,"all").some(x=>x.id==="unknown")).toBe(true);
  });
});
