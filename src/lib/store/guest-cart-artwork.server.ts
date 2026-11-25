import { getPublicStoreClient } from "@/lib/store-public-client.server";
import {
  PUBLIC_PRODUCTS_VIEW,
  PUBLIC_PRODUCT_VARIANTS_VIEW,
  PUBLIC_PRODUCT_IMAGES_VIEW,
  PUBLIC_IMAGE_COLUMNS,
} from "@/lib/store-public-catalogue.server";
import { readPublicMediaSlots } from "./product-media-slots-reader.server";
import { GuestCartArtworkRequestSchema, projectGuestCartArtwork } from "./guest-cart-artwork";

const PRODUCT_ARTWORK_COLUMNS =
  "id,slug,title,product_kind,thumb_url,video_url,video_poster_url,primary_media";

/** Anonymous public-view projection. No order/cart token or privileged client is accepted. */
export async function readGuestCartArtwork(
  variantIds: readonly string[],
  publicClient = getPublicStoreClient(),
) {
  const ids = [...new Set(GuestCartArtworkRequestSchema.parse({ variantIds }).variantIds)];
  if (!ids.length) return [];
  const variants = await publicClient
    .from(PUBLIC_PRODUCT_VARIANTS_VIEW)
    .select("id,product_id,size,color")
    .in("id", ids)
    .limit(20);
  if (variants.error) throw new Error("Public artwork is temporarily unavailable.");
  const rows = (variants.data ?? []).filter(
    (row) => typeof row.id === "string" && ids.includes(row.id.toLowerCase()),
  );
  const productIds = [
    ...new Set(rows.flatMap((row) => (typeof row.product_id === "string" ? [row.product_id] : []))),
  ];
  if (!productIds.length) return [];
  const [products, images, slots] = await Promise.all([
    publicClient
      .from(PUBLIC_PRODUCTS_VIEW)
      .select(PRODUCT_ARTWORK_COLUMNS)
      .in("id", productIds)
      .limit(20),
    publicClient
      .from(PUBLIC_PRODUCT_IMAGES_VIEW)
      .select(PUBLIC_IMAGE_COLUMNS)
      .in("product_id", productIds)
      .order("product_id")
      .order("position")
      .order("id")
      .limit(400),
    readPublicMediaSlots(publicClient, productIds, {
      slotKeys: [
        "cart",
        "primary",
        "digital_cover",
        ...ids.map((variantId) => "variant:" + variantId),
      ],
      // Three global fallback slots per product + twenty selected variants, plus overflow.
      maxRows: 81,
    }),
  ]);
  if (products.error || images.error) throw new Error("Public artwork is temporarily unavailable.");
  return projectGuestCartArtwork(ids, rows, products.data ?? [], images.data ?? [], slots);
}
