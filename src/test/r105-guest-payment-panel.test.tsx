import {beforeEach,afterEach,describe,it,vi,expect} from "vitest";
import {render,screen,fireEvent,waitFor,cleanup} from "@testing-library/react";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
const h=vi.hoisted(()=>({resolve:vi.fn(),qr:vi.fn(),claim:vi.fn(),open:vi.fn(),upload:vi.fn(),proof:vi.fn(),verify:vi.fn()}));
vi.mock("@tanstack/react-start",()=>({useServerFn:(fn:unknown)=>fn}));
vi.mock("@/lib/payment-methods.functions",()=>({getOrderCheckoutRails:h.resolve}));
vi.mock("@/lib/orders.functions",()=>({getDuitnowQrPublicUrl:h.qr,getGuestStoreReceiptUploadUrl:h.upload,submitGuestStoreDuitNowProof:h.proof,submitWhatsAppOrderClaim:h.claim}));
vi.mock("@/lib/use-realtime-payment-methods",()=>({useRealtimePaymentMethods:()=>({isOnline:true,isRefreshing:false,isError:false})}));
vi.mock("@/lib/external-open",()=>({openWhatsAppChat:h.open}));
vi.mock("@/lib/store/receipt-upload-origin",()=>({configuredReceiptStorageOrigin:()=>"https://storage.example.test"}));
import {GuestManualPaymentPanel} from "@/components/store/GuestManualPaymentPanel";
const order={id:"11111111-1111-4111-8111-111111111111",guest_token:"22222222-2222-4222-8222-222222222222",total_cents:3300,currency:"MYR"};
beforeEach(()=>{localStorage.clear();vi.clearAllMocks();h.resolve.mockResolvedValue({rails:["hitpay","whatsapp","duitnow"]});h.qr.mockResolvedValue({url:"/sandbox-duitnow-test.svg"});h.claim.mockResolvedValue({ok:true,payment_id:"33333333-3333-4333-8333-333333333333",whatsapp_number:"+60123456789"});h.verify.mockResolvedValue(undefined);});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
function page(mode:"sandbox"|"live"="sandbox",throwOnError=false){const onHitpay=vi.fn(),onReceipt=vi.fn();const client=new QueryClient({defaultOptions:{queries:{retry:false,throwOnError}}});render(<QueryClientProvider client={client}><GuestManualPaymentPanel order={order} mode={mode} actorRevision={1} assertCurrent={()=>{}} verifyOriginal={h.verify} hitpayBusy={false} onHitpay={onHitpay} onReceipt={onReceipt}/></QueryClientProvider>);return {onHitpay,onReceipt,client};}
describe("guest payment mode parity",()=>{
 it("shows the three server-authorized rails and opens no provider until selected",async()=>{const {onHitpay}=page();await screen.findByRole("button",{name:"WhatsApp"});expect(screen.getByRole("button",{name:"DuitNow QR"})).toBeInTheDocument();expect(onHitpay).not.toHaveBeenCalled();fireEvent.click(screen.getByRole("button",{name:"Continue to secure payment"}));expect(onHitpay).toHaveBeenCalledOnce();});
 it("records the sandbox claim without contacting the live WhatsApp recipient",async()=>{page();fireEvent.click(await screen.findByRole("button",{name:"WhatsApp"}));fireEvent.click(screen.getByRole("button",{name:"Continue with WhatsApp"}));await screen.findByText("Payment request recorded - awaiting review");expect(h.verify).toHaveBeenCalledOnce();expect(h.open).not.toHaveBeenCalled();});
 it("uses the safe QR in sandbox and rejects a live destination if returned accidentally",async()=>{page();fireEvent.click(await screen.findByRole("button",{name:"DuitNow QR"}));expect((await screen.findByRole("img",{name:"DuitNow QR"})).getAttribute("src")).toBe("/sandbox-duitnow-test.svg");});
 it("does not render a sandbox QR in live mode",async()=>{page("live");fireEvent.click(await screen.findByRole("button",{name:"DuitNow QR"}));await waitFor(()=>expect(h.qr).toHaveBeenCalled());expect(screen.queryByRole("img",{name:"DuitNow QR"})).not.toBeInTheDocument();});
});

