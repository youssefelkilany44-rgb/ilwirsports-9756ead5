/**
 * Product-kind-aware review copy resolver.
 * Ensures digital PDFs, power-ups, and general gear never display apparel-only
 * copy like "Rate your kit" or "once you've trained in it".
 */

export type ProductReviewKindInput = {
  product_kind?: string | null;
  delivery_method?: string | null;
  category?: string | null;
  title?: string | null;
};

export type ProductReviewCopy = {
  sectionTitle: string;
  rateCta: string;
  modalTitle: string;
  emptyCopy: string;
  placeholder: string;
  xpNote: string;
};

const KIT_PATTERN = /\b(jersey|kit|shirt|shorts|apparel|hoodie|tracksuit|vest|socks|uniform)\b/i;

export function classifyReviewProductKind(
  input: ProductReviewKindInput | null | undefined,
): "digital" | "power_up" | "kit" | "physical" {
  const kind = (input?.product_kind ?? "").toLowerCase().trim();
  const delivery = (input?.delivery_method ?? "").toLowerCase().trim();
  if (kind === "power_up" || delivery === "instant_power_up") return "power_up";
  if (kind === "digital_download" || kind === "digital" || delivery === "digital_download") {
    return "digital";
  }
  const catAndTitle = `${input?.category ?? ""} ${input?.title ?? ""}`;
  if (kind === "wearable" || KIT_PATTERN.test(catAndTitle)) return "kit";
  return "physical";
}

export function getProductReviewCopy(
  input: ProductReviewKindInput | null | undefined,
): ProductReviewCopy {
  const bucket = classifyReviewProductKind(input);
  switch (bucket) {
    case "digital":
      return {
        sectionTitle: "Customer reviews",
        rateCta: "Rate this resource",
        modalTitle: "How was this digital guide?",
        emptyCopy: "No reviews yet — be the first to share how helpful you found it.",
        placeholder: "What stood out, and how did you use this guide?",
        xpNote: "Earn +10 XP on your first verified review",
      };
    case "power_up":
      return {
        sectionTitle: "Customer reviews",
        rateCta: "Rate this boost",
        modalTitle: "How did this boost help your matchday?",
        emptyCopy: "No reviews yet — share how this boost powered your matchday.",
        placeholder: "How did the XP boost fit into your sessions?",
        xpNote: "Earn +10 XP on your first verified review",
      };
    case "kit":
      return {
        sectionTitle: "Customer reviews",
        rateCta: "Rate this kit",
        modalTitle: "How did this kit fit & perform?",
        emptyCopy: "No reviews yet — be the first once you've trained in it.",
        placeholder: "Fit, fabric feel, breathability on the pitch...",
        xpNote: "Earn +10 XP on your first verified review",
      };
    default:
      return {
        sectionTitle: "Customer reviews",
        rateCta: "Rate this item",
        modalTitle: "How was your item?",
        emptyCopy: "No reviews yet — be the first to share how it holds up.",
        placeholder: "Build quality, value, and how you're using it...",
        xpNote: "Earn +10 XP on your first verified review",
      };
  }
}
