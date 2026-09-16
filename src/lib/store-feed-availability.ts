export type StoreFeedAvailability = "in_stock" | "out_of_stock" | "preorder";

/**
 * Google consumes underscore-separated values; Meta and TikTok use the same
 * state machine with spaces for stock states. Preorder is a first-class state
 * on every channel and must never be collapsed into out-of-stock in admin QA.
 */
export function spacedStoreFeedAvailability(
  availability: StoreFeedAvailability,
): "in stock" | "out of stock" | "preorder" {
  if (availability === "preorder") return "preorder";
  return availability === "in_stock" ? "in stock" : "out of stock";
}
