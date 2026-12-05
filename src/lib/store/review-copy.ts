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

type TranslateFn = (key: string) => string;

/** Identity translator: English base strings when no i18n context is available (agents, tests). */
const EN: TranslateFn = (key) => {
  const dict = REVIEW_COPY_EN[key];
  return dict ?? key;
};

const REVIEW_COPY_EN: Record<string, string> = {
  sectionTitle: "Customer reviews",
  "digital.rateCta": "Rate this resource",
  "digital.modalTitle": "How was this digital guide?",
  "digital.emptyCopy": "No reviews yet — be the first to share how helpful you found it.",
  "digital.placeholder": "What stood out, and how did you use this guide?",
  "powerUp.rateCta": "Rate this boost",
  "powerUp.modalTitle": "How did this boost help your matchday?",
  "powerUp.emptyCopy": "No reviews yet — share how this boost powered your matchday.",
  "powerUp.placeholder": "How did the XP boost fit into your sessions?",
  "kit.rateCta": "Rate this kit",
  "kit.modalTitle": "How did this kit fit & perform?",
  "kit.emptyCopy": "No reviews yet — be the first once you've trained in it.",
  "kit.placeholder": "Fit, fabric feel, breathability on the pitch...",
  "physical.rateCta": "Rate this item",
  "physical.modalTitle": "How was your item?",
  "physical.emptyCopy": "No reviews yet — be the first to share how it holds up.",
  "physical.placeholder": "Build quality, value, and how you're using it...",
  xpNote: "Earn +10 XP on your first verified review",
};

/**
 * Pass the component's `t` from useI18n so review copy renders in the active
 * locale. Without one it returns the English base (agent/test callers).
 */
export function getProductReviewCopy(
  input: ProductReviewKindInput | null | undefined,
  t?: TranslateFn,
): ProductReviewCopy {
  const bucket = classifyReviewProductKind(input);
  const b = bucket === "power_up" ? "powerUp" : bucket;
  const tr: TranslateFn = (k) => {
    const key = k === "sectionTitle" || k === "xpNote"
      ? `store.pdp.review.${k}`
      : `store.pdp.review.${b}.${k}`;
    const out = t ? t(key) : key;
    // Missing key returns the key itself from translate(); fall back to English base.
    if (!out.startsWith("store.pdp.review.")) return out;
    // The English dictionary is keyed by bucket ("kit.modalTitle"); looking up the
    // bare "modalTitle" returned the raw key and rendered it on screen.
    const base = k === "sectionTitle" || k === "xpNote" ? k : `${b}.${k}`;
    return EN(base);
  };
  return {
    sectionTitle: tr("sectionTitle"),
    rateCta: tr("rateCta"),
    modalTitle: tr("modalTitle"),
    emptyCopy: tr("emptyCopy"),
    placeholder: tr("placeholder"),
    xpNote: tr("xpNote"),
  };
}
