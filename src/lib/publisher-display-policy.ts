/**
 * Spec036 R266: an auto-on DISPLAY choice is not advertising consent.
 * Malaysia may allow opt-out/implied-consent models in appropriate contexts;
 * only the site owner's fixed, inline display format is considered here.
 * Do not reuse this for AdSense, Ezoic auctions, pixels, vignettes, push
 * notifications, profiling or new publishers without a separate policy review.
 * Unknown edge country always fails closed. Explicit visitor choice wins.
 */
export type StoredAdChoice = "granted" | "denied" | null;

export function parseTrustedAdCountry(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const country = value.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(country) && country !== "XX" ? country : null;
}

export function mayServeApprovedInlineDisplay(
  explicitChoice: StoredAdChoice,
  edgeCountry: string | null,
): boolean {
  if (explicitChoice === "denied") return false;
  if (explicitChoice === "granted") return true;
  // Strict first phase: MY only; no client timezone/IP guesses or global opt-in.
  return edgeCountry === "MY";
}
