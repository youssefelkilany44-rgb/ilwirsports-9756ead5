import { getAdsConsent } from "@/components/ads/AdSenseLoader";
import { readStoredCommerceAttribution } from "@/lib/commerce-attribution";

export type CommerceItemInput = {
  item_id: string;
  item_name: string;
  price: number;
  quantity?: number;
  currency: string;
};

export type CommerceEventInput = {
  items: CommerceItemInput[];
  value?: number;
  currency?: string;
  transaction_id?: string;
};

type CommerceItem = {
  item_id: string;
  item_name: string;
  price: number;
  quantity: number;
  currency: string;
};

type CommercePayload = {
  items: CommerceItem[];
  value: number;
  currency: string;
  transaction_id?: string;
};

/**
 * Meta does not read the GA4 payload. `content_ids` / `contents` are what it
 * matches an event to a catalog product with, and Meta's reference marks them
 * "Required for Advantage+ catalog ads" on ViewContent, AddToCart and Purchase
 * (developers.facebook.com/docs/meta-pixel/reference, read 2026-10-28). Sending
 * `items` alone recorded an event that could never be attributed to a product.
 */
type MetaPayload = {
  content_ids: string[];
  content_type: "product";
  contents: Array<{ id: string; quantity: number; item_price: number }>;
  value: number;
  currency: string;
  num_items: number;
  transaction_id?: string;
};

type Gtag = (command: "event", eventName: string, payload: CommercePayload) => void;
type Fbq = (
  command: "track",
  eventName: string,
  payload: MetaPayload,
  options?: { eventID?: string },
) => void;
type Ttq = {
  track?: (
    eventName: string,
    payload: {
      content_id?: string;
      content_type: "product";
      contents: Array<{ content_id: string; quantity: number; price: number }>;
      value: number;
      currency: string;
    },
    options?: { event_id?: string },
  ) => void;
};

const META_TO_TIKTOK: Record<MetaEventName, string> = {
  ViewContent: "ViewContent",
  AddToCart: "AddToCart",
  InitiateCheckout: "InitiateCheckout",
  Purchase: "CompletePayment",
};

function toMetaPayload(payload: CommercePayload): MetaPayload {
  return {
    content_ids: payload.items.map((item) => item.item_id),
    content_type: "product",
    contents: payload.items.map((item) => ({
      id: item.item_id,
      quantity: item.quantity,
      item_price: item.price,
    })),
    value: payload.value,
    currency: payload.currency,
    num_items: payload.items.reduce((sum, item) => sum + item.quantity, 0),
    ...(payload.transaction_id ? { transaction_id: payload.transaction_id } : {}),
  };
}

function normalizePayload(input: CommerceEventInput): CommercePayload | null {
  try {
    const items = input.items
      .filter((item) => item.item_id && item.item_name && item.currency)
      .map((item) => ({
        item_id: item.item_id,
        item_name: item.item_name,
        price: Number.isFinite(item.price) ? item.price : 0,
        quantity: Math.max(1, Math.floor(item.quantity ?? 1)),
        currency: item.currency.toUpperCase(),
      }));
    if (!items.length) return null;

    const currency = (input.currency ?? items[0].currency).toUpperCase();
    const value = input.value ?? items.reduce((sum, item) => sum + item.price * item.quantity, 0);
    return {
      items,
      value: Number.isFinite(value) ? value : 0,
      currency,
      ...(input.transaction_id ? { transaction_id: input.transaction_id } : {}),
    };
  } catch {
    return null;
  }
}

type Ga4EventName =
  | "view_item"
  | "view_item_list"
  | "select_item"
  | "add_to_cart"
  | "remove_from_cart"
  | "view_cart"
  | "begin_checkout"
  | "add_shipping_info"
  | "add_payment_info"
  | "purchase"
  | "refund";
type MetaEventName =
  | "ViewContent"
  | "AddToCart"
  | "InitiateCheckout"
  | "Purchase";

