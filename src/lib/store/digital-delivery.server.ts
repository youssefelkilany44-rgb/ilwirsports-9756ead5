/**
 * Spec 015 T022 (FR-C01 / FR-C03) — digital download authorization + delivery.
 *
 * The ONLY place a signed URL for the private `store-digital` bucket is minted.
 * Every call decides, in this order:
 *
 *   1. identity  — a caller-supplied user id is NEVER trusted; the caller is
 *                  the authenticated `userId` (resolved from the bearer token by
 *                  the route) OR a guest who proves ownership with the
 *                  unguessable `orders.guest_token`.
 *   2. ownership — entitlement.user_id === caller, or guest order token match.
 *   3. status    — revoked → 410.
 *   4. limit     — downloads_used >= products.download_limit → 429.
 *   5. asset     — the current `product_digital_assets` row must exist and its
 *                  object must be signable; otherwise 404 + a deduped admin alert.
 *
 * EVERY decision against an existing entitlement writes one
 * `product_download_events` row (`allowed` + `reason`). A missing entitlement
 * id cannot be audited: `product_download_events.entitlement_id` is a FK to a
 * real row, so a probe of a random id returns 404 without an event (there is
 * nothing to attach it to) — this also keeps random-UUID probing cheap.
 *
 * Non-owner choice (stated in evidence/T022.md): the contract lists `403 not
 * owner`; this module returns **404** for a non-owner instead, so a caller
 * cannot enumerate valid entitlement ids by distinguishing "exists but not
 * yours" (403) from "does not exist" (404). The audit reason still records
 * `not_owner` so admins can see the attempt.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { notifyAdmins } from "@/lib/notify-admins.server";

/** Private bucket reached only through a server-minted signed URL. */
export const DIGITAL_BUCKET = "store-digital";

/** Already-minted legacy Storage URLs remain valid until their old expiry.
 * This 60s ceiling is not instant retroactive revocation. R201 replaces new
 * public links with an app byte proxy and an entitlement-checked one-use ticket;
 * already-open streams or copies cannot be withdrawn after delivery.
 */
export const DOWNLOAD_URL_TTL_SECONDS = 60;
/** R201 bounded server byte-delivery ceiling, shared with the private proxy. */
export const DOWNLOAD_PROXY_MAX_BYTES = 64 * 1024 * 1024;

export type DownloadDenyReason =
  | "unauthenticated"
  | "not_found"
  | "not_owner"
  | "revoked"
  | "limit_reached"
  | "asset_missing";

export type DownloadDecision =
  | { allowed: true; status: 200; url: string; expiresIn: number;
      storagePath: string; filename: string; mime: string; bytes: number }
  | { allowed: false; status: 401 | 404 | 410 | 429; reason: DownloadDenyReason };

export interface AuthorizeDownloadInput {
  entitlementId: string;
  /** Authenticated caller id — from the auth middleware/bearer token ONLY. */
  userId?: string | null;
  /** Guest proof: the unguessable token on the owning order. */
  guestToken?: string | null;
}

type EntitlementRow = {
  id: string;
  product_id: string;
  order_id: string | null;
  user_id: string | null;
  status: string | null;
  downloads_used: number | null;
};

type OrderRow = {
  id: string;
  user_id: string | null;
  guest_token: string | null;
  guest_expires_at: string | null;
};

/** Best-effort audit. Never throws into the download decision. */
async function recordEvent(args: {
  entitlementId: string;
  userId: string | null;
  allowed: boolean;
  reason: string;
}): Promise<void> {
  try {
    await (supabaseAdmin as any).from("product_download_events").insert({
      entitlement_id: args.entitlementId,
      user_id: args.userId,
      allowed: args.allowed,
      reason: args.reason,
    });
  } catch (e) {
    console.warn("[digital-delivery] audit write failed", (e as Error)?.message ?? String(e));
  }
}

