/**
 * Spec 014 T-014-070 — the server half of purchase-emission dedupe.
 *
 * The browser used to be the only authority on whether a GA4 `purchase` had
 * been sent (in-memory Set + sessionStorage). That is a browser claim on a money
 * event: clearing storage, a second tab, a second browser or a second device all
 * re-emitted it, and GA4 counted the revenue again.
 *
 * `claim_purchase_emission` makes the database the authority. Exactly one caller
 * wins the claim for a given order; everyone else is told `already_emitted`.
 *
 * AUTHORIZATION (RISK-E, closed 2026-09-23): the caller must prove order
 * visibility FIRST — signed-in owner (`orders.user_id = caller`) or guest
 * proof (`orders.guest_token` match, same secret that opens the receipt).
 * An arbitrary caller naming another customer's order UUID (or a random
 * UUID) is refused BEFORE the service_role RPC runs, so the RPC can neither
 * be used to probe order existence/paid-state nor to claim/suppress another
 * customer's purchase event. The server function requires auth (signed-in)
 * OR guest proof; there is no anonymous path.
 *
 * OWNER-GATED: the RPC comes from migration 20260921093000, which is written but
 * NOT applied. Until it is applied this server function fails closed with
 * `claimed: false` — the client does not emit (see checkout.success), which
 * degrades to dropping the GA4 event rather than double-counting or leaking
 * paid-state through an unauthoritative path.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const Input = z.object({
  order_id: z.string().uuid(),
  // Guest proof: the same guest_token that opens /checkout/success?token=.
  // Signed-in owners omit it (ownership is checked server-side).
  guest_token: z.string().uuid().optional(),
});

export const claimPurchaseEmission = createServerFn({ method: "POST" })
  // No auth middleware: guests (no session) must be able to claim with
  // proof. Authentication/authorization is enforced explicitly below —
  // NEVER by absence of a check.
  .inputValidator((data: unknown) => Input.parse(data))
  .handler(async ({ data, context }): Promise<{ claimed: boolean; reason?: string }> => {
    const caller = (context as any)?.userId as string | undefined;
    // 1. Prove order visibility with the LEAST privilege that applies.
    //    Signed-in owner path uses the caller's own RLS-scoped client (not
    //    the admin client): only a row the caller may actually read proves
    //    ownership. Guest path checks the unguessable guest_token via the
    //    admin client, exactly like getOrderByToken.
    let visible = false;
    if (caller) {
      const { supabase } = context as any;
      if (supabase) {
        const { data: own } = await supabase
          .from("orders")
          .select("id")
          .eq("id", data.order_id)
          .eq("user_id", caller)
          .maybeSingle();
        visible = !!own;
      }
    }
    if (!visible && data.guest_token) {
      const { data: guestRow } = await supabaseAdmin
        .from("orders")
        .select("id")
        .eq("id", data.order_id)
        .eq("guest_token", data.guest_token)
        .is("user_id", null)
        .maybeSingle();
      visible = !!guestRow;
    }
  // 2. No proof => refuse BEFORE the service_role RPC. This closes
  //    existence probing (wrong-user / random UUID), cross-customer
  //    claim/suppress, and unauthenticated money-analytics triggers.
  //    Fail CLOSED (claimed:false): the client must not emit without a
  //    server claim (see the rpc_error arm below and checkout.success),
  //    and a refused caller must not learn paid-state.
  if (!visible) {
      return { claimed: false, reason: "not_authorized" };
    }
    try {
      // `as never` is the repo convention for an RPC whose migration is written
      // but not yet applied, so it is absent from the generated database types
      // (which are produced from the live schema). Same pattern as
      // club-join-requests.functions.ts and league-roster.functions.ts.
      const { data: row, error } = await supabaseAdmin.rpc("claim_purchase_emission" as never, {
        _order_id: data.order_id,
      } as never);
      if (error) {
        // Not applied yet, or a transient failure. Fail CLOSED
        // (claimed:false): without the server authority there is no proof
        // this caller should emit, and emitting without a claim re-opens
        // the double-count the RPC exists to close. The client treats a
        // refusal as "do not emit" (see checkout.success claimPurchase).
        return { claimed: false, reason: `rpc_error:${error.message}` };
      }
      const parsed = row as { claimed?: boolean; reason?: string } | null;
      return { claimed: parsed?.claimed === true, reason: parsed?.reason };
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return { claimed: false, reason: `rpc_exception:${message}` };
    }
  });
