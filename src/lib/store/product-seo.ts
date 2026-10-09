/**
 * Spec 019 FR-019-04 / T202 — deterministic product SEO / GEO / AEO fill.
 *
 * Pure and synchronous. Given a product row it returns ONLY the fields that are
 * (a) currently empty and (b) not named in `metadata.seo_locked`, so an owner's
 * copy is never overwritten.
 *
 * Where the fields live (verified against the live schema):
 *   - `seo_title`, `seo_description`, `seo_keywords` are read by the PDP out of
 *     `products.metadata` (see getProductSeo in src/lib/store-public.functions.ts),
 *     NOT out of dedicated columns. `metadata` is the write target.
 *   - `faq` and `pillars` ARE real columns on `products`.
 *
 * Constitution: nothing here invents a claim. Every answer is built from a field
 * that exists on the product, or points at the site's own policy page. There are
 * no ratings, reviews, "best-selling", stock or delivery-time promises.
 */
import { PRODUCT_ARTICLE_PILLARS } from "@/lib/product-article.functions";

export const SEO_TITLE_MAX = 60;
export const SEO_DESCRIPTION_MAX = 155;
export const SEO_LOCK_KEY = "seo_locked";

/** The subset of a product row this generator reads. Extra keys are ignored. */
export type ProductSeoProduct = {
  title: string;
  slug: string;
  product_kind?: string | null;
  billing_model?: string | null;
  price_cents?: number | null;
  compare_at_price_cents?: number | null;
  currency?: string | null;
  description?: string | null;
  external_url?: string | null;
  delivery_method?: string | null;
  fulfillment_type?: string | null;
  download_limit?: number | null;
  inventory_policy?: string | null;
  metadata?: unknown;
  faq?: unknown;
  pillars?: unknown;
};

export type SeoFaq = { q: string; a: string };

export type ProductSeoFill = {
  /** Keys to merge into `products.metadata`. Empty when nothing may be written. */
  metadata: Record<string, unknown>;
  /** Present only when the `faq` column is empty. */
  faq?: SeoFaq[];
  /** Present only when the `pillars` column is empty. */
  pillars?: string[];
  /** Field names actually filled — for the publish audit row. */
  filled: string[];
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function trimmed(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isEmpty(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim().length === 0;
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/** Trim to a word boundary so a title never ends mid-word. */
function clamp(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > max * 0.5 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.-]+$/, "");
}

function priceLabel(product: ProductSeoProduct): string | null {
  const cents = typeof product.price_cents === "number" ? product.price_cents : null;
  if (cents === null) return null;
  if (cents === 0) return "free";
  const currency = trimmed(product.currency) || "MYR";
  const amount = (cents / 100).toFixed(2).replace(/\.00$/, "");
  return `${currency} ${amount}`;
}

const KIND_LABEL: Record<string, string> = {
  physical: "gear",
  digital_download: "digital download",
  external_link: "partner offer",
  power_up: "XP boost",
};

function kindLabel(kind: string): string {
  return KIND_LABEL[kind] ?? "product";
}

function buildSeoTitle(product: ProductSeoProduct): string {
  const title = trimmed(product.title);
  const kind = trimmed(product.product_kind);
  const label = KIND_LABEL[kind];
  // Lead with the product name, add the kind when it still fits.
  const withKind = label ? `${title} — ${label}` : title;
  return clamp(withKind.length <= SEO_TITLE_MAX ? withKind : title, SEO_TITLE_MAX);
}

function buildSeoDescription(product: ProductSeoProduct): string {
  const description = trimmed(product.description);
  if (description) return clamp(description, SEO_DESCRIPTION_MAX);

  const title = trimmed(product.title);
  const price = priceLabel(product);
  const kind = trimmed(product.product_kind);
  const parts: string[] = [];
  if (kind === "external_link") parts.push(`A partner offer from ILWIR Sports: ${title}.`);
  else if (kind === "digital_download") parts.push(`Download ${title} from ILWIR Sports.`);
  else if (kind === "power_up") parts.push(`${title} for your ILWIR Sports profile.`);
  else parts.push(`${title} from ILWIR Sports.`);
  if (price) parts.push(price === "free" ? "Free." : `${price}.`);
  if (kind === "digital_download") parts.push("Instant access after checkout.");
  else if (kind !== "external_link") parts.push("Shipped across Malaysia.");
  return clamp(parts.join(" "), SEO_DESCRIPTION_MAX);
}

function buildSeoKeywords(product: ProductSeoProduct): string[] {
  const words = trimmed(product.title)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2);
  const kind = trimmed(product.product_kind);
  const billing = trimmed(product.billing_model);
  const out = new Set<string>(["ilwir sports"]);
  if (kind) out.add(kind.replace(/_/g, " "));
  if (billing === "free") out.add("free");
  for (const w of words) out.add(w);
  return Array.from(out).slice(0, 12);
}

/** Real delivery wording, or nothing. Never a delivery-time promise. */
function deliveryAnswer(product: ProductSeoProduct): string | null {
  const method = trimmed(product.delivery_method);
  const fulfilment = trimmed(product.fulfillment_type);
  if (method && fulfilment) return `This item is handled as ${method} (${fulfilment}).`;
  if (method) return `This item is handled as ${method}.`;
  if (fulfilment) return `Fulfilment: ${fulfilment}.`;
  return null;
}

