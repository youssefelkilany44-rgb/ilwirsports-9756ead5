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
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        try {
          const client = getPublicStoreClient();
          const [{ data: products, error: pErr }, { data: rates }, fx, { data: hp }] =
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
              supabaseAdmin
                .from("hitpay_settings")
                .select("mode")
                .eq("id", 1)
                .maybeSingle(),
            ]);

          if (pErr) throw pErr;
          const eligible = (products ?? []).filter(isPublicCatalogueEligible);
          const hitpayMode = hp?.mode === "live" ? "live" : "sandbox";

          const lines: string[] = [
            "# ILWIR SPORTS — Complete Store & AI Commerce Reference (/llms-full.txt)",
            "",
            "> Official Malaysian faith-first sportswear, digital Islamic guides, and athlete XP boosts.",
            "> Storefront: https://ilwirsports.app/store",
            "> UCP Discovery: https://ilwirsports.app/.well-known/ucp",
            "> ACP Feed: https://ilwirsports.app/.well-known/acp.json",
            "> UCP MCP Endpoint: https://ilwirsports.app/api/ucp/mcp",
            "> Shipping & Returns Policy: https://ilwirsports.app/shipping-returns",
            `> Authoritative Base Currency: MYR (Malaysian Ringgit) · Checkout Mode: ${hitpayMode}`,
            "> Supported Checkout Currencies: MYR default + all 135 HitPay currencies for digital/international buyers (server FX converted from MYR).",
            "",
            "## AI Agent Checkout & Currency Guidance",
            "- Always default to **MYR** unless the buyer specifies another country or currency.",
            "- Ask or infer the buyer's country so physical shipping and local currency match automatically:",
            "  - Physical products: Malaysia (MYR, free shipping), Singapore (SGD), Brunei (BND), Thailand (THB), Indonesia (IDR), International (USD).",
            "  - Paid digital products & XP boosts: RM 0 shipping, buyer may choose ANY of 135 HitPay currencies.",
            "  - Free digital products (RM 0.00): link directly to the product page for instant free claim.",
            "- Route all checkouts through ILWIR (`https://ilwirsports.app/checkout/guest?ucp_cart=...`) so sizes (XS–6XL), packages, custom jersey printing, XP activation, and order tracking stay intact.",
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
            lines.push(`- Base Price: ${isFree ? "MYR 0.00 (FREE instant digital claim)" : fmtMyr(cents)}`);
            if (!isFree && fx?.rates) {
              const converted = FX_PREVIEW_CURRENCIES.map((code) => {
                const rate = fx.rates[code];
                if (!rate || !Number.isFinite(rate)) return null;
                return `${code} ${((cents / 100) * rate).toFixed(2)}`;
              }).filter(Boolean);
              if (converted.length) {
                lines.push(`- Indicative Multi-Currency (converted from MYR): ${converted.join(" · ")}`);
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
