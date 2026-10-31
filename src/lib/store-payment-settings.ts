/**
 * Backwards-compatible store payment hook.
 *
 * The authority moved from the `payment.duitnow_enabled` feature flag to
 * `hitpay_settings` + `public_payment_methods` in 20261031000000. This module
 * keeps the old `usePaymentSettings()` call shape for existing checkout code,
 * but reads the new realtime projection.
 */
import {
  railAllowed,
  useRealtimePaymentMethods,
} from "@/lib/use-realtime-payment-methods";

/** Kept for older imports; no longer the authority. */
export const DUITNOW_FLAG_KEY = "payment.duitnow_enabled";

export type PaymentSettings = {
  duitnowEnabled: boolean;
};

export function usePaymentSettings(): PaymentSettings {
  const methods = useRealtimePaymentMethods();
  return {
    duitnowEnabled: railAllowed(methods, "store", "duitnow"),
  };
}
