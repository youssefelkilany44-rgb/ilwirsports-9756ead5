/**
 * Public storefront taxonomy. Kind (physical/digital/power-up/external), a
 * merchandise category (jersey, hoodie, ...), collection and eligibility are
 * separate concepts. Filter ids are stable and NEVER translated.
 *
 * Only the already-projected public catalog is passed here on live pages.
 * Preview supplies its own authenticated catalog; this module cannot publish
 * drafts or infer stock, prices or new categories from product names.
 */
export type StoreCategorySource = {
  metadata?: Record<string, unknown> | null;
  product_kind?: string | null;
  fulfillment_type?: string | null;
  billing_model?: string | null;
  price_cents?: number | null;
  product_variants?: readonly { price_cents?: number | null }[] | null;
};

const CATEGORY_ALIASES: Readonly<Record<string, MerchandiseCategory>> = {
  jersey: "jersey", jerseys: "jersey",
  hoodie: "hoodie", hoodies: "hoodie",
  short: "short", shorts: "short",
  sock: "sock", socks: "sock",
  accessory: "accessory", accessories: "accessory",
};
export type MerchandiseCategory = "jersey" | "hoodie" | "short" | "sock" | "accessory";
const SUPPORTED_CATEGORIES = new Set<string>(Object.values(CATEGORY_ALIASES));

const MERCHANDISE_FILTERS = [
  { id: "jersey", labelKey: "store.category.jerseys" },
  { id: "hoodie", labelKey: "store.category.hoodies" },
  { id: "short", labelKey: "store.category.shorts" },
  { id: "sock", labelKey: "store.category.socks" },
  { id: "accessory", labelKey: "store.category.accessories" },
] as const;

const KIND_AND_ELIGIBILITY_FILTERS = [
  { id: "physical_gear", labelKey: "store.category.physicalGear" },
  { id: "digital_drills", labelKey: "store.category.digitalDrills" },
  { id: "power_ups", labelKey: "store.category.powerUps" },
  { id: "external_link", labelKey: "store.category.external" },
  { id: "community_free", labelKey: "store.category.communityFree" },
  { id: "member_exclusive", labelKey: "store.category.memberExclusive" },
] as const;

export type StorefrontFilterId =
  | "all"
  | (typeof KIND_AND_ELIGIBILITY_FILTERS)[number]["id"]
  | MerchandiseCategory;

export type StorefrontFilterGroup = "all" | "merchandise" | "format" | "access";

export const STOREFRONT_FILTER_GROUPS: readonly { id: StorefrontFilterGroup; labelKey: string }[] = [
  { id: "all", labelKey: "store.filterGroup.all" },
  { id: "merchandise", labelKey: "store.filterGroup.merchandise" },
  { id: "format", labelKey: "store.filterGroup.format" },
  { id: "access", labelKey: "store.filterGroup.access" },
];

export type StorefrontFilterOption = {
  id: StorefrontFilterId;
  labelKey: string;
  count: number;
  group: StorefrontFilterGroup;
};

const VALID_IDS = new Set<string>([
  "all", ...KIND_AND_ELIGIBILITY_FILTERS.map((item) => item.id),
  ...MERCHANDISE_FILTERS.map((item) => item.id),
]);

/** Legacy URLs using plural merchandise IDs remain valid. */
export function normalizeCategory(value: string): string {
  const token = value.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(CATEGORY_ALIASES, token)
    ? CATEGORY_ALIASES[token]
    : token;
}

export function normalizeStorefrontFilterId(value: string | null | undefined): StorefrontFilterId {
  const candidate = normalizeCategory(value ?? "all");
  return VALID_IDS.has(candidate) ? candidate as StorefrontFilterId : "all";
}

export function categoryOf(product: Pick<StoreCategorySource, "metadata">): string {
  const meta = product.metadata ?? {};
  const current = typeof meta.product_type === "string" ? normalizeCategory(meta.product_type) : "";
  const legacy = typeof meta.category === "string" ? normalizeCategory(meta.category) : "";
  if (SUPPORTED_CATEGORIES.has(current)) return current;
  if (SUPPORTED_CATEGORIES.has(legacy)) return legacy;
  return current || legacy;
}

/** Legacy merchant metadata matching: intentionally exact, never fuzzy. */
export function matchesCategory(product: Pick<StoreCategorySource, "metadata">, activeCategory: string): boolean {
  const category = normalizeCategory(activeCategory);
  return category === "all" || categoryOf(product) === category;
}

function kindOf(product: StoreCategorySource): string {
  const meta = product.metadata ?? {};
  const kind = product.product_kind ?? meta.product_kind;
  if (typeof kind === "string" && kind.trim()) return kind.trim().toLowerCase();
  if (meta.power_up === true) return "power_up";
  if (product.fulfillment_type === "digital") return "digital_download";
  if (product.fulfillment_type === "physical") return "physical";
  return "unclassified";
}

function isFreeProduct(product: StoreCategorySource): boolean {
  if (product.billing_model === "free") return true;
  if (product.price_cents !== 0) return false;
  // A default zero price must not label a priced variant "Free".
  return (product.product_variants ?? []).every((variant) =>
    variant.price_cents == null || variant.price_cents === 0);
}

function isMemberExclusive(product: StoreCategorySource): boolean {
  const meta = product.metadata ?? {};
  const tier = String(meta.tier_restriction ?? meta.member_tier ?? "").toLowerCase();
  return meta.member_only === true || meta.members_only === true ||
    Number(meta.unlock_level ?? 0) > 0 ||
    ["plus_only", "pro_only", "elite_only", "plus", "pro", "elite"].includes(tier);
}

/** All filter semantics live here: count, cards, URL and search share this. */
export function matchesStorefrontFilter(product: StoreCategorySource, filter: StorefrontFilterId): boolean {
  if (filter === "all") return true;
  const kind = kindOf(product);
  if (filter === "physical_gear") return kind === "physical";
  if (filter === "digital_drills") return kind === "digital_download";
  if (filter === "power_ups") return kind === "power_up";
  if (filter === "external_link") return kind === "external_link";
  if (filter === "community_free") return isFreeProduct(product);
  if (filter === "member_exclusive") return isMemberExclusive(product);
  return kind === "physical" && matchesCategory(product, filter);
}

/** Show only categories supported by the actual supplied public catalog.
 * Cross-cutting Free / Members facets can overlap merchandise categories.
 */
export function getStorefrontFilterOptions(
  products: readonly StoreCategorySource[],
): StorefrontFilterOption[] {
  const candidates = [
    { id: "all", labelKey: "store.category.all" },
    ...MERCHANDISE_FILTERS,
    ...KIND_AND_ELIGIBILITY_FILTERS,
  ] as readonly { id: StorefrontFilterId; labelKey: string }[];
  return candidates.map(({ id, labelKey }): StorefrontFilterOption => ({
    id, labelKey,
    group: id === "all" ? "all"
      : ["jersey", "hoodie", "short", "sock", "accessory"].includes(id) ? "merchandise"
        : ["community_free", "member_exclusive"].includes(id) ? "access" : "format",
    count: id === "all" ? products.length
      : products.filter((product) => matchesStorefrontFilter(product, id)).length,
  })).filter((filter) => filter.id === "all" || filter.count > 0);
}
