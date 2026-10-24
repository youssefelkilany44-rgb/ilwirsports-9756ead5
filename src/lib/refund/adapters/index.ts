import type { HitpayMode } from "@/lib/hitpay-mode";
import type { RefundRailAdapter, RefundRailId } from "../rail";
import { HitpayOnlineRefundAdapter } from "./hitpay-online";
import { ManualDuitnowRefundAdapter } from "./manual-duitnow";

export { HitpayOnlineRefundAdapter } from "./hitpay-online";
export { ManualDuitnowRefundAdapter } from "./manual-duitnow";

/**
 * Registry of refund rail adapters.
 * hitpay-terminal is registered as an unimplemented seam (FR-045, S-R08).
 */
export function getRefundAdapter(
  railId: RefundRailId,
  options?: { mode?: HitpayMode; apiKey?: string },
): RefundRailAdapter {
  switch (railId) {
    case "hitpay-online":
      if (!options?.mode) {
        // Fail closed. An ambient default here is how a live payment id ends
        // up at the sandbox host (or the reverse).
        throw new Error(
          "REFUND_MODE_REQUIRED: the hitpay-online adapter must be built with the order's payment mode.",
        );
      }
      return new HitpayOnlineRefundAdapter({ mode: options.mode, apiKey: options.apiKey });
    case "manual-duitnow":
      return new ManualDuitnowRefundAdapter();
    case "hitpay-terminal":
      throw new Error("not_implemented: hitpay-terminal is a future seam");
    default:
      throw new Error(`unknown_rail: no adapter registered for rail "${railId}"`);
  }
}
