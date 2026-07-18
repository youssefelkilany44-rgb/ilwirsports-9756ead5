export const ILWIR_PILLARS = ["Iman", "Leadership", "Workrate", "Ikhlas", "Respect"] as const;

export type ProductMediaRights = "owned" | "licensed" | "unknown";
export type ProductMediaMode = "catalog_frame" | "concept_rebrand";

type ProductMediaTruth = {
  title: string;
  description?: string | null;
  sourceBrand?: string | null;
  imageUrls?: string[];
};

export function buildIlwirStoreMediaPlan(
  product: ProductMediaTruth,
  options: { rights: ProductMediaRights; mode: ProductMediaMode },
) {
  const facts = [product.title, product.description].filter(Boolean).join(". ").slice(0, 1600);
  const canTransformProduct = options.rights !== "unknown";
  const effectiveMode =
    options.mode === "concept_rebrand" && !canTransformProduct
      ? ("catalog_frame" as const)
      : options.mode;

  const truthLock = [
    "Preserve the exact product silhouette, proportions, materials, closures, controls, and visible features.",
    "Do not invent variants, certifications, performance claims, reviews, packaging, accessories, or included items.",
    "Do not remove or replace a third-party trademark unless written rights are confirmed.",
    "Keep colors faithful to the selected real variant.",
  ];
  const modestyLock =
    "If an athlete appears, use modest sportswear with compression pants or sports bottoms that completely cover both knees; no exposed thighs or knees.";

  const baseDirection = [
    "Premium ILWIR SPORTS ecommerce product photography.",
    `Verified source facts: ${facts || product.title}.`,
    "Obsidian black set, restrained emerald energy edge, brushed metallic gold accents, crisp neutral key light, premium sports editorial finish.",
    "The real product remains the unmistakable hero, fully visible, sharp, correctly scaled, and commercially inspectable.",
    ...truthLock,
    modestyLock,
    "No fake text, badges, prices, star ratings, crowds, smoke covering the product, or excessive visual effects.",
  ].join(" ");

  return {
    is_draft: true,
    brand: "ILWIR SPORTS",
    pillars: ILWIR_PILLARS,
    requested_mode: options.mode,
    effective_mode: effectiveMode,
    rights_status: options.rights,
    source_brand: product.sourceBrand ?? null,
    source_images: product.imageUrls ?? [],
    can_transform_product: canTransformProduct,
    warnings: [
      options.rights === "unknown"
        ? "Rights are unconfirmed: presentation framing is allowed, but product/logo redesign is blocked."
        : null,
      product.imageUrls?.length ? null : "No real source images supplied; generate prompts only.",
    ].filter((warning): warning is string => Boolean(warning)),
    shots: [
      {
        id: "hero_packshot",
        purpose: "Primary catalog and channel-feed image",
        aspect_ratio: "1:1",
        prompt: `${baseDirection} Centered three-quarter packshot on a clean obsidian surface, complete product inside frame, soft grounded shadow, no props that imply unverified use.`,
      },
      {
        id: "feature_detail",
        purpose: "Show one verified construction detail",
        aspect_ratio: "4:5",
        prompt: `${baseDirection} Macro editorial detail of one genuinely visible construction feature. Maintain material texture and geometry. Add no labels or callouts inside the image.`,
      },
      {
        id: "real_use",
        purpose: "Demonstrate honest sporting context",
        aspect_ratio: "4:5",
        prompt: `${baseDirection} Realistic sporting use with natural movement and believable scale. ${modestyLock} Keep the product unobstructed and do not imply performance beyond the source facts.`,
      },
      {
        id: "story_vertical",
        purpose: "Reel, Story, and Canva campaign base",
        aspect_ratio: "9:16",
        prompt: `${baseDirection} Vertical campaign composition with generous safe zones for later Canva typography. Product in the lower-middle visual field, directional stadium light, controlled energy, no rendered words.`,
      },
    ],
    negative_prompt:
      "wrong product, altered geometry, extra accessories, duplicate product, fake logo, fake text, fake certification, exposed knees, shorts without knee-covering compression pants, distorted hands, unreadable labels, low resolution, blur",
    approval_gate: [
      "Compare generated output against every source image.",
      "Reject changed colors, geometry, included items, logos, or material claims.",
      "Confirm commercial image rights before publishing.",
      "Keep the original source image in the audit trail.",
    ],
  };
}