/**
 * Alert admins that a paid digital product has no deliverable object. Reuses
 * the existing alert path's dedupe: a stable `dedupeKey` collapses repeated
 * attempts (webhook/route retries, a buyer refreshing) into ONE delivered
 * notification per product (unique `(user_id, dedupe_key)` on
 * `notification_history`).
 */
async function alertMissingObject(productId: string): Promise<void> {
  try {
    await notifyAdmins({
      title: "Digital download is missing its file",
      body:
        `A buyer tried to download a paid digital product but no file is ` +
        `available. Upload a new asset for product ${productId}.`,
      url: "/admin/store/products",
      dedupeKey: `store_digital_asset_missing:${productId}`,
    });
  } catch (e) {
    console.warn("[digital-delivery] admin alert failed", (e as Error)?.message ?? String(e));
  }
}

export async function authorizeDownload(
  input: AuthorizeDownloadInput,
): Promise<DownloadDecision> {
  const entitlementId = input.entitlementId;
  const userId = input.userId ?? null;
  const guestToken = input.guestToken ?? null;
  const db = supabaseAdmin as any;

  // 0. Identity is mandatory. Fail closed before touching the database.
  if (!userId && !guestToken) {
    return { allowed: false, status: 401, reason: "unauthenticated" };
  }

  // 1. Load the entitlement with the service client. Visibility is NOT the
  //    authorization: ownership is decided below from the columns.
  const { data: ent, error: entError } = await db
    .from("product_entitlements")
    .select("id, product_id, order_id, user_id, status, downloads_used")
    .eq("id", entitlementId)
    .maybeSingle();

  if (entError || !ent) {
    // No row → nothing to audit (FK). Return 404 for missing and malformed ids.
    return { allowed: false, status: 404, reason: "not_found" };
  }
  const entitlement = ent as EntitlementRow;

  // 2. Ownership. Signed-in owner, or a guest whose order carries this token.
  let owner = false;
  if (userId && entitlement.user_id && entitlement.user_id === userId) {
    owner = true;
  } else if (!entitlement.user_id && guestToken && entitlement.order_id) {
    const { data: order } = await db
      .from("orders")
      .select("id, user_id, guest_token, guest_expires_at")
      .eq("id", entitlement.order_id)
      .maybeSingle();
    const row = (order ?? null) as OrderRow | null;
    const expiresAt = row?.guest_expires_at ? Date.parse(row.guest_expires_at) : null;
    owner =
      !!row &&
      row.user_id === null &&
      typeof row.guest_token === "string" &&
      row.guest_token.length > 0 &&
      row.guest_token === guestToken &&
      (expiresAt === null || (Number.isFinite(expiresAt) && expiresAt > Date.now()));
  }

  if (!owner) {
    await recordEvent({ entitlementId, userId, allowed: false, reason: "not_owner" });
    // 404, not 403: never reveal whether another user's entitlement exists.
    return { allowed: false, status: 404, reason: "not_owner" };
  }

  // 3. Status: refund/admin revoke is terminal (active → revoked, never back).
  if (entitlement.status !== "active") {
    await recordEvent({ entitlementId, userId, allowed: false, reason: "revoked" });
    return { allowed: false, status: 410, reason: "revoked" };
  }

  // 4. Limit. The per-product cap lives on products.download_limit.
  const { data: product, error: productError } = await db
    .from("products")
    .select("id, download_limit")
    .eq("id", entitlement.product_id)
    .maybeSingle();
  if (productError || !product) {
    await recordEvent({ entitlementId, userId, allowed: false, reason: "not_found" });
    return { allowed: false, status: 404, reason: "not_found" };
  }
  const limit = Number((product as { download_limit?: number | null }).download_limit ?? 0);
  const used = Number(entitlement.downloads_used ?? 0);
  if (!Number.isFinite(limit) || limit <= 0 || used >= limit) {
    await recordEvent({ entitlementId, userId, allowed: false, reason: "limit_reached" });
    return { allowed: false, status: 429, reason: "limit_reached" };
  }

  // 5. Current asset. A product with no current asset (or an unsignable object)
  //    is a fulfilment defect → 404 + ONE deduped admin alert.
  const { data: asset, error: assetError } = await db
    .from("product_digital_assets")
    .select("storage_path, filename, mime, bytes, version")
    .eq("product_id", entitlement.product_id)
    .eq("is_current", true)
    .maybeSingle();
  const storagePath = (asset as { storage_path?: string | null } | null)?.storage_path ?? null;
  if (assetError || !storagePath) {
    await alertMissingObject(entitlement.product_id);
    await recordEvent({ entitlementId, userId, allowed: false, reason: "asset_missing" });
    return { allowed: false, status: 404, reason: "asset_missing" };
  }
  // R201: the guest and direct bearer routes now proxy private bytes. Reject
  // an unknown/oversize asset BEFORE consuming the paid download allowance.
  const assetBytes = Number((asset as { bytes?: number | null } | null)?.bytes ?? NaN);
  if (!Number.isSafeInteger(assetBytes) || assetBytes < 1 ||
      assetBytes > DOWNLOAD_PROXY_MAX_BYTES) {
    await recordEvent({ entitlementId, userId, allowed: false, reason: "asset_missing" });
    return { allowed: false, status: 404, reason: "asset_missing" };
  }

  // C2-03: `download: true` makes storage answer with Content-Disposition:
  // attachment, so the browser saves the file and the page never renders it
  // inline (that inline render is what Edge showed as "blocked" on /library).
  const { data: signed, error: signError } = await db.storage
    .from(DIGITAL_BUCKET)
    .createSignedUrl(storagePath, DOWNLOAD_URL_TTL_SECONDS, { download: true });
  const url = (signed as { signedUrl?: string | null } | null)?.signedUrl ?? null;
  if (signError || !url) {
    await alertMissingObject(entitlement.product_id);
    await recordEvent({ entitlementId, userId, allowed: false, reason: "asset_missing" });
    return { allowed: false, status: 404, reason: "asset_missing" };
  }

  // 6. Consume exactly one download. The guarded update is the arbiter of a
  //    concurrent pair: both readers may see the same `used` count, but only
  //    the winner matches a row — the loser gets 429 instead of a second
  //    signed URL (T090 review: the old code ignored the update result, so
  //    every loser still walked away with a valid URL, +1 over the limit).
  const { data: consumed, error: consumeError } = await db
    .from("product_entitlements")
    .update({ downloads_used: used + 1 })
    .eq("id", entitlementId)
    .eq("downloads_used", used)
    // Recheck status AT the atomic consumption boundary: a refund/revoke
    // arriving during private-object signing must never return a signed URL.
    .eq("status", "active")
    .select("id");
  if (consumeError || !Array.isArray(consumed) || consumed.length === 0) {
    const { data: current } = await db.from("product_entitlements")
      .select("status").eq("id", entitlementId).maybeSingle();
    if (current?.status && current.status !== "active") {
      await recordEvent({ entitlementId, userId, allowed: false, reason: "revoked" });
      return { allowed: false, status: 410, reason: "revoked" };
    }
    await recordEvent({ entitlementId, userId, allowed: false, reason: "limit_reached" });
    return { allowed: false, status: 429, reason: "limit_reached" };
  }
  await recordEvent({ entitlementId, userId, allowed: true, reason: "ok" });

  // R201: additional server-only asset metadata. The browser-facing API and
  // signed-in library fn never return storagePath or the Supabase signed URL.
  return {
    allowed: true, status: 200, url, expiresIn: DOWNLOAD_URL_TTL_SECONDS,
    storagePath,
    filename: String((asset as any).filename ?? "download"),
    mime: String((asset as any).mime ?? "application/octet-stream"),
    bytes: Number((asset as any).bytes ?? 0),
  };
}
