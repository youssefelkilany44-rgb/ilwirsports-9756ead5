/** Store-only chrome. Segment boundaries prevent suppression on unrelated pages. */
export function isCommercePurchaseSurface(pathname: string): boolean {
  return /^\/(store|product|cart|checkout|orders|wishlist|library)(\/|$)/.test(pathname);
}
