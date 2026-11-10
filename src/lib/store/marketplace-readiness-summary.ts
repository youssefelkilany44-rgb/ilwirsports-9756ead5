/** A product is at risk if either marketplace would reject it.
 * The prior min(readyA,readyB) shortcut undercounted disjoint readiness. */
export function summarizeMarketplaceReadiness(
  audits: ReadonlyArray<{ readyForTikTok: boolean; readyForShopee: boolean }>,
) {
  return {
    total: audits.length,
    readyTikTok: audits.filter((a) => a.readyForTikTok).length,
    readyShopee: audits.filter((a) => a.readyForShopee).length,
    rejected: audits.filter((a) => !a.readyForTikTok || !a.readyForShopee).length,
  };
}
