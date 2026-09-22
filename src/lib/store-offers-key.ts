/**
 * Shared React Query key for the identical getStoreOffersPublic fetch used
 * by both Cart and PromoBanner. One key = one serverFn round-trip per
 * freshness window; a second key for the same payload doubled the request
 * on every store view.
 */
export const STORE_OFFERS_KEY = ["store-offers"] as const;
