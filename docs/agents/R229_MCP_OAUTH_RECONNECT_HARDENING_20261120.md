# Spec036 R229 — ILWIR MCP OAuth reconnect hardening (20 Nov 2026 MYT)

## Evidence and root-cause boundary
1. Real current ChatGPT `ilwirsports17.echo`, `admin_article_agent_status`, and `admin_article_editorial_overview` returned generic internal tool failures. In the private `mcp_tool_calls` database, 7 tool calls succeeded on Nov 18, last 09:04 UTC, **zero handler receipts after**. This is consistent with (but does not prove) stale OAuth/client binding, failed refresh, registration drift, upstream gateway failure or a transport-level pre-handler denial. Do not invent the exact root cause.
2. The real custom-domain `/mcp` endpoint responded with HTTP 401 OAuth `WWW-Authenticate` challenge (not a 500); anonymous GET and POST initialization and private REST catalog all denied. Invalid bearer also denied 401. OAuth protected-resource metadata 200: exact `https://ilwirsports.app/mcp`, issuer `https://mvsmlwgemeyhdeaecimf.supabase.co/auth/v1`. Supabase authorization-server metadata 200 advertises code+refresh grants, PKCE S256, `offline_access`. JWKS 200 with 1 EC ES256 signing key. This tests discovery and denial **only**, not valid OAuth or refresh.
3. Committed SDK `@lovable.dev/mcp-js` 0.20.0 documents optional `resource`, `jwksUri` and `requireOAuthClientClaim` controls. Both SDK and OpenAI OAuth guidance forbid accepting arbitrary browser JWTs or disabling issuer/client/audience verification to make a connector pass.

## Scoped hardening
- Explicit canonical resource `https://ilwirsports.app/mcp` independent of Lovable alias/Host header; direct issuer and fixed Supabase JWKS URL (allows JWKS key rotation; removes a discover-metadata network dependency on every fresh verifier instance).
- Explicit `acceptedAudiences: "authenticated"` and `requireOAuthClientClaim: true`. Expired, invalid, copied non-OAuth session tokens remain forbidden. No widening of clock skew, scopes or origins.
- MCP server wire version `0.1.1`; regenerate the **entire** committed `.lovable/mcp/manifest.json` using the installed SDK's Vite extractor under the known public `VITE_SUPABASE_PROJECT_ID`. Same **165 tools**, 0 duplicate names, no added write authority or redacted secrets.
- New script `node scripts/qa/036-mcp-oauth-readiness.mjs` checks eleven real anonymous production boundary conditions, including absent/invalid bearer, exact resource discovery, issuer PKCE S256, refresh + offline scopes, signing-key availability. It never signs in, calls a paid provider or mutates a user/store/session record. Failures return nonzero; printed evidence excludes tokens.

## Phase gates
- [x] Baseline real production transport OAuth/JWKS test: 11/11 PASS.
- [x] Focused Vitest: R229 + existing MCP manifest + echo + telemetry + Article Agent MCP 21/21 PASS.
- [x] Corrected one pre-existing Article Agent MCP test whose stale `.eq(last_action,owner_priority)` assertion contradicted the already-merged R227 `.in(last_action,[owner_priority,product_published])` behavior. **Test-only** change, no editor/article write.
- [ ] Full committed 8GB TypeScript, security and pre-push guard; reviewed no-force GitHub PR; exact Lovable SHA source import.
- [ ] Deploy ONCE and verify exact `x-deployment-id`, public challenge, new metadata + complete 11/11 live readiness after publication.
- [ ] **User reconnection needed** to test OAuth state. Once deployed, reconnect ILWIR SPORTS in ChatGPT and invoke `echo` then read-only `admin_article_agent_status`, confirming successful `mcp_tool_calls` receipts. No assistant can renew the user's stale ChatGPT connector OAuth tokens from an app code change; cannot mark authenticated call green until it actually succeeds.
- [ ] When a fresh reconnect still fails, capture a **redacted error code** from client connector transport and Lovable worker function logs, check OAuth DCR client registration and requested `offline_access` without exposing any access/refresh token, and escalate to provider support if the failure is upstream.

## Cross-workstream notes
- GitHub Actions hosted CI jobs still end failure with null steps/logs before runner dispatch; see issue #30. A local guard PASS is not hosted CI PASS, and no billing authorization was given.
- GA4 event names appear in source but confirmed join/host key-event configuration absent; external property admin permission is needed for safe update.
- Article Brain new genuine product event / next-day JSON reliability, Google indexing, GEO and AdSense remain independently open.
- No live payments, users, bookings, catalog, email, OAuth registrations or customer data changed.

## Authoritative references
- Bundled `node_modules/@lovable.dev/mcp-js/README.md`, installed 0.20.0.
- https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization
- https://developers.openai.com/plugins/build/auth
- https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication
