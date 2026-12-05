import { z } from "zod";
import type { CommerceLineInput } from "@/lib/commerce-quote";

const status = z.enum([
  "available",
  "reserved",
  "reservation_review",
  "redeemed",
  "expired",
  "not_first_purchase",
  "policy_changed",
  "source_unavailable",
  "ineligible_cart",
]);
const grantSchema = z
  .object({
    status,
    grant_id: z.string().uuid(),
    source_product_id: z.string().uuid(),
    source_claim_id: z.string().uuid(),
    percent: z.union([z.literal(5), z.literal(10)]),
    code: z.string().regex(/^ILWIR-[2-9A-HJ-KM-NP-Z]{6}$/),
    expires_at: z.string().datetime({ offset: true }),
    policy_revision: z.string().uuid(),
    effective_policy_revision: z.string().uuid().nullable(),
    currency: z.string().regex(/^[A-Z]{3}$/),
    amount_cents: z.number().int().min(0).max(2147483647),
  })
  .strict();
const response = z.union([
  z.object({ status: z.literal("none"), amount_cents: z.literal(0) }).strict(),
  grantSchema,
]);
export type FreeRewardStatus = z.infer<typeof response>;
/** Actor is always derived from verified server auth. Never accept an actor from the request. */
export type FreeRewardQuoteClient = {
  rpc: (
    name: "commerce_free_reward_quote_v1",
    args: { p_user: string; p_lines: CommerceLineInput[] | null; p_currency: string | null },
  ) => PromiseLike<{ data: unknown; error: unknown }>;
};
export async function readFreeRewardQuote(
  client: FreeRewardQuoteClient,
  actor: string,
  lines: CommerceLineInput[] | null = null,
): Promise<FreeRewardStatus> {
  if (!actor) throw new Error("QUOTE_FREE_REWARD_UNAVAILABLE");
  const { data, error } = await client.rpc("commerce_free_reward_quote_v1", {
    p_user: actor,
    p_lines: lines,
    p_currency: lines?.[0]?.currency ?? null,
  });
  if (error) {
    // Spec 038's free-reward subsystem is a separately reviewed migration
    // sequence. R98 production still runs the original Spec 028 checkout
    // schema: no reward RPC and no grant table. Restore the installed
    // no-reward behavior ONLY after proving this buyer has no issued grant.
    // A partial deployment or any other outage must stay fail-closed.
    const code = typeof error === "object" && error && "code" in error
      ? String((error as { code: unknown }).code) : "";
    if (code === "PGRST202" || code === "42883") {
      try {
        const table = (client as any).from("commerce_free_reward_grants");
        // A HEAD 404 loses the PostgREST schema-error body; fetch at most one row.
        const checked = await table.select("user_id", { count: "exact", head: false })
          .eq("user_id", actor).limit(1);
        const tableCode = checked.error?.code;
        if ((checked.error && (tableCode === "42P01" || tableCode === "PGRST205")) ||
            (!checked.error && checked.count === 0)) {
          return { status: "none", amount_cents: 0 };
        }
      } catch { /* Unknown schema or transport failure must not grant a discount. */ }
    }
    throw new Error("QUOTE_FREE_REWARD_UNAVAILABLE");
  }
  const result = response.safeParse(data);
  if (!result.success) throw new Error("QUOTE_FREE_REWARD_UNAVAILABLE");
  if (result.data.status !== "available" && result.data.amount_cents !== 0)
    throw new Error("QUOTE_FREE_REWARD_UNAVAILABLE");
  if (result.data.status === "available" && !result.data.effective_policy_revision)
    throw new Error("QUOTE_FREE_REWARD_UNAVAILABLE");
  return result.data;
}
