export function storeStagingLabel({
  activeLabel,
  publicProductCount,
}: {
  activeLabel: string | null | undefined;
  publicProductCount: number;
}): string {
  if (activeLabel) return `Active: ${activeLabel}`;
  if (publicProductCount > 0) {
    const suffix = publicProductCount === 1 ? "product" : "products";
    return `Live: Baseline catalog (${publicProductCount} ${suffix})`;
  }
  return "No live catalog yet";
}
