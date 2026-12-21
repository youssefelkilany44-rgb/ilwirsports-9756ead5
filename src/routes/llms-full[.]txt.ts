/**
 * R173 — Dynamic /llms-full.txt for AI Shopping Agents & LLMs (ChatGPT, Claude,
 * Perplexity, Gemini). Authoritative MYR base pricing + live server FX equivalents
 * across major global currencies + shipping rates + returns policy + UCP MCP guide.
 */
import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";

const CACHE_CONTROL = "public, max-age=0, must-revalidate";
const FX_PREVIEW_CURRENCIES = ["SGD", "USD", "GBP", "AUD", "SAR", "AED", "IDR", "BND", "THB"] as const;

function fmtMyr(cents: number): string {
  const n = Number.isFinite(cents) ? Math.max(0, cents) : 0;
  return `MYR ${(n / 100).toFixed(2)}`;
}

export const Route = createFileRoute("/llms-full.txt")({
  server: {
    handlers: {
      GET: async () => {
        const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
        const { isPublicCatalogueEligible } = await import("@/lib/store-public-catalogue.server");
        const { getServerFxSnapshot } = await import("@/lib/fx-rates.server");
        const { resolveQuantityBreaks } = await import("@/lib/store/quantity-breaks");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        try {
          const client = getPublicStoreClient();
          // NOTE: never expose the payment-provider mode (or any provider
          // config) in this public feed — it reveals whether checkout runs
          // in sandbox vs live, which is internal operational state.
          const [{ data: products, error: pErr }, { data: rates }, fx] =
            await Promise.all([
              client
                .from("store_public_products")
                .select(
                  "id, slug, title, description, product_kind, billing_model, price_cents, currency, preorder, external_url, metadata",
                )
                .not("slug", "is", null)
                .order("sort", { ascending: true })
                .limit(200),
              supabaseAdmin
                .from("shipping_rates")
                .select("region, flat_rate_cents, free_over_cents")
                .order("flat_rate_cents", { ascending: true }),
              getServerFxSnapshot().catch(() => null),
            ]);

          if (pErr) throw pErr;
          const eligible = (products ?? []).filter(isPublicCatalogueEligible);

          // Quantity ladders: the same resolver the product page uses, so this
          // feed states the tiers the page actually shows instead of presenting
          // the 1-set price as the product's price.
          const variantRows = eligible.length
            ? await client
                .from("store_public_product_variants")
                .select("id, product_id, sku, price_cents")
                .in("product_id", eligible.map((p: any) => p.id))
            : { data: [] as any[] };
          const variantsByProduct = new Map<string, any[]>();
          for (const v of (variantRows.data ?? []) as any[]) {
            const key = String(v.product_id);
            const list = variantsByProduct.get(key) ?? [];
            list.push({ id: String(v.id), sku: v.sku, price_cents: v.price_cents });
            variantsByProduct.set(key, list);
          }
          const qtyLabel = (qty: number) => `${qty} set${qty === 1 ? "" : "s"}`;

          const lines: string[] = [
            "# ILWIR SPORTS — Complete Store & AI Commerce Reference (/llms-full.txt)",
            "",
            "> Official Malaysian faith-first sportswear, digital Islamic guides, and athlete XP boosts.",
            "> Storefront: https://ilwirsports.app/store",
            "> UCP Discovery: https://ilwirsports.app/.well-known/ucp",
            "> ACP Feed: https://ilwirsports.app/.well-known/acp.json",
            "> UCP MCP Endpoint: https://ilwirsports.app/api/ucp/mcp",
            "> Shipping & Returns Policy: https://ilwirsports.app/shipping-returns",
            `> Authoritative Base Currency: MYR (Malaysian Ringgit)`,
            "> Supported Checkout Currencies: MYR default + all 135 HitPay currencies for digital/international buyers (server FX converted from MYR).",
            "",
            "## AI Agent Checkout & Currency Guidance",
            "- Always default to **MYR** unless the buyer specifies another country or currency.",
            "- Ask or infer the buyer's country so physical shipping and local currency match automatically:",
            "  - Physical products: Malaysia (MYR, free shipping), Singapore (SGD), Brunei (BND), Thailand (THB), Indonesia (IDR), International (USD).",
            "  - Paid digital products & XP boosts: RM 0 shipping, buyer may choose ANY of 135 HitPay currencies.",
            "  - Free digital products (RM 0.00): link directly to the product page for instant free claim.",
            "- Route all checkouts through ILWIR by appending the cart token to `https://ilwirsports.app/checkout/guest?ucp_cart={cart_id}`. Do not fetch that URL as a page: it is a checkout route, it is not crawlable, and a bare request returns an error.",
            "",
            "## Active Catalog",
          ];

          for (const p of eligible as any[]) {
            const cents = Number(p.price_cents ?? 0);
            const isFree = p.billing_model === "free" || cents === 0;
            const kind = String(p.product_kind ?? "physical");
            lines.push(`### ${p.title}`);
            lines.push(`- URL: https://ilwirsports.app/product/${p.slug}`);
            lines.push(`- Kind: ${kind}${p.preorder ? " (Preorder)" : ""}`);
            const tiers = isFree
              ? []
              : (resolveQuantityBreaks(p.metadata, variantsByProduct.get(String(p.id)) ?? [], cents) ?? []);
            const baseTier = tiers.find((t) => t.qty === 1) ?? tiers[0];
            const defaultTier = tiers.find((t) => Boolean(t.badge)) ?? baseTier;
            const baseCents = baseTier ? baseTier.priceCents : cents;
            if (tiers.length > 1) {
              const ladder = tiers
                .map((t) => {
                  const notes = [
                    t.badge ? String(t.badge) : null,
                    defaultTier && t.qty === defaultTier.qty ? "the default shown on the page" : null,
                  ].filter(Boolean);
                  return `${qtyLabel(t.qty)} ${fmtMyr(t.priceCents)}${notes.length ? ` (${notes.join(", ")})` : ""}`;
                })
                .join(" · ");
              const wasPrices = tiers
                .map((t) => (t.compareAtCents && t.compareAtCents > t.priceCents ? fmtMyr(t.compareAtCents) : null))
                .filter(Boolean);
              lines.push(`- Price ladder: ${ladder}${wasPrices.length === tiers.length ? `. Was ${wasPrices.join(" / ")}.` : "."}`);
            }
            const baseNote =
              tiers.length > 1 && baseTier && defaultTier && defaultTier.qty !== baseTier.qty
                ? ` (${qtyLabel(baseTier.qty)}; the page opens on ${qtyLabel(defaultTier.qty)} at ${fmtMyr(defaultTier.priceCents)})`
                : "";
            lines.push(
              `- Base Price: ${isFree ? "MYR 0.00 (FREE instant digital claim)" : fmtMyr(baseCents) + baseNote}`,
            );
            if (!isFree && fx?.rates) {
              const converted = FX_PREVIEW_CURRENCIES.map((code) => {
                const rate = fx.rates[code];
                if (!rate || !Number.isFinite(rate)) return null;
                return `${code} ${((baseCents / 100) * rate).toFixed(2)}`;
              }).filter(Boolean);
              if (converted.length) {
                const basis = tiers.length > 1 && baseTier ? `MYR, the ${qtyLabel(baseTier.qty)} price` : "MYR";
                lines.push(`- Indicative Multi-Currency (converted from ${basis}): ${converted.join(" · ")}`);
              }
            }
            if (p.description) {
              lines.push(`- Summary: ${String(p.description).replace(/\s+/g, " ").trim()}`);
            }
            lines.push("");
          }

          lines.push("## Shipping Rates (Physical Merchandise)");
          for (const r of (rates ?? []) as any[]) {
            const flat = fmtMyr(Number(r.flat_rate_cents ?? 0));
            const freeOver =
              typeof r.free_over_cents === "number" && r.free_over_cents > 0
                ? ` (free over ${fmtMyr(r.free_over_cents)})`
                : "";
            lines.push(`- ${r.region}: ${flat}${freeOver}`);
          }
          lines.push("- Digital Downloads, Free PDFs & XP Power-Ups: MYR 0.00 (instant digital delivery)");
          lines.push("");
          lines.push("## Returns & Support");
          lines.push("- Full policy: https://ilwirsports.app/shipping-returns");
          lines.push("- Contact & order support: https://ilwirsports.app/contact");

          return new Response(lines.join("\n") + "\n", {
            status: 200,
            headers: {
              "Content-Type": "text/plain; charset=utf-8",
              "Cache-Control": CACHE_CONTROL,
              "Access-Control-Allow-Origin": "*",
            },
          });
        } catch {
          return new Response("ILWIR SPORTS catalog temporarily unavailable.\n", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
          });
        }
      },
    },
  },
});
