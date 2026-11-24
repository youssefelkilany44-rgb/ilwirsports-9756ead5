/**
 * Public product-catalog feed builder for Google Merchant, Meta Catalog,
 * and TikTok Catalog. Server-only; reads the live public catalogue views with
 * the publishable-key client and projects only fields surfaced on /product/$slug.
 *
 * Release filters live in store_public_products. Variants are hydrated from
 * the public child views with size/color; availability comes from real stock.
 */
import { productUrl } from "@/lib/product-urls";
import { getPublicStoreClient } from "@/lib/store-public-client.server";
import {
  hydratePublicProductChildren,
  readPublicProductRows,
  PUBLIC_PRODUCTS_VIEW,
} from "@/lib/store-public-catalogue.server";
import { commercialProductExclusion, commercialOfferPrice, commercialAvailability } from "@/lib/store-commercial-feed-policy";
import { readCompleteFeedRows, completeFeedChildClient } from "@/lib/store-feed-complete.server";
import { isMerchantFeedEligibleKind } from "@/lib/store-feed-kind";
import { catalogVariantItemId } from "@/lib/store-catalog-event-id";

export type FeedItem = {
  id: string;
  itemGroupId: string;
  title: string;
  description: string;
  link: string;
  imageLink: string;
  additionalImages: string[];
  availability: "in_stock" | "out_of_stock" | "preorder";
  availabilityDate?: string;
  price: string; // "129.00 MYR"
  condition: "new";
  brand: string;
  productType?: string;
  googleProductCategory?: string;
  size?: string;
  color?: string;
  gender?: "male" | "female" | "unisex";
  ageGroup?: "newborn" | "infant" | "toddler" | "kids" | "adult";
  material?: string;
  sizeSystem?: string;
  sizeType?: string;
  gtin?: string;
  mpn?: string;
  identifierExists?: boolean;
  updatedAt?: string;
};

function jsonRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringField(record: Record<string, unknown>, key: string) {
  const value = record[key];
  return typeof value === "string" && value.trim() ? value : undefined;
}

const BRAND = "ILWIR Sports";

function money(cents: number, currency: string) {
  const cur = (currency || "MYR").toUpperCase();
  return `${(cents / 100).toFixed(2)} ${cur}`;
}

function stripHtml(s: string | null | undefined): string {
  if (!s) return "";
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type LoadFeedResult = {
  items: FeedItem[];
  skipped: Array<{ id: string; slug: string | null; title: string | null; reason: string }>;
  error: boolean;
  errorMessage?: string;
};

export async function loadFeedItems(): Promise<LoadFeedResult> {
  const publicClient = getPublicStoreClient();
  // Spec 015: the feed classifies by kind/availability, so it reads the
  // capability columns when they exist and falls back to the base projection
  // when the migration has not been applied yet (a feed must degrade, not 500).
  const items: FeedItem[] = [];
  const skipped: Array<{ id: string; slug: string | null; title: string | null; reason: string }> =
    [];
  let data: any[] | null = null;
  let error: { message?: string } | null = null;
  try {
    data = await readPublicProductRows<any>((columns) =>
      readCompleteFeedRows((from,to)=>publicClient
        .from(PUBLIC_PRODUCTS_VIEW)
        .select(columns,{count:"exact"})
        .order("id")
        .range(from,to)),
    );
  } catch (e) {
    error = { message: (e as Error).message };
  }
  if (error || !data) {
    return {
      items,
      skipped,
      error: true,
      errorMessage: error?.message ?? "Database query failed",
    };
  }

  let products: any[];
  try {
    products=[];
    const childClient=completeFeedChildClient(publicClient);
    for(let offset=0;offset<data.length;offset+=50){
      products.push(...await hydratePublicProductChildren(childClient,data.slice(offset,offset+50)));
    }
  } catch (childError) {
    return {
      items,
      skipped,
      error: true,
      errorMessage: childError instanceof Error ? childError.message : String(childError),
    };
  }

  const now = Date.now();
  for (const p of products) {
    if (!p.slug || !p.title) {
      skipped.push({
        id: p.id,
        slug: p.slug ?? null,
        title: p.title ?? null,
        reason: "missing slug/title",
      });
      continue;
    }

    // T085: strictly exclude inactive or archived products
    if (
      p.is_active === false ||
      p.archived_at != null ||
      (p.status && (p.status === "archived" || p.status === "draft"))
    ) {
      skipped.push({
        id: p.id,
        slug: p.slug ?? null,
        title: p.title ?? null,
        reason: "inactive or unpublished product",
      });
      continue;
    }

    // Merchant shopping feeds (Google/Meta/TikTok) list shippable physical goods
    // only. `power_up` products are account-bound digital XP boosts and must
    // never be exported as physical catalog items.
    if (!isMerchantFeedEligibleKind(p.product_kind)) {
      skipped.push({
        id: p.id,
        slug: p.slug ?? null,
        title: p.title ?? null,
        reason: `non-shippable product_kind (${p.product_kind ?? "unknown"}) excluded from merchant feed`,
      });
      continue;
    }

    const excluded = commercialProductExclusion(p);
    if (excluded) { skipped.push({id:p.id,slug:p.slug,title:p.title,reason:excluded}); continue; }
    const catalog = jsonRecord(p.metadata);
    let preorderAvailabilityDate: string | undefined = undefined;
    if (p.preorder === true) {
      const rawDate = catalog.availability_date;
      const validDate =
        typeof rawDate === "string" && rawDate.trim() && Number.isFinite(Date.parse(rawDate.trim()))
          ? rawDate.trim()
          : null;
      // "Ships within 14 days of order": when no explicit availability_date is set,
      // derive a rolling date from the default lead time so the preorder still
      // exports to Google/Meta/TikTok. Recomputed every generation → never stale.
      const PREORDER_DEFAULT_LEAD_DAYS = 14;
      preorderAvailabilityDate =
        validDate ??
        new Date(now + PREORDER_DEFAULT_LEAD_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    }
    const images = ((p.product_images ?? []) as Array<{ url: string; position: number }>)
      .slice()
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map((i) => i.url)
      .filter(Boolean);
    const primaryImage = images[0] ?? p.video_poster_url ?? "";
    if (!primaryImage) {
      skipped.push({ id: p.id, slug: p.slug, title: p.title, reason: "no image" });
      continue;
    }

    // T085: require valid HTTPS main image URL
    if (!/^https:\/\//i.test(primaryImage.trim())) {
      skipped.push({
        id: p.id,
        slug: p.slug,
        title: p.title,
        reason: "main image must be valid HTTPS URL",
      });
      continue;
    }

    // T085: check image dimensions in metadata if recorded (require >= 1200px and 4:5 aspect ratio)
    const imgDim =
      (catalog.image_dimensions && typeof catalog.image_dimensions === "object"
        ? (catalog.image_dimensions as Record<string, unknown>)
        : null) ??
      (catalog.main_image_dimensions && typeof catalog.main_image_dimensions === "object"
        ? (catalog.main_image_dimensions as Record<string, unknown>)
        : null) ??
      (p.primary_media_metadata && typeof p.primary_media_metadata === "object"
        ? (p.primary_media_metadata as Record<string, unknown>)
        : null);

    if (imgDim) {
      const w = Number(imgDim.width);
      const h = Number(imgDim.height);
      if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
        if (w < 1200 || h < 1500) {
          skipped.push({
            id: p.id,
            slug: p.slug,
            title: p.title,
            reason: `main image resolution below 4:5 1200x1500px (${w}x${h})`,
          });
          continue;
        }
        const ratio = w / h;
        if (Math.abs(ratio - 0.8) > 0.05) {
          skipped.push({
            id: p.id,
            slug: p.slug,
            title: p.title,
            reason: `main image aspect ratio (${ratio.toFixed(2)}) must be 4:5 (0.80)`,
          });
          continue;
        }
      }
    }

    const link = productUrl(p.slug);
    const description = stripHtml(p.description) || p.title;
    const productType = stringField(catalog, "product_type") ?? stringField(catalog, "category");
    const googleProductCategory = stringField(catalog, "google_product_category");
    const catalogGender = stringField(catalog, "gender");
    const gender: FeedItem["gender"] =
      catalogGender === "male" || catalogGender === "female" || catalogGender === "unisex"
        ? catalogGender
        : undefined;
    const catalogAgeGroup = stringField(catalog, "age_group");
    const ageGroup: FeedItem["ageGroup"] =
      catalogAgeGroup === "newborn" ||
      catalogAgeGroup === "infant" ||
      catalogAgeGroup === "toddler" ||
      catalogAgeGroup === "kids" ||
      catalogAgeGroup === "adult"
        ? catalogAgeGroup
        : undefined;
    const material = stringField(catalog, "material");
    const sizeSystem = stringField(catalog, "size_system");
    const sizeType = stringField(catalog, "size_type");
    const identifierExists =
      typeof catalog.identifier_exists === "boolean" ? catalog.identifier_exists : undefined;
    const variants = (p.product_variants ?? []) as unknown as Array<{
      id: string;
      gtin: string | null;
      mpn: string | null;
      size: string | null;
      color: string | null;
      stock: number | null;
      available?: number | null;
      price_cents: number | null;
      is_active?: boolean | null;
      deleted_at?: string | null;
      status?: string | null;
      product_packages: { code: string; title: string } | null;
    }>;

    if (variants.length > 0) {
      let any = false;
      for (const v of variants) {
        // T085: strictly exclude deleted or inactive variants
        if (v.is_active === false || v.deleted_at != null || v.status === "archived") {
          skipped.push({
            id: catalogVariantItemId(p.id, v.id)!,
            slug: p.slug,
            title: p.title,
            reason: "inactive or deleted variant",
          });
          continue;
        }

        const rawPrice = commercialOfferPrice(v.price_cents, null, p.price_cents);
        if (rawPrice == null) {
          skipped.push({
            id: catalogVariantItemId(p.id, v.id)!,
            slug: p.slug,
            title: p.title,
            reason: "zero or missing price",
          });
          continue;
        }
        const availability = commercialAvailability(p.preorder === true,v.available,preorderAvailabilityDate);
        if (!availability) { skipped.push({id:catalogVariantItemId(p.id,v.id)!,slug:p.slug,title:p.title,reason:"sellable availability unverified"}); continue; }
        any = true;
        items.push({
          id: catalogVariantItemId(p.id, v.id)!,
          itemGroupId: v.product_packages?.code ? `${p.id}:${v.product_packages.code}` : p.id,
          title: [p.title, v.product_packages?.title, v.size, v.color].filter(Boolean).join(" \u00b7 "),
          description,
          link,
          imageLink: primaryImage,
          additionalImages: images.slice(1, 11),
          availability,
          availabilityDate: preorderAvailabilityDate,
          price: money(rawPrice, p.currency),
          condition: "new",
          brand: BRAND,
          productType,
          googleProductCategory,
          size: v.size ?? undefined,
          color: v.color ?? undefined,
          gender,
          ageGroup,
          material,
          sizeSystem,
          sizeType,
          gtin: v.gtin ?? undefined,
          mpn: v.mpn ?? undefined,
          identifierExists: v.gtin || v.mpn ? true : identifierExists === false ? false : undefined,
          updatedAt: p.updated_at ?? undefined,
        });
      }
      if (!any) skipped.push({ id: p.id, slug: p.slug, title: p.title, reason: "no variants" });
    } else {
      skipped.push({
        id: p.id,
        slug: p.slug,
        title: p.title,
        reason: "no variants with verified stock",
      });
    }
  }
  return { items, skipped, error: false };
}

/* ---------- CSV helpers ---------- */

function csvCell(v: string | undefined | null): string {
  const s = v == null ? "" : String(v);
  if (/[\",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function csvLine(cells: Array<string | undefined | null>): string {
  return cells.map(csvCell).join(",");
}

/* ---------- Google (RSS 2.0 XML) ---------- */

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function toGoogleXml(items: FeedItem[]): string {
  const parts: string[] = [];
  parts.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  parts.push(`<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">`);
  parts.push(`<channel>`);
  parts.push(`<title>ILWIR Sports Store</title>`);
  parts.push(`<link>https://ilwirsports.app</link>`);
  parts.push(`<description>ILWIR Sports product catalog</description>`);
  for (const it of items) {
    parts.push(`<item>`);
    parts.push(`<g:id>${xmlEscape(it.id)}</g:id>`);
    parts.push(`<g:item_group_id>${xmlEscape(it.itemGroupId)}</g:item_group_id>`);
    parts.push(`<g:title>${xmlEscape(it.title)}</g:title>`);
    parts.push(`<g:description>${xmlEscape(it.description)}</g:description>`);
    parts.push(`<g:link>${xmlEscape(it.link)}</g:link>`);
    parts.push(`<g:image_link>${xmlEscape(it.imageLink)}</g:image_link>`);
    for (const a of it.additionalImages) {
      parts.push(`<g:additional_image_link>${xmlEscape(a)}</g:additional_image_link>`);
    }
    parts.push(`<g:availability>${it.availability}</g:availability>`);
    if (it.availabilityDate) {
      parts.push(`<g:availability_date>${xmlEscape(it.availabilityDate)}</g:availability_date>`);
    }
    parts.push(`<g:price>${xmlEscape(it.price)}</g:price>`);
    parts.push(`<g:condition>${it.condition}</g:condition>`);
    parts.push(`<g:brand>${xmlEscape(it.brand)}</g:brand>`);
    if (it.productType) parts.push(`<g:product_type>${xmlEscape(it.productType)}</g:product_type>`);
    if (it.googleProductCategory)
      parts.push(
        `<g:google_product_category>${xmlEscape(it.googleProductCategory)}</g:google_product_category>`,
      );
    if (it.size) parts.push(`<g:size>${xmlEscape(it.size)}</g:size>`);
    if (it.color) parts.push(`<g:color>${xmlEscape(it.color)}</g:color>`);
    if (it.gender) parts.push(`<g:gender>${it.gender}</g:gender>`);
    if (it.ageGroup) parts.push(`<g:age_group>${it.ageGroup}</g:age_group>`);
    if (it.material) parts.push(`<g:material>${xmlEscape(it.material)}</g:material>`);
    if (it.sizeSystem) parts.push(`<g:size_system>${xmlEscape(it.sizeSystem)}</g:size_system>`);
    if (it.sizeType) parts.push(`<g:size_type>${xmlEscape(it.sizeType)}</g:size_type>`);
    if (it.gtin) parts.push(`<g:gtin>${xmlEscape(it.gtin)}</g:gtin>`);
    if (it.mpn) parts.push(`<g:mpn>${xmlEscape(it.mpn)}</g:mpn>`);
    if (it.identifierExists === false)
      parts.push(`<g:identifier_exists>false</g:identifier_exists>`);
    parts.push(`</item>`);
  }
  parts.push(`</channel></rss>`);
  return parts.join("\n");
}

/* ---------- Meta (CSV) ---------- */

const META_HEADERS = [
  "id",
  "item_group_id",
  "title",
  "description",
  "availability",
  "condition",
  "price",
  "link",
  "image_link",
  "additional_image_link",
  "brand",
  "google_product_category",
  "product_type",
  "size",
  "color",
  "gender",
  "age_group",
  "material",
  "gtin",
  "mpn",
];

export function toMetaCsv(items: FeedItem[]): string {
  const lines: string[] = [META_HEADERS.join(",")];
  for (const it of items) {
    lines.push(
      csvLine([
        it.id,
        it.itemGroupId,
        it.title,
        it.description,
        // Meta expects spaced values ("in stock" / "out of stock") or "preorder".
        it.availability === "in_stock"
          ? "in stock"
          : it.availability === "preorder"
            ? "preorder"
            : "out of stock",
        it.condition,
        it.price,
        it.link,
        it.imageLink,
        it.additionalImages.join(","),
        it.brand,
        it.googleProductCategory,
        it.productType,
        it.size,
        it.color,
        it.gender,
        it.ageGroup,
        it.material,
        it.gtin,
        it.mpn,
      ]),
    );
  }
  return lines.join("\n");
}

/* ---------- TikTok (CSV) ---------- */

const TIKTOK_HEADERS = [
  "sku_id",
  "item_group_id",
  "title",
  "description",
  "availability",
  "condition",
  "price",
  "link",
  "image_link",
  "additional_image_link",
  "brand",
  "google_product_category",
  "product_type",
  "size",
  "color",
  "gender",
  "age_group",
  "material",
  "gtin",
  "mpn",
];

export function toTikTokCsv(items: FeedItem[]): string {
  const lines: string[] = [TIKTOK_HEADERS.join(",")];
  for (const it of items) {
    lines.push(
      csvLine([
        it.id,
        it.itemGroupId,
        it.title,
        it.description,
        // TikTok expects spaced values ("in stock" / "out of stock") or "preorder".
        it.availability === "in_stock"
          ? "in stock"
          : it.availability === "preorder"
            ? "preorder"
            : "out of stock",
        it.condition,
        it.price,
        it.link,
        it.imageLink,
        it.additionalImages.join(","),
        it.brand,
        it.googleProductCategory,
        it.productType,
        it.size,
        it.color,
        it.gender,
        it.ageGroup,
        it.material,
        it.gtin,
        it.mpn,
      ]),
    );
  }
  return lines.join("\n");
}

export const FEED_CACHE_HEADERS = {
  // Merchant prices must be checked on every read; the content-derived ETag still saves unchanged bodies.
  "Cache-Control": "public, max-age=0, s-maxage=0, must-revalidate",
};

/** Fast, dependency-free hash \u2014 enough to key ETag on catalog content. */
function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

function itemFullSignature(i: FeedItem): string {
  return [
    i.id,
    i.itemGroupId,
    i.title,
    i.description,
    i.link,
    i.imageLink,
    (i.additionalImages || []).join(";"),
    i.availability,
    i.availabilityDate ?? "",
    i.price,
    i.condition,
    i.brand,
    i.productType ?? "",
    i.googleProductCategory ?? "",
    i.size ?? "",
    i.color ?? "",
    i.gender ?? "",
    i.ageGroup ?? "",
    i.material ?? "",
    i.sizeSystem ?? "",
    i.sizeType ?? "",
    i.gtin ?? "",
    i.mpn ?? "",
    i.identifierExists === undefined ? "" : String(i.identifierExists),
  ].join("\x1f");
}

/**
 * Deterministic ETag + Last-Modified derived from the resolved feed items.
 * Weak ETag so intermediaries may vary transfer encoding (gzip) without
 * breaking `If-None-Match`.
 *
 * Covers the COMPLETE serialized output so changes to any served field
 * (title, description, price, availability, size, color, gtin, mpn, etc.)
 * immediately invalidate the ETag.
 */
export function feedMeta(
  items: FeedItem[],
  variant: string,
  body?: string,
): {
  etag: string;
  lastModified: string;
} {
  let latest = 0;
  for (const it of items) {
    if (it.updatedAt) {
      const t = Date.parse(it.updatedAt);
      if (Number.isFinite(t) && t > latest) latest = t;
    }
  }
  const lastModifiedDate = latest > 0 ? new Date(latest) : new Date(0);
  let contentHash: string;
  if (typeof body === "string") {
    contentHash = fnv1a(body);
  } else if (variant === "google-xml") {
    contentHash = fnv1a(toGoogleXml(items));
  } else if (variant === "meta-csv") {
    contentHash = fnv1a(toMetaCsv(items));
  } else if (variant === "tiktok-csv") {
    contentHash = fnv1a(toTikTokCsv(items));
  } else {
    contentHash = fnv1a(items.map(itemFullSignature).join("\n"));
  }

  const sig = `${variant}:${items.length}:${latest}:${contentHash}`;
  return {
    etag: `W/"${fnv1a(sig)}-${items.length}"`,
    lastModified: lastModifiedDate.toUTCString(),
  };
}

/**
 * Returns a 304 Response when the client's conditional headers match,
 * otherwise null (caller renders the body). Honors both `If-None-Match`
 * and `If-Modified-Since`.
 */
export function notModifiedResponse(
  request: Request,
  etag: string,
  lastModified: string,
  variant?: string,
): Response | null {
  const isDev = process.env.NODE_ENV !== "production";
  const tag = variant ? `[store-feed:${variant}]` : "[store-feed]";
  const inm = request.headers.get("if-none-match");
  if (inm) {
    const hit = inm.split(",").some((t) => t.trim() === etag);
    if (hit) {
      if (isDev) console.log(`${tag} 304 (If-None-Match hit) etag=${etag}`);
      return new Response(null, {
        status: 304,
        headers: { ETag: etag, "Last-Modified": lastModified, ...FEED_CACHE_HEADERS },
      });
    }
    if (isDev) console.log(`${tag} ETag mismatch: client=${inm.trim()} server=${etag}`);
  }
  const ims = request.headers.get("if-modified-since");
  if (ims) {
    const since = Date.parse(ims);
    const mod = Date.parse(lastModified);
    if (Number.isFinite(since) && Number.isFinite(mod) && mod <= since) {
      if (isDev) console.log(`${tag} 304 (If-Modified-Since) lastModified=${lastModified}`);
      return new Response(null, {
        status: 304,
        headers: { ETag: etag, "Last-Modified": lastModified, ...FEED_CACHE_HEADERS },
      });
    }
    if (isDev)
      console.log(`${tag} Last-Modified mismatch: since=${ims} lastModified=${lastModified}`);
  }
  if (isDev) console.log(`${tag} 200 (fresh body) etag=${etag}`);
  return null;
}
