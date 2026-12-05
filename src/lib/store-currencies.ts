/**
 * Unified 134-currency registry for ILWIR Store & HitPay settlement.
 *
 * Keeps admin catalog pricing (`ALLOWED_CATALOG_CURRENCIES = ["MYR", "SGD", "USD"]`)
 * distinct from HitPay multi-currency checkout (`HITPAY_CHECKOUT_CURRENCIES`).
 *
 * Currency support honesty (checked 2026-12-05): HitPay's current docs
 * (docs.hitpayapp.com/apis/guide/payment-methods-reference) say the card method
 * supports "30+ currencies" and name only 28 — SGD MYR USD AUD NZD PHP HKD THB EUR
 * CAD GBP IDR AED KRW CNY INR JPY CHF BND SAR SEK DKK NOK PLN QAR TWD ZAR VND —
 * adding that "the exact list of currencies depends on your account configuration".
 * The 106 codes beyond those 28 in HITPAY_CURRENCY_LIST are UNVERIFIED: a payment
 * request in one of them can be rejected with a 4xx at payment start (the buyer is
 * told to retry or switch method; no money moves). The full list is kept for buyer
 * choice per the owner's spec (digital checkout = all currencies); trimming the
 * selector is a product decision.
 */
import type { ShippingRegion } from "@/lib/store-shipping";

export const ALLOWED_CATALOG_CURRENCIES = ["MYR", "SGD", "USD"] as const;
export type CatalogCurrency = (typeof ALLOWED_CATALOG_CURRENCIES)[number];

/** Zero-decimal ISO 4217 currencies accepted by HitPay / Stripe-compatible card rails. */
export const ZERO_DECIMAL_CURRENCIES = new Set<string>([
  "BIF",
  "CLP",
  "DJF",
  "GNF",
  "ISK",
  "JPY",
  "KMF",
  "KRW",
  "MGA",
  "PYG",
  "RWF",
  "UGX",
  "VND",
  "VUV",
  "XAF",
  "XOF",
  "XPF",
]);

/** Safe Postgres int4 ceiling (orders.*_cents are int4, max 2,147,483,647). */
export const INT4_SAFE_MONEY_MAX_CENTS = 2_000_000_000;

/**
 * Physical product market mapping:
 * MY -> MYR, SG -> SGD, BN -> BND, TH -> THB, ID -> IDR, Rest of World -> USD.
 */
export const PHYSICAL_REGION_CURRENCY: Record<
  ShippingRegion,
  "MYR" | "SGD" | "BND" | "THB" | "IDR" | "USD"
> = {
  MY: "MYR",
  SG: "SGD",
  BN: "BND",
  TH: "THB",
  ID: "IDR",
  INTL: "USD",
};

export interface HitPayCurrencyMeta {
  code: string;
  name: string;
  popular?: boolean;
  /** Minimum transaction amount in major units per HitPay Payments docs. */
  minMajor: number;
  /** Indicative fallback rate per 1 MYR (used only if live FX fetch is unavailable). */
  fallbackRateFromMyr: number;
}

/**
 * 134-currency checkout list. Only the 28 codes named in HitPay's current docs
 * (see the header comment) are confirmed; the rest are unverified (2026-12-05).
 * Malaysian Ringgit (MYR) is pinned first as the default currency.
 */
