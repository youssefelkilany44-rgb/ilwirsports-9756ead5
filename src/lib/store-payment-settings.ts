/**
 * Admin-controlled payment-method toggles for the store checkout.
 *
 * Stored in `public.feature_flags` under `payment.<method>` keys — the same
 * proven, RLS-guarded, realtime pattern the product badges use
 * ([[store-badge-settings]]). No schema migration required, so the toggle is
 * live the moment an admin flips it.
 *
 * DuitNow (manual QR transfer) defaults to DISABLED: the owner prefers the
 * automated HitPay rail (card / FPX / e-wallet), and manual review delays
 * fulfilment. Flip it back on from Admin → Store → Settings → Payment methods.
 */
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";

export const DUITNOW_FLAG_KEY = "payment.duitnow_enabled";

export type PaymentSettings = {
  /** DuitNow manual QR transfer available at checkout. Default false. */
  duitnowEnabled: boolean;
};

const DEFAULTS: PaymentSettings = {
  duitnowEnabled: false,
};

export async function fetchPaymentSettings(): Promise<PaymentSettings> {
  const { data } = await supabase
    .from("feature_flags")
    .select("key, enabled")
    .eq("key", DUITNOW_FLAG_KEY)
    .maybeSingle();
  return { duitnowEnabled: data?.enabled === true };
}

export function usePaymentSettings(): PaymentSettings {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["payment-settings"],
    queryFn: fetchPaymentSettings,
    staleTime: 60_000,
    initialData: DEFAULTS,
  });

  useEffect(() => {
    const cleanup = createSafeChannel("payment-settings", (ch) =>
      ch.on("postgres_changes", { event: "*", schema: "public", table: "feature_flags" }, () =>
        qc.invalidateQueries({ queryKey: ["payment-settings"] }),
      ),
    );
    return cleanup;
  }, [qc]);

  return query.data ?? DEFAULTS;
}
