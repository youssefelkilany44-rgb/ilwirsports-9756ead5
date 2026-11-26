import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertStaff, STORE_WRITE_ROLES } from "@/lib/staff-guard.server";
import { readVerifiedMediaAsset } from "./media-library.server";
import {
  productMediaSlotIdSchema,
  productMediaSlotRequest,
  productMediaSlotReceiptInput,
  productMediaSlotReceiptSchema,
  productMediaSlotStateSchema,
  productMediaSlotPreviewSchema,
  productMediaSlotConfirmSchema,
  type ProductMediaSlotRequest,
} from "./product-media-slots";
import { safeThemeMedia } from "./homepage-theme";
import {
  issueConfirmToken,
  verifyConfirmTokenEnvelope,
  fingerprintConfirmState,
} from "@/lib/mcp/tools/_confirm-token";
import { canonicalJson } from "./mutation-protocol.server";
import { z } from "zod";

const db = supabaseAdmin as unknown as SupabaseClient;
const TOOL = "store_product_media_slot";
const MAX = 1000;
const fail = (error: unknown) => {
  if (error) throw new Error("Product media slot storage unavailable.");
};
const fp = (r: ProductMediaSlotRequest) => fingerprintConfirmState(canonicalJson(r));
const variantId = (slot: string) => (slot.startsWith("variant:") ? slot.slice(8) : null);
async function staff(actor: string) {
  await assertStaff(actor, STORE_WRITE_ROLES);
}

function completeRows(
  result: { data: unknown; error: unknown; count: number | null },
  productId: string,
) {
  fail(result.error);
  if (
    !Array.isArray(result.data) ||
    result.data.length !== result.count ||
    result.data.length > MAX
  )
    throw new Error("Complete media slot state unavailable.");
  return result.data.map((row) => {
    const { product_id, ...rest } = z
      .object({ product_id: z.string().uuid() })
      .passthrough()
      .parse(row);
    if (product_id !== productId) throw new Error("Media slot scope mismatch.");
    return rest;
  });
}
export async function getProductMediaSlots(actor: string, productId: string) {
  await staff(actor);
  productMediaSlotIdSchema.parse({ productId });
  const [p, g, v, s] = await Promise.all([
    db.from("products").select("id,title,slug,status").eq("id", productId).maybeSingle(),
    db
      .from("product_images")
      .select("product_id,id,url,alt,position", { count: "exact" })
      .eq("product_id", productId)
      .order("position")
      .order("id")
      .range(0, MAX - 1),
    db
      .from("product_variants")
      .select("product_id,id,size,color,sku", { count: "exact" })
      .eq("product_id", productId)
      .order("id")
      .range(0, MAX - 1),
    db
      .from("store_product_media_slots")
      .select("product_id,slot_key,asset_id,gallery_image_id,version,asset_path", {
        count: "exact",
      })
      .eq("product_id", productId)
      .order("slot_key")
      .range(0, MAX - 1),
  ]);
  fail(p.error);
  const state = productMediaSlotStateSchema.parse({
    product: p.data,
    gallery: completeRows(g, productId),
    variants: completeRows(v, productId),
    slots: completeRows(s, productId),
  });
  if (state.product.id !== productId) throw new Error("Product identity mismatch.");
  return state;
}
async function previewSource(actor: string, r: ProductMediaSlotRequest) {
  if (r.assetId) {
    const asset = await readVerifiedMediaAsset(actor, r.assetId);
    if (
      !["image/jpeg", "image/png", "image/webp", "image/gif"].includes(asset.mime) ||
      asset.id !== r.assetId
    )
      throw new Error("Choose verified public artwork.");
    return { url: asset.publicUrl, alt: asset.alt, sourceId: asset.id, sha256: asset.sha256 };
  }
  if (r.galleryImageId) {
    const { data, error } = await db
      .from("product_images")
      .select("id,product_id,url,alt")
      .eq("id", r.galleryImageId)
      .eq("product_id", r.productId)
      .maybeSingle();
    fail(error);
    const gallery = z
      .object({
        id: z.string().uuid(),
        product_id: z.string().uuid(),
        url: z.string(),
        alt: z.string().nullable(),
      })
      .strict()
      .parse(data);
    if (
      gallery.id !== r.galleryImageId ||
      gallery.product_id !== r.productId ||
      !safeThemeMedia(gallery.url) ||
      !/\.(?:jpe?g|png|webp|gif|avif)$/i.test(
        new URL(gallery.url, "https://ilwirsports.app").pathname,
      )
    )
      throw new Error("Choose approved artwork belonging to this product.");
    return { url: gallery.url, alt: gallery.alt, sourceId: gallery.id, sha256: null };
  }
  return null;
}
export async function previewProductMediaSlot(actor: string, input: unknown) {
  const r = productMediaSlotRequest.parse(input),
    state = await getProductMediaSlots(actor, r.productId);
  if (
    state.product.status === "archived" ||
    (variantId(r.slot) && !state.variants.some((v) => v.id === variantId(r.slot)))
  )
    throw new Error("Product or variant unavailable.");
  const current = state.slots.find((s) => s.slot_key === r.slot);
  if ((current?.version ?? 0) !== r.expected) throw new Error("Media slot changed. Reload.");
  const source = await previewSource(actor, r);
  const request = { ...r, sourceKey: source?.sha256 ?? source?.url ?? null };
  return productMediaSlotPreviewSchema.parse({
    request,
    before: current ?? null,
    source,
    token: issueConfirmToken({
      actorId: actor,
      tool: TOOL,
      target: r.productId,
      fingerprint: fp(request),
    }),
  });
}
function dbRequest(r: ProductMediaSlotRequest) {
  return {
    product: r.productId,
    slot: r.slot,
    variant: variantId(r.slot),
    expected: r.expected,
    asset: r.assetId,
    gallery: r.galleryImageId,
    source: r.sourceKey,
  };
}
function checkReceipt(raw: unknown, r: ProductMediaSlotRequest) {
  const receipt = productMediaSlotReceiptSchema.parse(raw);
  const s = receipt.slot;
  if (
    receipt.requestId !== r.requestId ||
    s.product_id !== r.productId ||
    s.slot_key !== r.slot ||
    s.variant_id !== variantId(r.slot) ||
    s.asset_id !== r.assetId ||
    s.gallery_image_id !== r.galleryImageId ||
    s.version !== r.expected + 1 ||
    (s.asset_path !== null &&
      (!r.sourceKey || !s.asset_path.startsWith("library/" + r.sourceKey + ".")))
  )
    throw new Error("Media slot receipt mismatch.");
  return receipt;
}
const priorSchema = z
  .object({
    actor: z.string().uuid(),
    product_id: z.string().uuid(),
    request: z.unknown(),
    result: z.unknown(),
  })
  .strict();