export const HITPAY_CURRENCY_LIST: readonly HitPayCurrencyMeta[] = [
  { code: "MYR", name: "Malaysian Ringgit", popular: true, minMajor: 2.0, fallbackRateFromMyr: 1 },
  { code: "USD", name: "US Dollar", popular: true, minMajor: 0.5, fallbackRateFromMyr: 0.225 },
  { code: "SGD", name: "Singapore Dollar", popular: true, minMajor: 0.5, fallbackRateFromMyr: 0.3 },
  { code: "EUR", name: "Euro", popular: true, minMajor: 0.5, fallbackRateFromMyr: 0.21 },
  { code: "GBP", name: "British Pound", popular: true, minMajor: 0.3, fallbackRateFromMyr: 0.178 },
  { code: "AUD", name: "Australian Dollar", popular: true, minMajor: 0.5, fallbackRateFromMyr: 0.345 },
  { code: "SAR", name: "Saudi Riyal", popular: true, minMajor: 2.0, fallbackRateFromMyr: 0.845 },
  { code: "AED", name: "UAE Dirham", popular: true, minMajor: 2.0, fallbackRateFromMyr: 0.826 },
  { code: "QAR", name: "Qatari Riyal", popular: true, minMajor: 2.0, fallbackRateFromMyr: 0.82 },
  { code: "IDR", name: "Indonesian Rupiah", popular: true, minMajor: 100.0, fallbackRateFromMyr: 3560 },
  { code: "BND", name: "Brunei Dollar", popular: true, minMajor: 0.5, fallbackRateFromMyr: 0.3 },
  { code: "THB", name: "Thai Baht", popular: true, minMajor: 0.5, fallbackRateFromMyr: 7.75 },
  { code: "TRY", name: "Turkish Lira", popular: true, minMajor: 20.0, fallbackRateFromMyr: 7.8 },
  { code: "CNY", name: "Chinese Yuan", popular: true, minMajor: 4.0, fallbackRateFromMyr: 1.63 },
  { code: "PKR", name: "Pakistani Rupee", popular: true, minMajor: 150.0, fallbackRateFromMyr: 62.6 },
  { code: "INR", name: "Indian Rupee", popular: true, minMajor: 50.0, fallbackRateFromMyr: 19.0 },
  { code: "PHP", name: "Philippine Peso", popular: true, minMajor: 30.0, fallbackRateFromMyr: 13.1 },
  { code: "VND", name: "Vietnamese Dong", popular: true, minMajor: 15000, fallbackRateFromMyr: 5720 },
  { code: "KRW", name: "South Korean Won", popular: true, minMajor: 700, fallbackRateFromMyr: 315 },
  { code: "JPY", name: "Japanese Yen", popular: true, minMajor: 50, fallbackRateFromMyr: 34.2 },
  { code: "ALL", name: "Albanian Lek", minMajor: 50, fallbackRateFromMyr: 20.8 },
  { code: "AMD", name: "Armenian Dram", minMajor: 200, fallbackRateFromMyr: 87.5 },
  { code: "ANG", name: "Netherlands Antillean Guilder", minMajor: 1, fallbackRateFromMyr: 0.4 },
  { code: "AOA", name: "Angolan Kwanza", minMajor: 500, fallbackRateFromMyr: 206 },
  { code: "ARS", name: "Argentine Peso", minMajor: 500, fallbackRateFromMyr: 225 },
  { code: "AWG", name: "Aruban Florin", minMajor: 1, fallbackRateFromMyr: 0.4 },
  { code: "AZN", name: "Azerbaijani Manat", minMajor: 1, fallbackRateFromMyr: 0.38 },
  { code: "BAM", name: "Bosnia-Herzegovina Mark", minMajor: 1, fallbackRateFromMyr: 0.41 },
  { code: "BBD", name: "Barbadian Dollar", minMajor: 1, fallbackRateFromMyr: 0.45 },
  { code: "BDT", name: "Bangladeshi Taka", minMajor: 60, fallbackRateFromMyr: 26.8 },
  { code: "BGN", name: "Bulgarian Lev", minMajor: 1, fallbackRateFromMyr: 0.41 },
  { code: "BIF", name: "Burundian Franc", minMajor: 1500, fallbackRateFromMyr: 655 },
  { code: "BMD", name: "Bermudan Dollar", minMajor: 0.5, fallbackRateFromMyr: 0.225 },
  { code: "BOB", name: "Bolivian Boliviano", minMajor: 4, fallbackRateFromMyr: 1.56 },
  { code: "BRL", name: "Brazilian Real", minMajor: 0.5, fallbackRateFromMyr: 1.3 },
  { code: "BSD", name: "Bahamian Dollar", minMajor: 0.5, fallbackRateFromMyr: 0.225 },
  { code: "BWP", name: "Botswanan Pula", minMajor: 7, fallbackRateFromMyr: 3.05 },
  { code: "BZD", name: "Belize Dollar", minMajor: 1, fallbackRateFromMyr: 0.45 },
  { code: "CAD", name: "Canadian Dollar", minMajor: 0.5, fallbackRateFromMyr: 0.315 },
  { code: "CDF", name: "Congolese Franc", minMajor: 1500, fallbackRateFromMyr: 640 },
  { code: "CHF", name: "Swiss Franc", minMajor: 0.5, fallbackRateFromMyr: 0.198 },
  { code: "CLP", name: "Chilean Peso", minMajor: 500, fallbackRateFromMyr: 218 },
  { code: "COP", name: "Colombian Peso", minMajor: 2000, fallbackRateFromMyr: 980 },
  { code: "CRC", name: "Costa Rican Colón", minMajor: 260, fallbackRateFromMyr: 115 },
  { code: "CVE", name: "Cape Verdean Escudo", minMajor: 50, fallbackRateFromMyr: 23.1 },
  { code: "CZK", name: "Czech Koruna", minMajor: 15, fallbackRateFromMyr: 5.35 },
  { code: "DJF", name: "Djiboutian Franc", minMajor: 100, fallbackRateFromMyr: 40 },
  { code: "DKK", name: "Danish Krone", minMajor: 2.5, fallbackRateFromMyr: 1.56 },
  { code: "DOP", name: "Dominican Peso", minMajor: 30, fallbackRateFromMyr: 13.6 },
  { code: "DZD", name: "Algerian Dinar", minMajor: 70, fallbackRateFromMyr: 30.2 },
  { code: "EGP", name: "Egyptian Pound", minMajor: 25, fallbackRateFromMyr: 11.1 },
  { code: "ETB", name: "Ethiopian Birr", minMajor: 60, fallbackRateFromMyr: 28.0 },
  { code: "FJD", name: "Fijian Dollar", minMajor: 1.2, fallbackRateFromMyr: 0.51 },
  { code: "FKP", name: "Falkland Islands Pound", minMajor: 0.3, fallbackRateFromMyr: 0.178 },
  { code: "GEL", name: "Georgian Lari", minMajor: 1.5, fallbackRateFromMyr: 0.62 },
  { code: "GIP", name: "Gibraltar Pound", minMajor: 0.3, fallbackRateFromMyr: 0.178 },
  { code: "GMD", name: "Gambian Dalasi", minMajor: 35, fallbackRateFromMyr: 15.8 },
  { code: "GNF", name: "Guinean Franc", minMajor: 4500, fallbackRateFromMyr: 1935 },
  { code: "GTQ", name: "Guatemalan Quetzal", minMajor: 4, fallbackRateFromMyr: 1.74 },
  { code: "GYD", name: "Guyanaese Dollar", minMajor: 105, fallbackRateFromMyr: 47.1 },
  { code: "HKD", name: "Hong Kong Dollar", minMajor: 4.0, fallbackRateFromMyr: 1.75 },
  { code: "HNL", name: "Honduran Lempira", minMajor: 13, fallbackRateFromMyr: 5.65 },
  { code: "HRK", name: "Croatian Kuna", minMajor: 3.5, fallbackRateFromMyr: 1.58 },
  { code: "HTG", name: "Haitian Gourde", minMajor: 65, fallbackRateFromMyr: 29.6 },
  { code: "HUF", name: "Hungarian Forint", minMajor: 175.0, fallbackRateFromMyr: 86.0 },
  { code: "ILS", name: "Israeli New Shekel", minMajor: 2, fallbackRateFromMyr: 0.84 },
  { code: "ISK", name: "Icelandic Króna", minMajor: 70, fallbackRateFromMyr: 31.2 },
  { code: "JMD", name: "Jamaican Dollar", minMajor: 80, fallbackRateFromMyr: 35.4 },
  { code: "KES", name: "Kenyan Shilling", minMajor: 65, fallbackRateFromMyr: 29.1 },
  { code: "KGS", name: "Kyrgystani Som", minMajor: 45, fallbackRateFromMyr: 19.5 },
  { code: "KHR", name: "Cambodian Riel", minMajor: 2000, fallbackRateFromMyr: 915 },
  { code: "KMF", name: "Comorian Franc", minMajor: 250, fallbackRateFromMyr: 103 },
  { code: "KYD", name: "Cayman Islands Dollar", minMajor: 0.5, fallbackRateFromMyr: 0.188 },
  { code: "KZT", name: "Kazakhstani Tenge", minMajor: 250, fallbackRateFromMyr: 112 },
  { code: "LAK", name: "Laotian Kip", minMajor: 11000, fallbackRateFromMyr: 4950 },
  { code: "LBP", name: "Lebanese Pound", minMajor: 45000, fallbackRateFromMyr: 20100 },
  { code: "LKR", name: "Sri Lankan Rupee", minMajor: 150, fallbackRateFromMyr: 66.0 },
  { code: "LRD", name: "Liberian Dollar", minMajor: 100, fallbackRateFromMyr: 43.0 },
  { code: "LSL", name: "Lesotho Loti", minMajor: 10, fallbackRateFromMyr: 4.05 },
  { code: "MAD", name: "Moroccan Dirham", minMajor: 5, fallbackRateFromMyr: 2.24 },
  { code: "MDL", name: "Moldovan Leu", minMajor: 10, fallbackRateFromMyr: 4.08 },
  { code: "MGA", name: "Malagasy Ariary", minMajor: 2300, fallbackRateFromMyr: 1040 },
  { code: "MKD", name: "Macedonian Denar", minMajor: 30, fallbackRateFromMyr: 12.9 },
  { code: "MMK", name: "Myanmar Kyat", minMajor: 1050, fallbackRateFromMyr: 472 },
  { code: "MNT", name: "Mongolian Tugrik", minMajor: 1700, fallbackRateFromMyr: 765 },
  { code: "MOP", name: "Macanese Pataca", minMajor: 4, fallbackRateFromMyr: 1.8 },
  { code: "MRO", name: "Mauritanian Ouguiya", minMajor: 20, fallbackRateFromMyr: 8.95 },
  { code: "MUR", name: "Mauritian Rupee", minMajor: 25, fallbackRateFromMyr: 10.4 },
  { code: "MVR", name: "Maldivian Rufiyaa", minMajor: 8, fallbackRateFromMyr: 3.48 },
  { code: "MWK", name: "Malawian Kwacha", minMajor: 900, fallbackRateFromMyr: 390 },
  { code: "MXN", name: "Mexican Peso", minMajor: 10.0, fallbackRateFromMyr: 4.55 },
  { code: "MZN", name: "Mozambican Metical", minMajor: 35, fallbackRateFromMyr: 14.4 },
  { code: "NAD", name: "Namibian Dollar", minMajor: 10, fallbackRateFromMyr: 4.05 },
  { code: "NGN", name: "Nigerian Naira", minMajor: 800, fallbackRateFromMyr: 365 },
  { code: "NIO", name: "Nicaraguan Córdoba", minMajor: 20, fallbackRateFromMyr: 8.28 },
  { code: "NOK", name: "Norwegian Krone", minMajor: 3.0, fallbackRateFromMyr: 2.48 },
  { code: "NPR", name: "Nepalese Rupee", minMajor: 70, fallbackRateFromMyr: 30.4 },
  { code: "NZD", name: "New Zealand Dollar", minMajor: 0.5, fallbackRateFromMyr: 0.38 },
  { code: "PAB", name: "Panamanian Balboa", minMajor: 0.5, fallbackRateFromMyr: 0.225 },
  { code: "PEN", name: "Peruvian Sol", minMajor: 2, fallbackRateFromMyr: 0.85 },
  { code: "PGK", name: "Papua New Guinean Kina", minMajor: 2, fallbackRateFromMyr: 0.9 },
  { code: "PLN", name: "Polish Zloty", minMajor: 2.0, fallbackRateFromMyr: 0.91 },
  { code: "PYG", name: "Paraguayan Guarani", minMajor: 4000, fallbackRateFromMyr: 1750 },
  { code: "RON", name: "Romanian Leu", minMajor: 2.0, fallbackRateFromMyr: 1.05 },
  { code: "RSD", name: "Serbian Dinar", minMajor: 55, fallbackRateFromMyr: 24.6 },
  { code: "RUB", name: "Russian Ruble", minMajor: 50, fallbackRateFromMyr: 22.0 },
  { code: "RWF", name: "Rwandan Franc", minMajor: 700, fallbackRateFromMyr: 308 },
  { code: "SBD", name: "Solomon Islands Dollar", minMajor: 4.5, fallbackRateFromMyr: 1.9 },
  { code: "SCR", name: "Seychellois Rupee", minMajor: 7, fallbackRateFromMyr: 3.15 },
  { code: "SEK", name: "Swedish Krona", minMajor: 3.0, fallbackRateFromMyr: 2.43 },
  { code: "SHP", name: "Saint Helena Pound", minMajor: 0.3, fallbackRateFromMyr: 0.178 },
  { code: "SLL", name: "Sierra Leonean Leone", minMajor: 10000, fallbackRateFromMyr: 5060 },
  { code: "SOS", name: "Somali Shilling", minMajor: 300, fallbackRateFromMyr: 128 },
  { code: "SRD", name: "Surinamese Dollar", minMajor: 18, fallbackRateFromMyr: 7.9 },
  { code: "STD", name: "São Tomé & Príncipe Dobra", minMajor: 12, fallbackRateFromMyr: 5.15 },
  { code: "SZL", name: "Swazi Lilangeni", minMajor: 10, fallbackRateFromMyr: 4.05 },
  { code: "TJS", name: "Tajikistani Somoni", minMajor: 5.5, fallbackRateFromMyr: 2.45 },
  { code: "TOP", name: "Tongan Paʻanga", minMajor: 1.2, fallbackRateFromMyr: 0.54 },
  { code: "TTD", name: "Trinidad & Tobago Dollar", minMajor: 3.5, fallbackRateFromMyr: 1.53 },
  { code: "TWD", name: "New Taiwan Dollar", minMajor: 16, fallbackRateFromMyr: 7.3 },
  { code: "TZS", name: "Tanzanian Shilling", minMajor: 1400, fallbackRateFromMyr: 605 },
  { code: "UAH", name: "Ukrainian Hryvnia", minMajor: 20, fallbackRateFromMyr: 9.35 },
  { code: "UGX", name: "Ugandan Shilling", minMajor: 2000, fallbackRateFromMyr: 830 },
  { code: "UYU", name: "Uruguayan Peso", minMajor: 22, fallbackRateFromMyr: 9.6 },
  { code: "UZS", name: "Uzbekistani Som", minMajor: 6500, fallbackRateFromMyr: 2880 },
  { code: "VUV", name: "Vanuatu Vatu", minMajor: 60, fallbackRateFromMyr: 27 },
  { code: "WST", name: "Samoan Tala", minMajor: 1.5, fallbackRateFromMyr: 0.62 },
  { code: "XAF", name: "Central African CFA Franc", minMajor: 320, fallbackRateFromMyr: 138 },
  { code: "XCD", name: "East Caribbean Dollar", minMajor: 1.5, fallbackRateFromMyr: 0.61 },
  { code: "XOF", name: "West African CFA Franc", minMajor: 320, fallbackRateFromMyr: 138 },
  { code: "XPF", name: "CFP Franc", minMajor: 60, fallbackRateFromMyr: 25 },
  { code: "YER", name: "Yemeni Rial", minMajor: 130, fallbackRateFromMyr: 56.3 },
  { code: "ZAR", name: "South African Rand", minMajor: 10, fallbackRateFromMyr: 4.05 },
  { code: "ZMW", name: "Zambian Kwacha", minMajor: 14, fallbackRateFromMyr: 6.1 },
] as const;

