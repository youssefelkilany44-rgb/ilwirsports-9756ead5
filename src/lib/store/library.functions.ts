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
  } | null;
  /** Current digital asset version, or null when no asset is attached yet. */
  version: number | null;
  downloadsLeft: number;
  created_at: string | null;
};

export const listMyLibrary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ items: LibraryItem[] }> => {
    const userId = (context as { userId?: string }).userId as string;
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
    if (rows.length === 0) return { items: [] };

    const productIds = Array.from(new Set(rows.map((r) => r.product_id)));

    const [{ data: products }, { data: assets }] = await Promise.all([
      db
        .from("products")
        .select("id, title, slug, product_kind, download_limit")
        .in("id", productIds),
      db
        .from("product_digital_assets")
        .select("product_id, version, is_current")
        .in("product_id", productIds)
        .eq("is_current", true),
    ]);

    const productById = new Map<string, LibraryItem["product"]>(
      ((products ?? []) as Array<NonNullable<LibraryItem["product"]>>).map((p) => [p.id, p]),
    );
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
        downloadsLeft: Number.isFinite(limit) ? Math.max(0, limit - used) : 0,
        created_at: r.created_at,
      };
    });

    return { items };
  });
