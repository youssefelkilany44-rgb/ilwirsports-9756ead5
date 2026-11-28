/**
 * Spec 015 T022/T023 (FR-C04) — `listMyLibrary`.
 *
 * The server half of the "My library" page: the caller's ACTIVE entitlements,
 * newest first, joined to the product and its current asset version.
 *
 * SCOPE: this uses the service client but ALWAYS filters
 * `product_entitlements.user_id = <caller>` — so the only rows read are the
 * caller's own. No other user's entitlement, order or download count is ever
 * returned. (RLS owner-select exists too; the explicit filter makes the scope
 * auditable in one place and lets the same query carry the product/asset joins
 * the owner-scoped client cannot reach — `product_digital_assets` is staff-only
 * under RLS.)
 */
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { isReceiptIdentifier } from "@/lib/store/digital-journey-evidence";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type LibraryItem = {
  entitlementId: string;
  product: {
    id: string;
    title: string | null;
    slug: string | null;
    product_kind: string | null;
    download_limit: number | null;
    product_images?: { url: string | null; position?: number | null }[] | null;
  } | null;
  /** Current digital asset version, or null when no asset is attached yet. */
  version: number | null;
  downloadsLeft: number | null;
  /** Current asset row is attached; ticket issuance revalidates file and rights. */
  assetReady?: boolean;
  readablePdf?: boolean;
  /** This read currently scopes active-only. Kept explicit for future status contracts. */
  accessStatus?: string;
  created_at: string | null;
};

export const listMyLibrary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ viewerId: string; items: LibraryItem[] }> => {
    const userId = (context as { userId?: string }).userId;
    if (!userId) throw new Error("library_unavailable");
    const db = supabaseAdmin as any;

    const { data: entRows, error } = await db
      .from("product_entitlements")
      .select("id, product_id, downloads_used, status, created_at")
      .eq("user_id", userId)
      .eq("status", "active")
      .order("created_at", { ascending: false });
    if (error) throw new Error("library_unavailable");

    const rows = (entRows ?? []) as Array<{
      id: string;
      product_id: string;
      downloads_used: number | null;
      created_at: string | null;
    }>;
    if (rows.length === 0) return { viewerId: userId, items: [] };

    const productIds = Array.from(new Set(rows.map((r) => r.product_id)));

    const [productResult, assetResult] = await Promise.all([
      db
        .from("products")
        .select("id, title, slug, product_kind, download_limit, product_images(url, position)")
        .in("id", productIds),
      db
        .from("product_digital_assets")
        .select("product_id, version, is_current, mime, bytes")
        .in("product_id", productIds)
        .eq("is_current", true),
    ]);

    // A failed product/asset read is not an empty or exhausted allowance.
    if (productResult.error || assetResult.error) throw new Error("library_unavailable");
    const products = productResult.data ?? [];
    const assets = assetResult.data ?? [];
    const productById = new Map<string, LibraryItem["product"]>(
      ((products ?? []) as Array<NonNullable<LibraryItem["product"]>>).map((p) => [p.id, p]),
    );
    const {isReadablePdf}=await import("@/lib/store/library-reader");
    const readableByProduct=new Map<string,boolean>((assets as Array<{product_id:string;mime?:unknown;bytes?:unknown}>).map(a=>[a.product_id,isReadablePdf(a)]));
    const versionByProduct = new Map<string, number>(
      ((assets ?? []) as Array<{ product_id: string; version: number | null }>).map((a) => [
        a.product_id,
        Number(a.version ?? 0),
      ]),
    );

    const items: LibraryItem[] = rows.map((r) => {
      const product = productById.get(r.product_id) ?? null;
      const limit = Number(product?.download_limit ?? 0);
      const used = Number(r.downloads_used ?? 0);
      return {
        entitlementId: r.id,
        product,
        version: versionByProduct.get(r.product_id) ?? null,
        downloadsLeft: Number.isSafeInteger(limit) && limit > 0 && Number.isSafeInteger(used) && used >= 0
          ? Math.max(0, limit - used)
          : null,
        assetReady: versionByProduct.has(r.product_id),
        readablePdf: readableByProduct.get(r.product_id) === true,
        accessStatus: "active",
        created_at: r.created_at,
      };
    });

    return { viewerId: userId, items };
  });

