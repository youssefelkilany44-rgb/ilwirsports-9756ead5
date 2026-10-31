/**
 * Zero-refresh checkout rail state.
 *
 * One query seeds from the public projection; one shared realtime channel keeps
 * it current. A dropped socket invalidates and refetches on reconnect or when
 * the tab becomes visible again. No screen flash, no full-page reload.
 */
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import {
  DEFAULT_PAYMENT_DOMAIN_RULES,
  type PaymentDomain,
  type PaymentRail,
  type PublicPaymentMethods,
} from "@/lib/hitpay-settings.types";
import {
  getPublicPaymentMethods,
  normalizePublicPaymentMethods,
} from "@/lib/payment-methods.functions";

export const PAYMENT_METHODS_QUERY_KEY = ["payment-methods-public"] as const;

const FALLBACK: PublicPaymentMethods = {
  hitpayEnabled: true,
  whatsappEnabled: false,
  duitnowEnabled: false,
  hitpayReady: true,
  whatsappReady: false,
  duitnowReady: false,
  hitpay_ready: true,
  whatsapp_ready: false,
  duitnow_ready: false,
  allowed_for_domain: ["hitpay"],
  whatsappNumber: null,
  duitnowQrImageUrl: null,
  duitnowAccountName: null,
  duitnowAccountNumber: null,
  domainRules: DEFAULT_PAYMENT_DOMAIN_RULES,
  updatedAt: null,
};

export function useRealtimePaymentMethods() {
  const qc = useQueryClient();
  const load = useServerFn(getPublicPaymentMethods);

  const query = useQuery<PublicPaymentMethods>({
    queryKey: PAYMENT_METHODS_QUERY_KEY,
    queryFn: () => load(),
    initialData: FALLBACK,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    const cleanup = createSafeChannel(
      "realtime:payment_gateway_settings",
      (ch) =>
        ch.on(
          "postgres_changes",
          { event: "*", schema: "public", table: "public_payment_methods" },
          (payload) => {
            if (payload.new && typeof payload.new === "object") {
              qc.setQueryData(PAYMENT_METHODS_QUERY_KEY, normalizePublicPaymentMethods(payload.new));
            } else {
              void qc.invalidateQueries({ queryKey: PAYMENT_METHODS_QUERY_KEY });
            }
          },
        ),
      (status) => {
        if (status === "SUBSCRIBED") {
          void qc.invalidateQueries({ queryKey: PAYMENT_METHODS_QUERY_KEY });
        }
      },
    );

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void qc.invalidateQueries({ queryKey: PAYMENT_METHODS_QUERY_KEY });
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      cleanup();
    };
  }, [qc]);

  return query.data ?? FALLBACK;
}

export function railAllowed(
  methods: PublicPaymentMethods,
  domain: PaymentDomain,
  rail: PaymentRail,
): boolean {
  const global =
    rail === "hitpay"
      ? methods.hitpayEnabled
      : rail === "whatsapp"
        ? methods.whatsappEnabled
        : methods.duitnowEnabled;
  return global && methods.domainRules[domain]?.[rail] === true;
}
