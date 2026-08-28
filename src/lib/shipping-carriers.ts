/**
 * The couriers ILWIR ships with, and how a shipment is described.
 *
 * An order used to ship with a bare `tracking_number` and nothing else. A
 * customer receiving "TRACKING: 630123456789" cannot do anything with it — they
 * do not know which courier it belongs to, so they cannot even find the site to
 * paste it into. Shopify's fulfilment model is carrier + number -> a clickable
 * link, and that link is what appears in the admin, the shipping email and the
 * customer's order history.
 *
 * The tracking URL is entered by the admin rather than built from a template.
 * Malaysian couriers do not publish stable deep-link formats, and a guessed
 * template ships a 404 to a customer who is already anxious about their parcel.
 * A curated name list plus a pasted link is correct every time.
 */

export type CarrierOption = {
  id: string;
  name: string;
  /** Where the admin will find the link to paste. Shown as a hint, never used as a URL. */
  site: string;
};

/** Ordered by how often a Malaysian store actually uses them. */
export const CARRIERS: readonly CarrierOption[] = [
  { id: "jnt", name: "J&T Express", site: "jtexpress.my" },
  { id: "poslaju", name: "Pos Laju", site: "pos.com.my" },
  { id: "ninjavan", name: "Ninja Van", site: "ninjavan.co" },
  { id: "citylink", name: "City-Link Express", site: "citylinkexpress.com" },
  { id: "gdex", name: "GDEX", site: "gdexpress.com" },
  { id: "flash", name: "Flash Express", site: "flashexpress.my" },
  { id: "shopee_express", name: "Shopee Express", site: "shopee.com.my" },
  { id: "dhl", name: "DHL eCommerce", site: "dhl.com" },
  { id: "skynet", name: "SkyNet", site: "skynet.com.my" },
  { id: "other", name: "Other courier", site: "" },
] as const;

export const CARRIER_NAMES: readonly string[] = CARRIERS.map((c) => c.name);

export function carrierByName(name: string | null | undefined): CarrierOption | null {
  const wanted = (name ?? "").trim().toLowerCase();
  if (!wanted) return null;
  return CARRIERS.find((c) => c.name.toLowerCase() === wanted) ?? null;
}

/**
 * A tracking URL is only worth rendering if a customer can safely click it.
 *
 * Rejects anything that is not plain http(s) — a `javascript:` or `data:` value
 * pasted into the admin field would otherwise become a link in the customer's
 * order history and in an email.
 */
export function isSafeTrackingUrl(url: string | null | undefined): boolean {
  const raw = (url ?? "").trim();
  if (!raw || raw.length > 500) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export type Shipment = {
  carrier?: string | null;
  tracking_number?: string | null;
  tracking_url?: string | null;
};

export type ShipmentSummary = {
  /** Something worth showing the customer at all. */
  hasShipment: boolean;
  carrier: string | null;
  trackingNumber: string | null;
  /** Only set when the URL is safe to render as a link. */
  trackingUrl: string | null;
  /** One line: "J&T Express · 630123456789", or just whichever half exists. */
  label: string | null;
};

export function summariseShipment(order: Shipment | null | undefined): ShipmentSummary {
  const carrier = (order?.carrier ?? "").trim() || null;
  const trackingNumber = (order?.tracking_number ?? "").trim() || null;
  const rawUrl = (order?.tracking_url ?? "").trim() || null;
  const trackingUrl = isSafeTrackingUrl(rawUrl) ? rawUrl : null;
  const label = [carrier, trackingNumber].filter(Boolean).join(" · ") || null;
  return {
    hasShipment: !!(carrier || trackingNumber || trackingUrl),
    carrier,
    trackingNumber,
    trackingUrl,
    label,
  };
}

/**
 * Write carrier / tracking URL without letting a missing column reject the
 * whole order update.
 *
 * Migration 20260828170000 adds both columns and is applied by hand, so between
 * a deploy and that migration Postgres answers 42703 (undefined_column) and
 * rejects any statement naming them. Keeping them out of the main UPDATE means
 * the status change still lands; the shipment detail is best-effort until the
 * migration is applied, which is the right way round — an order that shipped is
 * more important than the courier's name.
 */
export async function stampOrderShipment(
  client: {
    from: (table: string) => {
      update: (values: Record<string, unknown>) => {
        eq: (col: string, val: string) => Promise<{ error: { code?: string } | null }>;
      };
    };
  },
  orderId: string,
  shipment: { carrier?: string | null; tracking_url?: string | null },
): Promise<{ stamped: boolean; reason?: string }> {
  const values: Record<string, unknown> = {};
  if (shipment.carrier !== undefined) values.carrier = shipment.carrier || null;
  if (shipment.tracking_url !== undefined) {
    values.tracking_url = isSafeTrackingUrl(shipment.tracking_url)
      ? (shipment.tracking_url ?? "").trim()
      : null;
  }
  if (Object.keys(values).length === 0) return { stamped: false, reason: "nothing_to_write" };
  try {
    const { error } = await client.from("orders").update(values).eq("id", orderId);
    if (error) {
      if (error.code === "42703") return { stamped: false, reason: "column_missing" };
      return { stamped: false, reason: error.code ?? "error" };
    }
    return { stamped: true };
  } catch {
    return { stamped: false, reason: "threw" };
  }
}
