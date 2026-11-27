/** Existing first-purchase benefit, not an additional reward. Both callers pass
 * a service client and an actor ID from verified authentication, never input.
 * SQL finalizers repeat the same history predicate under the existing ledger lock.
 */
type WelcomeCountQuery = {
  eq(column: "user_id", value: string): PromiseLike<{ count: number | null; error: unknown }>;
};
type WelcomeClaimQuery = {
  eq(
    column: "user_id",
    value: string,
  ): { maybeSingle(): PromiseLike<{ data: unknown; error: unknown }> };
};
type WelcomeEligibilityClient = {
  from(table: string): {
    select(columns: "id", options: { count: "exact"; head: true }): WelcomeCountQuery;
    select(columns: "order_id"): WelcomeClaimQuery;
  };
};
export async function readWelcomeEligibility(
  client: WelcomeEligibilityClient,
  userId: string,
): Promise<boolean> {
  const { count, error } = await client
    .from("commerce_welcome_blocking_orders_v1")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  if (error) throw new Error("QUOTE_READ_FAILED:welcome_eligibility");
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0)
    throw new Error("QUOTE_ELIGIBILITY_UNAVAILABLE");
  const { data: claim, error: claimError } = await client
    .from("commerce_welcome_claims")
    .select("order_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (claimError) throw new Error("QUOTE_READ_FAILED:welcome_claim");
  return count === 0 && claim === null;
}