/**
 * Phase C (C3) — signed-in download from "My library".
 *
 * The library button used to be a plain `<a href="/api/store/download/…">`.
 * A browser navigation carries no `Authorization` header and this app keeps the
 * Supabase session in localStorage (not cookies), so every signed-in download
 * was refused 401 by the API route. This server fn runs behind the auth
 * middleware (the client attaches the bearer token to server-fn calls), and
 * calls an atomic service-only SQL function to check ownership, active status,
 * current asset, download limit, consumption and audit in one transaction.
 * It returns a 60s one-use app-domain ticket, never a storage signed URL.
 * Redeeming that ticket re-checks CURRENT entitlement and asset status.
 *
 * Identity comes only from the middleware context — never from input.
 */
export type LibraryDownloadResult =
  | { ok: true; url: string; expiresIn: number; viewerId: string }
  | { ok: false; reason: "not_found" | "revoked" | "limit_reached" |
      "asset_missing" | "unauthenticated" | "not_owner" | "delivery_unavailable" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const getLibraryDownloadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => {
    const id = String((d as { entitlementId?: unknown } | null)?.entitlementId ?? "");
    if (!UUID_RE.test(id)) throw new Error("not_found");
    return { entitlementId: id };
  })
  .handler(async ({ data, context }): Promise<LibraryDownloadResult> => {
    const userId = (context as { userId?: string }).userId ?? null;
    if (!userId) return { ok: false, reason: "unauthenticated" };
    // R122 atomic SQL transaction: owner check + allowance precheck +
    // private ticket insert, without consuming allowance. No storage URL is leaked, and
    // a failed ticket insertion cannot accidentally consume a download.
    // Validate the destination BEFORE consuming an allowance or creating a ticket.
    const { libraryTicketOrigin } = await import("@/lib/store/library-ticket-origin.server");
    let requestUrl: string | undefined;
    try { requestUrl = getRequest()?.url; } catch { /* missing request context */ }
    const origin = libraryTicketOrigin(process.env.PUBLIC_APP_ORIGIN, requestUrl);
    if (!origin) return { ok: false, reason: "delivery_unavailable" };
    const ticketId = crypto.randomUUID();
    const issuanceStartedAt = Date.now();
    // A malformed or lost RPC envelope does not prove the transaction rolled back.
    // Never issue a second ticket to repair it: recover the same exact persisted ticket.
    let result: { allowed?: boolean; reason?: string; expires_in?: number } | null = null;
    let uncertain = true;
    try {
      const { data: claimed, error } = await supabaseAdmin.rpc(
        "issue_store_download_ticket_v2" as any,
        { p_ticket: ticketId, p_entitlement: data.entitlementId, p_user: userId },
      );
      if (!error && claimed && typeof claimed === "object") {
        result = claimed as { allowed?: boolean; reason?: string; expires_in?: number };
        uncertain = false;
      }
    } catch { /* same-ticket readback below */ }
    if (!uncertain && result?.allowed === false) {
      if (result.reason === "revoked" || result.reason === "limit_reached" || result.reason === "asset_missing" || result.reason === "delivery_unavailable")
        return { ok: false, reason: result.reason };
      return { ok: false, reason: "not_found" };
    }
    let remaining: number | null = null;
    if (!uncertain && result?.allowed === true && result.expires_in === 60) {
      remaining = 60; // fixed atomic R201 SQL contract, not a caller TTL
    } else {
      const { recoverIssuedLibraryTicket } = await import("@/lib/store/library-ticket-recovery.server");
      remaining = await recoverIssuedLibraryTicket(supabaseAdmin, ticketId, data.entitlementId, userId, issuanceStartedAt);
    }
    if (remaining === null) return { ok: false, reason: "delivery_unavailable" };
    return { ok: true, url: origin + "/api/store/ticket/" + ticketId, expiresIn: remaining, viewerId: userId };
  });

/**
 * Phase C (C4/C5) — guest receipt downloads.
 *
 * A guest (paid PDF or free claim) has no account, so "My library" cannot list
 * their file. The signed guest receipt (`/checkout/success?order_id&token`)
 * lists the order's ACTIVE entitlements here, proven by the SAME
 * `orders.guest_token` the receipt read uses. Returns only ids + titles +
 * remaining count — never another order's data. The actual download still goes
 * through `authorizeDownload` with the guest token (via the API route link).
 */
