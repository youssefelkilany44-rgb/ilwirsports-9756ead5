/**
 * Coarse country-level anchors, NEVER precise visitor geolocation.
 *
 * An anchor indicates only an explicitly declared country and must be shown
 * with a "country-level / declared" label. Do not use this to infer a city,
 * the person's current whereabouts, or a travel route.
 */
export type CountryAnchor = {
  code: string;
  country: string;
  lat: number;
  lng: number;
};

const ANCHORS: CountryAnchor[] = [
  { code: "MY", country: "Malaysia", lat: 4.21, lng: 101.98 },
  { code: "SG", country: "Singapore", lat: 1.35, lng: 103.82 },
  { code: "ID", country: "Indonesia", lat: -2.5, lng: 118 },
  { code: "TH", country: "Thailand", lat: 15.87, lng: 100.99 },
  { code: "BN", country: "Brunei", lat: 4.54, lng: 114.73 },
  { code: "PH", country: "Philippines", lat: 12.88, lng: 121.77 },
  { code: "VN", country: "Vietnam", lat: 14.06, lng: 108.28 },
  { code: "IN", country: "India", lat: 20.59, lng: 78.96 },
  { code: "PK", country: "Pakistan", lat: 30.38, lng: 69.35 },
  { code: "BD", country: "Bangladesh", lat: 23.68, lng: 90.36 },
  { code: "CN", country: "China", lat: 35.86, lng: 104.20 },
  { code: "JP", country: "Japan", lat: 36.2, lng: 138.25 },
  { code: "AU", country: "Australia", lat: -25.27, lng: 133.78 },
  { code: "GB", country: "United Kingdom", lat: 55.38, lng: -3.44 },
  { code: "US", country: "United States", lat: 39.83, lng: -98.58 },
  { code: "CA", country: "Canada", lat: 56.13, lng: -106.35 },
  { code: "FR", country: "France", lat: 46.6, lng: 1.89 },
  { code: "DE", country: "Germany", lat: 51.17, lng: 10.45 },
  { code: "AE", country: "United Arab Emirates", lat: 23.42, lng: 53.85 },
  { code: "SA", country: "Saudi Arabia", lat: 23.89, lng: 45.08 },
  { code: "NZ", country: "New Zealand", lat: -40.9, lng: 174.89 },
];

const keyOf = (value: string) => value.trim().toLowerCase().replace(/[^a-z]/g, "");
const byKey = new Map(ANCHORS.flatMap((anchor) => [
  [keyOf(anchor.code), anchor] as const,
  [keyOf(anchor.country), anchor] as const,
]));
byKey.set("uk", byKey.get("gb")!);
byKey.set("usa", byKey.get("us")!);
byKey.set("uae", byKey.get("ae")!);

export function resolveDeclaredCountry(value: string | null | undefined): CountryAnchor | null {
  return typeof value === "string" ? byKey.get(keyOf(value)) ?? null : null;
}

export const COUNTRY_AGGREGATE_PRIVACY_MIN = 3;
export const COUNTRY_SHOWCASE_PRIVACY_MIN = 5;
