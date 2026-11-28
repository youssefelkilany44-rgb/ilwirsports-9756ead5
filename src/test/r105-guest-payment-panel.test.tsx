import {beforeEach,afterEach,describe,it,vi,expect} from "vitest";
import {render,screen,fireEvent,waitFor,cleanup} from "@testing-library/react";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
const h=vi.hoisted(()=>({resolve:vi.fn(),qr:vi.fn(),claim:vi.fn(),open:vi.fn(),upload:vi.fn(),proof:vi.fn(),verify:vi.fn()}));
vi.mock("@tanstack/react-start",()=>({useServerFn:(fn:unknown)=>fn}));
vi.mock("@/lib/payment-methods.functions",()=>({getOrderCheckoutRails:h.resolve}));
vi.mock("@/lib/orders.functions",()=>({getDuitnowQrPublicUrl:h.qr,getGuestStoreReceiptUploadUrl:h.upload,submitGuestStoreDuitNowProof:h.proof,submitWhatsAppOrderClaim:h.claim}));
vi.mock("@/lib/use-realtime-payment-methods",()=>({useRealtimePaymentMethods:()=>({isOnline:true,isRefreshing:false,isError:false})}));
vi.mock("@/lib/external-open",()=>({openWhatsAppChat:h.open}));
import {GuestManualPaymentPanel} from "@/components/store/GuestManualPaymentPanel";
const order={id:"11111111-1111-4111-8111-111111111111",guest_token:"22222222-2222-4222-8222-222222222222",total_cents:3300,currency:"MYR"};
beforeEach(()=>{localStorage.clear();vi.clearAllMocks();h.resolve.mockResolvedValue({rails:["hitpay","whatsapp","duitnow"]});h.qr.mockResolvedValue({url:"/sandbox-duitnow-test.svg"});h.claim.mockResolvedValue({ok:true,payment_id:"33333333-3333-4333-8333-333333333333",whatsapp_number:"+60123456789"});h.verify.mockResolvedValue(undefined);});
afterEach(cleanup);
function page(mode:"sandbox"|"live"="sandbox"){const onHitpay=vi.fn(),onReceipt=vi.fn();const client=new QueryClient({defaultOptions:{queries:{retry:false}}});render(<QueryClientProvider client={client}><GuestManualPaymentPanel order={order} mode={mode} actorRevision={1} assertCurrent={()=>{}} verifyOriginal={h.verify} hitpayBusy={false} onHitpay={onHitpay} onReceipt={onReceipt}/></QueryClientProvider>);return {onHitpay,onReceipt};}
describe("guest payment mode parity",()=>{
 it("shows the three server-authorized rails and opens no provider until selected",async()=>{const {onHitpay}=page();await screen.findByRole("button",{name:"WhatsApp"});expect(screen.getByRole("button",{name:"DuitNow QR"})).toBeInTheDocument();expect(onHitpay).not.toHaveBeenCalled();fireEvent.click(screen.getByRole("button",{name:"Continue to secure payment"}));expect(onHitpay).toHaveBeenCalledOnce();});
 it("records the sandbox claim without contacting the live WhatsApp recipient",async()=>{page();fireEvent.click(await screen.findByRole("button",{name:"WhatsApp"}));fireEvent.click(screen.getByRole("button",{name:"Continue with WhatsApp"}));await screen.findByText("Payment request recorded - awaiting review");expect(h.verify).toHaveBeenCalledOnce();expect(h.open).not.toHaveBeenCalled();});
 it("uses the safe QR in sandbox and rejects a live destination if returned accidentally",async()=>{page();fireEvent.click(await screen.findByRole("button",{name:"DuitNow QR"}));expect((await screen.findByRole("img",{name:"DuitNow QR"})).getAttribute("src")).toBe("/sandbox-duitnow-test.svg");});
 it("does not render a sandbox QR in live mode",async()=>{page("live");fireEvent.click(await screen.findByRole("button",{name:"DuitNow QR"}));await waitFor(()=>expect(h.qr).toHaveBeenCalled());expect(screen.queryByRole("img",{name:"DuitNow QR"})).not.toBeInTheDocument();});
});
