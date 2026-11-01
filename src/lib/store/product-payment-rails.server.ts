/** One service-only transaction writes rails and their attributed store audit. */
export type ProductPaymentRails = { hitpay: boolean; whatsapp: boolean; duitnow: boolean };

type RailsRpcClient = {
  rpc(name: string, params: Record<string, unknown>): PromiseLike<{
    data: { ok?: boolean } | null;
    error: { code?: string; message: string } | null;
  }>;
};

export async function saveProductPaymentRails(
  client: unknown,
  actorId: string,
  productId: string,
  rails: ProductPaymentRails,
): Promise<void> {
  let result: Awaited<ReturnType<RailsRpcClient["rpc"]>>;
  try {
    result = await (client as RailsRpcClient).rpc("admin_set_product_payment_rails_atomic", {
      p_actor: actorId,
      p_product_id: productId,
      p_rails: rails,
    });
  } catch {
    throw new Error("[product_rails_update_failed] Product payment rails could not be confirmed — reload the product before retrying.");
  }
  if (result.error && (result.error.code === "PGRST202" || result.error.code === "42883")) {
    throw new Error("[feature_pending_migration] Audited product payment rails are unavailable — apply the required migration first.");
  }
  if (result.error?.message === "product_needs_a_rail") {
    throw new Error("[product_needs_a_rail] Active paid products need at least one payment rail — enable HitPay, WhatsApp, or DuitNow.");
  }
  if (result.error || !result.data?.ok) {
    throw new Error("[product_rails_update_failed] Product payment rails could not be confirmed — reload the product before retrying.");
  }
}
