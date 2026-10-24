/**
 * 022 / C2-02 — shipment truth shared by the customer order card, the admin
 * write path and the MCP fulfilment tool.
 *
 * Pure: no React, no Supabase, so the same answer comes out on every surface.
 * Shipping language is decided by `order-fulfilment.ts` (`mayMentionShipping`),
 * which is the one reader of a line's delivery; this module only adds the two
 * questions that are about a tracking record: may the number be shown, and may
 * the link be written or rendered.
 */
import { mayMentionShipping, type QuoteLineLike } from "@/lib/store/order-fulfilment";
import { quoteLinesForCard } from "@/lib/store/order-quote-lines";

export const TRACKING_URL_MAX_LENGTH = 500;

/** Placeholder domains: a customer must never be sent to one of these from a parcel. */
const PLACEHOLDER_DOMAINS = ["example.com", "example.org", "example.net"];
/** Reserved or local-only top-level names that never host a courier. */
const NON_PUBLIC_SUFFIXES = [".localhost", ".test", ".invalid", ".local"];
const IPV4_LOOPBACK = /^127\./;

function isNonPublicHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host === "0.0.0.0" || host === "::" || host === "::1") return true;
  if (IPV4_LOOPBACK.test(host)) return true;
  if (PLACEHOLDER_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`))) return true;
  return NON_PUBLIC_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

/**
 * A tracking link a customer may be sent to: https only, a public host, no
 * embedded credentials, at most 500 characters. Anything else is refused on
 * write and is never rendered as a link on read.
 */
export function isCustomerTrackingUrl(url: string | null | undefined): boolean {
  const raw = (url ?? "").trim();
  if (!raw || raw.length > TRACKING_URL_MAX_LENGTH) return false;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  return !isNonPublicHost(parsed.hostname);
}

/** The link to render as TRACK, or null (the number is then shown with a copy control). */
export function customerTrackingHref(url: string | null | undefined): string | null {
  return isCustomerTrackingUrl(url) ? (url ?? "").trim() : null;
}

/**
 * The courier card. It needs a line that physically ships (or a pre-quote order,
 * which keeps the legacy parcel default) AND a tracking number. A digital-only
 * order never shows one, even when a stray number sits on the row.
 */
export function parcelTrackingVisible(input: {
  quoteLines: readonly QuoteLineLike[] | null | undefined;
  trackingNumber: string | null | undefined;
}): boolean {
  return mayMentionShipping(input.quoteLines) && (input.trackingNumber ?? "").trim().length > 0;
}

export const DIGITAL_ONLY_SHIPMENT_MESSAGE =
  "This order has no physical item to ship, so a carrier or tracking number cannot be recorded on it. Digital and unlock orders are delivered in the app.";
export const TRACKING_URL_NOT_HTTPS_MESSAGE =
  "The tracking link must be a full https:// address on a real courier site. http, localhost and placeholder hosts are refused.";

export type ShipmentWriteRefusal = {
  code: "digital_only_order" | "tracking_url_not_https";
  message: string;
};

/**
 * Why a carrier / tracking number / tracking link may not be written to this
 * order, or null when it may. Empty values count as "not provided", so a clear
 * request never trips the guard. A pre-quote order has no usable lines and keeps
 * the legacy parcel default, the same rule the customer card applies.
 */
export function shipmentWriteRefusal(input: {
  commerceQuote: unknown;
  carrier?: string | null;
  tracking_number?: string | null;
  tracking_url?: string | null;
}): ShipmentWriteRefusal | null {
  const carrier = (input.carrier ?? "").trim();
  const trackingNumber = (input.tracking_number ?? "").trim();
  const trackingUrl = (input.tracking_url ?? "").trim();
  if (!carrier && !trackingNumber && !trackingUrl) return null;
  if (!mayMentionShipping(quoteLinesForCard(input.commerceQuote))) {
    return { code: "digital_only_order", message: DIGITAL_ONLY_SHIPMENT_MESSAGE };
  }
  if (trackingUrl && !isCustomerTrackingUrl(trackingUrl)) {
    return { code: "tracking_url_not_https", message: TRACKING_URL_NOT_HTTPS_MESSAGE };
  }
  return null;
}
