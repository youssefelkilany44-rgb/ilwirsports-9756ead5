/**
 * Pure helpers for surfacing each order's customer membership tier on the admin
 * Orders hub (the AvatarTier ring beside the customer name).
 *
 * The profile lookup itself runs server-side in `listOrders` via supabaseAdmin
 * (service_role) — which bypasses the profiles column grants, so display_tier /
 * avatar_url / display_name are read admin-side only and NEVER widen a client
 * select onto a revoked column (constitution §3). These helpers keep the
 * id-collection and the row-merge pure and unit-testable without booting
 * Supabase. Guest orders (no user_id) carry null tier and render a neutral ring.
 */
export type OrderCustomerProfile = {
  display_tier?: string | null;
  avatar_url?: string | null;
  display_name?: string | null;
};

export type OrderCustomerFields = {
  customer_tier: string | null;
  customer_avatar_url: string | null;
  customer_name: string | null;
};

/** Distinct, non-null member user_ids across the order list (for one batched IN fetch). */
export function distinctOrderUserIds(orders: { user_id?: string | null }[]): string[] {
  const seen = new Set<string>();
  for (const o of orders) {
    if (o.user_id) seen.add(o.user_id);
  }
  return [...seen];
}

/**
 * Attach customer_tier / customer_avatar_url / customer_name onto each order
 * from a profile map keyed by user_id. Member orders resolve from the map;
 * guest orders (no user_id) and unmapped members get nulls.
 */
export function attachCustomerTier<T extends { user_id?: string | null }>(
  orders: T[],
  profiles: Record<string, OrderCustomerProfile>,
): (T & OrderCustomerFields)[] {
  return orders.map((o) => {
    const p = o.user_id ? profiles[o.user_id] : undefined;
    return {
      ...o,
      customer_tier: p?.display_tier ?? null,
      customer_avatar_url: p?.avatar_url ?? null,
      customer_name: p?.display_name ?? null,
    };
  });
}
