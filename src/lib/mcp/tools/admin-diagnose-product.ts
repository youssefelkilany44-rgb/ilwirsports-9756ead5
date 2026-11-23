import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, supabaseServiceRole, jsonResult, errorResult } from "./_admin";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { safeStoreToolError } from "./_safe-store-error";
import { productReadinessSignals } from "./_product-readiness";

type Check = { key: string; status: "pass" | "warn" | "fail"; note?: string };

export default defineTool({
  name: "admin_diagnose_product",
  title: "Admin: diagnose product",
  description:
    "Staff/Admin. Pass/warn/fail checklist for a product across storefront + feed readiness.",
  inputSchema: { product_id: z.string().uuid() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id }, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);

    try {
      const sb = supabaseServiceRole();
      const { data: p, error } = await sb
        .from("products")
        .select("*, product_variants(stock), product_images(id)")
        .eq("id", product_id)
        .maybeSingle();
      if (error) return safeStoreToolError("admin_diagnose_product", "load the product", error, "read_failed");
      if (!p) return errorResult("Product not found", "not_found");
      const prod: any = p;
      const stock = (prod.product_variants ?? []).reduce(
        (s: number, v: any) => s + (v.stock ?? 0),
        0,
      );
      const meta = prod.metadata ?? {};
      let hasCurrentDigitalAsset = false;
      if (prod.product_kind === "digital_download") {
        const { data: asset, error: assetError } = await sb
          .from("product_digital_assets")
          .select("id")
          .eq("product_id", product_id)
          .eq("is_current", true)
          .limit(1)
          .maybeSingle();
        if (assetError) return safeStoreToolError("admin_diagnose_product", "verify digital asset", assetError, "asset_check_failed");
        hasCurrentDigitalAsset = Boolean(asset);
      }
      const signals = productReadinessSignals(prod, stock, hasCurrentDigitalAsset);
      const checks: Check[] = [
        { key: "public_title", status: prod.title ? "pass" : "fail" },
        { key: "slug", status: prod.slug ? "pass" : "fail" },
        prod.is_active && prod.status === "published"
          ? { key: "active_and_published", status: "pass" }
          : {
              key: "active_and_published",
              status: "warn",
              note: "Not active/published — not on storefront.",
            },
        { key: "image_link", status: (prod.product_images ?? []).length > 0 ? "pass" : "fail" },
        {
          key: "price_myr",
          status: signals.validPrice ? "pass" : "warn",
        },
        {
          key: "availability",
          // Digital stock is not a physical quantity. A current private file
          // is required before claiming a downloadable product is available.
          status: signals.available ? "pass" : "warn",
          note: signals.availabilityNote,
        },
        { key: "seo_title", status: meta.seo_title ? "pass" : "warn" },
        { key: "seo_meta", status: meta.seo_description ? "pass" : "warn" },
        {
          key: "faq_honesty",
          status: !Array.isArray(prod.faq) || prod.faq.length === 0 ? "warn" : "pass",
          note: "Do not emit FAQPage JSON-LD without authored Q/A.",
        },
        {
          key: "jsonld_eligible",
          status: prod.title && prod.slug && signals.validPrice ? "pass" : "fail",
        },
      ];
      let feed_included = false;
      let feed_reason: string | null = null;
      try {
        const { loadFeedItems } = await import("@/lib/store-feed.server");
        const feed = await loadFeedItems();
        if (feed.error) return safeStoreToolError("admin_diagnose_product", "load the product feed", feed.error, "feed_failed");
        // Feed group ids are `<productId>:<packageCode>` for packaged products and
        // the bare product id otherwise, so compare the product part only.
        const productPart = (value: unknown) => String(value ?? "").split(":")[0];
        feed_included = feed.items.some((i: any) => productPart(i.itemGroupId) === product_id);
        if (!feed_included) {
          const s = (feed.skipped ?? []).find((x: any) => productPart(x.id ?? x.productId) === product_id);
          feed_reason = s?.reason ?? "Not present in feed output.";
        }
      } catch {}
      checks.push({
        key: "feed_inclusion",
        status: feed_included ? "pass" : "warn",
        note: feed_reason ?? undefined,
      });
      const summary = {
        pass: checks.filter((c) => c.status === "pass").length,
        warn: checks.filter((c) => c.status === "warn").length,
        fail: checks.filter((c) => c.status === "fail").length,
      };
      return jsonResult({ product_id, checks, summary }, "diagnosis");
    } catch (error) {
      return safeStoreToolError("admin_diagnose_product", "diagnose the product", error, "diagnose_failed");
    }
  },
});
