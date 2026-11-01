import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const supabaseRpc = vi.hoisted(() => vi.fn());

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: supabaseRpc },
}));

import { fulfilOrderCompetitionEntitlement } from "@/lib/order-paid-fulfilment.server";

const ORDER_ID = "00000000-0000-4000-8000-000000000001";
const ACTOR_ID = "00000000-0000-4000-8000-000000000002";

function source(path: string): string {
  return readFileSync(join(process.cwd(), path), "utf8");
}

beforeEach(() => {
  supabaseRpc.mockReset();
});

describe("Spec 028 competition fulfilment regression contract", () => {
  it("calls the atomic RPC with only its order key and optional audit actor", async () => {
    supabaseRpc.mockResolvedValue({
      data: { fulfilled: true, skipped: false },
      error: null,
    });

    await expect(
      fulfilOrderCompetitionEntitlement(
        ORDER_ID,
        { user_id: "forged-payer", total_cents: 1, currency: "USD" },
        "forged-payment-id",
        ACTOR_ID,
      ),
    ).resolves.toEqual({ fulfilled: true, skipped: false });

    expect(supabaseRpc).toHaveBeenCalledTimes(1);
    expect(supabaseRpc).toHaveBeenNthCalledWith(1, "fulfil_paid_competition_order", {
      _order_id: ORDER_ID,
      _actor_id: ACTOR_ID,
    });

    await fulfilOrderCompetitionEntitlement(ORDER_ID);
    expect(supabaseRpc).toHaveBeenNthCalledWith(2, "fulfil_paid_competition_order", {
      _order_id: ORDER_ID,
      _actor_id: null,
    });
  });

  it("surfaces binding failures and malformed RPC replies for webhook retry", async () => {
    supabaseRpc.mockResolvedValueOnce({
      data: null,
      error: { code: "P0001", message: "competition_binding_mismatch" },
    });
    await expect(fulfilOrderCompetitionEntitlement(ORDER_ID)).rejects.toThrow(
      /competition_binding_mismatch/,
    );

    supabaseRpc.mockResolvedValueOnce({ data: { fulfilled: "yes", skipped: false }, error: null });
    await expect(fulfilOrderCompetitionEntitlement(ORDER_ID)).rejects.toThrow(
      /Invalid fulfilment result/,
    );
  });

  it("passes the tournament capacity retry instruction from the RPC through the real helper", async () => {
    supabaseRpc.mockResolvedValueOnce({
      data: null,
      error: { code: "P0001", message: "competition_tournament_capacity_unavailable: retry when a place opens; request a fresh recovery preview" },
    });
    await expect(fulfilOrderCompetitionEntitlement(ORDER_ID)).rejects.toThrow(
      /competition_entitlement_failed.*capacity_unavailable.*retry.*fresh recovery preview/i,
    );
  });

  it("routes first delivery and already-paid replay through the helper, releasing failed claims", () => {
    const webhook = source("src/routes/api.public.webhooks.hitpay.ts");
    const helper = source("src/lib/order-paid-fulfilment.server.ts");

    expect(webhook).not.toContain("parseEntryTag(");
    expect(webhook).not.toContain('startsWith("flex_entry:")');
    expect(webhook).toContain('import("@/lib/order-paid-fulfilment.server")');
    expect(webhook).toContain("return fulfilOrderCompetitionEntitlement(paidOrderId)");
    expect(helper).toContain('rpc("fulfil_paid_competition_order"');

    expect(webhook).toMatch(/await fulfilCompetitionEntitlement\(orderId, order\)/);
    expect(webhook).toMatch(/await fulfilCompetitionEntitlement\(orderId, alreadyFulfilledOrderRow\)/);

    const callStart = webhook.indexOf("await fulfilCompetitionEntitlement(orderId, order);");
    const failureResponse = 'return new Response("Competition entitlement not fulfilled", { status: 500 });';
    const failureEnd = webhook.indexOf(failureResponse, callStart);
    expect(callStart).toBeGreaterThan(-1);
    expect(failureEnd).toBeGreaterThan(callStart);
    const failurePath = webhook.slice(callStart, failureEnd + failureResponse.length);
    expect(failurePath).toContain("catch (error)");
    expect(failurePath).toContain("await logEvent(");
    expect(failurePath).toContain("await releaseDedupeClaim(");
    expect(failurePath.indexOf("await releaseDedupeClaim(")).toBeLessThan(
      failurePath.indexOf(failureResponse),
    );

    const convergenceResponse = 'return new Response("Paid-order convergence unavailable", { status: 500 });';
    const convergenceEnd = webhook.indexOf(convergenceResponse);
    expect(convergenceEnd).toBeGreaterThan(-1);
    const convergencePath = webhook.slice(Math.max(0, convergenceEnd - 1400), convergenceEnd);
    expect(convergencePath).toContain("await fulfilCompetitionEntitlement(orderId, alreadyFulfilledOrderRow)");
    expect(convergencePath).toContain("await releaseDedupeClaim(");
  });

  it("keeps authorization, payer, amount, currency, target, and payment checks in the atomic SQL", () => {
    const sql = source("supabase/migrations/20261101100000_atomic_competition_fulfilment.sql");
    const functionStart = sql.indexOf("CREATE OR REPLACE FUNCTION public.fulfil_paid_competition_order(");
    const privilegeEnd = sql.indexOf(
      "REVOKE ALL ON FUNCTION public.fulfil_paid_competition_order(uuid, uuid)",
      functionStart,
    );
    expect(functionStart).toBeGreaterThan(-1);
    expect(privilegeEnd).toBeGreaterThan(functionStart);
    const atomicFunction = sql.slice(functionStart, privilegeEnd);

    expect(sql).toContain("IF auth.role() IS DISTINCT FROM 'service_role' THEN");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.fulfil_paid_competition_order(uuid, uuid) FROM PUBLIC, anon, authenticated;");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.fulfil_paid_competition_order(uuid, uuid) TO service_role;");
    expect(atomicFunction).toContain("IF auth.role() IS DISTINCT FROM 'service_role' THEN");
    expect(atomicFunction).toContain("SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;");
    expect(atomicFunction).toContain("SELECT * INTO v_binding FROM public.order_entitlements WHERE order_id = _order_id FOR UPDATE;");
    expect(atomicFunction).toContain("v_order.status::text <> 'paid'");
    expect(atomicFunction).toContain("v_order.user_id IS DISTINCT FROM v_binding.user_id");
    expect(atomicFunction).toContain("v_binding.amount_cents <= 0");
    expect(atomicFunction).toContain("v_order.total_cents IS DISTINCT FROM v_binding.amount_cents");
    expect(atomicFunction).toContain("upper(v_order.currency) IS DISTINCT FROM upper(v_binding.currency)");
    expect(atomicFunction).toContain("v_team.captain_user_id IS DISTINCT FROM v_binding.user_id");
    expect(atomicFunction).toContain("v_team.amount_cents IS DISTINCT FROM v_binding.amount_cents");
    expect(atomicFunction).toContain("v_reg.user_id IS DISTINCT FROM v_binding.user_id");
    expect(atomicFunction).toContain("v_reg.amount_cents IS DISTINCT FROM v_binding.amount_cents");
    expect(atomicFunction).toContain("p.order_id = v_order.id AND p.user_id = v_binding.user_id");
    expect(atomicFunction).toContain("p.status::text = 'succeeded'");
    expect(atomicFunction).toContain("p.amount_cents = v_binding.amount_cents");
    expect(atomicFunction).toContain("upper(p.currency) = upper(v_binding.currency)");
    expect(atomicFunction).toContain("nullif(btrim(p.provider_ref), '') IS NOT NULL");
    expect(atomicFunction).toContain("public.league_teams");
    expect(atomicFunction).toContain("public.tournament_registrations");
    expect(atomicFunction).toContain("UPDATE public.order_entitlements SET state = 'fulfilled'");
    expect(atomicFunction).toContain("INSERT INTO public.store_audit_log");
  });
});
