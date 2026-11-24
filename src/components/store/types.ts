import type {ProjectedMediaSlot} from "@/lib/store/product-media-slots";
import {resolveProductMedia} from "@/lib/store/product-media-resolver";
// Single source of truth for the storefront — rendered live (public) and preview (admin).
// Never fork.
export type StorefrontImage = { url: string; position: number; id?: string; alt?: string | null };

export type StorefrontVariant = {
  id: string;
  size?: string | null;
  color?: string | null;
  /** On-hand quantity. NOT what a customer can buy — see `available`. */
  stock: number;
  /**
   * Sellable units (stock - reserved), published by the server. Absent until
   * migration 20260914050000 is applied, which is why it is optional: read it
   * through `availableUnits()` in src/lib/store-availability.ts, never directly.
   */
  available?: number | null;
  price_cents?: number | null;
  sku?: string | null;
  package_id?: string | null;
  product_packages?: {
    code: string;
    title: string;
    included_items: string[];
    price_cents: number;
    campaign_eligible: boolean;
    sort: number;
  } | null;
};

export type StorefrontProduct = {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  price_cents: number;
  compare_at_price_cents?: number | null;
  currency: string;
  status?: string | null;
  // Spec 015 FR-A01: the four catalogue kinds. Kept as a string union of the
  // known values plus null so an unknown value from the database is visible
  // rather than silently coerced to "physical".
  product_kind?: "physical" | "power_up" | "digital_download" | "external_link" | null;
  /**
   * Spec 015 capability columns. Null/undefined means "use the kind default"
   * (the resolver owns the defaults); these are carried through so the PDP can
   * render the right surface without asking the server again.
   */
  fulfillment_type?: string | null;
  billing_model?: string | null;
  inventory_policy?: string | null;
  delivery_method?: string | null;
  payment_policy?: string | null;
  external_url?: string | null;
  requires_package?: boolean | null;
  free_claim_limit?: number | null;
  download_limit?: number | null;
  preorder?: boolean;
  created_at?: string | null;
  updated_at?: string | null;
  media_slots?: ProjectedMediaSlot[];
  product_images: StorefrontImage[];
  /** 512x512 WebP square thumbnail (importer pipeline). Null => fall back to the first image. */
  thumb_url?: string | null;
  product_variants?: StorefrontVariant[];
  spin_frames?: string[] | null;
  video_url?: string | null;
  video_poster_url?: string | null;
  video_aspect?: number | null;
  primary_media?: "image" | "video" | null;
  metadata?: Record<string, unknown> | null;
  pillars?: unknown;
  faq?: unknown;
  customer_input_schema?: import("@/lib/product-personalization").PublishedProductInput | null;
  /** Server-computed badges (from real data only). */
  badges?: import("@/lib/store-badges").ProductBadge[] | null;
  /** Sum of real variant.stock (nullable when unknown). */
  total_stock?: number | null;
};

export type StorefrontReview = {
  id: string;
  rating: number;
  body?: string | null;
  photo_url?: string | null;
  created_at: string;
  user_id: string;
  profiles?: { display_name?: string | null; avatar_url?: string | null } | null;
};

export type StorefrontRelated = {
  id: string;
  slug: string;
  title: string;
  price_cents: number;
  currency: string;
  product_images?: StorefrontImage[] | null;
  thumb_url?: string | null;
};

export type StorefrontSource = "live" | "preview";
export type StorefrontMode = "real" | "sandbox";

export function pickImage(p: { product_images?: StorefrontImage[] | null }): string {
  return resolveProductMedia(p).primary ?? "";
}
