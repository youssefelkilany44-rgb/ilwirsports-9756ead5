/**
 * Safe offline import for structured JSON supplied by the owner's AI agent.
 * It never fetches a marketplace page, writes a product, or grants media rights.
 */
export type AgentProductRow = {
  title: string;
  description: string;
  price_cents: number | null;
  currency: string;
  brand: string;
  source_url: string;
  images: string[];
  variants: Array<{
    size: string | null;
    color: string | null;
    sku: string | null;
    stock: number | null;
    price_cents: number | null;
  }>;
  import_warnings: string[];
  agent_import: true;
};

function isPublicHttps(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  try {
    const url = new URL(raw);
    return (
      url.protocol === "https:" &&
      !url.username && !url.password &&
      !/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?)/i.test(url.hostname) &&
      ![...url.searchParams.keys()].some((key) => /token|secret|api.?key|password/i.test(key))
    );
  } catch {
    return false;
  }
}
function cents(n: unknown): number | null {
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= 100_000_000
    ? n : null;
}
const textValue = (value: unknown, limit: number): string =>
  typeof value === "string" ? value.trim().slice(0, limit) : "";

export function parseAgentProductJson(raw: string): AgentProductRow[] {
  if (raw.length > 250_000) throw new Error("JSON exceeds the 250 KB draft preview limit.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Paste valid JSON only (no Markdown code fences).");
  }
  const root = parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? parsed as Record<string, unknown> : {};
  if (root.extraction_status === "blocked" || root.extraction_status === "failed") {
    throw new Error("Source extraction failed; provide authorised supplier data instead.");
  }
  const sourceRows = Array.isArray(parsed) ? parsed
    : Array.isArray(root.products) ? root.products
    : Array.isArray(root.items) ? root.items : null;
  if (!sourceRows || sourceRows.length === 0 || sourceRows.length > 60) {
    throw new Error("Expected a non-empty products or items JSON array (maximum 60).");
  }
  const source = root.source && typeof root.source === "object"
    ? root.source as Record<string, unknown> : {};
  const rows: AgentProductRow[] = [];
  for (const entry of sourceRows) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error("Every product must be a JSON object.");
    }
    const item = entry as Record<string, unknown>;
    const title = textValue(item.title, 200);
    const source_url = item.source_url ?? source.url ?? root.source_url;
    if (!title || !isPublicHttps(source_url)) {
      throw new Error("Each product needs a non-empty title and public HTTPS source_url; verify facts before saving.");
    }
    const currency = textValue(item.currency, 3).toUpperCase();
    if (currency && !/^[A-Z]{3}$/.test(currency)) {
      throw new Error("Currency must be a three-letter ISO code.");
    }
    const images = Array.isArray(item.images)
      ? item.images.filter(isPublicHttps).slice(0, 9) : [];
    const variants = Array.isArray(item.variants)
      ? item.variants.slice(0, 50).filter((v) => v && typeof v === "object").map((v) => {
          const variant = v as Record<string, unknown>;
          const stock = variant.stock;
          return {
            size: textValue(variant.size, 80) || null,
            color: textValue(variant.color, 80) || null,
            sku: textValue(variant.sku, 100) || null,
            price_cents: cents(variant.price_cents),
            stock: typeof stock === "number" && Number.isSafeInteger(stock) && stock >= 0
              ? stock : null,
          };
        }) : [];
    rows.push({
      title,
      description: textValue(item.description, 15000),
      price_cents: cents(item.price_cents),
      currency: currency || "MYR",
      brand: textValue(item.brand, 150),
      source_url,
      images,
      variants,
      import_warnings: Array.isArray(item.warnings)
        ? item.warnings.map((v: unknown) => textValue(v, 300)).filter(Boolean).slice(0, 12)
        : [],
      agent_import: true,
    });
  }
  return rows;
}
