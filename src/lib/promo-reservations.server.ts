import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type PromoReservationInput = {
  p_user_ids: string[];
  p_event_key: string;
  p_source: "campaign_dispatch" | "store_launch_direct" | "enqueue_notification";
  p_campaign_id: string | null;
  p_require_store_drops: boolean;
};

export type PromoReservationResult = {
  user_id: string;
  allowed: boolean;
  reason: string;
};

/**
 * The SQL authority returns one JSONB array in one RPC row. This avoids
 * PostgREST's row cap truncating a set-returning RPC after it has already
 * committed reservations for recipients the caller never received.
 */
export async function reservePromoDeliverySlots(
  input: PromoReservationInput,
): Promise<PromoReservationResult[]> {
  const { data, error } = await supabaseAdmin.rpc("reserve_promo_delivery_slots", input);
  if (error) throw new Error(error.message);
  if (!Array.isArray(data)) throw new Error("promo_reservation_result_invalid");

  const expected = new Set(input.p_user_ids);
  const seen = new Set<string>();
  const parsed: PromoReservationResult[] = [];
  for (const value of data as unknown[]) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("promo_reservation_result_invalid");
    }
    const row = value as Record<string, unknown>;
    if (
      typeof row.user_id !== "string" ||
      !expected.has(row.user_id) ||
      seen.has(row.user_id) ||
      typeof row.allowed !== "boolean" ||
      typeof row.reason !== "string" ||
      (row.allowed && row.reason !== "reserved") ||
      (!row.allowed && row.reason === "reserved")
    ) {
      throw new Error("promo_reservation_result_invalid");
    }
    seen.add(row.user_id);
    parsed.push({ user_id: row.user_id, allowed: row.allowed, reason: row.reason });
  }
  if (seen.size !== expected.size) throw new Error("promo_reservation_result_incomplete");
  return parsed;
}
