import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { logPaymentAudit } from "@/lib/payment-audit.server";

/**
 * Shared idempotent post-paid fulfilment side effects for BOTH:
 * 1) HitPay webhook (`api.public.webhooks.hitpay.ts`)
 * 2) Admin manual payment approval (`approveManualPayment` in `payments-flow.functions.ts` / `admin.functions.ts`)
 *
 * Note: `public.orders` already runs `orders_grant_product_entitlements` DB trigger on
 * `AFTER UPDATE OF status` -> `'paid'`, which invokes `grant_product_entitlements_for_order`
 * (including M5 atomic `FOR UPDATE SKIP LOCKED` license-code assignment).
 * This module handles:
 *  - `checkAwaitingLicenseCodesAlert`: alerts admins if any entitlement fell back to `awaiting_code` (T104)
 *  - `fulfilOrderCompetitionEntitlement`: activates `flex_entry` / `league_entry` / `tournament_entry` once via `fulfil_order_entitlement` RPC (T015, T113)
 */
export async function checkAwaitingLicenseCodesAlert(orderId: string): Promise<number> {
  try {
    const { data: rows, error } = await (supabaseAdmin as any)
      .from("product_entitlements")
      .select("id, product_id")
      .eq("order_id", orderId)
      .eq("status", "awaiting_code");
    if (error || !Array.isArray(rows) || rows.length === 0) return 0;

    const productIds = Array.from(new Set(rows.map((r: any) => String(r.product_id))));
    try {
      await (supabaseAdmin as any).from("admin_audit_log").insert({
        actor_id: null,
        action: "store.license_codes_exhausted",
        resource_type: "orders",
        resource_id: orderId,
        metadata: {
          code: "license_codes_exhausted",
          awaiting_count: rows.length,
          product_ids: productIds,
        },
      });
    } catch (auditErr) {
      console.warn("[order-paid-fulfilment] awaiting_code audit failed", (auditErr as Error).message);
    }

    try {
      const { notifyAdmins } = await import("@/lib/notify-admins.server");
      await notifyAdmins({
        title: "[license_codes_exhausted] Order awaiting license code",
        body: `Order ${orderId.slice(0, 8)} is paid, but ${rows.length} license-code entitlement(s) had no available code in the pool. Replenish codes to fulfil.`,
        url: `/admin/orders/${orderId}`,
        dedupeKey: `license_codes_exhausted:${orderId}`,
        event: "license_codes_exhausted",
        source: "order-paid-fulfilment",
        alsoEmail: true,
      });
    } catch (notifyErr) {
      console.warn("[order-paid-fulfilment] awaiting_code alert failed", (notifyErr as Error).message);
    }

    return rows.length;
  } catch (err) {
    console.warn("[order-paid-fulfilment] checkAwaitingLicenseCodesAlert failed", (err as Error).message);
    return 0;
  }
}

export async function fulfilOrderCompetitionEntitlement(
  paidOrderId: string,
  paidOrderInput?: { user_id?: string | null; total_cents?: number | null; currency?: string | null } | null,
  paymentId?: string | null,
): Promise<{ fulfilled: boolean; skipped: boolean }> {
  let paidOrder = paidOrderInput ?? null;
  if (!paidOrder) {
    const { data } = await supabaseAdmin
      .from("orders")
      .select("id, user_id, total_cents, currency")
      .eq("id", paidOrderId)
      .maybeSingle();
    paidOrder = data ?? null;
  }

  const { data: claim, error: claimError } = await supabaseAdmin.rpc(
    "fulfil_order_entitlement" as never,
    { _order_id: paidOrderId } as never,
  );
  if (claimError) {
    throw new Error(`[competition_entitlement_failed] ${claimError.message} — retry approval`);
  }
  const binding = (claim ?? {}) as any;
  if (!binding || binding.ok !== true) {
    return { fulfilled: false, skipped: true };
  }

  const payer = String(paidOrder?.user_id ?? "");
  const bindingUser = String(binding.user_id ?? "");
  const bindingCents = Number(binding.amount_cents);
  const orderCents = Number(paidOrder?.total_cents);
  const bindingCcy = String(binding.currency ?? "").toUpperCase();
  const orderCcy = String(paidOrder?.currency ?? "").toUpperCase();

  if (
    !payer ||
    !bindingUser ||
    payer !== bindingUser ||
    !Number.isSafeInteger(bindingCents) ||
    bindingCents !== orderCents ||
    !bindingCcy ||
    bindingCcy !== orderCcy
  ) {
    await logPaymentAudit({
      actor_id: payer || null,
      action: "competition_binding_mismatch",
      new_status: "pending",
      reason: `order:${paidOrderId} binding kind=${binding.kind} target=${binding.target_id}`,
      payment_id: paymentId ?? null,
    });
    return { fulfilled: false, skipped: false };
  }

  const tag = `${binding.kind}:${binding.target_id}`;
  if (binding.kind === "flex_entry") {
    const seasonId = String(binding.target_id);
    const divCode = String(binding.division_code ?? "");
    const { data: season } = await supabaseAdmin
      .from("league_seasons")
      .select("league_id")
      .eq("id", seasonId)
      .maybeSingle();
    let divisionId: string | null = null;
    if (season?.league_id) {
      const code = divCode === "smart_placement" ? "C" : divCode;
      const { data: div } = await supabaseAdmin
        .from("league_divisions")
        .select("id")
        .eq("league_id", season.league_id)
        .eq("code", code)
        .maybeSingle();
      divisionId = (div?.id as string) ?? null;
      if (!divisionId) {
        const { data: anyDiv } = await supabaseAdmin
          .from("league_divisions")
          .select("id, sort")
          .eq("league_id", season.league_id)
          .order("sort", { ascending: false })
          .limit(1)
          .maybeSingle();
        divisionId = (anyDiv?.id as string) ?? null;
      }
    }
    if (!divisionId) {
      throw new Error(`[competition_entitlement_failed] Flex division unresolvable for season ${seasonId} — check league divisions`);
    }
    const { data: existing } = await supabaseAdmin
      .from("flex_players")
      .select("id")
      .eq("season_id", seasonId)
      .eq("user_id", payer)
      .maybeSingle();
    if (!existing?.id) {
      const { error: flexInsErr } = await supabaseAdmin.from("flex_players").insert({
        season_id: seasonId,
        user_id: payer,
        division_id: divisionId,
        rating: 1500,
        rating_deviation: 350,
      } as any);
      if (flexInsErr) {
        throw new Error(`[competition_entitlement_failed] flex_players insert failed: ${flexInsErr.message} — retry approval`);
      }
    }
    await logPaymentAudit({
      actor_id: payer,
      action: "flex_entry_confirmed",
      new_status: "active",
      reason: `order:${paidOrderId} ${tag}`,
      payment_id: paymentId ?? null,
    });
    return { fulfilled: true, skipped: false };
  }

  if (binding.kind === "league_entry" || binding.kind === "tournament_entry") {
    const stamp = {
      status: "confirmed" as any,
      approved_by: payer,
      approved_at: new Date().toISOString(),
    };
    if (binding.kind === "league_entry") {
      const snapshot = await (supabaseAdmin as any).rpc("bind_legacy_team_currency", {
        _team_id: String(binding.target_id),
      });
      if (snapshot.error) {
        throw new Error("[competition_entitlement_failed] league_entry_snapshot_requires_review — verify team currency");
      }
      const { data: teamRows, error: teamErr } = await supabaseAdmin
        .from("league_teams")
        .update(stamp)
        .eq("id", String(binding.target_id))
        .eq("captain_user_id", payer)
        .eq("amount_cents", bindingCents)
        .eq("currency" as any, bindingCcy)
        .in("status", ["pending_payment", "confirmed"])
        .select("id");
      if (teamErr) {
        throw new Error(`[competition_entitlement_failed] league_teams confirm failed: ${teamErr.message} — retry approval`);
      }
      if (!teamRows || teamRows.length === 0) {
        await logPaymentAudit({
          actor_id: payer,
          action: "league_entry_unmatched",
          new_status: "pending",
          reason: `order:${paidOrderId} ${tag}: confirm matched no team`,
          payment_id: paymentId ?? null,
        });
        return { fulfilled: false, skipped: false };
      }
    } else {
      const { data: regRows, error: regErr } = await supabaseAdmin
        .from("tournament_registrations")
        .update(stamp)
        .eq("id", String(binding.target_id))
        .eq("user_id", payer)
        .is("cancelled_at", null)
        .select("id");
      if (regErr) {
        throw new Error(`[competition_entitlement_failed] tournament_registrations confirm failed: ${regErr.message} — retry approval`);
      }
      if (!regRows || regRows.length === 0) {
        await logPaymentAudit({
          actor_id: payer,
          action: "tournament_entry_unmatched",
          new_status: "pending",
          reason: `order:${paidOrderId} ${tag}: confirm matched no registration`,
          payment_id: paymentId ?? null,
        });
        return { fulfilled: false, skipped: false };
      }
    }
    await logPaymentAudit({
      actor_id: payer,
      action: `${binding.kind}_confirmed`,
      new_status: "confirmed",
      reason: `order:${paidOrderId} ${tag}`,
      payment_id: paymentId ?? null,
    });
    return { fulfilled: true, skipped: false };
  }

  return { fulfilled: false, skipped: true };
}
