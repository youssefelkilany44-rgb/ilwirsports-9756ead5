# OmniCommerce MCP baseline — 2026-11-24
- GitHub `origin/main` at R0: `34a9ffd7c40288ed359d3195bb11bd9a9414060c`.
- Source `src/lib/mcp/index.ts` `defineMcp` + generated `.lovable/mcp/manifest.json` SDK 0.20.0; 170 registered unique names, 170 described, all 170 `outputSchema:null`; 79 `readOnlyHint:true`.
- Connected ChatGPT namespaces `ilwir` and `ilwirsports` each advertise 165 tools, not 170. These namespace counts do NOT prove actual raw authenticated `tools/list` or a deployed SHA match. Working `ilwir` alias must be preserved; duplicate `ilwirsports` alias historically fails Echo.
- OAuth resource `https://ilwirsports.app/mcp` is pinned, issuer/JWKS source from Supabase with OAuth client claim required. No token copied into this audit.
- `wrapTools` rate limits 60 per user per tool per minute per Worker isolate, 25 s deadline, HMAC argument hash, safe error normalization and audit. Cross-isolate distributed limits and cancellation after timeout remain OPEN.
- Existing `admin_select` bypasses RLS and permits any non-denied public table with column redaction; generic write tools use an allowlist and admin role. Privacy audit of the generic read scope is still necessary.
- Existing buyer `/api/ucp/mcp` returns protocol `2025-06-18`, independent of merchant route. Do not advertise MCP `2026-07-28` without actual version-negotiation tests.
- Source-vs-generated manifest and authenticated remote direct client list comparison, OAuth expiration/revocation/bad audience, reconnect, role discovery, authorized tool calls and deployment proof are separate gates.