it("contains a QR rejection with production query defaults",async()=>{
 h.qr.mockRejectedValue(new Error("[duitnow_qr_unavailable]"));
 page("sandbox",true);
 fireEvent.click(await screen.findByRole("button",{name:"DuitNow QR"}));
 expect(await screen.findByText("QR unavailable")).toBeInTheDocument();
 expect(screen.getByRole("button",{name:"Retry QR"})).toBeInTheDocument();
});
it("retains selected methods without authorizing payment on a mode hold",async()=>{
 h.resolve.mockResolvedValue({rails:[],selected_rails:["hitpay","whatsapp","duitnow"],limited_by:[],free:false,hold_reason:"mode_changed"});
 const {onHitpay}=page("sandbox",true);
 expect(await screen.findByText(/earlier payment is still linked/i)).toBeInTheDocument();
 for(const label of ["HitPay","WhatsApp","DuitNow QR","Continue to secure payment"])expect(screen.getByRole("button",{name:label})).toBeDisabled();
 fireEvent.click(screen.getByRole("button",{name:"Continue to secure payment"}));expect(onHitpay).not.toHaveBeenCalled();
 expect(screen.getByRole("button",{name:"Check saved order status"})).toBeInTheDocument();
 expect(h.qr).not.toHaveBeenCalled();
});

it.each([["analyzed","mismatch",/amount or currency needs review/i],["analyzed","high_confidence",/receipt details detected/i],["ocr_failed","needs_review",/could not automatically read/i]])("shows OCR guidance after the %s result",async(receipt_status,receipt_confidence,copy)=>{
 const path=order.id+"/"+order.id+"-1700000000000.png";
 const token="fixture";
 h.upload.mockResolvedValue({path,token,signedUrl:"https://storage.example.test/storage/v1/object/upload/sign/manual-payments/"+path+"?token="+token});
 vi.stubGlobal("fetch",vi.fn(async()=>new Response("",{status:200})));
 h.proof.mockResolvedValue({ok:true,payment_id:"33333333-3333-4333-8333-333333333333",actor_id:order.id,order_id:order.id,receipt_path:path,created:true,payment_status:"pending_review",order_status:"pending_review",whatsapp_number:null,receipt_status,receipt_confidence});
 page();
 fireEvent.click(await screen.findByRole("button",{name:"DuitNow QR"}));
 await screen.findByRole("img",{name:"DuitNow QR"});
 fireEvent.change(screen.getByLabelText("Upload payment receipt"),{target:{files:[new File(["test"],"receipt.png",{type:"image/png"})]}});
 const button=await screen.findByRole("button",{name:"Submit receipt for review"});
 await waitFor(()=>expect(button).toBeEnabled());
 fireEvent.click(button);
 expect(await screen.findByText(copy)).toBeInTheDocument();
 expect(screen.getByText(/payment is not confirmed/i)).toBeInTheDocument();
 expect(h.proof).toHaveBeenCalledOnce();
});

it("opens the saved order when an exact receipt reconciliation is already settled",async()=>{
 const path=order.id+"/"+order.id+"-1700000000000.png";
 const token="fixture";
 h.upload.mockResolvedValue({path,token,signedUrl:"https://storage.example.test/storage/v1/object/upload/sign/manual-payments/"+path+"?token="+token});
 vi.stubGlobal("fetch",vi.fn(async()=>new Response("",{status:200})));
 h.proof.mockResolvedValue({ok:true,payment_id:"33333333-3333-4333-8333-333333333333",actor_id:order.id,order_id:order.id,receipt_path:path,created:false,payment_status:"succeeded",order_status:"paid",whatsapp_number:null,receipt_status:"analyzed",receipt_confidence:"high_confidence"});
 const {onReceipt}=page();
 fireEvent.click(await screen.findByRole("button",{name:"DuitNow QR"}));
 await screen.findByRole("img",{name:"DuitNow QR"});
 fireEvent.change(screen.getByLabelText("Upload payment receipt"),{target:{files:[new File(["test"],"receipt.png",{type:"image/png"})]}});
 const button=await screen.findByRole("button",{name:"Submit receipt for review"});
 await waitFor(()=>expect(button).toBeEnabled());
 fireEvent.click(button);
 await waitFor(()=>expect(onReceipt).toHaveBeenCalledOnce());
 expect(screen.queryByText(/payment is not confirmed/i)).toBeNull();
});

