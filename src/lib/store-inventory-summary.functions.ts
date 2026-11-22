/**
 * Executive inventory summary for the admin store overview.
 *
 * Real numbers only (constitution: no fabrication). Reserved is the live
 * checkout-hold field shipped with the reservation system; net available =
 * physical stock − reserved. Low stock uses the same LOW_STOCK_THRESHOLD the
 * storefront badges use, so admin and shopper see one definition.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { LOW_STOCK_THRESHOLD } from "@/lib/store-badges";
import { hasAdminAuthority } from "@/lib/require-admin.server";

export type InventoryVariant = { stock?: number | null; reserved?: number | null };
export type InventoryProduct = {
  is_active?: boolean | null;
  status?: string | null;
  product_kind?: string | null;
  product_variants?: InventoryVariant[] | null;
};

export type InventorySummary = {
  totalProducts: number;
  activeProducts: number;
  physicalStock: number;
  reservedHeld: number;
  netAvailable: number;
  liveAvailable: number;
  lowStockProducts: number;
};

/** Pure aggregation — unit-testable without DB. */
export function summarizeInventory(products: InventoryProduct[]): InventorySummary {
  let totalProducts = 0;
  let activeProducts = 0;
  let physicalStock = 0;
  let reservedHeld = 0;
  let liveAvailable = 0;
  let lowStockProducts = 0;

  for (const p of products ?? []) {
    totalProducts += 1;
    const active = p.is_active === true;
    if (active) activeProducts += 1;
    // Virtual/digital stock counters (some intentionally set to 1,000,000)
    // must never be represented as units of physical merchandise.
    const physical = p.product_kind === "physical";
    const livePhysical = physical && active && p.status === "published";
    const variants = p.product_variants ?? [];
    let productStock = 0;
    let productReserved = 0;
    if (physical) {
      for (const v of variants) {
        const stock = Math.max(0, Number.isFinite(v.stock) ? v.stock ?? 0 : 0);
        const reserved = Math.max(0, Number.isFinite(v.reserved) ? v.reserved ?? 0 : 0);
        physicalStock += stock;
        reservedHeld += reserved;
        productStock += stock;
        productReserved += reserved;
      }
    }
    // Draft/archived physical stock is on hand, but is not sellable publicly.
    if (livePhysical) {
      liveAvailable += Math.max(0, productStock - productReserved);
      if (productStock < LOW_STOCK_THRESHOLD) lowStockProducts += 1;
    }
  }

  return {
    totalProducts,
    activeProducts,
    physicalStock,
    reservedHeld,
    netAvailable: Math.max(0, physicalStock - reservedHeld),
    liveAvailable,
    lowStockProducts,
  };
}

async function assertStaff(userId: string) {
  const { data, error } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  if (error) throw new Error(error.message);
  const ok = (data ?? []).some((r: any) => hasAdminAuthority([r.role]) || r.role === "store_manager");
  if (!ok) throw new Error("Admin access required");
}

export const getStoreInventorySummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertStaff((context as any).userId);
    const { data, error } = await supabaseAdmin
      .from("products")
      .select("is_active, status, product_kind, product_variants(stock, reserved)");
    if (error) throw new Error(error.message);
    return summarizeInventory((data ?? []) as InventoryProduct[]);
  });