export const HITPAY_CHECKOUT_CURRENCIES: readonly string[] = HITPAY_CURRENCY_LIST.map((c) => c.code);

const CURRENCY_META_BY_CODE = new Map<string, HitPayCurrencyMeta>(
  HITPAY_CURRENCY_LIST.map((c) => [c.code, c]),
);

export const STATIC_MYR_FX_RATES: Record<string, number> = Object.fromEntries(
  HITPAY_CURRENCY_LIST.map((c) => [c.code, c.fallbackRateFromMyr]),
);

export function isSupportedHitpayCurrency(code: string | null | undefined): boolean {
  if (!code) return false;
  return CURRENCY_META_BY_CODE.has(code.trim().toUpperCase());
}

export function getHitpayCurrencyMeta(code: string | null | undefined): HitPayCurrencyMeta | null {
  if (!code) return null;
  return CURRENCY_META_BY_CODE.get(code.trim().toUpperCase()) ?? null;
}

export function isZeroDecimalCurrency(code: string | null | undefined): boolean {
  if (!code) return false;
  return ZERO_DECIMAL_CURRENCIES.has(code.trim().toUpperCase());
}

export function getHitpayMinAmountCents(code: string | null | undefined): number {
  const meta = getHitpayCurrencyMeta(code);
  if (!meta) return 50;
  return Math.round(meta.minMajor * 100);
}