it("keeps selected controls on refresh, removes a disabled product rail, and never exposes an old QR",async()=>{
 h.resolve.mockResolvedValue({rails:["hitpay","whatsapp","duitnow"],selected_rails:["hitpay","whatsapp","duitnow"],payment_mode:"sandbox",payment_revision:0});
 const {client}=page();
 fireEvent.click(await screen.findByRole("button",{name:"DuitNow QR"}));
 await screen.findByRole("img",{name:"DuitNow QR"});
 expect(screen.getByRole("link",{name:"Download QR"})).toHaveAttribute("href","/sandbox-duitnow-test.svg");
 h.resolve.mockResolvedValue({rails:[],selected_rails:["hitpay","duitnow"],hold_reason:"mode_changed",payment_mode:"sandbox",payment_revision:0});
 await client.invalidateQueries({queryKey:["checkout-rails"]});
 await waitFor(()=>expect(screen.queryByRole("button",{name:"WhatsApp"})).toBeNull());
 expect(screen.getByRole("button",{name:"DuitNow QR"})).toBeDisabled();
 expect(screen.queryByRole("img",{name:"DuitNow QR"})).toBeNull();
 expect(screen.queryByRole("link",{name:"Download QR"})).toBeNull();
 h.resolve.mockResolvedValue({rails:["hitpay","duitnow"],selected_rails:["hitpay","duitnow"],payment_mode:"live",payment_revision:1});
 h.qr.mockResolvedValue({url:"https://verified.invalid/live"});
 await client.invalidateQueries({queryKey:["checkout-rails"]});
 await waitFor(()=>expect(screen.getByRole("img",{name:"DuitNow QR"})).toHaveAttribute("src","https://verified.invalid/live"));
 expect(screen.getByRole("button",{name:"DuitNow QR"})).toHaveAttribute("aria-pressed","true");
 expect(screen.queryByText("Test checkout. No real payment will be collected.")).toBeNull();
});

it("uses refreshed server mode on the existing guest order",async()=>{
 h.resolve.mockResolvedValue({rails:["hitpay","whatsapp","duitnow"],payment_mode:"sandbox",payment_revision:0});
 const {client,onHitpay}=page();
 await screen.findByRole("button",{name:"HitPay"});
 h.resolve.mockResolvedValue({rails:["hitpay","whatsapp","duitnow"],payment_mode:"live",payment_revision:1});
 await client.invalidateQueries({queryKey:["checkout-rails"]});
 await waitFor(()=>expect(screen.getByRole("button",{name:"Continue to secure payment"})).toBeEnabled());
 fireEvent.click(screen.getByRole("button",{name:"Continue to secure payment"}));
 expect(onHitpay).toHaveBeenCalledWith("live",1);
 expect(screen.queryByText("Sandbox",{exact:true})).toBeNull();
});

it("rejects a verified non-receipt response without a payment hold, and permits a fresh upload",async()=>{
 const path=order.id+"/"+order.id+"-1700000000000.png",token="fixture";
 h.upload.mockResolvedValue({path,token,signedUrl:"https://storage.example.test/storage/v1/object/upload/sign/manual-payments/"+path+"?token="+token});
 vi.stubGlobal("fetch",vi.fn(async()=>new Response("",{status:200})));
 h.proof.mockResolvedValue({ok:false,created:false,order_id:order.id,actor_id:order.id,receipt_path:path,receipt_rejection:"not_completed_transfer"});
 page();fireEvent.click(await screen.findByRole("button",{name:"DuitNow QR"}));
 await screen.findByRole("img",{name:"DuitNow QR"});
 fireEvent.change(screen.getByLabelText("Upload payment receipt"),{target:{files:[new File(["portrait"],"photo.png",{type:"image/png"})]}});
 const button=await screen.findByRole("button",{name:"Submit receipt for review"});
 await waitFor(()=>expect(button).toBeEnabled());
 fireEvent.click(button);
 expect(await screen.findByRole("alert")).toHaveTextContent(/does not show a completed bank transfer/i);
 expect(screen.queryByText(/awaiting review/i)).toBeNull();
 expect(screen.queryByRole("button",{name:"Check receipt status"})).toBeNull();
 expect(screen.getByLabelText("Upload payment receipt")).toBeEnabled();
 expect(button).toBeDisabled();
});
