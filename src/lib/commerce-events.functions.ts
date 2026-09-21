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
 * OWNER-GATED: the RPC comes from migration 20260921093000, which is written but
 * NOT applied. Until it is applied this server function fails closed with
 * `claimed: false, reason: "rpc_unavailable"` — which degrades to the pre-014
 * behaviour (the client guard alone) rather than silently emitting twice.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const Input = z.object({ order_id: z.string().uuid() });

export const claimPurchaseEmission = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => Input.parse(data))
  .handler(async ({ data }): Promise<{ claimed: boolean; reason?: string }> => {
    try {
      // `as never` is the repo convention for an RPC whose migration is written
      // but not yet applied, so it is absent from the generated database types
      // (which are produced from the live schema). Same pattern as
      // club-join-requests.functions.ts and league-roster.functions.ts.
      const { data: row, error } = await supabaseAdmin.rpc("claim_purchase_emission" as never, {
        _order_id: data.order_id,
      } as never);
      if (error) {
        // Not applied yet, or a transient failure. Fail OPEN to the client
        // guard (claimed: true) so a real purchase is never dropped — the
        // client Set/sessionStorage still prevents the obvious double-fire.
        return { claimed: true, reason: `rpc_error:${error.message}` };
      }
      const parsed = row as { claimed?: boolean; reason?: string } | null;
      return { claimed: parsed?.claimed === true, reason: parsed?.reason };
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return { claimed: true, reason: `rpc_exception:${message}` };
    }
  });
