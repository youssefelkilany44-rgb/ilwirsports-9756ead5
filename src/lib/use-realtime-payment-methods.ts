/**
 * Zero-refresh checkout rail state (Spec 028 T030, T116).
 *
 * One query seeds from the public projection; one shared realtime channel keeps
 * it current. A dropped socket invalidates and refetches on reconnect or when
 * the tab becomes visible again. No periodic configuration polling.
 * No screen flash, no full-page reload.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { onlineManager, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import {
  DEFAULT_PAYMENT_DOMAIN_RULES,
  isHitpayOnlyDomain,
  type PaymentDomain,
  type PaymentRail,
  type PublicPaymentMethods,
} from "@/lib/hitpay-settings.types";
import { getPublicPaymentMethods } from "@/lib/payment-methods.functions";

export const PAYMENT_METHODS_QUERY_KEY = ["payment-methods-public"] as const;

function subscribeToNetwork(onChange: () => void) {
  const unsubscribe = onlineManager.subscribe(onChange);
  if (typeof window !== "undefined") {
    window.addEventListener("online", onChange);
    window.addEventListener("offline", onChange);
  }
  return () => {
    unsubscribe();
    if (typeof window !== "undefined") {
      window.removeEventListener("online", onChange);
      window.removeEventListener("offline", onChange);
    }
  };
}

function networkOnline() {
  return (
    onlineManager.isOnline() && (typeof navigator === "undefined" || navigator.onLine !== false)
  );
}

const FALLBACK: PublicPaymentMethods = {
  acceptingNewPayments: false,
  hitpayEnabled: false,
  whatsappEnabled: false,
  duitnowEnabled: false,
  hitpayReady: false,
  whatsappReady: false,
  duitnowReady: false,
  hitpay_ready: false,
  whatsapp_ready: false,
  duitnow_ready: false,
  allowed_for_domain: [],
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
      productIds?: readonly string[];
      errorToastHandledLocally?: boolean;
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
  isOnline: boolean;
  methods: PublicPaymentMethods;
  data: PublicPaymentMethods;
  isLoading: boolean;
  isRefreshing: boolean;
  /** Verified safety pause, distinct from a transport/authority failure. */
  isPaused: boolean;
  isError: boolean;
  refetch: () => Promise<unknown>;
}

