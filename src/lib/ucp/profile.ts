/**
 * Experimental customer business profile (Spec 037).
 * Separate from staff OAuth /mcp. No merchant mutation capabilities.
 * These names and schema references are from UCP 2026-08-25.
 * Conformance against the published schema is a release gate, not implied here.
 */
const SPEC_BASE = "https://ucp.dev/2026-08-25";
const SITE = "https://ilwirsports.app";
const capability = (slug: string, schema: string) => [{
  version: "2026-08-25",
  spec: SPEC_BASE + "/specification/" + slug,
  schema: SPEC_BASE + "/schemas/" + schema,
}];
export function getIlwirUcpProfile() {
  return {
    ucp: {
      version: "2026-08-25",
      services: {
        "dev.ucp.shopping": [{
          version: "2026-08-25",
          spec: SPEC_BASE + "/specification/overview",
          transport: "mcp",
          schema: SPEC_BASE + "/services/shopping/mcp.openrpc.json",
          endpoint: SITE + "/api/ucp/mcp",
        }],
        "dev.ucp.common": [{
          version: "2026-08-25",
          spec: SPEC_BASE + "/specification/common/ask/",
          transport: "mcp",
          schema: SPEC_BASE + "/services/common/mcp.openrpc.json",
          endpoint: SITE + "/api/ucp/mcp",
        }],
      },
      capabilities: {
        "dev.ucp.shopping.catalog.search": capability("shopping/catalog/search","shopping/catalog_search.json"),
        "dev.ucp.shopping.catalog.lookup": capability("shopping/catalog/lookup","shopping/catalog_lookup.json"),
        "dev.ucp.shopping.cart": capability("shopping/cart","shopping/cart.json"),
        "dev.ucp.shopping.checkout": capability("shopping/checkout","shopping/checkout.json"),
        "dev.ucp.shopping.order": capability("shopping/order","shopping/order.json"),
        "dev.ucp.common.ask": capability("common/ask","common/ask.json"),
      },
      // Not advertising direct payment instruments: this integration uses a
      // hosted ILWIR browser handoff and HitPay outside the MCP response.
      payment_handlers: {},
    },
    implementation_status: "experimental_unverified_ucp_schema_conformance",
    shopper_guidance_url: SITE + "/ucp-skill.txt",
    shopper_skill_url: SITE + "/skill.md",
  };
}
