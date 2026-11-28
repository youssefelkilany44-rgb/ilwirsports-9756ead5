/** Existing first-purchase benefit, not an additional reward. Both callers pass
 * a service client and an actor ID from verified authentication, never input.
 * SQL finalizers repeat the same history predicate under the existing ledger lock.
 */
type WelcomeCountQuery = {
  eq(column: "user_id", value: string): { limit(n: number): PromiseLike<{ count: number | null; error: unknown }> };
};
type WelcomeClaimQuery = {
  eq(
    column: "user_id",
    value: string,
  ): { maybeSingle(): PromiseLike<{ data: unknown; error: unknown }> };
};
type WelcomeEligibilityClient = {
  from(table: string): {
    select(columns: "id", options: { count: "exact"; head: false }): WelcomeCountQuery;
    select(columns: "order_id"): WelcomeClaimQuery;
  };
};
/** SQL 038 is staged independently from the app. Until its improved welcome
 * view is installed, reuse Spec 028's original conservative order-history
 * rule. Never interpret a real read/permission error as first-purchase proof. */
function isMissingWelcomeView(error: unknown): boolean {
  const row = error && typeof error === "object" ? error as { code?: unknown } : null;
  return row?.code === "42P01" || row?.code === "PGRST205";
}

export async function readWelcomeEligibility(
  client: WelcomeEligibilityClient,
  userId: string,
): Promise<boolean> {
  // Use a bounded GET, not HEAD: PostgREST JS maps an empty 404 HEAD to
  // 204 with null error/count, hiding PGRST205. A body-bearing request
  // preserves the exact missing-schema code without fetching order history.
  const { count, error } = await client
    .from("commerce_welcome_blocking_orders_v1")
    .select("id", { count: "exact", head: false })
    .eq("user_id", userId)
    .limit(1);
  let qualifyingOrders = count;
  if (error) {
    if (!isMissingWelcomeView(error)) throw new Error("QUOTE_READ_FAILED:welcome_eligibility");
    // This was the installed pre-Spec038 source: every paid/refunded order
    // prevents a new-account benefit, even a free claim (conservative).
    // When the reviewed 038 view is installed, it takes precedence again.
    const isolated = await client.from("store_sandbox_welcome_blocking_orders_v1")
      .select("id", { count: "exact", head: false }).eq("user_id", userId).limit(1);
    if (!isolated.error) {
      qualifyingOrders = isolated.count;
    } else {
      if (!isMissingWelcomeView(isolated.error)) throw new Error("QUOTE_READ_FAILED:welcome_eligibility");
      const legacy = client.from("orders") as any;
      const recovered = await legacy.select("id", { count: "exact", head: false })
        .eq("user_id", userId)
        .in("status", ["paid", "packed", "shipped", "delivered", "refund_requested", "refunded"])
        .limit(1);
      if (recovered.error) throw new Error("QUOTE_READ_FAILED:welcome_eligibility");
      qualifyingOrders = recovered.count;
    }
  }
  if (typeof qualifyingOrders !== "number" || !Number.isSafeInteger(qualifyingOrders) || qualifyingOrders < 0)
    throw new Error("QUOTE_ELIGIBILITY_UNAVAILABLE");
  const { data: claim, error: claimError } = await client
    .from("commerce_welcome_claims")
    .select("order_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (claimError) throw new Error("QUOTE_READ_FAILED:welcome_claim");
  return qualifyingOrders === 0 && claim === null;
}
