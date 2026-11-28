vi.mock("@/hooks/use-merchant-store-shortcut",()=>({useMerchantStoreShortcut:()=>({merchantMode:false,count:null})}));
import {afterEach,describe,it,expect,vi} from "vitest";
import {render,screen,cleanup} from "@testing-library/react";
import {readFileSync} from "node:fs";
vi.mock("@tanstack/react-router",()=>({Link:({to,children,...rest}:any)=><a href={to} {...rest}>{children}</a>}));
vi.mock("@tanstack/react-start",()=>({useServerFn:()=>vi.fn()}));
vi.mock("@tanstack/react-query",()=>({useQuery:()=>({data:[]})}));
vi.mock("@/lib/store.functions",()=>({listWishlist:vi.fn()}));
import {StoreHeaderShortcuts} from "@/components/store/StoreHeaderShortcuts";
afterEach(cleanup);
describe("R115 merchant entry",()=>{
 it("gives a verified merchant a work queue destination and count",()=>{
  render(<StoreHeaderShortcuts userSignedIn cartCount={0} cartOpen={false} onOpenCart={()=>{}} merchantMode merchantOrderCount={7}/>);
  expect(screen.getByRole("link",{name:"Manage customer orders, 7 need attention"})).toHaveAttribute("href","/admin/orders");
  expect(screen.getByText("7")).toBeInTheDocument();
 });
 it("does not disclose count or merchant route to ordinary or preview users",()=>{
  render(<StoreHeaderShortcuts userSignedIn preview cartCount={0} cartOpen={false} onOpenCart={()=>{}} merchantMode merchantOrderCount={7}/>);
  expect(screen.getByRole("link",{name:"My orders"})).toHaveAttribute("href","/orders");
  expect(screen.queryByText("7")).toBeNull();
 });
 it("a customer does not acquire merchant display from a count alone",()=>{
  render(<StoreHeaderShortcuts userSignedIn cartCount={0} cartOpen={false} onOpenCart={()=>{}} merchantOrderCount={7}/>);
  expect(screen.getByRole("link",{name:"My orders"})).toHaveAttribute("href","/orders");
  expect(screen.queryByText("7")).toBeNull();
 });
 it("merchant list exposes the personal shopping view and action entry",()=>{
  const s=readFileSync("src/routes/admin.orders.tsx","utf8");
  expect(s).toContain("Personal orders");
  expect(s).toContain("merchantOrderPrimaryAction");
  expect(s).toContain("Message customer");
 });
});


import {countMerchantStoreWork,merchantOrderPrimaryAction} from "@/lib/store/merchant-work-queue";
import type {MerchantOrderCandidate} from "@/lib/store/merchant-order-page";
const fixture=(id:string,status:string,payment_mode:string,extras:Partial<MerchantOrderCandidate>={}):MerchantOrderCandidate=>({id,created_at:"2026-11-28T00:00:00Z",status,payment_mode,order_items:[{id:"item"}],order_entitlements:[],free_claims:[],...extras});
describe("merchant work queue domain and mode",()=>{
 it("counts only actionable store work, including free claims, and deduplicates",()=>{
  const live=fixture("live","paid","live");
  expect(countMerchantStoreWork([live,live,fixture("free","packed","free"),fixture("sandbox","paid","sandbox"),fixture("unknown","paid","unknown"),fixture("pending","pending","live"),fixture("done","delivered","live"),fixture("mixed","paid","live",{order_entitlements:[{id:"e",kind:"membership"}]}),fixture("no-lines","paid","live",{order_items:[]})],true)).toBe(2);
 });
 it("rejects incomplete scan rather than returning a partial badge",()=>expect(()=>countMerchantStoreWork([],false)).toThrow());
 it("uses payment review rather than a fulfillment action for unsettled money",()=>expect(merchantOrderPrimaryAction({status:"pending_review"})).toBe("Review payment"));
 it("keeps admin self-support WhatsApp out of order detail",()=>expect(readFileSync("src/routes/admin.orders.$id.tsx","utf8")).not.toContain("admin_order_inquiry"));
});