function dispatchCommerceEvent(
  ga4EventName: Ga4EventName,
  metaEventName: MetaEventName | null,
  input: CommerceEventInput,
  opts?: { /** T-014-071: conversion events still measure without ad consent. */ allowWithoutConsent?: boolean },
): boolean {
  if (typeof window === "undefined") return false;
  const consented = getAdsConsent() === "granted";
  // T-014-071 — consent and conversion measurement are TWO switches, not one.
  //
  // Refusing ad consent must not delete revenue from measurement. Google
  // Consent Mode v2 exists precisely for this: with `analytics_storage:
  // denied` the tag still sends cookieless pings, so a conversion is counted
  // without personalising anyone. Spec 010 T012 already established the
  // principle for ads (serve non-personalised rather than nothing); this
  // applies it to money events.
  //
  // Advertising identifiers are a different matter: Meta is only ever told
  // about a conversion when consent was granted.
  const allowGa4 = consented || opts?.allowWithoutConsent === true;
  const allowMeta = consented && metaEventName !== null;
  if (!allowGa4 && !allowMeta) return false;

  const payload = normalizePayload(input);
  if (!payload) return false;

  const w = window as Window & { gtag?: Gtag; fbq?: Fbq; ttq?: Ttq };
  const eventId =
    payload.transaction_id ||
    (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`);
  let dispatched = false;
  try {
    if (allowGa4 && typeof w.gtag === "function") {
      w.gtag("event", ga4EventName, payload);
      dispatched = true;
    }
  } catch {
    // Analytics must never break commerce UI.
  }
  try {
    if (allowMeta && typeof w.fbq === "function") {
      w.fbq("track", metaEventName, toMetaPayload(payload), eventId ? { eventID: eventId } : undefined);
      dispatched = true;
    }
  } catch {
    // Analytics must never break commerce UI.
  }
  try {
    if (allowMeta && typeof w.ttq?.track === "function") {
      const ttEvent = META_TO_TIKTOK[metaEventName];
      w.ttq.track(
        ttEvent,
        {
          content_id: payload.items[0]?.item_id,
          content_type: "product",
          contents: payload.items.map((item) => ({
            content_id: item.item_id,
            quantity: item.quantity,
            price: item.price,
          })),
          value: payload.value,
          currency: payload.currency,
        },
        eventId ? { event_id: eventId } : undefined,
      );
      dispatched = true;
    }
  } catch {
    // Analytics must never break commerce UI.
  }
  // Server-side CAPI mirror for Meta/TikTok (deduped via the shared eventId).
  // Only for Meta-mapped events and only under ads consent, same as fbq/ttq.
  if (allowMeta) {
    try {
      const attr = readStoredCommerceAttribution();
      void import("@/lib/commerce-capi-events.functions")
        .then(({ dispatchServerFunnelEvent }) =>
          dispatchServerFunnelEvent({
            data: {
              eventName: metaEventName,
              eventId,
              value: payload.value,
              currency: payload.currency,
              contentIds: payload.items.map((item) => item.item_id),
              eventSourceUrl: window.location.href,
              fbc: attr?.fbc ?? null,
              fbp: attr?.fbp ?? null,
              ttclid: attr?.ttclid ?? null,
              ttp: attr?.ttp ?? null,
            },
          }),
        )
        .catch(() => {
          // Server conversion dispatch must never break commerce UI.
        });
    } catch {
      // Analytics must never break commerce UI.
    }
  }
  return dispatched;
}

export function trackViewItem(item: CommerceItemInput): void {
  dispatchCommerceEvent("view_item", "ViewContent", { items: [item] });
}

export function trackViewItemList(items: CommerceItemInput[]): void {
  if (!items.length) return;
  dispatchCommerceEvent("view_item_list", null, { items });
}

export function trackSelectItem(item: CommerceItemInput): void {
  dispatchCommerceEvent("select_item", "ViewContent", { items: [item] });
}

export function trackAddToCart(item: CommerceItemInput): void {
  dispatchCommerceEvent("add_to_cart", "AddToCart", { items: [item] });
}

export function trackRemoveFromCart(item: CommerceItemInput): void {
  // Meta has no remove-from-cart pixel event; GA4 carries it alone.
  dispatchCommerceEvent("remove_from_cart", null, { items: [item] });
}

export function trackViewCart(input: CommerceEventInput): void {
  dispatchCommerceEvent("view_cart", null, input);
}

export function trackBeginCheckout(input: CommerceEventInput): void {
  dispatchCommerceEvent("begin_checkout", "InitiateCheckout", input);
}

export function trackAddShippingInfo(input: CommerceEventInput): void {
  dispatchCommerceEvent("add_shipping_info", null, input);
}

export function trackAddPaymentInfo(input: CommerceEventInput): void {
  dispatchCommerceEvent("add_payment_info", null, input);
}

export function trackRefund(input: CommerceEventInput & { transaction_id: string }): void {
  // GA4 refund must reference the ORIGINAL transaction_id so it nets out the
  // purchase. Fired from the post-refund admin view, never the browser cart.
  if (!input.transaction_id) return;
  dispatchCommerceEvent("refund", null, input);
}

const purchaseKeys = new Set<string>();
const PURCHASE_STORAGE_PREFIX = "ilwir.commerce.purchase.";

function purchaseWasSeen(transactionId: string): boolean {
  if (purchaseKeys.has(transactionId)) return true;
  try {
    const key = PURCHASE_STORAGE_PREFIX + transactionId;
    return Boolean(sessionStorage.getItem(key));
  } catch {
    return false;
  }
}

function markPurchase(transactionId: string): void {
  purchaseKeys.add(transactionId);
  try {
    sessionStorage.setItem(PURCHASE_STORAGE_PREFIX + transactionId, "1");
  } catch {
    // In-memory dedupe still protects the current tab if storage is blocked.
  }
}

/**
 * T-014-070 — the server claim, injected by the caller.
 *
 * `commerce-events.ts` is a browser module and must not import a server
 * function directly (that would pull server code into the client bundle), so
 * `checkout.success.tsx` passes the caller in. A claim is mandatory: missing
 * or unavailable server confirmation must NEVER fall back to a browser-only
 * Purchase dispatch, which could duplicate conversions across devices.
 */
export type PurchaseClaimer = (orderId: string) => Promise<boolean>;

/**
 * T-014-070 — dedupe a MONEY event on server-authoritative order identity.
 *
 * The browser guard is kept as a cheap first line (it stops a double-render
 * before any network call), but it is no longer the ONLY line. Clearing
 * sessionStorage, opening a second tab, a second browser or a second device
 * all used to re-emit the same purchase; now the server decides, and exactly
 * one caller wins.
 *
 * Returns a promise so the caller can await it. A failed claim is NOT fatal
 * to the receipt page, but does fail CLOSED for attribution. The authoritative
 * payment ledger survives analytics outages; a browser may retry on reload.
 */
export async function trackPurchase(
  input: CommerceEventInput & { transaction_id: string },
  claim: PurchaseClaimer,
): Promise<void> {
  if (!input.transaction_id || typeof window === "undefined" || typeof claim !== "function") return;
  // Cheap first line — no network call if this tab already fired it.
  if (!normalizePayload(input) || purchaseWasSeen(input.transaction_id)) return;

  // Authoritative second line. Only a positively claimed purchase dispatches.
  // A failed RPC, denied claim, or network outage is NOT proof of purchase-event
  // ownership; never fall back to a client-only attribution event.
  let won = false;
  try {
    won = await claim(input.transaction_id);
  } catch {
    won = false;
  }
  if (!won) return;

  // T-014-071: a purchase is a conversion, not an ad signal — measure it even
  // when ad consent was refused. Meta is still skipped without consent.
  if (dispatchCommerceEvent("purchase", "Purchase", input, { allowWithoutConsent: true })) {
    markPurchase(input.transaction_id);
  }
}

export function __resetCommerceEventsForTests(): void {
  purchaseKeys.clear();
}
