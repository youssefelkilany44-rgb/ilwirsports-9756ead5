/**
 * 022 / lane S / T010 — PD D2-F2.
 *
 * The order row kept `member_tier_snapshot` and (via the totals trigger)
 * `member_discount_cents`, but `member_discount_pct` stayed 0 for every order.
 * Admin reporting and the order detail page therefore showed a member discount
 * in ringgit with a 0% rate beside it, and the totals trigger — which reads
 * `member_discount_pct` to decide the rate — recomputed the discount as zero
 * whenever order items changed.
 *
 * The percent is owned by the quote engine (Constitution II: one pricing
 * authority), so the writer must copy it from the same rule the quote applied
 * rather than re-deriving it.
 */
import { beforeEach, expect, it, vi } from "vitest";
import { calculateCommerceQuote, hashCommerceQuote } from "@/lib/commerce-quote";
import { createQuotedOrder } from "@/lib/commerce-order.server";
import { bindCheckoutCreation } from "@/lib/store/checkout-creation-binding.server";
const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const actor=id(1),variant=id(2),product=id(3),order=id(4),attempt=id(5);

const state = vi.hoisted(() => ({
  resolve: vi.fn(),
  persist: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
  calls: [] as any[],
  quote: null as any,
}));

vi.mock("@/lib/commerce-quote.server", () => ({
  resolveCommerceQuote: state.resolve,
  persistCommerceQuote: state.persist,
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: state }));
vi.mock("@/lib/store-events.server", () => ({ recordStoreEvent: vi.fn() }));

type Tier = "free" | "plus" | "pro" | "elite";

async function seed(tier: Tier) {
  vi.clearAllMocks();
  state.calls = [];
  state.quote = await hashCommerceQuote(
    calculateCommerceQuote({
      lines: [
        {
          variant_id: variant,
          product_id: product,
          product_kind: "physical",
          preorder: false,
          currency: "MYR",
          quantity: 1,
          unit_price_cents: 20000,
        },
      ],
      product_rules: [],
      membership: { tier, welcome_eligible: false },
      tax_cents: 0,
      shipping: { region: "MY", currency: "MYR", rate_cents: 1000, free_above_cents: null },
    }),
  );
  state.resolve.mockResolvedValue(state.quote);
  state.persist.mockResolvedValue(undefined);
  state.rpc.mockImplementation(async(name,args)=>{
    if(name==="recover_store_checkout_creation_v1")return {data:null,error:null};
    if(name==="hitpay_runtime_mode")return {data:"sandbox",error:null};
    if(name==="create_store_checkout_once_v2")return {error:null,data:{request_id:attempt,created:true,evidence_hash:"a".repeat(64),
      order:{id:order,user_id:actor,guest_token:null,status:"pending",commerce_quote:state.quote,total_cents:state.quote.grand_total_cents,
        currency:state.quote.currency,payment_mode:args.p_order.payment_mode}}};
    throw Error("Unexpected RPC "+name);
  });
  state.from.mockImplementation((table: string) => {
    const query: any = { then: (resolve: any) => Promise.resolve(result()).then(resolve) };
    const result = () =>
      table === "product_variants"
        ? { data: [{ id: variant, products: { title: "Jersey" } }], error: null }
        : table === "order_items"
          ? { error: null }
          : {
              data: { id: "order-1", commerce_quote: state.quote, total_cents: 0, guest_token: null },
              error: null,
            };
    for (const name of ["select", "eq", "in"]) query[name] = () => query;
    query.single = async () => result();
    for (const name of ["insert", "update"]) {
      query[name] = (payload: unknown) => {
        state.calls.push({ table, action: name, payload });
        return query;
      };
    }
    return query;
  });
}

function input() {
  return {
    expected_quote_hash: state.quote.quote_hash,
    items: [{ variant_id: variant, quantity: 1 }],
    shipping_name: "QA",
    shipping_phone: "0123456789",
    shipping_address: "Test address",
    shipping_city: "KL",
    shipping_postcode: "50000",
  };
}

async function orderInsert(tier: Tier) {
  await seed(tier);
  const raw=input(),request={...raw,creation_request_id:attempt};
  await createQuotedOrder(raw,actor,undefined,bindCheckoutCreation(request,actor,request),request,
    {id:id(7),items:[{id:id(8),variant_id:variant,quantity:1,customer_input_snapshot:null}]});
  const call = state.rpc.mock.calls.find((entry) => entry[0]==="create_store_checkout_once_v2");
  expect(call, "the atomic writer must receive the order snapshot").toBeTruthy();
  expect(state.calls).toEqual([]);
  return call![1].p_order;
}

it.each([
  ["elite", 10],
  ["pro", 5],
  ["plus", 0],
  ["free", 0],
] as const)("records member_discount_pct=%i for a %s member", async (tier, pct) => {
  const payload = await orderInsert(tier);
  expect(payload.member_discount_pct).toBe(pct);
});

it("copies the percent from the quote's own member rule, never a second table", async () => {
  const payload = await orderInsert("pro");
  const memberRule = state.quote.applied_rule_ids.find((id: string) => id.startsWith("member:"));
  expect(memberRule).toBe("member:pro");
  // 5% of a 20 000 cent subtotal — the same rate the snapshot must carry.
  const applied = state.quote.order_discounts.find((d: any) => d.source === "member");
  expect(applied.amount_cents).toBe(1000);
  expect(payload.member_discount_pct).toBe(5);
  expect(payload.member_tier_snapshot).toBe("pro");
});

it("never sends an undefined percent — the column is NOT NULL DEFAULT 0", async () => {
  const payload = await orderInsert("free");
  expect(typeof payload.member_discount_pct).toBe("number");
  expect(Number.isInteger(payload.member_discount_pct)).toBe(true);
});
