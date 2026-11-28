// One source of truth for storefront shipping: country text -> region code and
// public rate lookup helpers. Region codes match `shipping_rates.region` rows.

export type ShippingRegion = "MY" | "SG" | "ID" | "BN" | "TH" | "INTL";

export interface ShippingCountryOption {
  label: string;
  region: ShippingRegion;
}

// The checkout lists shipping destinations with configured rates. The active
// rate and free-shipping threshold are authoritative server-side data.
export const SUPPORTED_SHIPPING_COUNTRIES: ShippingCountryOption[] = [
  { label: "Malaysia", region: "MY" },
  { label: "Singapore", region: "SG" },
  { label: "Brunei", region: "BN" },
  { label: "Thailand", region: "TH" },
  { label: "Indonesia", region: "ID" },
  { label: "Other / International", region: "INTL" },
];

/**
 * Resolve a free-text country value (from checkout forms, legacy orders, etc.)
 * to the canonical shipping region. Accepts both country names and ISO codes.
 */
export function resolveShippingRegion(countryText: string | null | undefined): ShippingRegion {
  const raw = (countryText ?? "").trim().toLowerCase();
  if (!raw) return "INTL";

  // Exact ISO / common code matches first (avoids substring collisions).
  if (raw === "my" || raw === "mys" || raw === "malaysia") return "MY";
  if (raw === "sg" || raw === "sgp" || raw === "singapore") return "SG";
  if (raw === "bn" || raw === "brn" || raw === "brunei" || raw === "brunei darussalam") return "BN";
  if (raw === "th" || raw === "tha" || raw === "thailand") return "TH";
  if (raw === "id" || raw === "idn" || raw === "indonesia") return "ID";

  // Historical fallback for legacy free-text entries that contain "Malaysia".
  if (raw.includes("malay")) return "MY";

  return "INTL";
}

export interface ShippingRate {
  region: string;
  rate_cents: number;
  free_above_cents: number | null;
  currency: string;
  label?: string | null;
}

/**
 * Compute shipping cents from a public rate + subtotal. Mirrors the server
 * `orders_recompute_totals` trigger so the UI shows the same number.
 */
export function computeShippingFromRate(
  rate: ShippingRate | undefined,
  subtotalCents: number,
): number {
  if (!rate) return 0;
  if (rate.free_above_cents != null && subtotalCents >= rate.free_above_cents) return 0;
  return rate.rate_cents ?? 0;
}

/** Same format check on the shopper form and the final server order writer.
 * Other configured regions keep their existing free-form postal-code policy.
 * A format match does not claim the address is deliverable. */
export function postcodeValidationMessage(country: string | null | undefined, postcode: string | null | undefined): string | null {
  const region = resolveShippingRegion(country);
  const value = (postcode ?? "").trim();
  if (region === "MY" && !/^\d{5}$/.test(value)) return "Enter a valid 5-digit Malaysian postcode.";
  if (region === "SG" && !/^\d{6}$/.test(value)) return "Enter a valid 6-digit Singapore postcode.";
  return null;
}
