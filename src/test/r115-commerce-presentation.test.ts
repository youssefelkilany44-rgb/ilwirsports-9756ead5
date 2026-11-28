import {isCommercePurchaseSurface} from "@/lib/store/commerce-purchase-surface";
import {describe,it,expect} from "vitest";
import {readFileSync} from "node:fs";
const read=(p:string)=>readFileSync(p,"utf8");
describe("R115 checkout experience",()=>{
 it("isolates commerce link cloud and keeps essential help/legal footer",()=>{
  const root=read("src/routes/__root.tsx");
  expect(root).toContain("isCommercePurchaseSurface(pathname)");
  expect(root).toContain("<CommerceSupportFooter");
  expect(root).toContain('aria-label="Explore the network"');
 });
 it("renders a stable checkout skeleton rather than plain loading text",()=>{
  const checkout=read("src/components/store/Checkout.tsx");
  expect(checkout).toContain("<CheckoutLoadingShell");
  expect(checkout).not.toContain('return <div role="status" className="p-8 text-center text-mist">');
  expect(read("src/routes/checkout.tsx")).toContain("pendingComponent: CheckoutLoadingShell");
 });
 it("preloads the checkout route without initiating payment",()=>{
  expect(read("src/components/store/Cart.tsx")).toContain("router.preloadRoute({ to: checkoutHref");
 });
 it("does not display a raw UUID or sandbox label in recovery",()=>{
  const src=read("src/components/store/CheckoutCreationRecovery.tsx");
  expect(src).not.toContain('Order: {result.order_id}');
  expect(src).not.toContain('?" (sandbox)"');
  expect(src).toContain("result.order_id.slice(0,8)");
 });
});

describe("commerce chrome routing",()=>{
 it.each(["/store","/product/example","/cart","/checkout/guest","/orders","/library","/wishlist"])("keeps shopping focused on %s",p=>expect(isCommercePurchaseSurface(p)).toBe(true));
 it.each(["/","/discover","/blog/article","/membership","/admin/store","/storehouse","/products"])("preserves noncommerce chrome on %s",p=>expect(isCommercePurchaseSurface(p)).toBe(false));
});
