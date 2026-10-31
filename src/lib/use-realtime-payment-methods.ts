/**
 * Zero-refresh checkout rail state (Spec 028 T030, T116).
 *
 * One query seeds from the public projection; one shared realtime channel keeps
 * it current. A dropped socket invalidates and refetches on reconnect or when
 * the tab becomes visible again. 15s polling fallback keeps state synced.
 * No screen flash, no full-page reload.
 */
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import {
  DEFAULT_PAYMENT_DOMAIN_RULES,
  isHitpayOnlyDomain,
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

export type RealtimePaymentMethodsOptions =
  | PaymentDomain
  | {
      domain?: PaymentDomain;
      productId?: string;
    };

export interface PaymentRailView {
  id: PaymentRail;
  ready: boolean;
  label: string;
}

export interface RealtimePaymentMethodsState extends PublicPaymentMethods {
  rails: PaymentRailView[];
  isLive: boolean;
  isReconnecting: boolean;
  methods: PublicPaymentMethods;
  data: PublicPaymentMethods;
  isLoading: boolean;
  refetch: () => Promise<unknown>;
}

export function useRealtimePaymentMethods(
  options?: RealtimePaymentMethodsOptions,
): RealtimePaymentMethodsState {
  const qc = useQueryClient();
  const load = useServerFn(getPublicPaymentMethods);

  const domain: PaymentDomain =
    typeof options === "string"
      ? options
      : (options?.domain ?? "store");
  const productId =
    typeof options === "object" && options !== null ? options.productId : undefined;

  const queryKey = useMemo(() => ["payment-methods", domain] as const, [domain]);

  const query = useQuery<PublicPaymentMethods>({
    queryKey,
    queryFn: () => load({ data: { domain } }),
    initialData: FALLBACK,
    staleTime: 30_000,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });

  const [isLive, setIsLive] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);

  useEffect(() => {
    let active = true;
    const cleanup = createSafeChannel(
      "rails:public",
      (ch) => {
        let builder = ch.on(
          "postgres_changes",
          { event: "*", schema: "public", table: "public_payment_methods" },
          (payload) => {
            if (payload.new && typeof payload.new === "object") {
              const normalized = normalizePublicPaymentMethods(payload.new, domain);
              qc.setQueryData(queryKey, normalized);
              qc.setQueryData(PAYMENT_METHODS_QUERY_KEY, normalized);
            } else {
              void qc.invalidateQueries({ queryKey });
              void qc.invalidateQueries({ queryKey: PAYMENT_METHODS_QUERY_KEY });
            }
          },
        );

        if (productId) {
          builder = builder.on(
            "postgres_changes",
            {
              event: "UPDATE",
              schema: "public",
              table: "products",
              filter: `id=eq.${productId}`,
            },
            () => {
              void qc.invalidateQueries({ queryKey });
              void qc.invalidateQueries({ queryKey: ["product", productId] });
              void qc.invalidateQueries({ queryKey: ["storefront-product", productId] });
            },
          );
        }

        return builder;
      },
      (status) => {
        if (!active) return;
        if (status === "SUBSCRIBED") {
          setIsLive(true);
          setIsReconnecting(false);
          void qc.invalidateQueries({ queryKey });
        } else if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          setIsLive(false);
          setIsReconnecting(true);
        }
      },
    );

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void qc.invalidateQueries({ queryKey });
        void qc.invalidateQueries({ queryKey: PAYMENT_METHODS_QUERY_KEY });
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      cleanup();
    };
  }, [qc, queryKey, domain, productId]);

  const rails = useMemo(() => {
    const methods = query.data ?? FALLBACK;
    const hitpayReady = Boolean(
      methods.hitpayReady &&
        methods.hitpayEnabled &&
        (methods.domainRules?.[domain]?.hitpay ?? DEFAULT_PAYMENT_DOMAIN_RULES[domain]?.hitpay),
    );
    const duitnowReady = Boolean(
      !isHitpayOnlyDomain(domain) &&
        methods.duitnowReady &&
        methods.duitnowEnabled &&
        (methods.domainRules?.[domain]?.duitnow ?? DEFAULT_PAYMENT_DOMAIN_RULES[domain]?.duitnow),
    );
    const whatsappReady = Boolean(
      !isHitpayOnlyDomain(domain) &&
        methods.whatsappReady &&
        methods.whatsappEnabled &&
        (methods.domainRules?.[domain]?.whatsapp ?? DEFAULT_PAYMENT_DOMAIN_RULES[domain]?.whatsapp),
    );

    return [
      { id: "hitpay" as const, ready: hitpayReady, label: "Card / FPX (HitPay)" },
      { id: "duitnow" as const, ready: duitnowReady, label: "DuitNow QR" },
      { id: "whatsapp" as const, ready: whatsappReady, label: "WhatsApp Order" },
    ];
  }, [query.data, domain]);

  const currentData = query.data ?? FALLBACK;
  return {
    ...currentData,
    rails,
    isLive,
    isReconnecting,
    methods: currentData,
    data: currentData,
    isLoading: query.isLoading,
    refetch: query.refetch,
  };
}

export function railAllowed(
  methods: PublicPaymentMethods,
  domain: PaymentDomain,
  rail: PaymentRail,
): boolean {
  if (isHitpayOnlyDomain(domain)) {
    return rail === "hitpay" && Boolean(methods.hitpayReady ?? methods.hitpay_ready);
  }
  const global =
    rail === "hitpay"
      ? (methods.hitpayEnabled ?? true)
      : rail === "whatsapp"
        ? (methods.whatsappEnabled ?? false)
        : (methods.duitnowEnabled ?? false);
  const ready =
    rail === "hitpay"
      ? (methods.hitpayReady ?? methods.hitpay_ready ?? false)
      : rail === "whatsapp"
        ? (methods.whatsappReady ?? methods.whatsapp_ready ?? false)
        : (methods.duitnowReady ?? methods.duitnow_ready ?? false);
  const domainRule =
    methods.domainRules?.[domain]?.[rail] ??
    DEFAULT_PAYMENT_DOMAIN_RULES[domain]?.[rail] ??
    false;
  return Boolean(global && ready && domainRule);
}