async function ownPrior(actor: string, productId: string, requestId: string) {
  const { data, error } = await db
    .from("store_product_media_slot_receipts")
    .select("request,result,actor,product_id")
    .eq("request_id", requestId)
    .eq("actor", actor)
    .eq("product_id", productId)
    .maybeSingle();
  fail(error);
  if (!data) return null;
  const prior = priorSchema.parse(data);
  if (prior.actor !== actor || prior.product_id !== productId)
    throw new Error("Media slot receipt scope mismatch.");
  return prior;
}
async function withState(actor: string, r: ProductMediaSlotRequest, raw: unknown) {
  return productMediaSlotConfirmSchema.parse({
    receipt: checkReceipt(raw, r),
    state: await getProductMediaSlots(actor, r.productId).catch(() => null),
  });
}
export async function confirmProductMediaSlot(actor: string, input: unknown, token: string) {
  await staff(actor);
  const r = productMediaSlotRequest.parse(input);
  if (r.sourceKey === undefined) throw new Error("Preview the exact source first.");
  const signed = verifyConfirmTokenEnvelope({
    token,
    actorId: actor,
    tool: TOOL,
    target: r.productId,
  });
  if (!signed.ok || signed.fingerprint !== fp(r))
    throw new Error("Media slot confirmation refused.");
  const prior = await ownPrior(actor, r.productId, r.requestId);
  if (prior) {
    if (canonicalJson(prior.request) !== canonicalJson(dbRequest(r)))
      throw new Error("Media slot request conflict.");
    // A verified expired approval can recover an exact committed result, never mutate.
    return withState(actor, r, prior.result);
  }
  if (signed.expired)
    throw new Error(
      "Confirmation expired; no committed receipt found. A missing receipt is not proof of failure.",
    );
  const source = await previewSource(actor, r);
  if ((source?.sha256 ?? source?.url ?? null) !== r.sourceKey)
    throw new Error("Approved artwork changed; preview again.");
  // Recheck expiry after the potentially expensive storage read; the RPC owns the
  // compare-and-set, source digest, role and exact request replay in one transaction.
  const fresh = verifyConfirmTokenEnvelope({
    token,
    actorId: actor,
    tool: TOOL,
    target: r.productId,
  });
  if (!fresh.ok || fresh.expired || fresh.fingerprint !== fp(r))
    throw new Error("Media slot confirmation expired.");
  const { data, error } = await db.rpc("mutate_store_product_media_slot", {
    p_actor: actor,
    p_product: r.productId,
    p_slot: r.slot,
    p_variant: variantId(r.slot),
    p_expected: r.expected,
    p_request: r.requestId,
    p_asset: r.assetId,
    p_gallery: r.galleryImageId,
    p_source: r.sourceKey,
  });
  fail(error);
  return withState(actor, r, data);
}
export async function getProductMediaSlotReceipt(actor: string, input: unknown) {
  await staff(actor);
  const r = productMediaSlotReceiptInput.parse(input);
  const prior = await ownPrior(actor, r.productId, r.requestId);
  if (!prior) return null;
  const raw = z
    .object({
      product: z.string().uuid(),
      slot: z.string(),
      variant: z.string().uuid().nullable(),
      expected: z.number().int(),
      asset: z.string().uuid().nullable(),
      gallery: z.string().uuid().nullable(),
      source: z.string().nullable(),
    })
    .strict()
    .parse(prior.request);
  const request = productMediaSlotRequest.parse({
    productId: raw.product,
    slot: raw.slot,
    expected: raw.expected,
    requestId: r.requestId,
    assetId: raw.asset,
    galleryImageId: raw.gallery,
    sourceKey: raw.source,
  });
  if (request.productId !== r.productId || raw.variant !== variantId(request.slot))
    throw new Error("Media slot receipt mismatch.");
  return checkReceipt(prior.result, request);
}
