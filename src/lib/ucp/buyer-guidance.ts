export const BUYER_GUIDANCE_URL="https://ilwirsports.app/skill.md";
export const BUYER_GUIDANCE = [
  "# ILWIR SPORTS — Buyer agent guidance",
  "Version 1.0.0. UCP adapter 2026-08-25; external conformance and production acceptance remain unverified.",
  "",
  "## Discover",
  "Read https://ilwirsports.app/.well-known/ucp and use https://ilwirsports.app/api/ucp/mcp. Initialize, then inspect tools/list and its current argument schemas. Every HTTP tools/call requires meta.ucp-agent.profile containing an HTTPS profile URL. The merchant/account OAuth endpoint is separate; do not use merchant write tools for shopping.",
  "",
  "## Shop safely",
  "Use search_catalog, lookup_catalog and get_product. Read actual product and variant identifiers, availability and price; do not invent stock, discounts or delivery promises.",
  "For create_cart, use cart.line_items with item.id equal to a real variant UUID and quantity, and a fresh UUID in meta.idempotency-key. Reuse that key only for the identical request.",
  "The returned cart id is a bearer secret in the standard adapter. Keep it private. get_cart reads the current cart; update_cart replaces the entire line set and requires meta.ilwir-version. On conflict refresh and obtain buyer approval for changed totals. Do not blindly retry mutations.",
  "create_checkout returns a private continue_url for buyer escalation. The browser revalidates the quote before hosted payment. Do not request card details or CVV, initiate an autonomous payment, publish token-bearing links, or claim payment success without authoritative order evidence.",
  "",
  "## Orders and recovery",
  "For get_order, provide the exact order UUID and private meta.ilwir-receipt-token for a guest, or verified signed-in account authorization. search_orders and get_my_benefits require verified account authorization; they must not expose another customer's data.",
  "If authentication, validation, stock, quote or version checks fail, stop the affected action and follow the returned error. Inspect the existing cart or order before retrying. Unsupported operations must not be simulated. No spend-request cards or autonomous payment tools are advertised.",
].join("\n")+"\n";
export function buyerGuidanceResponse(method:string,markdown:boolean){
  return new Response(method==="HEAD"?null:BUYER_GUIDANCE,{
    headers:{"Content-Type":markdown?"text/markdown; charset=utf-8":"text/plain; charset=utf-8",
      "Cache-Control":"public, max-age=120","X-Content-Type-Options":"nosniff"},
  });
}