export type GuestDownloadItem = {
  entitlementId: string;
  title: string | null;
  downloadsLeft: number;
};

export type GuestDownloadResult =
  | { status: "available"; items: GuestDownloadItem[] }
  | { status: "empty" | "linked" | "expired" | "unavailable"; items: []; reason?: "rate_limited" | "not_verified" | "read_failed" };

export const listGuestOrderDownloads = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => {
    const o = (d ?? {}) as { order_id?: unknown; token?: unknown };
    const orderId = String(o.order_id ?? "");
    const token = String(o.token ?? "");
    if (!UUID_RE.test(orderId) || !UUID_RE.test(token)) throw new Error("not_found");
    return { orderId, token };
  })
  .handler(async ({ data }): Promise<GuestDownloadResult> => {
    const unavailable = (reason: "rate_limited" | "not_verified" | "read_failed"): GuestDownloadResult => ({ status: "unavailable", items: [], reason });
    try {
      const { checkRateLimit } = await import("@/lib/rate-limit.server");
      const rl = checkRateLimit("guest-downloads:" + data.orderId, { limit: 20, windowMs: 60_000 });
      if (!rl.ok) return unavailable("rate_limited");
      const db = supabaseAdmin as any;
      const { data: order, error: orderError } = await db.from("orders")
        .select("id, user_id, guest_token, guest_expires_at")
        .eq("id", data.orderId).eq("guest_token", data.token).maybeSingle();
      if (orderError) return unavailable("read_failed");
      if (!order || order.id !== data.orderId || order.guest_token !== data.token) return unavailable("not_verified");
      if (order.guest_expires_at !== null) {
        const expires = typeof order.guest_expires_at === "string" ? Date.parse(order.guest_expires_at) : NaN;
        if (!Number.isFinite(expires)) return unavailable("read_failed");
        if (expires <= Date.now()) return { status: "expired", items: [] };
      }
      if (typeof order.user_id === "string" && order.user_id) return { status: "linked", items: [] };
      if (order.user_id !== null) return unavailable("read_failed");
      const { data: ents, error: entError } = await db.from("product_entitlements")
        .select("id, product_id, downloads_used, status, user_id")
        .eq("order_id", data.orderId).eq("status", "active");
      if (entError || !Array.isArray(ents)) return unavailable("read_failed");
      if (ents.some(row => !row || row.status !== "active" || (row.user_id !== null && (typeof row.user_id !== "string" || !row.user_id)))) return unavailable("read_failed");
      // Do not leak partial guest entitlements during an account-link transition.
      if (ents.some(row => row.user_id !== null)) return { status: "linked", items: [] };
      if (!ents.length) return { status: "empty", items: [] };
      const seen = new Set<string>();
      for (const row of ents) {
        if (!isReceiptIdentifier(row.id) || seen.has(row.id.toLowerCase()) || typeof row.product_id !== "string" || !row.product_id ||
            typeof row.downloads_used !== "number" || !Number.isSafeInteger(row.downloads_used) || row.downloads_used < 0) return unavailable("read_failed");
        seen.add(row.id.toLowerCase());
      }
      const ids = [...new Set(ents.map(row => row.product_id as string))];
      const { data: products, error: productError } = await db.from("products").select("id, title, download_limit").in("id", ids);
      if (productError || !Array.isArray(products)) return unavailable("read_failed");
      const byId = new Map<string, {title: string | null; download_limit: number}>();
      for (const product of products) {
        if (!product || !ids.includes(product.id) || byId.has(product.id) ||
            (product.title !== null && typeof product.title !== "string") || typeof product.download_limit !== "number" ||
            !Number.isSafeInteger(product.download_limit) || product.download_limit < 0) return unavailable("read_failed");
        byId.set(product.id,product);
      }
      const items: GuestDownloadItem[] = [];
      for (const row of ents) {
        const product = byId.get(row.product_id);
        if (!product) return unavailable("read_failed");
        items.push({ entitlementId: row.id, title: product.title, downloadsLeft: Math.max(0, product.download_limit - row.downloads_used) });
      }
      // The endpoint still reauthorizes ownership, expiry and current asset on every download.
      return { status: "available", items };
    } catch { return unavailable("read_failed"); }
  });
