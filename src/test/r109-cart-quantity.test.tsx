import {afterEach,beforeEach,describe,it,expect,vi} from "vitest";
import {render,screen,fireEvent,waitFor,cleanup,act} from "@testing-library/react";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
const h=vi.hoisted(()=>({read:vi.fn(),update:vi.fn(),clear:vi.fn(),error:vi.fn(),success:vi.fn(),nav:vi.fn(),quote:{data:{currency:"MYR"} as any,isError:false,isFetching:false}}));
vi.mock("@tanstack/react-start",()=>({useServerFn:(f:unknown)=>f}));
vi.mock("@tanstack/react-router",()=>({Link:({children}:any)=><a>{children}</a>,useNavigate:()=>h.nav,useLocation:()=>({pathname:"/cart"}),useRouter:()=>({history:{back:vi.fn()},preloadRoute:async()=>undefined}),useCanGoBack:()=>false}));
vi.mock("@/lib/cart.functions",()=>({getCart:h.read,updateCartItem:h.update,clearCart:h.clear}));
vi.mock("@/lib/store-preview.functions",()=>({getPreviewCart:vi.fn(),updatePreviewCartItem:vi.fn(),clearPreviewCart:vi.fn()}));
vi.mock("@/lib/profile.functions",()=>({getRewards:async()=>({rewards:[]})}));
vi.mock("@/lib/store-offers.functions",()=>({getStoreOffersPublic:async()=>({gwp:null})}));
vi.mock("@/lib/auth",()=>({useAuth:()=>({user:{id:"33333333-3333-4333-8333-333333333333"},authConfirmed:true,actorRevision:1})}));
vi.mock("@/lib/auth-boot",()=>({authBoot:{getState:()=>({user:{id:"33333333-3333-4333-8333-333333333333"},session:{user:{id:"33333333-3333-4333-8333-333333333333"},access_token:"fixture"},authConfirmed:true,actorRevision:1})}}));
vi.mock("@/lib/auth-lapse",()=>({useIsAuthLapsed:()=>false}));
vi.mock("@/hooks/use-customer-commerce-realtime",()=>({useCustomerCommerceRealtime:()=>undefined}));
vi.mock("@/hooks/useCommerceQuote",()=>({useCommerceQuote:()=>h.quote,parseQuoteLineIssues:()=>[]}));
vi.mock("@/components/store/CommerceQuoteSummary",()=>({CommerceQuoteSummary:()=> <p data-testid="confirmed-quote">Server total</p>}));
vi.mock("@/components/store/TrustRow",()=>({TrustRow:()=>null}));
vi.mock("@/lib/i18n",()=>({useI18n:()=>({t:(key:string)=>key})}));
vi.mock("@/lib/commerce-events",()=>({trackRemoveFromCart:vi.fn(),trackViewCart:vi.fn()}));
vi.mock("sonner",()=>({toast:{error:h.error,success:h.success}}));
import {Cart} from "@/components/store/Cart";
import {useCartCount} from "@/hooks/use-cart-count";
function Badge(){return <output data-testid="bag-count">{useCartCount()}</output>;}
const id="11111111-1111-4111-8111-111111111111";
function bag(quantity:number){return {cartId:"44444444-4444-4444-8444-444444444444",items:quantity?[{id,quantity,variant_id:"22222222-2222-4222-8222-222222222222",product_variants:{id:"22222222-2222-4222-8222-222222222222",price_cents:3500,products:{title:"Jersey",currency:"MYR",product_kind:"physical",product_images:[]}}}]:[],subtotal:quantity*3500,total:quantity*3500,shipping:0};}
function page(mode:"real"|"sandbox"="real",badge=false,embedded=false){const qc=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});render(<QueryClientProvider client={qc}><Cart source="live" mode={mode} embedded={embedded}/>{badge&&<Badge/>}</QueryClientProvider>);return qc;}
const plus=()=>screen.getByRole("button",{name:"store.cart.increaseQuantity"});
const minus=()=>screen.getByRole("button",{name:"store.cart.decreaseQuantity"});
const pay=()=>screen.getByRole("button",{name:/cart.checkout/});
beforeEach(()=>{vi.resetAllMocks();h.quote={data:{currency:"MYR"},isError:false,isFetching:false};h.read.mockResolvedValue(bag(1));});
afterEach(cleanup);
describe("R109 real cart controls",()=>{
 it("treats an HTTP-200 failure envelope as a failed edit, not a silent success",async()=>{
  h.update.mockResolvedValue({fallback:true,error:"SERVER_FN_TRANSIENT_FAILURE",debugMessage:"unavailable"});
  page();await screen.findByText("Jersey");fireEvent.click(plus());
  await waitFor(()=>expect(h.error).toHaveBeenCalled());
  expect(screen.getByText("1")).toBeTruthy();
 });
 it("does not re-enable quantity or checkout against stale server data while confirmation is in flight",async()=>{
  let resolve!: (v:unknown)=>void;
  h.read.mockResolvedValueOnce(bag(1)).mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));
  h.update.mockResolvedValue({ok:true,id,quantity:2});
  page();await screen.findByText("Jersey");fireEvent.click(plus());
  await waitFor(()=>expect(h.read).toHaveBeenCalledTimes(2));
  expect(plus()).toBeDisabled();expect(pay()).toBeDisabled();
  await act(async()=>resolve(bag(2)));
  await waitFor(()=>expect(plus()).toBeEnabled());expect(screen.getByText("2")).toBeTruthy();
  h.update.mockResolvedValue({ok:true,id,quantity:1});h.read.mockResolvedValue(bag(1));
  fireEvent.click(minus());await waitFor(()=>expect(screen.getByText("1")).toBeTruthy());
 });
 it("disables decrement at one and prevents sending a meaningless update",async()=>{
  page("sandbox");await screen.findByText("Jersey");
  expect(minus()).toBeDisabled();
  fireEvent.click(minus());expect(h.update).not.toHaveBeenCalled();
 });
 it("updates the visible quantity immediately and rolls back a rejected write",async()=>{
  let finish!: (v:unknown)=>void;
  h.update.mockImplementation(()=>new Promise(r=>{finish=r;}));
  page();await screen.findByText("Jersey");fireEvent.click(plus());
  await screen.findByText("2");
  expect(pay()).toBeDisabled();
  await act(async()=>finish({fallback:true,error:"SERVER_FN_TRANSIENT_FAILURE"}));
  await screen.findByText("1");
  expect(h.error).toHaveBeenCalled();
 });
 it("keeps the bag badge and the line in the same cache during an edit",async()=>{
  let finish!: (v:unknown)=>void;
  h.update.mockImplementation(()=>new Promise(r=>{finish=r;}));
  page("real",true);await screen.findByText("Jersey");
  await waitFor(()=>expect(screen.getByTestId("bag-count")).toHaveTextContent("1"));
  fireEvent.click(plus());
  await waitFor(()=>expect(screen.getByTestId("bag-count")).toHaveTextContent("2"));
  h.read.mockResolvedValue(bag(2));await act(async()=>finish({ok:true,id,quantity:2}));
  await waitFor(()=>expect(plus()).toBeEnabled());
  expect(screen.getByTestId("bag-count")).toHaveTextContent("2");
 });
 it("never treats a different line acknowledgement as success",async()=>{
  h.update.mockResolvedValue({ok:true,id:"22222222-2222-4222-8222-222222222222",quantity:2});
  page();await screen.findByText("Jersey");fireEvent.click(plus());
  await waitFor(()=>expect(h.error).toHaveBeenCalled());
 });
 it("disables increment at the server quantity limit",async()=>{
  h.read.mockResolvedValue(bag(20));page();await screen.findByText("Jersey");expect(plus()).toBeDisabled();
 });
});
describe("R110 quiet cart pricing",()=>{
 it("keeps a confirmed price summary mounted during a same-request background refresh",async()=>{
  h.quote={data:{currency:"MYR"},isError:false,isFetching:true};
  page();await screen.findByText("Jersey");
  expect(screen.getByTestId("confirmed-quote")).toBeInTheDocument();
  expect(screen.queryByText("commerce.quote.loading")).toBeNull();
 });
 it("shows the current item subtotal, not a blank order summary, during a new quantity quote",async()=>{
  h.quote={data:undefined,isError:false,isFetching:true};
  h.read.mockResolvedValue(bag(2));page();await screen.findByText("Jersey");
  expect(screen.getByTestId("cart-provisional-subtotal")).toHaveTextContent("MYR 70.00");
  expect(pay()).toBeDisabled();
 });
});

 it("does not combine different currencies while obtaining a new quote",async()=>{
  h.quote={data:undefined,isError:false,isFetching:true};
  const mixed=bag(1);
  const second=structuredClone(mixed.items[0]);
  second.id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  second.product_variants.products.title="Other currency";
  second.product_variants.products.currency="USD";
  mixed.items.push(second);
  h.read.mockResolvedValue(mixed);page();await screen.findByText("Other currency");
  expect(screen.queryByTestId("cart-provisional-subtotal")).toBeNull();
  expect(pay()).toBeDisabled();
 });

describe("R119 non-overlapping cart summary",()=>{
 it.each([true,false])("keeps the summary in normal flow (embedded=%s)",async(embedded)=>{
  page("real",false,embedded);await screen.findByText("Jersey");
  const summary=screen.getByRole("region",{name:"Order summary"});
  expect(summary.classList.contains("sticky")).toBe(false);
  expect(summary.classList.contains("fixed")).toBe(false);
  expect(plus()).toBeEnabled();expect(pay()).toBeEnabled();
 });
});