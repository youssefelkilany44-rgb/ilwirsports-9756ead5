import { createFileRoute } from "@tanstack/react-router";
const skill = [
"# ILWIR SPORTS Shopper Agent Guidance (Spec 037)",
"Discovery: https://ilwirsports.app/.well-known/ucp",
"Shopper MCP: https://ilwirsports.app/api/ucp/mcp",
"Merchant MCP: /mcp is separate and staff-only. Never use it for buyers.",
"Use search_catalog/get_product; verify selected variant and price via get_cart.",
"Cart token is secret. Share the hosted checkout continue_url only privately with the buyer; never post token-bearing URLs publicly or to another customer.",
"Cart updates replace full line set and require current revision; refresh after conflict.",
"Do not invent inventory, shipping times, discounts, benefits or refund promises.",
"Checkout requires buyer escalation at continue_url. ILWIR browser starts HitPay.",
"Never request or transmit card numbers/CVV through MCP. Never claim payment completed before order webhook.",
"Guest get_order requires exact order id and private guest receipt token.",
"Account orders and benefits require separately verified user authorization and are not exposed yet.",
"Shop spend-request cards and autonomous payment tools are not supported.",
"Current UCP schema conformance and production acceptance are pending.",
].join("\n");
export const Route=createFileRoute("/ucp-skill.txt" as any)({
  server:{handlers:{GET:async()=>new Response(skill,{
    headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"public, max-age=120"},
  })}},
});
