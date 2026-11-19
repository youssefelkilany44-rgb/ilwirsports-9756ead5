/**
 * Spec036 R212 pure, deterministic product candidate prioritization.
 * No AI, DB, external calls, clocks, mutations or privilege escalation.
 * Every existing article in any status reserves its product source identity.
 */
import { productEvidenceReady, type AutoProduct } from "@/lib/article-autopilot-policy";

export function selectUnwrittenEligibleProduct(
  products: readonly AutoProduct[],
  authoredProductIds: readonly (string | null | undefined)[],
): string | null {
  const owned = new Set(authoredProductIds.filter((id): id is string =>
    typeof id === "string" && id.length > 0));
  for (const product of products) {
    if (!productEvidenceReady(product).publish) continue;
    if (!product.id || owned.has(product.id)) continue;
    return product.id;
  }
  return null;
}

/** Fail closed on invalid limits and provider attempts already spent. */
export function productPriorityHasBudget(claimedSlots: number, dailyLimit: number): boolean {
  return Number.isInteger(claimedSlots) && Number.isInteger(dailyLimit) &&
    claimedSlots >= 0 && dailyLimit > 0 && dailyLimit <= 10 &&
    claimedSlots < dailyLimit;
}