/**
 * Country ISO-2 → physical storefront currency.
 * MY -> MYR, SG -> SGD, BN -> BND, TH -> THB, ID -> IDR, else -> USD.
 */
export function resolvePhysicalCurrencyForCountry(
  countryCode: string | null | undefined,
): "MYR" | "SGD" | "BND" | "THB" | "IDR" | "USD" {
  const cc = (countryCode ?? "").trim().toUpperCase();
  if (!cc || cc === "MY") return "MYR";
  if (cc === "SG") return "SGD";
  if (cc === "BN") return "BND";
  if (cc === "TH") return "THB";
  if (cc === "ID") return "IDR";
  return "USD";
}

/** Country ISO-2 → primary local ISO-3 currency for paid digital auto-default. */
const COUNTRY_TO_ISO_CURRENCY: Record<string, string> = {
  MY: "MYR",
  SG: "SGD",
  BN: "BND",
  TH: "THB",
  ID: "IDR",
  US: "USD",
  GB: "GBP",
  AU: "AUD",
  CA: "CAD",
  NZ: "NZD",
  SA: "SAR",
  AE: "AED",
  QA: "QAR",
  TR: "TRY",
  CN: "CNY",
  PK: "PKR",
  IN: "INR",
  PH: "PHP",
  VN: "VND",
  KR: "KRW",
  JP: "JPY",
  HK: "HKD",
  TW: "TWD",
  EG: "EGP",
  ZA: "ZAR",
  CH: "CHF",
  SE: "SEK",
  NO: "NOK",
  DK: "DKK",
  PL: "PLN",
  BR: "BRL",
  MX: "MXN",
  FR: "EUR",
  DE: "EUR",
  ES: "EUR",
  IT: "EUR",
  NL: "EUR",
  BE: "EUR",
  IE: "EUR",
  AT: "EUR",
  PT: "EUR",
  FI: "EUR",
  GR: "EUR",
};

