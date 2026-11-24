// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const manifest=JSON.parse(readFileSync(".lovable/mcp/manifest.json","utf8"));
const index=readFileSync("src/lib/mcp/index.ts","utf8");
const get=(name:string)=>manifest.mcp.tools.find((t:any)=>t.name===name);

describe("OmniCommerce SDK-generated committed MCP manifest",()=>{
  it("keeps the canonical OAuth issuer, resource, JWKS and client-claim validation",()=>{
    expect(manifest.path).toBe("/mcp");
    expect(manifest.auth.type).toBe("oauth");
    expect(manifest.auth.resource).toBe("https://ilwirsports.app/mcp");
    expect(manifest.auth.issuer).toMatch(/^https:\/\/[a-z0-9-]+\.supabase\.co\/auth\/v1$/);
    expect(manifest.auth.jwks_uri).toBe(manifest.auth.issuer+"/.well-known/jwks.json");
    expect(manifest.auth.require_oauth_client_claim).toBe(true);
    expect(manifest.auth.accepted_audiences).toContain("authenticated");
  });
  it("matches exact source registrations and keeps the old tools",()=>{
    expect(()=>execFileSync(process.execPath,["scripts/omni-mcp-inventory.mjs","--check"],
      {encoding:"utf8",timeout:30000})).not.toThrow();
    const names=manifest.mcp.tools.map((t:any)=>t.name);
    expect(new Set(names).size).toBe(names.length);
    for(const n of ["echo","admin_select","store_manage_kit_prices",
      "store_publish_product_with_confirmation","get_my_profile",
      "omni_discover_capabilities","omni_get_workflow_guide","omni_get_error_playbook","get_tool_help","validate_tool_payload","get_my_permissions"])
      expect(names).toContain(n);
    expect(index).toContain("wrapTools([");
  });
  it("new developer tools all have machine-readable input and output schemas",()=>{
    for(const name of ["omni_discover_capabilities","omni_get_workflow_guide",
      "omni_get_error_playbook","get_tool_help","validate_tool_payload","get_my_permissions"]){
      const tool=get(name);
      expect(tool?.description?.length).toBeGreaterThan(60);
      expect(tool?.inputSchema?.properties).toBeDefined();
      expect(tool?.outputSchema?.properties?.result).toBeDefined();
      expect(tool?.annotations?.readOnlyHint).toBe(true);
    }
  });
  it("preserves no raw payment secrets and no unknown tool names",()=>{
    expect(manifest.mcp.tools.some((t:any)=>/^execute_sql$|^raw_charge$/.test(t.name)))
      .toBe(false);
    expect(JSON.stringify(manifest)).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
  });
});
