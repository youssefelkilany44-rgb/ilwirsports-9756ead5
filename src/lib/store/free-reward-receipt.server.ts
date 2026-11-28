import {
  freeRewardReceiptReadSchema,
  freeRewardReceiptSchema,
  unavailableFreeRewardReceipt,
  type FreeRewardReceipt,
} from "./free-reward-receipt";

export type FreeRewardReceiptRpcClient = {
  rpc: (
    name: "commerce_my_free_reward_receipt_v1",
    args: { p_claim_order_id: string | null },
  ) => {
    abortSignal: (signal: AbortSignal) => PromiseLike<{ data: unknown; error: unknown }>;
  };
};

export const FREE_REWARD_RECEIPT_TIMEOUT_MS = 3_000;

/** Pass only the authenticated user client, never a service-role client/actor ID. */
export async function readMyFreeRewardReceipt(
  client: FreeRewardReceiptRpcClient,
  raw: unknown = {},
  verifyNoGrant?: () => Promise<boolean>,
): Promise<FreeRewardReceipt> {
  const input = freeRewardReceiptReadSchema.safeParse(raw);
  if (!input.success) throw new Error("FREE_REWARD_RECEIPT_INVALID_REQUEST");
  const claimOrder = input.data.claim_order_id ?? null;
  const controller = new AbortController();
  const read = (async (): Promise<FreeRewardReceipt> => {
    try {
      const { data, error } = await client
        .rpc("commerce_my_free_reward_receipt_v1", {
          p_claim_order_id: claimOrder,
        })
        .abortSignal(controller.signal);
      if (error) {
        const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
        if ((code === "PGRST202" || code === "42883") && verifyNoGrant && await verifyNoGrant() === true) {
          return { state: "none", claim_order_id: claimOrder, cart_eligibility: "not_evaluated" };
        }
        return unavailableFreeRewardReceipt();
      }
      const result = freeRewardReceiptSchema.safeParse(data);
      if (!result.success) return unavailableFreeRewardReceipt();
      if (result.data.state !== "unavailable" && result.data.claim_order_id !== claimOrder) {
        return unavailableFreeRewardReceipt();
      }
      return result.data;
    } catch {
      // Includes missing migration, transport rejection and malformed authority.
      // Never turn those into absence or expose raw database/error values.
      return unavailableFreeRewardReceipt();
    }
  })();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timedOut = new Promise<FreeRewardReceipt>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve(unavailableFreeRewardReceipt());
      }, FREE_REWARD_RECEIPT_TIMEOUT_MS);
    });
    return await Promise.race([read, timedOut]);
  } finally {
    clearTimeout(timer);
    // Timeout aborts the actual PostgREST fetch, not only this waiting promise.
    // A late cancellation/rejection is caught above; it never becomes "none".
  }
}
