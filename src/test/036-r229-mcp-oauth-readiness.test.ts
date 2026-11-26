// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync(".lovable/mcp/manifest.json", "utf8")) as {
  version: number; sdk_version: string; path: string;
  auth: {
    type: string; issuer: string; resource: string; accepted_audiences: string[];
    jwks_uri: string; require_oauth_client_claim: boolean;
    required_scopes?: string[];
  };
  mcp: { server: { version: string }; tools: Array<{
    name: string; description: string; inputSchema: { properties: Record<string, unknown> };
  }> };
};
const mcpSource = readFileSync("src/lib/mcp/index.ts", "utf8");
const echoSource = readFileSync("src/lib/mcp/tools/echo.ts", "utf8");
const preflight = readFileSync("scripts/qa/036-mcp-oauth-readiness.mjs", "utf8");
const issuer = "https://mvsmlwgemeyhdeaecimf.supabase.co/auth/v1";

describe("Spec036 R229: MCP reconnect readiness, strict OAuth and stable resource", () => {
  it("publishes a single canonical MCP resource and pinned real Supabase issuer", () => {
    expect(manifest.version).toBe(1);
    expect(manifest.path).toBe("/mcp");
    expect(manifest.auth.type).toBe("oauth");
    expect(manifest.auth.issuer).toBe(issuer);
    expect(manifest.auth.resource).toBe("https://ilwirsports.app/mcp");
    expect(manifest.auth.jwks_uri).toBe(issuer + "/.well-known/jwks.json");
    expect(manifest.auth.issuer).not.toContain("project-ref-unset");
    expect(mcpSource).toContain('resource: canonicalMcpResource');
    expect(mcpSource).toContain('jwksUri: `${oauthIssuer}/.well-known/jwks.json`');
  });
  it("never loosens audience, client-binding or scopes to get a green probe", () => {
    expect(manifest.auth.accepted_audiences).toEqual(["authenticated", "https://ilwirsports.app/mcp"]);
    expect(manifest.auth.require_oauth_client_claim).toBe(true);
    expect(manifest.auth.required_scopes).toBeUndefined();
    expect(mcpSource).toContain('requireOAuthClientClaim: true');
    expect(mcpSource).not.toMatch(/requireOAuthClientClaim:\s*false/);
    expect(mcpSource).not.toContain('auth: undefined');
    expect(mcpSource).not.toContain('auth: null');
  });
  it("retains at least the 165 established tools across forward-compatible MCP schema refreshes", () => {
    // The checked-in SDK manifest is generated at deployment build time.
    // New tools must not make this historical, still-authoritative minimum fail.
    expect(manifest.mcp.server.version).toMatch(/^0[.]1[.][0-9]+$/);
    expect(manifest.mcp.tools.length).toBeGreaterThanOrEqual(165);
    const names = manifest.mcp.tools.map(t => t.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain("echo");
    expect(names).toContain("admin_article_agent_status");
    expect(names).toContain("host_create_session");
    expect(names).toContain("store_publish_product_with_confirmation");
    // Newly registered Agent4 adapters must be present in actual MCP source.
    // Their generated manifest availability is a separate post-build check.
    for (const tool of [
      "store_remote_health",
      "store_remote_product_receipts",
      "store_remote_import_failures",
      "store_collection_drafts",
    ]) expect(mcpSource).toContain(`./tools/${tool.replaceAll("_", "-")}`);
    for (const tool of manifest.mcp.tools) {
      expect(tool.name).toMatch(/^[a-z0-9_]+$/);
      expect(tool.description.length).toBeGreaterThan(0);
      expect(tool.inputSchema?.properties).toBeDefined();
    }
    expect(echoSource).not.toMatch(/\bfetch\(|supabaseAdmin|\bprocess\.env/);
  });
  it("pre-connection smoke checks every protected transport and OAuth discovery layer", () => {
    expect(preflight).toContain('"/mcp"');
    expect(preflight).toContain('"/.mcp/list-tools"');
    expect(preflight).toContain('"/.well-known/oauth-protected-resource"');
    expect(preflight).toContain('"/.well-known/oauth-authorization-server"');
    expect(preflight).toContain('"/.well-known/jwks.json"');
    expect(preflight).toContain('grant_types_supported?.includes("refresh_token")');
    expect(preflight).toContain('code_challenge_methods_supported?.includes("S256")');
    expect(preflight).toContain('response.status === 401');
  });
  it("remains a non-mutating anonymous test and warns about unverified signed-in calls", () => {
    expect(preflight).toContain("UNVERIFIED: signed-in OAuth authorization");
    expect(preflight).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(preflight).not.toContain("getUserById");
    expect(preflight).not.toContain("token_endpoint,");
    expect(preflight).not.toMatch(/method:\s*"(?:PUT|PATCH|DELETE)"/);
    expect(preflight).toContain('method: "initialize"');
    expect(preflight).toContain("Bearer invalid.readiness.only");
    expect(preflight).toContain('redirect: "manual"');
    expect(mcpSource).toContain('auth: auth.oauth.issuer({');
  });
});
