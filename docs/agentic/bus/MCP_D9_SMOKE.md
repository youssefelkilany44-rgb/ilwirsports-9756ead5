# MCP D9 — smoke list and connection lifetimes

Status: **§Lifetimes written (T061). §D9 smoke list NOT written (T064 open).**

## §Lifetimes — why the ILWIR MCP connector disconnects (T061)

Source: Supabase Auth, "User sessions" (https://supabase.com/docs/guides/auth/sessions), read
2026-10-28. The owner's screenshots showed callback errors on the connector; this is the mechanism
behind them.

| Fact | Value / behaviour |
|---|---|
| Access token (JWT) lifetime | **1 hour by default**; the dashboard setting is Auth → Sessions → JWT expiry. Supabase does not recommend going below 5 minutes. |
| Refresh token lifetime | Never expires on its own, but **can only be used once** — exchanging it returns a new access + refresh pair. |
| Refresh token reuse interval | **10 seconds by default.** Inside that window the same refresh token may be reused (needed for SSR and for clients that retry); Supabase does not recommend changing it. |
| Reuse outside the interval | The session is treated as terminated and **all refresh tokens for that session are revoked**. |
| Parent-token exception | Using the parent of the currently active refresh token returns the active token, so a client that missed a response is not logged out. |
| Session time-box / inactivity timeout | **Off by default**; both are Pro-plan features, set in Auth → Sessions. |
| When the limits apply | Not proactively — they are enforced on the **next refresh**. Real duration is therefore `configured timeout + JWT expiry`. |
| Cleanup | Expired sessions are deleted progressively **24 hours** after they expire. |
| Sign-out | Removes the session row; a JWT whose `session_id` no longer exists is signed out. |

### What this means for a 24/7 MCP client (ChatGPT / Claude connectors)

1. **The client must be allowed to refresh.** A connector that stores the refresh token but cannot
   complete the refresh flow will fail roughly one JWT lifetime (≤ 1 hour) after connecting — which
   matches "it worked, then the callback screen appeared".
2. **Do not run two refreshes at once.** Two tabs or a server + client sharing one refresh token can
   both spend it; outside the 10 s reuse interval that revokes the whole session. This is the most
   likely cause of a connector dying while the app is still open elsewhere.
3. **A closed callback listener is fatal for the first connect.** The OAuth redirect must land on a
   page that is still listening; the screenshots showed the listener already closed.
4. **Nothing in the app can extend these lifetimes.** They are project Auth settings, not app code.

### Owner / dashboard checklist (NOT verified by an agent)

These are read-only checks only the owner can make, in Supabase → Authentication → Sessions:

- [ ] JWT expiry value (default 1 h) — `UNVERIFIED — not read`.
- [ ] Inactivity timeout (default off) — `UNVERIFIED — not read`.
- [ ] Time-box user sessions (default off) — `UNVERIFIED — not read`.
- [ ] Single session per user (default off) — `UNVERIFIED — not read`.
- [ ] Refresh token reuse detection enabled (default on) — `UNVERIFIED — not read`.

If the connector must survive longer than an hour unattended, the fix is client-side reconnection
guidance (T060), not a longer JWT.

## §D9 smoke list — NOT WRITTEN (T064 open)

The list must cover every tool the server exposes, one call each with an expected result and the
role allowed to make it. `src/lib/mcp/tools/` holds **161 tool files** and `src/lib/mcp/index.ts`
does not carry a flat name registry, so the list has to be generated from the registration surface
rather than hand-written.

Next step: enumerate the registered tool names from the MCP server entry (the module that builds the
tool map), emit one row per tool with `name · role · one safe read call · expected shape`, and mark
mutating tools as "preview only — never confirm in a smoke run".
