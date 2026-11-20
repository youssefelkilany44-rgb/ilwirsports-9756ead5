/**
 * Spec036 R229: UNAUTHENTICATED, READ-ONLY MCP/OAuth readiness check.
 * Checks the actual public deployed route, auth discovery, PKCE and JWKS.
 * This is NOT a signed-in OAuth flow or proof that a ChatGPT connector can
 * refresh its previously stored credential. Never request or print tokens.
 */
const BASE = "https://ilwirsports.app";
const RESOURCE = BASE + "/mcp";
const PRM = BASE + "/.well-known/oauth-protected-resource";
const ISSUER = "https://mvsmlwgemeyhdeaecimf.supabase.co/auth/v1";

let passed = 0;
function assert(ok, label, detail = "") {
  if (!ok) throw new Error(label + (detail ? ": " + detail : ""));
  console.log("PASS " + label);
  passed += 1;
}
async function request(url, init = {}) {
  return fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(15_000) });
}
function protectedChallenge(response) {
  const challenge = response.headers.get("www-authenticate") ?? "";
  return response.status === 401 && /^Bearer\b/i.test(challenge) &&
    challenge.includes('resource_metadata="' + PRM + '"');
}
async function run() {
  // Check all three public transport surfaces. Invalid JWTs MUST fail
  // with a fresh challenge, not become 500 or reach the application handler.
  const getMcp = await request(RESOURCE, { headers: { Accept: "application/json,text/event-stream" } });
  assert(protectedChallenge(getMcp), "Unauthenticated GET /mcp advertises OAuth");
  const postMcp = await request(RESOURCE, {
    method: "POST",
    headers: { Accept: "application/json,text/event-stream", "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", method: "initialize", id: 1,
      params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "ilwir-readiness", version: "1" } } }),
  });
  assert(protectedChallenge(postMcp), "Unauthenticated MCP initialize denied by OAuth");
  const tools = await request(BASE + "/.mcp/list-tools");
  assert(protectedChallenge(tools), "REST tool catalog cannot be read anonymously");
  const invalid = await request(RESOURCE, { headers: { Authorization: "Bearer invalid.readiness.only" } });
  assert(protectedChallenge(invalid), "Invalid bearer rejected without 500 or token fallback");

  const metadataResponse = await request(PRM);
  assert(metadataResponse.status === 200, "Public protected-resource metadata HTTP 200");
  const metadata = await metadataResponse.json();
  assert(metadata.resource === RESOURCE && Array.isArray(metadata.authorization_servers) &&
    metadata.authorization_servers.length === 1 && metadata.authorization_servers[0] === ISSUER,
    "Canonical resource and exact Supabase OAuth issuer match");

  const issuerResponse = await request(ISSUER + "/.well-known/oauth-authorization-server");
  assert(issuerResponse.status === 200, "Supabase OAuth authorization-server metadata HTTP 200");
  const issuer = await issuerResponse.json();
  assert(issuer.issuer === ISSUER &&
    issuer.authorization_endpoint?.startsWith(ISSUER + "/oauth/") &&
    issuer.token_endpoint?.startsWith(ISSUER + "/oauth/") &&
    issuer.code_challenge_methods_supported?.includes("S256") &&
    issuer.grant_types_supported?.includes("authorization_code") &&
    issuer.grant_types_supported?.includes("refresh_token"),
    "PKCE S256, code and refresh flows advertised by real issuer");
  assert(issuer.scopes_supported?.includes("offline_access"),
    "Offline access scope discoverable for reconnect/refresh");

  const jwksResponse = await request(ISSUER + "/.well-known/jwks.json");
  assert(jwksResponse.status === 200, "Pinned Supabase JWKS HTTP 200");
  const jwks = await jwksResponse.json();
  assert(Array.isArray(jwks.keys) && jwks.keys.some(key =>
    ["EC", "RSA", "OKP"].includes(key.kty) && typeof key.kid === "string" &&
    typeof key.alg === "string"), "Public asymmetric verification key is available");

  console.log("MCP PRE-CONNECTION READINESS: " + passed + "/" + passed + " PASS");
  console.log("UNVERIFIED: signed-in OAuth authorization, refresh-token state, client tool invocation.");
}
run().catch(err => {
  console.error("MCP PRE-CONNECTION READINESS FAILED: " + err.message);
  process.exitCode = 1;
});