export function useRealtimePaymentMethods(
  options?: RealtimePaymentMethodsOptions,
): RealtimePaymentMethodsState {
  const qc = useQueryClient();
  const load = useServerFn(getPublicPaymentMethods);

  const domain: PaymentDomain =
    typeof options === "string" ? options : (options?.domain ?? "store");
  const productId = typeof options === "object" && options !== null ? options.productId : undefined;

  // Order checkout subscribes to every product in its immutable quote, not
  // the current cart. Canonical keys avoid reconnects on each render.
  const productIdsKey=typeof options==="object"&&options!==null
    ? [...new Set((options.productIds??[]).filter(id=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)))].sort().join(",")
    : "";
  const localStatus = typeof options === "object" && options?.errorToastHandledLocally === true;
  const queryKey = useMemo(
    () =>
      localStatus
        ? (["payment-methods", domain, "local-status"] as const)
        : (["payment-methods", domain] as const),
    [domain, localStatus],
  );

  const [isLive, setIsLive] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
  // Server rendering has no browser network status. The query still has to
  // succeed before any method is available, but unknown is not an offline error.
  const isOnline = useSyncExternalStore(subscribeToNetwork, networkOnline, () => true);

  const query = useQuery<PublicPaymentMethods>({
    queryKey,
    queryFn: () => load({ data: { domain } }),
    // Availability errors are local to payment controls, never a route crash.
    throwOnError: false,
    ...(localStatus ? { meta: { errorToastHandledLocally: true }, retry: false } : {}),
    // Shape only. `initialData` would mark the fallback as fresh server data and
    // hide the real rails for staleTime; placeholderData never claims freshness.
    placeholderData: FALLBACK,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    // Realtime, reconnect and focus are the reconciliation paths.
    // Expiring evidence retains its independent local deadline timer.
    refetchInterval: false,
  });

  useEffect(() => {
    let active = true;
    // A page load reads the authority (the mount query) and only then
    // subscribes. Re-reading again on the FIRST "SUBSCRIBED" of a load hides an
    // answer the page already has: measured as a 1.75s blank in the product
    // payment row on an idle page with no interaction (2026-12-21). The socket
    // is still reconciled after a drop, which is when events may have been
    // missed, so this flag records whether the channel has been down since it
    // last reported SUBSCRIBED. A load that subscribes for the first time does
    // not refresh; a reconnect does.
    //
    // Staleness stays bounded without that first read: real postgres_changes
    // events invalidate (withdrawing a rail still blanks and updates), the
    // query keeps refetchOnWindowFocus/refetchOnReconnect, the visibility and
    // online listeners below refresh, and the hitpay_ready_until deadline fires
    // its own expiry timer. Above all, checkout re-resolves the rails
    // server-side before any payment is taken, so a stale display can never
    // become a stale charge. Do not trade that away for speed.
    //
    // Known window, measured rather than assumed: a change landing between the
    // mount read and the first SUBSCRIBED is picked up on the next
    // reconciliation instead of immediately. On 2026-12-21 that gap was about
    // 1-2s on a warm load - the same window in which the row used to blank - so
    // the exposure is not new, but it is not zero.
    let droppedSinceSubscribe = false;
    // Realtime only says "something changed" — the server projection stays the
    // single source. Writing payload.new into the cache could seed a row from a
    // different domain, which is how a memberships screen showed store rails.
    const refresh = () => {
      void qc.invalidateQueries({ queryKey: ["payment-methods"] });
      void qc.invalidateQueries({ queryKey: PAYMENT_METHODS_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: ["checkout-rails"] });
      void qc.invalidateQueries({ queryKey: ["product-checkout-rails"] });
      // Discard the old payment destination before revalidation. A successful
      // new read may be shown even if the realtime socket stays disconnected.
      void qc.resetQueries({ queryKey: ["duitnow-qr"] });
      if (productId) void qc.invalidateQueries({ queryKey: ["store-whatsapp-number"] });
    };
    const cleanup = createSafeChannel(
      "rails:public",
      (ch) => {
        ch.on(
          "postgres_changes",
          { event: "*", schema: "public", table: "public_payment_methods" },
          refresh,
        );

        const watchedIds=[...new Set([...(productId?[productId]:[]),...productIdsKey.split(",").filter(Boolean)])];
        for(let offset=0;offset<watchedIds.length;offset+=100) {
          const batch=watchedIds.slice(offset,offset+100);
          ch.on(
            "postgres_changes",
            {
              event: "UPDATE",
              schema: "public",
              table: "products",
              filter: batch.length===1?"id=eq."+batch[0]:"id=in.("+batch.join(",")+")",
            },
            () => {
              refresh();
              // storefrontProductKey(source, slug) = ["storefront", source, "product", slug]
              void qc.invalidateQueries({
                predicate: (q) => q.queryKey[0] === "storefront" && q.queryKey[2] === "product",
              });
            },
          );
        }
      },
      (status) => {
        if (!active) return;
        if (status === "SUBSCRIBED") {
          setIsLive(true);
          setIsReconnecting(false);
          if (droppedSinceSubscribe) {
            droppedSinceSubscribe = false;
            refresh();
          }
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          droppedSinceSubscribe = true;
          setIsLive(false);
          setIsReconnecting(true);
          refresh();
        }
      },
    );
    const unsubscribeNetwork = onlineManager.subscribe(() => {
      refresh();
    });

    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);

    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
      unsubscribeNetwork();
      cleanup();
    };
  }, [qc, domain, productId, productIdsKey]);

  // A reconnect/focus read can change authority without a realtime row event.
  const lastAvailability = useRef<string | null>(null);
  useEffect(() => {
    if (query.isPlaceholderData || query.isFetching || query.isError || !query.data) return;
    const m = query.data;
    const signature = JSON.stringify([
      domain,
      m.hitpayReady,
      m.whatsappReady,
      m.duitnowReady,
      m.domainRules,
      m.whatsappNumber,
      m.duitnowQrImageUrl,
      m.duitnowAccountName,
      m.duitnowAccountNumber,
      m.hitpayReadyUntil,
    ]);
    if (lastAvailability.current !== null && lastAvailability.current !== signature) {
      void qc.invalidateQueries({ queryKey: ["checkout-rails"] });
      void qc.invalidateQueries({ queryKey: ["product-checkout-rails"] });
      void qc.resetQueries({ queryKey: ["duitnow-qr"] });
      void qc.invalidateQueries({ queryKey: ["store-whatsapp-number"] });
    }
    lastAvailability.current = signature;
  }, [qc, domain, query.data, query.isPlaceholderData, query.isFetching, query.isError]);
  const [expiredStamp, setExpiredStamp] = useState<string | null>(null);
  const until = query.data?.hitpayReadyUntil ?? null;
  useEffect(() => {
    if (!until) return;
    const expire = () => {
      setExpiredStamp(until);
      void qc.invalidateQueries({ queryKey: ["payment-methods"] });
      void qc.invalidateQueries({ queryKey: ["checkout-rails"] });
      void qc.invalidateQueries({ queryKey: ["product-checkout-rails"] });
    };
    const ms = Date.parse(until) - Date.now();
    if (!Number.isFinite(ms) || ms <= 0) {
      expire();
      return;
    }
    const timer = setTimeout(expire, ms);
    return () => clearTimeout(timer);
  }, [qc, until]);
  const currentData =
    isOnline && !query.isError && !query.isFetching && !query.isPlaceholderData
      ? query.data && until && (expiredStamp === until || Date.parse(until) <= Date.now())
        ? {
            ...query.data,
            hitpayReady: false,
            hitpay_ready: false,
            allowed_for_domain: query.data.allowed_for_domain.filter((r) => r !== "hitpay"),
          }
        : (query.data ?? FALLBACK)
      : FALLBACK;

  const rails = useMemo(() => {
    const methods = currentData;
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
  }, [currentData, domain]);

  return {
    ...currentData,
    rails,
    isLive,
    isReconnecting,
    isOnline,
    methods: currentData,
    data: currentData,
    // Realtime/reconnect reads are background work. Do not re-enter the initial
    // loading state (and erase status copy).
    isLoading: query.isPlaceholderData || (query.isPending && !query.data),
    isRefreshing: query.isFetching && !query.isPlaceholderData,
    isPaused: isOnline && !query.isError && !query.isPlaceholderData && query.data?.acceptingNewPayments === false,
    isError: query.isError || !isOnline,
    refetch: query.refetch,
  };
}

export function railAllowed(
  methods: PublicPaymentMethods,
  domain: PaymentDomain,
  rail: PaymentRail,
): boolean {
  if (isHitpayOnlyDomain(domain)) {
    return (
      rail === "hitpay" &&
      methods.hitpayEnabled === true &&
      Boolean(methods.hitpayReady ?? methods.hitpay_ready)
    );
  }
  const global =
    rail === "hitpay"
      ? (methods.hitpayEnabled ?? false)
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
    methods.domainRules?.[domain]?.[rail] ?? DEFAULT_PAYMENT_DOMAIN_RULES[domain]?.[rail] ?? false;
  return Boolean(global && ready && domainRule);
}
