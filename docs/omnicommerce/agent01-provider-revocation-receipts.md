# Agent01: provider-backed connection revocation receipts

## Change

Disconnect previously updated oauth_consents.revoked_at directly. The replacement uses the authorization provider's current-user grant operations with the same middleware-verified bearer and publishable client key. It never creates an administrative user session or uses a service-role credential for revocation.

The request carries expectedUserId and must match the independently verified subject before provider access. That value expresses the current UI intent; it is not authentication. The existing all-current-user-grants scope is preserved and the confirmation explains it.

Grant enumeration has an explicit completeness bound of 100 and 64 KiB response size. Shapes, client identities, response size and read completion are validated before deletes begin. Only the originally enumerated client IDs are selected. A provider 204 is an acknowledged revoke; a 404, timeout, lost response or malformed acknowledgement is not counted as success. A bounded readback reports remaining, newly observed or unknown grants. Partial effects remain explicit and are never converted to an all-or-nothing success.

The connection UI binds the action and completion to both the actor and current auth revision. Late results cannot overwrite another account's screen or toast. It keeps the real status reader authoritative and reports acknowledged, partial or unverified outcomes instead of forcing Not connected. Exceptions use fixed safe text, with no provider errors or token-bearing payload exposed.

## Evidence

The reviewed source is based on the actual b40 continuation. A complete call-site scan found the Connect route as the sole production caller of disconnectMcp; its input contract was updated with the server function. The existing status reader and OAuth configuration remain unchanged.

Synthetic native validation passed 68 service cases and 14 UI cases, including strict bounded provider evidence, 204 versus 404, partial/unknown outcomes, timeout/acknowledgement loss, two-caller isolation and account changes. The existing status UI passed 18/18. Initial legacy checks retained two obsolete UI expectations and one incomplete createServerFn test double. The reviewed corrections preserve all seven legacy Connect cases, add the inert inputValidator chain to the status test double and assert current actor/receipt behavior. Corrected Connect 7 plus status 32 passed; the same batch's scoped 16 and generated 5 checks produced 60/60.

Full new-file and changed-line ESLint passed with no introduced findings. Logs/receipts retain the unchanged-first failures and corrected results: agent01-revoke-original-serialized-receipt-01.json, agent01-revoke-corrected-serialized-receipt-02.json and agent01-session-lint-serialized-receipt-02.json. Tests used synthetic provider responses; no real grant, token, consent, account or money operation was performed.

## Provider semantics and limits

The installed Supabase client exposes current-user list/revoke grant APIs. Inspected upstream Supabase Auth source implements consent and client-session revocation together. The application now requests that provider operation and reports its acknowledgement, rather than treating a database flag write as proof of provider cleanup.

These inspected upstream files are primary source evidence; they are not the hosted provider's verified deployment revision:

- https://github.com/supabase/auth/blob/master/internal/api/oauthserver/handlers.go — inspected Git blob bd93f7801f0088b6e53fd8ec9190c24ea4f56960
- https://github.com/supabase/auth/blob/master/internal/api/oauthserver/authorize.go — inspected Git blob 2addacfdaa4b47e8853bfdace20ce6bef7fcbba6
- https://github.com/supabase/auth/blob/master/internal/models/oauth_consent.go — inspected Git blob 4aeeaa4bf377f056537dd34f251aad1f8aa29296
- https://github.com/supabase/auth/blob/master/internal/models/sessions.go — inspected Git blob 73211613e5be4436fa4ab8b2fb690f19021f8f60
- https://github.com/supabase/auth/blob/master/internal/tokens/service.go — inspected Git blob 6cf445cf119011a036cf8e3166329918aa91cceb

Active-grant enumeration cannot certify sessions left behind by historical consent-only writes. The inspected refresh service has session/client/rotation checks without an active-consent lookup in that path, supporting a historical-cleanup risk rather than proving a live hosted exploit. Previously issued access JWTs may remain valid until expiry. The result does not claim immediate access-token invalidation, historical session cleanup or deletion of the connector configuration in another client.

## Release acceptance

No new SQL or dependency is required. Agent05 owns integrated release and must verify the actual hosted provider behavior in an authorized connection lifecycle test, preserving the current working connection until a deliberate test plan exists. Fresh authorization, PKCE exchange, idle recovery, forced expiry, concurrent refresh, restart and deployment-change acceptance remain separate. The ongoing 24/72-hour soak is not a substitute for those cases, and elapsed milestones must come from actual observations.

Independent final review cleared the exact source pins. The exact combined TypeScript/full guard, normal feature push and deployed acceptance remain separate gates. This source checkpoint changes neither production credentials nor publication authority.
