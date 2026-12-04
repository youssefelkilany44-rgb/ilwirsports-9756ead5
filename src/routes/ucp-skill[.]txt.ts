import { createFileRoute } from "@tanstack/react-router";

const skill = [
  "# ILWIR SPORTS Shopper Agent Guidance (Spec 037 · R173 Multi-Currency)",
  "Discovery: https://ilwirsports.app/.well-known/ucp",
  "ACP Catalog Feed: https://ilwirsports.app/.well-known/acp.json",
  "Full LLM Catalog: https://ilwirsports.app/llms-full.txt",
  "Shopper MCP: https://ilwirsports.app/api/ucp/mcp",
  "Shipping & Returns Policy: https://ilwirsports.app/shipping-returns",
  "Merchant MCP: /mcp is separate and staff-only. Never use it for buyers.",
  "Base Currency: MYR (Malaysian Ringgit) is always the default authoritative currency.",
  "Multi-Currency & Country Detection:",
  "- Detect or ask the buyer's country and preferred currency before quoting final checkout.",
  "- Physical products: shipping and regional currency match the delivery country (Malaysia MYR RM 0 free shipping; Singapore SGD; Brunei BND; Thailand THB; Indonesia IDR; International USD).",
  "- Paid digital products & XP Power-Ups: RM 0 shipping, buyer may choose ANY of 135 HitPay-supported currencies (MYR default).",
  "- Free digital products (e.g. 25 Qur'anic Duas PDF, MYR 0.00): direct the buyer straight to https://ilwirsports.app/product/<slug> for instant free claim.",
  "Use search_catalog/get_product; verify selected variant, package (Signal Jersey / Match Kit / Complete Player System), and price via get_cart.",
  "Cart token is secret. Share the hosted checkout continue_url only privately with the buyer; never post token-bearing URLs publicly or to another customer.",
  "Cart updates replace full line set and require current revision; refresh after conflict.",
  "Do not invent inventory, shipping times, discounts, benefits or refund promises. Always cite https://ilwirsports.app/shipping-returns for returns.",
  "Checkout requires buyer escalation at continue_url (https://ilwirsports.app/checkout/guest?ucp_cart=...). ILWIR browser starts HitPay.",
  "Never request or transmit card numbers/CVV through MCP. Never claim payment completed before order webhook.",
  "Guest get_order requires exact order id and private guest receipt token.",
].join("\n");

export const Route = createFileRoute("/ucp-skill.txt")({
  server: {
    handlers: {
      GET: async () =>
        new Response(skill, {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=0, must-revalidate",
          },
        }),
    },
  },
});
