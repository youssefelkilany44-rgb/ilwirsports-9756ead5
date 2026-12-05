# MCP auth token TTL decision record (5 Dec 2026 MYT)

## Decision
Assistant connector OAuth tokens (ChatGPT, Claude and any future MCP client) are
treated as short-lived, user-owned credentials. The app never attempts to renew,
refresh, or repair them from code. When a connector token expires or is refused,
the product surfaces a "Reconnect" state in Settings > Connected accounts and the
recovery path is always a user-initiated reconnect.

## Why
- Token refresh belongs to the OAuth client (the assistant platform) and Supabase
  Auth, not to application code. R229 verified the issuer advertises
  code+refresh grants, PKCE S256 and `offline_access`; renewal is the client's job.
- R229 phase gate, recorded 20 Nov 2026: "No assistant can renew the user's stale
  ChatGPT connector OAuth tokens from an app code change." That boundary stands.
- Silently widening TTLs, clock skew, scopes or accepted audiences to keep old
  tokens alive was considered and rejected: both the MCP SDK and OpenAI OAuth
  guidance forbid weakening issuer/client/audience verification to make a
  connector pass.

## Consequences
- Expired/refused tokens produce the reconnect UI state and copy; no automatic
  retry loop, no silent re-auth attempt, no server-side token repair job.
- Status checks stay read-only and fail closed ("Connection status unavailable"
  rather than a guessed state).
- Any future change to token lifetime, scopes or audience rules is a security
  decision and must be recorded here before shipping.

## References
- `docs/agents/R229_MCP_OAUTH_RECONNECT_HARDENING_20261120.md`
- `src/lib/assistant-status.ts` (status -> reconnect-state mapping)
- https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization
