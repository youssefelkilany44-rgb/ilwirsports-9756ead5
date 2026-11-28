import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { hasAdminAuthority } from "@/lib/require-admin.server";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
} from "@/lib/mcp/tools/_confirm-token";
import { fulfilOrderCompetitionEntitlement } from "@/lib/order-paid-fulfilment.server";

export const RetryOrderCompetitionFulfilmentSchema = z
  .object({
    order_id: z.string().uuid(),
    reason: z.string().trim().min(8).max(500),
    confirm_token: z.string().trim().min(16).max(512).optional(),
  })
  .strict();

type RecoveryInput = z.infer<typeof RetryOrderCompetitionFulfilmentSchema>;
type Summary = { eligible: boolean; reason: string; status: string; binding_kind: string | null };
type RecoveryResult =
  | { phase: "preview"; order_id: string; confirm_token: string | null; summary: Summary }
  | { phase: "completed"; order_id: string; fulfilled: boolean; skipped: boolean };

/** Shared by the server function and MCP. Rechecks the role in both contexts. */
export async function retryCompetitionFulfilmentForAdmin(
  raw: RecoveryInput,
  actorId: string,
): Promise<RecoveryResult> {
  const input = RetryOrderCompetitionFulfilmentSchema.parse(raw);
  const { data: roles, error: roleError } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", actorId);
  if (roleError || !hasAdminAuthority((roles ?? []).map((row) => row.role)))
    throw new Error("[forbidden] Admin access required");

  const { order, binding, payments, target, additional, summary } = await loadCompetitionRecoveryState(input.order_id);

  const fingerprint = fingerprintConfirmState({
    order,
    binding,
    payments,
    target,
    additional,
    reason: input.reason,
  });
  const tool = "retryOrderCompetitionFulfilment";
  if (!input.confirm_token) {
    const confirm_token = summary.eligible
      ? issueConfirmToken({ actorId, tool, target: input.order_id, fingerprint })
      : null;
    return { phase: "preview", order_id: input.order_id, confirm_token, summary };
  }
  if (!summary.eligible) throw new Error(`[recovery_not_eligible] ${summary.reason}`);
  const redeemed = await redeemConfirmTokens(supabaseAdmin, {
    actorId,
    tool,
    entries: [{ token: input.confirm_token, target: input.order_id, fingerprint }],
  });
  if (!redeemed.ok) throw new Error(`[${redeemed.code}] Request a fresh recovery preview`);

  // Persist the intent and reason before attempting the transactional effect.
  // The RPC separately records the completed effect in store_audit_log.
  const { error: auditError } = await supabaseAdmin.from("admin_audit_log").insert({
    actor_id: actorId,
    action: "payment.competition_fulfilment_requested",
    resource_type: "orders",
    resource_id: input.order_id,
    metadata: { reason: input.reason, fingerprint },
  });
  if (auditError) throw new Error("[audit_unavailable] Recovery was not attempted");
  const result = await fulfilOrderCompetitionEntitlement(input.order_id, null, null, actorId);
  return { phase: "completed", order_id: input.order_id, ...result };
}

/** Same state used by preview/confirm; no token, audit or effect is produced. */
async function loadCompetitionRecoveryState(orderId: string) {
  const db = supabaseAdmin;
  const orderResult = await db
    .from("orders")
    .select("id,status,user_id,total_cents,currency")
    .eq("id", orderId)
    .maybeSingle();
  if (orderResult.error) throw new Error("[recovery_unavailable] Could not load order");
  const order = orderResult.data;
  if (!order) throw new Error("[order_not_found] Order not found");
  const bindingResult = await db
    .from("order_entitlements")
    .select(
      "id,order_id,kind,target_id,user_id,amount_cents,currency,state,division_code,competition_season_id,competition_league_id",
    )
    .eq("order_id", orderId)
    .maybeSingle();
  if (bindingResult.error)
    throw new Error("[recovery_unavailable] Could not load competition binding");
  const binding = bindingResult.data;
  const paymentsResult = await db
    .from("payments")
    .select("id,order_id,user_id,status,provider,provider_ref,amount_cents,currency")
    .eq("order_id", orderId)
    .order("id");
  if (paymentsResult.error)
    throw new Error("[recovery_unavailable] Could not load payment evidence");
  const payments = paymentsResult.data ?? [];
  const summary: Summary = {
    eligible: false,
    reason: "This order has no competition binding.",
    status: String(order.status),
    binding_kind: binding?.kind ?? null,
  };
  let target: unknown = null;
  let additional: unknown = null;

  if (binding) {
    const orderMatches =
      order.status === "paid" &&
      order.user_id &&
      order.user_id === binding.user_id &&
      Number.isSafeInteger(binding.amount_cents) &&
      binding.amount_cents > 0 &&
      order.total_cents === binding.amount_cents &&
      typeof order.currency === "string" &&
      order.currency.length > 0 &&
      typeof binding.currency === "string" &&
      order.currency.toUpperCase() === binding.currency.toUpperCase();
    const paid = payments.some(
      (p) =>
        p.status === "succeeded" &&
        ["hitpay", "duitnow", "whatsapp"].includes(p.provider) &&
        p.user_id === binding.user_id &&
        p.amount_cents === binding.amount_cents &&
        typeof p.currency === "string" &&
        p.currency.toUpperCase() === String(binding.currency).toUpperCase() &&
        typeof p.provider_ref === "string" &&
        p.provider_ref.trim().length > 0,
    );
    summary.reason = !orderMatches
      ? "Paid order and binding do not match."
      : !paid
        ? "Matching succeeded payment evidence is missing."
        : "Competition target needs review.";
    if (orderMatches && paid) {
      let effectPresent = false;
      let targetValid = false;
      if (binding.kind === "flex_entry") {
        const [season, player, divisions] = await Promise.all([
          db
            .from("league_seasons")
            .select("id,league_id")
            .eq("id", binding.target_id)
            .maybeSingle(),
          db
            .from("flex_players")
            .select("id,season_id,user_id,status,division_id")
            .eq("season_id", binding.target_id)
            .eq("user_id", binding.user_id)
            .maybeSingle(),
          binding.competition_league_id
            ? db
                .from("league_divisions")
                .select("id,league_id,code,sort")
                .eq("league_id", binding.competition_league_id)
                .order("sort", { ascending: false })
                .order("id")
            : Promise.resolve({ data: [], error: null }),
        ]);
        if (season.error || player.error || divisions.error)
          throw new Error("[recovery_unavailable] Could not load Flex target");
        target = { season: season.data, player: player.data };
        additional = divisions.data;
        const code = binding.division_code === "smart_placement" ? "C" : binding.division_code;
        const divisionExists =
          (divisions.data ?? []).some((d) => d.code === code) ||
          (binding.division_code === "smart_placement" && (divisions.data ?? []).length > 0);
        effectPresent = player.data?.status === "active";
        targetValid = Boolean(
          season.data &&
          season.data.id === binding.competition_season_id &&
          season.data.league_id === binding.competition_league_id &&
          (effectPresent || (!player.data && divisionExists)),
        );
      } else if (binding.kind === "league_entry") {
        const team = await db
          .from("league_teams")
          .select("id,season_id,captain_user_id,amount_cents,currency,status")
          .eq("id", binding.target_id)
          .maybeSingle();
        if (team.error) throw new Error("[recovery_unavailable] Could not load league target");
        const season = team.data
          ? await db
              .from("league_seasons")
              .select("id,league_id")
              .eq("id", team.data.season_id)
              .maybeSingle()
          : { data: null, error: null };
        if (season.error) throw new Error("[recovery_unavailable] Could not load league season");
        let legacyBindings: Array<{
          user_id: string;
          amount_cents: number;
          currency: string;
        }> | null = null;
        if (team.data && team.data.currency == null) {
          const legacy = await db
            .from("order_entitlements")
            .select("user_id,amount_cents,currency")
            .eq("kind", "league_entry")
            .eq("target_id", binding.target_id)
            .order("id");
          if (legacy.error)
            throw new Error("[recovery_unavailable] Could not verify legacy currency");
          legacyBindings = legacy.data ?? [];
        }
        target = { team: team.data, season: season.data };
        additional = legacyBindings;
        const currencyMatches =
          team.data?.currency != null
            ? String(team.data.currency).toUpperCase() === String(binding.currency).toUpperCase()
            : Boolean(
                legacyBindings?.length &&
                legacyBindings.every(
                  (b) =>
                    b.user_id === binding.user_id &&
                    b.amount_cents === binding.amount_cents &&
                    b.currency === binding.currency,
                ),
              );
        effectPresent = team.data?.status === "confirmed";
        targetValid = Boolean(
          team.data &&
          season.data &&
          team.data.captain_user_id === binding.user_id &&
          team.data.amount_cents === binding.amount_cents &&
          team.data.season_id === binding.competition_season_id &&
          season.data.league_id === binding.competition_league_id &&
          currencyMatches &&
          ["pending_payment", "confirmed"].includes(team.data.status),
        );
      } else if (binding.kind === "tournament_entry") {
        const registration = await db
          .from("tournament_registrations")
          .select("id,user_id,amount_cents,status,cancelled_at")
          .eq("id", binding.target_id)
          .maybeSingle();
        if (registration.error)
          throw new Error("[recovery_unavailable] Could not load tournament target");
        target = registration.data;
        effectPresent = registration.data?.status === "confirmed";
        targetValid = Boolean(
          registration.data &&
          registration.data.user_id === binding.user_id &&
          registration.data.amount_cents === binding.amount_cents &&
          registration.data.cancelled_at == null &&
          ["pending_payment", "confirmed"].includes(registration.data.status),
        );
      }
      if (targetValid) {
        summary.eligible = !(effectPresent && binding.state === "fulfilled");
        summary.reason = summary.eligible
          ? "Paid competition entry can be fulfilled."
          : "Competition entry is already fulfilled.";
      }
    }
  }

  return { order, binding, payments, target, additional, summary };
}
export async function readCompetitionRecoverySummary(orderId: string): Promise<Summary> {
  return (await loadCompetitionRecoveryState(orderId)).summary;
}
