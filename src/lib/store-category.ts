/** Store filter categories: current specific product_type, then legacy category.
 * A broad merchant taxonomy is not a Store chip and must not erase a specific
 * category on an existing catalogue product. Never infer categories by substring.
 */
type CategorySource = { metadata?: Record<string, unknown> | null };

const CATEGORY_ALIASES: Readonly<Record<string, string>> = {
  jersey: "jersey", jerseys: "jersey",
  hoodie: "hoodie", hoodies: "hoodie",
  short: "short", shorts: "short",
  sock: "sock", socks: "sock",
  accessory: "accessory", accessories: "accessory",
};
const SUPPORTED_CATEGORIES = new Set(Object.values(CATEGORY_ALIASES));

export function normalizeCategory(value: string): string {
  const token = value.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(CATEGORY_ALIASES, token)
    ? CATEGORY_ALIASES[token]
    : token;
}

export function categoryOf(product: CategorySource): string {
  const meta = product.metadata ?? {};
  const current = typeof meta.product_type === "string" ? normalizeCategory(meta.product_type) : "";
  const legacy = typeof meta.category === "string" ? normalizeCategory(meta.category) : "";
  if (SUPPORTED_CATEGORIES.has(current)) return current;
  if (SUPPORTED_CATEGORIES.has(legacy)) return legacy;
  return current || legacy;
}

/** Does this product belong to the given chip? "all" always matches. */
export function matchesCategory(product: CategorySource, activeCategory: string): boolean {
  const category = normalizeCategory(activeCategory);
  return category === "all" || categoryOf(product) === category;
}