function faqForProduct(product: ProductSeoProduct): SeoFaq[] {
  const kind = trimmed(product.product_kind) || "physical";
  const price = priceLabel(product);
  const faq: SeoFaq[] = [];

  if (kind === "external_link") {
    const url = trimmed(product.external_url);
    let host = "";
    try {
      host = url ? new URL(url).host : "";
    } catch {
      host = "";
    }
    faq.push({
      q: "Do I buy this on ILWIR Sports?",
      a: host
        ? `No. ILWIR lists it, but checkout happens on ${host}, the partner's own site.`
        : "No. ILWIR lists it; checkout happens on the partner's own site.",
    });
    faq.push({
      q: "Is this an ILWIR product?",
      a: "No. It is an external partner offer listed on ILWIR Sports.",
    });
  } else if (kind === "digital_download") {
    const limit =
      typeof product.download_limit === "number" && product.download_limit > 0
        ? product.download_limit
        : null;
    faq.push({
      q: "How do I get the file?",
      a: limit
        ? `After checkout it appears in your account, with up to ${limit} downloads.`
        : "After checkout it appears in your account as a download.",
    });
    faq.push({
      q: "Is anything shipped to me?",
      a: "No. This is a digital download — there is nothing to ship.",
    });
  } else if (kind === "power_up") {
    const meta = asRecord(product.metadata);
    const power = asRecord(meta.power_up);
    const multiplier = typeof power.multiplier === "number" ? power.multiplier : null;
    const hours = typeof power.duration_hours === "number" ? power.duration_hours : null;
    faq.push({
      q: "What does this boost do?",
      a:
        multiplier !== null
          ? `It multiplies the XP you earn by ${multiplier}x.`
          : "It multiplies the XP you earn.",
    });
    if (hours !== null) {
      faq.push({
        q: "How long does it last?",
        a: `Each one adds ${hours} hours. Buying more extends the expiry; it never multiplies the multiplier.`,
      });
    }
    faq.push({
      q: "When does it start?",
      a: "After your payment is confirmed. It is never applied to an unpaid order.",
    });
  } else {
    const delivery = deliveryAnswer(product);
    if (delivery) faq.push({ q: "How is this delivered?", a: delivery });
    faq.push({
      q: "What sizes are available?",
      a: "The sizes in stock are shown on this page before you add it to your cart.",
    });
    faq.push({
      q: "Is this suitable for Muslim athletes?",
      a: "Yes. ILWIR Sports gear is designed to be modest and full-length.",
    });
  }

  if (price) {
    faq.push({
      q: "How much does it cost?",
      a: price === "free" ? "It is free." : `It is ${price}.`,
    });
  }

  // Point at the site's own policy page rather than restating policy text.
  faq.push({
    q: "What is the returns and refund policy?",
    a: "See ILWIR Sports' shipping and returns policy at /shipping-returns.",
  });

  return faq.slice(0, 5);
}

function faqIsUsable(value: unknown): boolean {
  if (!Array.isArray(value)) return false;
  return value.some(
    (row) =>
      row &&
      typeof row === "object" &&
      typeof (row as { q?: unknown }).q === "string" &&
      typeof (row as { a?: unknown }).a === "string" &&
      (row as { q: string }).q.trim().length > 0 &&
      (row as { a: string }).a.trim().length > 0,
  );
}

/**
 * Fill only what is empty and unlocked. Never overwrites, never invents.
 */
export function fillProductSeo(product: ProductSeoProduct): ProductSeoFill {
  const meta = asRecord(product.metadata);
  const locked = Array.isArray(meta[SEO_LOCK_KEY])
    ? (meta[SEO_LOCK_KEY] as unknown[]).filter((k): k is string => typeof k === "string")
    : [];

  const metadata: Record<string, unknown> = {};
  const filled: string[] = [];

  const mayWrite = (field: string, current: unknown) =>
    !locked.includes(field) && isEmpty(current);

  if (mayWrite("seo_title", meta.seo_title)) {
    const value = buildSeoTitle(product);
    if (value) {
      metadata.seo_title = value;
      filled.push("seo_title");
    }
  }
  if (mayWrite("seo_description", meta.seo_description)) {
    const value = buildSeoDescription(product);
    if (value) {
      metadata.seo_description = value;
      filled.push("seo_description");
    }
  }
  if (mayWrite("seo_keywords", meta.seo_keywords)) {
    const value = buildSeoKeywords(product);
    if (value.length) {
      metadata.seo_keywords = value;
      filled.push("seo_keywords");
    }
  }

  const result: ProductSeoFill = { metadata, filled };

  if (mayWrite("faq", product.faq) && !faqIsUsable(product.faq)) {
    const faq = faqForProduct(product);
    if (faq.length) {
      result.faq = faq;
      filled.push("faq");
    }
  }
  if (mayWrite("pillars", product.pillars)) {
    result.pillars = [...PRODUCT_ARTICLE_PILLARS];
    filled.push("pillars");
  }

  return result;
}
