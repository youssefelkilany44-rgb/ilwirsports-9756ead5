import { beforeEach, expect, it, vi } from "vitest";
import { calculateCommerceQuote, hashCommerceQuote } from "@/lib/commerce-quote";
import { createQuotedOrder } from "@/lib/commerce-order.server";
import { bindCheckoutCreation } from "@/lib/store/checkout-creation-binding.server";
const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const actor=id(1),variant=id(2),product=id(3),order=id(4),attempt=id(5),guestToken=id(6);

const state = vi.hoisted(() => ({ resolve: vi.fn(), persist: vi.fn(), rpc: vi.fn(), from: vi.fn(), calls: [] as any[], quote: null as any, itemError: false }));
vi.mock("@/lib/commerce-quote.server", () => ({ resolveCommerceQuote: state.resolve, persistCommerceQuote: state.persist }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: state }));
vi.mock("@/lib/store-events.server", () => ({ recordStoreEvent: vi.fn() }));

beforeEach(async () => {
  vi.clearAllMocks(); state.calls = []; state.itemError = false;
  state.quote = await hashCommerceQuote(calculateCommerceQuote({
    lines: [{ variant_id: variant, product_id: product, product_kind: "physical", preorder: true, currency: "MYR", quantity: 3, unit_price_cents: 7900 }],
    product_rules: [{ id: "volume", product_ids: [product], min_quantity: 3, percent: 10 }],
    membership: { tier: "pro", welcome_eligible: false }, tax_cents: 0,
    shipping: { region: "MY", currency: "MYR", rate_cents: 1000, free_above_cents: 25000 },
  }));
  state.resolve.mockResolvedValue(state.quote); state.persist.mockResolvedValue(undefined); state.rpc.mockImplementation(async(name,args)=>{
    if(name==="recover_store_checkout_creation_v1")return {data:null,error:null};
    if(name==="hitpay_runtime_mode")return {data:"sandbox",error:null};
    if(name==="create_store_checkout_once_v1"){
      if(state.itemError)return {data:null,error:{message:"transaction failed"}};
      return {error:null,data:{request_id:args.p_request_id,created:true,evidence_hash:"a".repeat(64),
        order:{id:order,user_id:args.p_actor,guest_token:args.p_actor?null:guestToken,guest_expires_at:args.p_actor?null:"2099-01-01T00:00:00Z",status:"pending",
          commerce_quote:state.quote,total_cents:state.quote.grand_total_cents,currency:state.quote.currency,payment_mode:args.p_order.payment_mode}}};
    }
    throw Error("Unexpected RPC "+name);
  });
  state.from.mockImplementation((table: string) => {
    let action = "read";
    const query: any = { then: (resolve: any) => Promise.resolve(result()).then(resolve) };
    const result = () => table === "product_variants" ? { data: [{ id: variant, products: { title: "Jersey" } }], error: null }
      : table === "order_items" ? { error: state.itemError ? { message: "write failed" } : null }
      : { data: { id: "order-1", commerce_quote: state.quote, total_cents: 21263, guest_token: "guest-token" }, error: null };
    for (const name of ["select", "eq", "in"]) query[name] = () => query;
    query.single = async () => result();
    for (const name of ["insert", "update"]) query[name] = (payload: unknown) => { action = name; state.calls.push({ table, action, payload }); return query; };
    return query;
  });
});
function input() { return { expected_quote_hash: state.quote.quote_hash, items: [{ variant_id: variant, quantity: 3 }], shipping_name: "QA", shipping_phone: "0123456789", shipping_address: "Test address", shipping_city: "KL", shipping_postcode: "50000" }; }
function rpcNames() { return state.rpc.mock.calls.map((call) => call[0]); }
function insertedOrder() { return state.rpc.mock.calls.find((call)=>call[0]==="create_store_checkout_once_v1")?.[1]; }
function create(raw=input(),user:string|null=actor,email?:string){
 const request={...raw,...(email?{email}:{}),creation_request_id:attempt,...(!user?{creation_secret:"b".repeat(64)}:{})};
 return createQuotedOrder(raw,user,email,bindCheckoutCreation(request,user,request),request,
   user?{id:id(7),items:[{id:id(8),variant_id:variant,quantity:3,customer_input_snapshot:null}]}:null);
}
it.each(["member", "guest"])("writes the exact quote for %s with no independent discount arithmetic", async (kind) => {
  const user=kind==="member"?actor:null;
  const saved = await create(input(),user,kind==="guest"?"qa@example.test":undefined);
  expect(saved.total_cents).toBe(21263);
  expect(state.persist).not.toHaveBeenCalled();
  expect(rpcNames()).toEqual(["recover_store_checkout_creation_v1","hitpay_runtime_mode","create_store_checkout_once_v1"]);
  expect(insertedOrder()).toMatchObject({p_actor:user,p_quote:state.quote,p_items:[{quantity:3,unit_price_cents:7900}],p_order:{user_id:user,payment_mode:"sandbox"}});
  expect(state.calls).toEqual([]);
});
it("refuses changed prices before writing an order", async () => {
  await expect(create({ ...input(), expected_quote_hash: "0".repeat(64) }, actor)).rejects.toThrow("price changed");
  expect(state.from).not.toHaveBeenCalled();
});
it("records a membership pricing refusal at the real order boundary", async () => {
  state.resolve.mockRejectedValue(
    Object.assign(new Error("QUOTE_MEMBERSHIP_UNAVAILABLE"), {
      code: "QUOTE_MEMBERSHIP_UNAVAILABLE",
      reason: "database offline",
    }),
  );

  await expect(create(input(), actor)).rejects.toThrow("QUOTE_MEMBERSHIP_UNAVAILABLE");

  expect(state.calls.find((call) => call.table === "store_audit_log")).toMatchObject({
    action: "insert",
    payload: {
      actor: actor,
      action: "order_pricing_refused",
      entity: "order",
      entity_id: null,
      after: expect.objectContaining({
        user_id: actor,
        reason: "database offline",
        source: "createQuotedOrder",
      }),
    },
  });
  expect(state.calls.some((call) => call.table === "orders")).toBe(false);
});
it.each(["item persistence failure","stock reservation failure","QUOTE_PERSISTENCE_FAILED"])("does not fall back to sequential writes on %s",async(reason)=>{
  state.rpc.mockImplementationOnce(async()=>({data:null,error:null}))
    .mockImplementationOnce(async()=>({data:"sandbox",error:null}))
    .mockImplementationOnce(async()=>({data:null,error:{message:reason}}));
  await expect(create()).rejects.toThrow("Recover the same attempt");
  expect(rpcNames()).toEqual(["recover_store_checkout_creation_v1","hitpay_runtime_mode","create_store_checkout_once_v1"]);
  expect(state.persist).not.toHaveBeenCalled();expect(state.calls).toEqual([]);
});
it("replays an exact committed order before quote or mode reads",async()=>{
 state.rpc.mockResolvedValueOnce({error:null,data:{request_id:attempt,created:false,evidence_hash:"a".repeat(64),
  order:{id:order,user_id:actor,guest_token:null,status:"pending",commerce_quote:state.quote,total_cents:state.quote.grand_total_cents,currency:state.quote.currency,payment_mode:"sandbox"}}});
 const saved=await create();expect(saved.id).toBe(order);expect(saved.creation_created).toBe(false);
 expect(state.resolve).not.toHaveBeenCalled();expect(rpcNames()).toEqual(["recover_store_checkout_creation_v1"]);
});
it("stamps the order with the owner's settings mode, not the environment default", async () => {
  state.rpc.mockResolvedValueOnce({data:null,error:null}).mockResolvedValueOnce({ data: "live", error: null });
  await create(input(), actor);
  expect(insertedOrder().p_order.payment_mode).toBe("live");
});
it("falls back to HITPAY_MODE only while the settings function is not deployed", async () => {
  vi.stubEnv("HITPAY_MODE", "live");
  try {
    state.rpc.mockResolvedValueOnce({data:null,error:null}).mockResolvedValueOnce({ data: null, error: { message: "function hitpay_runtime_mode() does not exist", code: "42883" } });
    await create(input(), actor);
    expect(insertedOrder().p_order.payment_mode).toBe("live");
  } finally {
    vi.unstubAllEnvs();
  }
});
it("refuses to create any order row when the settings mode cannot be read", async () => {
  state.rpc.mockResolvedValueOnce({data:null,error:null}).mockResolvedValueOnce({ data: null, error: { message: "connection reset", code: "08006" } });
  await expect(create(input(), actor)).rejects.toThrow("checkout stopped before any payment was created");
  expect(state.calls.some((call) => call.table === "orders" || call.table === "order_items")).toBe(false);
  expect(state.persist).not.toHaveBeenCalled();
});
