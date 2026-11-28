// @vitest-environment node
import {describe,it,expect,vi} from "vitest";
import {customerCommerceInvalidation} from "@/lib/store/customer-commerce-refresh";
describe("customer commerce change signals",()=>{
 it("only invalidates the current actor and revision, ignores late events after cleanup",()=>{
  let current=true;
  const invalidate=vi.fn();
  const refresh=customerCommerceInvalidation("actor-a",4,()=>current,invalidate);
  refresh.notify();
  expect(invalidate.mock.calls.map(([key])=>key)).toEqual([
   ["my-orders","actor-a",4],["my-library","actor-a",4],["my-free-reward-receipt","actor-a",4],["purchase-receipt","actor-a",4],["cart","actor-a",4],["checkout-rails","actor-a",4]
  ]);
  current=false;refresh.notify();expect(invalidate).toHaveBeenCalledTimes(6);
  current=true;refresh.stop();refresh.notify();expect(invalidate).toHaveBeenCalledTimes(6);
 });
});
