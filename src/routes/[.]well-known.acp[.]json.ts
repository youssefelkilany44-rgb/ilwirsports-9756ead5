/**
 * R173 — Dynamic /.well-known/acp.json (Agentic Commerce Protocol feed).
 * Authoritatively denominated in MYR (Malaysia), enable_checkout derived from public catalogue data only,
 * includes free digital products cleanly, omits bogus slug GTINs, and never caches stale edits.
 */
import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";

const CACHE_CONTROL = "public, max-age=0, s-maxage=0, must-revalidate";

function categoryForKind(kind: string, meta?: Record<string, unknown> | null): string {
  const custom = typeof meta?.product_type === "string" && meta.product_type.trim()
    ? meta.product_type.trim()
    : typeof meta?.google_product_category === "string" && meta.google_product_category.trim()
      ? meta.google_product_category.trim()
      : null;
  if (custom) return custom;
  if (kind === "digital_download") return "Digital Islamic Guide";
  if (kind === "power_up") return "Digital Account Boost";
  return "Sports Apparel";
}

export const Route = createFileRoute("/.well-known/acp.json")({
  server: {
    handlers: {
      GET: async () => {
        const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
        const { isPublicCatalogueEligible } = await import("@/lib/store-public-catalogue.server");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        try {
          const client = getPublicStoreClient();
          const [{ data: products, error: pErr }, { data: rates }] =
            await Promise.all([
              client
                .from("store_public_products")
                .select(
                  "id, slug, title, description, product_kind, billing_model, price_cents, currency, preorder, thumb_url, metadata",
                )
                .not("slug", "is", null)
                .order("sort", { ascending: true })
                .limit(200),
              supabaseAdmin
                .from("shipping_rates")
                .select("region, flat_rate_cents, free_over_cents"),
            ]);

          if (pErr) throw pErr;
          const eligible = (products ?? []).filter(isPublicCatalogueEligible);

          const items = (eligible as any[]).map((p) => {
            const meta = (p.metadata ?? {}) as Record<string, unknown>;
            const cents = Number(p.price_cents ?? 0);
            const isFree = p.billing_model === "free" || cents === 0;
            const kind = String(p.product_kind ?? "physical");
            const rawGtin = typeof meta.gtin === "string" ? meta.gtin.trim() : "";
            const validGtin = /^\d{8,14}$/.test(rawGtin) ? rawGtin : undefined;
            const imageUrl =
              typeof p.thumb_url === "string" && p.thumb_url.trim()
                ? p.thumb_url.trim()
                : "https://ilwirsports.app/icon-512.png";

            return {
              id: String(p.slug),
              sku: String(p.slug),
              ...(validGtin ? { gtin: validGtin } : { identifier_exists: false }),
              title: String(p.title),
              description: String(p.description ?? p.title).replace(/\s+/g, " ").trim(),
              link: `https://ilwirsports.app/product/${p.slug}`,
              image_link: imageUrl,
              brand: "ILWIR SPORTS",
              category: categoryForKind(kind, meta),
              product_kind: kind,
              price: `${(Math.max(0, cents) / 100).toFixed(2)} MYR`,
              price_cents: Math.max(0, cents),
              currency: "MYR",
              is_free: isFree,
              availability: p.preorder ? "preorder" : "in_stock",
              enable_search: true,
              // Derived from public catalogue data only. The PSP sandbox/live
              // mode is internal payment-stack posture and is never published
              // here; checkout creation enforces it server-side. Caveat: in
              // sandbox mode agents may attempt checkouts that then run in
              // the PSP's sandbox - accepted tradeoff per security triage
              // (one public bit beats leaking the mode itself).
              enable_checkout: true,
              checkout_url: isFree
                ? `https://ilwirsports.app/product/${p.slug}`
                : `https://ilwirsports.app/checkout/guest?product=${encodeURIComponent(String(p.slug))}`,
              return_policy_url: "https://ilwirsports.app/shipping-returns",
            };
          });

          const payload = {
            version: "1.0",
            merchant: {
              name: "ILWIR SPORTS",
              domain: "ilwirsports.app",
              country: "MY",
              currency: "MYR",
              supported_digital_currencies: 135,
              // R176: no checkout_mode/environment field here. The ACP discovery RFC
              // (rfc.discovery.md) defines no such field, and item-level
              // enable_checkout already carries the only contractual signal agents
              // use. Publishing the PSP's sandbox/live state would leak internal
              // payment-stack posture to an unauthenticated, CORS-open document.
              ucp_manifest: "https://ilwirsports.app/.well-known/ucp",
              ucp_mcp_endpoint: "https://ilwirsports.app/api/ucp/mcp",
              shipping_returns_url: "https://ilwirsports.app/shipping-returns",
            },
            shipping_rates: (rates ?? []).map((r: any) => ({
              region: r.region,
              flat_rate_myr: (Number(r.flat_rate_cents ?? 0) / 100).toFixed(2),
              free_over_myr:
                typeof r.free_over_cents === "number" && r.free_over_cents > 0
                  ? (r.free_over_cents / 100).toFixed(2)
                  : null,
            })),
            generated_at: new Date().toISOString(),
            products: items,
          };

          return new Response(JSON.stringify(payload, null, 2), {
            status: 200,
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": CACHE_CONTROL,
              "Access-Control-Allow-Origin": "*",
            },
          });
        } catch {
          return new Response(JSON.stringify({ error: "ACP feed temporarily unavailable" }), {
            status: 503,
            headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
          });
        }
      },
    },
  },
});
