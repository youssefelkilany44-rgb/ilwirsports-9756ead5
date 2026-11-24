import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { safeStoreToolError } from "./_safe-store-error";

type Product = {
  id: string;
  title: string;
  status: string | null;
  is_active: boolean | null;
  preorder: boolean | null;
  product_kind: string | null;
};
type Variant = {
  id: string;
  product_id: string;
  stock: number | null;
  reserved: number | null;
  price_cents: number | null;
  package_id: string | null;
};
type Package = {
  id: string;
  product_id: string;
  code: string | null;
  title: string | null;
  price_cents: number | null;
};
type ShippingRate = {
  region: string;
  label: string | null;
  currency: string;
  rate_cents: number;
  free_above_cents: number | null;
};

export function summarizeStoreOperations(
  products: Product[],
  variants: Variant[],
  packages: Package[],
  rates: ShippingRate[],
) {
  const byProduct = products.map((product) => {
    const options = variants.filter((v) => v.product_id === product.id);
    const ownPackages = packages.filter((pkg) => pkg.product_id === product.id);
    const priceByPackage = new Map(ownPackages.map((pkg) => [pkg.id, pkg.price_cents]));
    const mismatches = options.filter((v) =>
      v.package_id != null && priceByPackage.has(v.package_id) &&
      v.price_cents != null && priceByPackage.get(v.package_id) != null &&
      v.price_cents !== priceByPackage.get(v.package_id)
    ).length;
    const unassignedPackages = options.filter((v) => v.package_id && !priceByPackage.has(v.package_id)).length;
    const stock = options.reduce((total, v) => total + Math.max(0, Number(v.stock) || 0), 0);
    const reserved = options.reduce((total, v) => total + Math.max(0, Number(v.reserved) || 0), 0);
    const warnings: string[] = [];
    if (options.length === 0) warnings.push("no_variants");
    if (options.length > 0 && stock === 0) {
      warnings.push(product.preorder ? "preorder_with_zero_recorded_stock" : "zero_recorded_stock");
    }
    if (reserved > stock) warnings.push("reservations_exceed_stock");
    if (mismatches) warnings.push("package_variant_price_mismatch");
    if (unassignedPackages) warnings.push("unknown_package_assignment");
    return {
      id: product.id, title: product.title, status: product.status,
      active: product.is_active === true, preorder: product.preorder === true,
      product_kind: product.product_kind, variants: options.length,
      recorded_stock: stock, recorded_reserved: reserved,
      available_units_estimate: Math.max(0, stock - reserved),
      packages: ownPackages.map((pkg) => ({ code: pkg.code, title: pkg.title, price_cents: pkg.price_cents })),
      package_price_mismatches: mismatches, unknown_package_assignments: unassignedPackages, warnings,
    };
  });
  const sortedRates = [...rates].sort((a,b) => a.region.localeCompare(b.region));
  return {
    products: byProduct,
    shipping: {
      configured_regions: sortedRates.map((r) => ({
        region: r.region, label: r.label, currency: r.currency,
        rate_cents: r.rate_cents, free_above_cents: r.free_above_cents,
      })),
      non_malaysia_regions: sortedRates.filter((r) => r.region !== "MY").map((r) => r.region),
      malaysia_only_configured: sortedRates.length > 0 && sortedRates.every((r) => r.region === "MY"),
      note: "Shipping-rate configuration only; checkout eligibility must be verified separately.",
    },
    read_only: true,
  };
}

export default defineTool({
  name: "store_operations_health",
  title: "Store: inventory, package pricing and shipping health",
  description:
    "Staff-only read-only diagnostic. Inspect real product variant stock/reservations, package price mismatches and configured shipping regions (including destinations outside Malaysia). Does not update products, stock, checkout or shipping.",
  inputSchema: {
    product_id: z.string().uuid().optional(),
    limit: z.number().int().min(1).max(25).default(10),
  },
  outputSchema: { operations_health: z.object({
    products: z.array(z.object({
      id:z.string(),title:z.string(),status:z.string().nullable(),active:z.boolean(),preorder:z.boolean(),
      product_kind:z.string().nullable(),variants:z.number().int().nonnegative(),
      recorded_stock:z.number().nonnegative(),recorded_reserved:z.number().nonnegative(),available_units_estimate:z.number().nonnegative(),
      packages:z.array(z.object({code:z.string().nullable(),title:z.string().nullable(),price_cents:z.number().nullable()})),
      package_price_mismatches:z.number().int().nonnegative(),unknown_package_assignments:z.number().int().nonnegative(),warnings:z.array(z.string()),
    })),
    shipping:z.object({configured_regions:z.array(z.object({region:z.string(),label:z.string().nullable(),currency:z.string(),rate_cents:z.number(),free_above_cents:z.number().nullable()})),non_malaysia_regions:z.array(z.string()),malaysia_only_configured:z.boolean(),note:z.string()}),
    read_only:z.literal(true),
  }) },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    try {
      const sb = supabaseServiceRole();
      let productQuery = sb.from("products")
        .select("id,title,status,is_active,preorder,product_kind")
        .order("title", { ascending: true }).limit(input.limit);
      if (input.product_id) productQuery = productQuery.eq("id", input.product_id);
      const { data: products, error: productError } = await productQuery;
      if (productError) return safeStoreToolError("store_operations_health", "read products", productError, "read_failed");
      if (input.product_id && !(products ?? []).length) return errorResult("Product not found.", "not_found");
      const ids = (products ?? []).map((p) => p.id);
      const ratePromise = sb.from("shipping_rates")
        .select("region,label,currency,rate_cents,free_above_cents").order("region").limit(50);
      if (!ids.length) {
        const { data: rates, error: rateError } = await ratePromise;
        if (rateError) return safeStoreToolError("store_operations_health", "read shipping rates", rateError, "read_failed");
        return jsonResult(summarizeStoreOperations([], [], [], (rates ?? []) as ShippingRate[]), "operations_health");
      }
      const [variantRead, packageRead, rateRead] = await Promise.all([
        sb.from("product_variants").select("id,product_id,stock,reserved,price_cents,package_id").in("product_id", ids).limit(1001),
        sb.from("product_packages").select("id,product_id,code,title,price_cents").in("product_id", ids).limit(201),
        ratePromise,
      ]);
      const failed = variantRead.error || packageRead.error || rateRead.error;
      if (failed) return safeStoreToolError("store_operations_health", "read inventory or shipping", failed, "read_failed");
      if ((variantRead.data ?? []).length > 1000 || (packageRead.data ?? []).length > 200) {
        return errorResult("Too many variants/packages for a complete report. Use product_id or a smaller limit.", "report_too_large");
      }
      return jsonResult(
        summarizeStoreOperations(
          (products ?? []) as Product[], (variantRead.data ?? []) as Variant[],
          (packageRead.data ?? []) as Package[], (rateRead.data ?? []) as ShippingRate[],
        ),
        "operations_health",
      );
    } catch {
      return errorResult("Could not read store operations health. Retry or inspect server logs.", "read_failed");
    }
  },
});
