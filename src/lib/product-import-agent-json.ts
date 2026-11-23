/**
 * ILWIR structured product-import v1. Pure, shared client preview/server validation.
 * An external agent may supply sourced facts; it may NEVER authorize publication,
 * prices, stock, customer fulfillment or third-party media rights.
 */
export const AGENT_PRODUCT_IMPORT_VERSION = "ilwir.product-import.v1" as const;

export type ProductImportIssue = { path: string; message: string; code: string };
export class ProductImportValidationError extends Error {
  constructor(readonly issues: ProductImportIssue[]) {
    super(issues.map((issue) => `${issue.path}: ${issue.message}`).join("; "));
    this.name = "ProductImportValidationError";
  }
}
export type AgentProductVariant = {
  size: string | null;
  color: string | null;
  sku: string | null;
  stock: number | null;
  price_cents: number | null;
  gtin?: string | null;
  mpn?: string | null;
  source_variant_id?: string | null;
  raw_options?: Record<string, string>;
};
export type AgentProductRow = {
  title: string;
  description: string;
  price_cents: number | null;
  currency: string;
  brand: string;
  source_url: string;
  images: string[];
  variants: AgentProductVariant[];
  import_warnings: string[];
  agent_import: true;
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const SENSITIVE_QUERY =
  /token|secret|api.?key|pass(word)?|auth|session|signature|jwt|private.?key|client.?secret|credential/i;
const PRIVATE_HOST = /(^|\.)(?:localhost|local|internal|intranet|lan|home|corp)$/i;

export function isSafePublicImportUrl(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length > 2000) return false;
  try {
    const u = new URL(raw);
    const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      (u.port && u.port !== "443") ||
      !h.includes(".") ||
      PRIVATE_HOST.test(h) ||
      /^(?:0\.|10\.|127\.|169\.254\.|192\.0\.0\.|192\.168\.|100\.(?:6[4-9]|[789]\d|1[01]\d|12[0-7])\.|198\.(?:18|19)\.|172\.(?:1[6-9]|2\d|3[01])\.|22[4-9]\.|2[34]\d\.|25[0-5]\.)/.test(
        h,
      ) ||
      h === "::1" ||
      h.startsWith("fe80:") ||
      (h.includes(":") && /^(?:fc|fd)/.test(h)) ||
      h.startsWith("::ffff:") ||
      h.endsWith(".onion") ||
      [...u.searchParams.keys()].some((k) => SENSITIVE_QUERY.test(k)) ||
      (u.hash && SENSITIVE_QUERY.test(u.hash))
    )
      return false;
    return true;
  } catch {
    return false;
  }
}