/**
 * Country ISO-2 → paid digital currency default (all 134 HitPay card currencies).
 * Defaults to MYR for Malaysia/unknown, local HitPay currency if supported, else USD.
 */
export function resolveDigitalCurrencyForCountry(countryCode: string | null | undefined): string {
  const cc = (countryCode ?? "").trim().toUpperCase();
  if (!cc || cc === "MY") return "MYR";
  const mapped = COUNTRY_TO_ISO_CURRENCY[cc];
  if (mapped && isSupportedHitpayCurrency(mapped)) return mapped;
  return "USD";
}

/**
 * Deterministic MYR-cents → target-currency-cents converter shared across
 * Storefront, PDP, Cart, Checkout Quote, and HitPay payment requests so every
 * step displays and settles the exact same number.
 *
 * For zero-decimal currencies (e.g. JPY, KRW, VND), rounds to the nearest whole
 * major unit and stores `major * 100` so `cents % 100 === 0` and HitPay receives
 * an integer string ("1500").
 */
export function convertMyrCentsToCurrency(
  myrCents: number,
  targetCurrency: string,
  rateFromMyr: number,
): number {
  const cur = (targetCurrency || "MYR").trim().toUpperCase();
  if (!Number.isFinite(myrCents) || myrCents <= 0) return 0;
  if (cur === "MYR" || rateFromMyr === 1) return Math.round(myrCents);
  if (!Number.isFinite(rateFromMyr) || rateFromMyr <= 0) {
    throw new Error(`FX_INVALID_RATE:${cur}`);
  }
  if (isZeroDecimalCurrency(cur)) {
    const wholeMajor = Math.round((myrCents / 100) * rateFromMyr);
    return wholeMajor * 100;
  }
  return Math.round(myrCents * rateFromMyr);
}

/**
 * Format integer cents into the exact major-unit string HitPay expects on
 * POST /v1/payment-requests and POST /v1/refund.
 *   - 2-decimal currencies: "28.50"
 *   - Zero-decimal currencies (JPY, KRW, VND, ...): "1500"
 */
export function formatHitpayPaymentAmount(cents: number, currency: string): string {
  const cur = (currency || "MYR").trim().toUpperCase();
  if (isZeroDecimalCurrency(cur)) {
    return String(Math.round(cents / 100));
  }
  return (cents / 100).toFixed(2);
}

/**
 * Normalize a foreign-currency order amount back into MYR cents using the
 * immutable `fx_rate_snapshot` stored on the order.
 */
export function normalizeCentsToMyr(
  amountCents: number,
  currency: string | null | undefined,
  fxRateSnapshot: number | null | undefined,
): number | null {
  const cur = (currency || "MYR").trim().toUpperCase();
  if (cur === "MYR") return Math.round(amountCents);
  if (typeof fxRateSnapshot !== "number" || !Number.isFinite(fxRateSnapshot) || fxRateSnapshot <= 0) {
    return null;
  }
  return Math.round(amountCents / fxRateSnapshot);
}
