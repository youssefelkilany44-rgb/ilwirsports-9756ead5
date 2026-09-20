import { getAdsConsent } from "@/components/ads/AdSenseLoader";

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

type Gtag = (command: "event", eventName: string, payload: CommercePayload) => void;
type Fbq = (command: "track", eventName: string, payload: CommercePayload) => void;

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
): boolean {
  if (typeof window === "undefined" || getAdsConsent() !== "granted") return false;
  const payload = normalizePayload(input);
  if (!payload) return false;

  const w = window as Window & { gtag?: Gtag; fbq?: Fbq };
  let dispatched = false;
  try {
    if (typeof w.gtag === "function") {
      w.gtag("event", ga4EventName, payload);
      dispatched = true;
    }
  } catch {
    // Analytics must never break commerce UI.
  }
  try {
    if (typeof w.fbq === "function" && metaEventName !== null) {
      w.fbq("track", metaEventName, payload);
      dispatched = true;
    }
  } catch {
    // Analytics must never break commerce UI.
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

export function trackPurchase(input: CommerceEventInput & { transaction_id: string }): void {
  if (!input.transaction_id || typeof window === "undefined" || getAdsConsent() !== "granted") {
    return;
  }
  if (!normalizePayload(input) || purchaseWasSeen(input.transaction_id)) return;
  if (dispatchCommerceEvent("purchase", "Purchase", input)) markPurchase(input.transaction_id);
}

export function __resetCommerceEventsForTests(): void {
  purchaseKeys.clear();
}
