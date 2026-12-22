import {afterEach,beforeEach,describe,it,expect,vi} from "vitest";
import {cleanup,render,screen,waitFor,fireEvent} from "@testing-library/react";
import {ensureCheckoutCreationIdentity,rememberCheckoutCreation,readCheckoutCreationIdentity} from "@/lib/store/checkout-creation-identity";
const h=vi.hoisted(()=>({read:vi.fn(),guestRead:vi.fn(),replay:vi.fn(),retry:vi.fn(),release:vi.fn(),actor:"33333333-3333-4333-8333-333333333333"}));
vi.mock("@tanstack/react-start",()=>({useServerFn:(fn:unknown)=>fn}));
vi.mock("@tanstack/react-router",()=>({Link:({children,...props}:any)=><a href={props.to} onClick={props.onClick}>{children}</a>}));
vi.mock("@/lib/auth-boot",()=>({authBoot:{getState:()=>({user:{id:h.actor},session:{user:{id:h.actor},access_token:"fixture"},actorRevision:1,authConfirmed:true})}}));
vi.mock("@/lib/orders.functions",()=>({getMemberCheckoutRecoveryJourney:h.read}));
vi.mock("@/lib/guest-checkout.functions",()=>({getGuestCheckoutRecoveryJourney:h.guestRead}));
vi.mock("@/lib/store/welcome-claim-release.functions",()=>({releaseAbandonedWelcomeClaim:h.release}));
vi.mock("@/components/store/CheckoutExactReplayForm",()=>({CheckoutExactReplayForm:()=>null}));
import {CheckoutCreationRecovery,useCheckoutCreationRecovery} from "@/components/store/CheckoutCreationRecovery";
const requestId="11111111-1111-4111-8111-111111111111",orderId="22222222-2222-4222-8222-222222222222",quoteHash="a".repeat(64);
const receipt={state:"ready",request_id:requestId,order_id:orderId,quote_hash:quoteHash,total_cents:3325,currency:"MYR",payment_mode:"sandbox",receipt_at:"2026-11-28T07:40:04Z"};
function Page({currentQuoteHash,canReplayKnown=false}:{currentQuoteHash?:string|null;canReplayKnown?:boolean}={}){
 const recovery=useCheckoutCreationRecovery(true,{actor:h.actor,revision:1,guest:false,isCurrent:()=>true},false);
 return recovery.held?<CheckoutCreationRecovery recovery={recovery} currentQuoteHash={currentQuoteHash} canReplayKnown={canReplayKnown} onRetry={h.retry} onReplay={h.replay} onReplayKnown={h.replay}/>:<p>Shipping and payment selection</p>;
}
beforeEach(()=>{localStorage.clear();vi.resetAllMocks();h.release.mockResolvedValue({released:true,reason:"released"});ensureCheckoutCreationIdentity(localStorage,h.actor,false,quoteHash,()=>requestId);rememberCheckoutCreation(localStorage,h.actor,false,{creation_request_id:requestId},orderId);});
afterEach(cleanup);
describe("R108 normal checkout reentry",()=>{
 it("automatically leaves a closed isolated Sandbox order and renders normal checkout without initiating payment",async()=>{
  h.read.mockResolvedValue({receipt,disposition:"closed_test",original_request:null});
  render(<Page/>);
  await screen.findByText("Shipping and payment selection");
  expect(readCheckoutCreationIdentity(localStorage,h.actor,false)).toBeNull();
  expect(h.replay).not.toHaveBeenCalled();
 });
 it("keeps a real unresolved order in recovery, with the previous order link",async()=>{
  h.read.mockResolvedValue({receipt:{...receipt,payment_mode:"live"},disposition:"recorded",original_request:null});
  render(<Page/>);
  await screen.findByText("Previous order");
  expect(screen.getByText("View order details")).toBeInTheDocument();
  expect(readCheckoutCreationIdentity(localStorage,h.actor,false)?.order_id).toBe(orderId);
  expect(h.replay).not.toHaveBeenCalled();
 });
 it("does not redirect a completed old order and supports an explicit new purchase",async()=>{
  h.read.mockResolvedValue({receipt,disposition:"settled",original_request:null});
  render(<Page/>);
  fireEvent.click(await screen.findByRole("button",{name:"Start new checkout"}));
  await screen.findByText("Shipping and payment selection");
  expect(readCheckoutCreationIdentity(localStorage,h.actor,false)).toBeNull();
  expect(h.replay).not.toHaveBeenCalled();
 });
 it("does not remove an unresolved marker if the server read fails",async()=>{
  h.read.mockRejectedValue(Error("offline"));
  render(<Page/>);
  await screen.findByRole("button",{name:"Try again"});
  expect(readCheckoutCreationIdentity(localStorage,h.actor,false)?.order_id).toBe(orderId);
  expect(h.replay).not.toHaveBeenCalled();
 });
});
describe("R114 verified separate purchase",()=>{
 it("does not auto-replay a different cart, keeps the earlier attempt and allows a new identity",async()=>{
  h.read.mockResolvedValue({receipt:{...receipt,payment_mode:"live"},disposition:"recorded",original_request:null});
  const nextQuote="b".repeat(64),nextId="44444444-4444-4444-8444-444444444444";
  render(<Page currentQuoteHash={nextQuote} canReplayKnown/>);
  const start=await screen.findByRole("button",{name:"Checkout new items"});
  expect(h.replay).not.toHaveBeenCalled();
  fireEvent.click(start);
  await screen.findByText("Shipping and payment selection");
  expect(readCheckoutCreationIdentity(localStorage,h.actor,false)).toBeNull();
  // The explicit "Checkout new items" act releases a welcome claim still parked
  // on the order being left behind, keyed to that exact order.
  expect(h.release).toHaveBeenCalledWith({data:{order_id:orderId}});
  expect(ensureCheckoutCreationIdentity(localStorage,h.actor,false,nextQuote,()=>nextId).creation_request_id).toBe(nextId);
  const archived=JSON.parse(localStorage.getItem("ilwir:checkout-creation:v1:member:"+h.actor+":saved:"+quoteHash)!);
  expect(archived).toMatchObject({creation_request_id:requestId,order_id:orderId,quote_hash:quoteHash});
 });
 it("does not auto-replay while the current cart quote is still loading",async()=>{
  h.read.mockResolvedValue({receipt,disposition:"recorded",original_request:null});
  render(<Page currentQuoteHash={null} canReplayKnown/>);
  await screen.findByText("Previous order");
  expect(h.replay).not.toHaveBeenCalled();
  expect(screen.queryByRole("button",{name:"Checkout new items"})).toBeNull();
 });
 it("cannot discard an unverified earlier attempt even when a new quote is available",async()=>{
  h.read.mockRejectedValue(Error("offline"));
  render(<Page currentQuoteHash={"b".repeat(64)} canReplayKnown/>);
  await screen.findByRole("button",{name:"Try again"});
  expect(screen.queryByRole("button",{name:"Checkout new items"})).toBeNull();
  expect(readCheckoutCreationIdentity(localStorage,h.actor,false)?.order_id).toBe(orderId);
 });
});