export function parseAgentProductJson(raw: string): AgentProductRow[] {
  if (raw.length > 250_000)
    throw new ProductImportValidationError([
      { path: "$", code: "too_large", message: "JSON exceeds the 250 KB draft preview limit." },
    ]);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ProductImportValidationError([
      { path: "$", code: "invalid_json", message: "Paste valid JSON only (no Markdown fences)." },
    ]);
  }
  const issues: ProductImportIssue[] = [];
  const error = (path: string, code: string, message: string) =>
    issues.push({ path, code, message });
  const root: Record<string, unknown> = isRecord(parsed) ? parsed : {};
  if (root.extraction_status === "blocked" || root.extraction_status === "failed") {
    error(
      "$.extraction_status",
      "source_blocked",
      "Extraction failed or was restricted; provide authorized supplier data.",
    );
  }
  if (root.publish === true) {
    error(
      "$.publish",
      "publication_forbidden",
      "Agent imports are private drafts. Publication requires the merchant's separate authorized workflow.",
    );
  }
  // Allow legacy bare arrays temporarily for old integrations; the documented
  // agent contract is strictly versioned and object-enveloped.
  if (!Array.isArray(parsed) && root.schema_version !== AGENT_PRODUCT_IMPORT_VERSION) {
    error("$.schema_version", "unsupported_version", `Expected ${AGENT_PRODUCT_IMPORT_VERSION}.`);
  }
  const sourceRows: unknown = Array.isArray(parsed)
    ? parsed
    : Array.isArray(root.products)
      ? root.products
      : root.items;
  if (!Array.isArray(sourceRows) || sourceRows.length === 0 || sourceRows.length > 60) {
    error("$.products", "invalid_rows", "Supply a non-empty products array of at most 60 records.");
  }
  const source = isRecord(root.source) ? root.source : {};
  const rows: AgentProductRow[] = [];
  const seenSkus = new Map<string, string>();
  if (Array.isArray(sourceRows)) {
    for (const [i, entry] of sourceRows.slice(0, 60).entries()) {
      const path = `$.products[${i}]`;
      if (!isRecord(entry)) {
        error(path, "invalid_product", "Product must be an object.");
        continue;
      }
      const item = entry;
      const read = (value: unknown, field: string, limit: number): string => {
        if (value == null) return "";
        if (typeof value !== "string" || value.length > limit) {
          error(`${path}.${field}`, "invalid_text", `Must be text up to ${limit} characters.`);
          return "";
        }
        return value.trim();
      };
      const title = read(item.title, "title", 200);
      if (!title) error(`${path}.title`, "required", "Verified title is required.");
      const sourceUrl = item.source_url ?? source.url ?? root.source_url;
      if (!isSafePublicImportUrl(sourceUrl))
        error(
          `${path}.source_url`,
          "unsafe_url",
          "Use a public HTTPS URL without private hosts, authentication or secrets.",
        );
      const currency = read(item.currency, "currency", 3).toUpperCase();
      if (currency && !/^[A-Z]{3}$/.test(currency))
        error(`${path}.currency`, "invalid_currency", "Must be an ISO three-letter code.");
      const checkCents = (v: unknown, field: string): number | null => {
        if (v == null) return null;
        if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0 || v > 100_000_000) {
          error(
            `${path}.${field}`,
            "invalid_cents",
            "Must be integer cents between 0 and 100000000.",
          );
          return null;
        }
        return v;
      };
      const price_cents = checkCents(item.price_cents, "price_cents");
      const images: string[] = [];
      if (item.images != null && (!Array.isArray(item.images) || item.images.length > 9)) {
        error(`${path}.images`, "invalid_media", "Images must be an array of at most nine URLs.");
      } else if (Array.isArray(item.images)) {
        for (const [j, url] of item.images.entries()) {
          if (isSafePublicImportUrl(url)) images.push(url);
          else
            error(
              `${path}.images[${j}]`,
              "unsafe_media",
              "Media requires a safe public HTTPS URL.",
            );
        }
      }
      const variants: AgentProductVariant[] = [];
      if (item.variants != null && (!Array.isArray(item.variants) || item.variants.length > 50)) {
        error(
          `${path}.variants`,
          "invalid_variants",
          "Variants must be an array of at most 50 records.",
        );
      } else if (Array.isArray(item.variants)) {
        for (const [j, v] of item.variants.entries()) {
          const vp = `${path}.variants[${j}]`;
          if (!isRecord(v)) {
            error(vp, "invalid_variant", "Variant must be an object.");
            continue;
          }
          const txt = (field: string, max: number) => {
            const val = v[field];
            if (val == null || val === "") return null;
            if (typeof val !== "string" || val.length > max) {
              error(`${vp}.${field}`, "invalid_text", `Must be text up to ${max} characters.`);
              return null;
            }
            return val.trim() || null;
          };
          const sku = txt("sku", 80);
          if (sku) {
            const key = sku.toLocaleLowerCase("en");
            const previous = seenSkus.get(key);
            if (previous) error(`${vp}.sku`, "duplicate_sku", `SKU duplicates ${previous}.`);
            else seenSkus.set(key, `${vp}.sku`);
          }
          const stock = v.stock;
          if (
            stock != null &&
            (typeof stock !== "number" ||
              !Number.isSafeInteger(stock) ||
              stock < 0 ||
              stock > 1_000_000_000)
          ) {
            error(
              `${vp}.stock`,
              "invalid_stock",
              "Stock claim must be a nonnegative bounded integer.",
            );
          }
          const price = v.price_cents;
          if (
            price != null &&
            (typeof price !== "number" ||
              !Number.isSafeInteger(price) ||
              price < 0 ||
              price > 100_000_000)
          ) {
            error(
              `${vp}.price_cents`,
              "invalid_cents",
              "Supplier price claim must be integer cents.",
            );
          }
          const opts: Record<string, string> = {};
          if (v.raw_options != null) {
            if (
              !isRecord(v.raw_options) ||
              Object.keys(v.raw_options).length > 16 ||
              Object.entries(v.raw_options).some(
                ([k, val]) => k.length > 60 || typeof val !== "string" || val.length > 120,
              )
            ) {
              error(
                `${vp}.raw_options`,
                "invalid_options",
                "Use up to 16 short text option pairs.",
              );
            } else Object.assign(opts, v.raw_options);
          }
          variants.push({
            size: txt("size", 60),
            color: txt("color", 60),
            sku,
            stock:
              typeof stock === "number" && Number.isSafeInteger(stock) && stock >= 0 ? stock : null,
            price_cents:
              typeof price === "number" && Number.isSafeInteger(price) && price >= 0 ? price : null,
            gtin: txt("gtin", 20),
            mpn: txt("mpn", 120),
            source_variant_id: txt("source_variant_id", 120),
            raw_options: opts,
          });
        }
      }
      if (item.warnings != null && !Array.isArray(item.warnings)) {
        error(`${path}.warnings`, "invalid_warnings", "Warnings must be an array.");
      }
      rows.push({
        title,
        description: read(item.description, "description", 15000),
        price_cents,
        currency: currency || "MYR",
        brand: read(item.brand, "brand", 150),
        source_url: typeof sourceUrl === "string" ? sourceUrl : "",
        images,
        variants,
        import_warnings: Array.isArray(item.warnings)
          ? item.warnings
              .filter((v): v is string => typeof v === "string")
              .slice(0, 12)
              .map((s) => s.slice(0, 300))
          : [],
        agent_import: true,
      });
    }
  }
  if (issues.length) throw new ProductImportValidationError(issues);
  return rows;
}
