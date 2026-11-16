# Spec036 R180 — A181 social suggestions account identity and readable controls

## Why this slice
On /chats, `PeopleYouMightKnowRail` used an unscoped `["people-you-might-know"]` query key with a **5-minute staleTime** while its suggestion feed is personalized and auth-protected. Logging out of account A and into account B in the same mounted app could briefly expose cached A recommendations under B. Its local `requested`/`dismissed` Set values also belonged to the component rather than an account. `FriendRequestsCard` already used an actor-scoped query for incoming requests, but accepting a request did not invalidate the recommendations. The icon-only response buttons were 36px physical targets with ambiguous repeated labels.

## Implemented
- Pure `peopleSuggestionsQueryKey(uid)` helper; the suggestion rail now gates on a resolved `useUserId` and remounts a keyed child for each uid. No suggestions are shown while identity is absent, and local requested/dismissed state cannot travel between accounts.
- Wrap recommendation **reads and connect mutations** with existing `readForSessionActor(uid,...)` race protection, discarding late results after auth switches; keep server-side auth middleware/RLS unchanged.
- Invalidate only the current member's suggestions after accepted/declined friend request and when sending a new request. Use sanitized technical-error messaging.
- Friend accept/decline controls are real 44px targets with contextual screen-reader labels; suggestion dismiss, profile and connect controls have unique descriptive names. No redesign of brand visual language or disruptive social changes.

## Tests / audit
- [x] Targeted 28/28 tests in four files, including actor race, null-contract rail and new A181 cache helper/source checks.
- [x] Read-only production DB: **zero** `pg_publication_tables` entries for `public.friendships` (not configured in `supabase_realtime` or any other publication at snapshot); do NOT add a client listener that silently receives no events or claim live friend requests work.
- [x] Guidance: TanStack Query recommends including variables that uniquely describe data in query keys: https://tanstack.com/query/latest/docs/framework/react/guides/query-keys. Supabase confirms Postgres Changes require explicit publication and RLS-safe delivery: https://supabase.com/kb/troubleshooting/realtime-postgres-changes-troubleshooting.
- [ ] Protected 8GB TypeScript/main guard, reviewed PR merge, Lovable exact SHA/deploy header, signed-in 320/375/505 mobile visual acceptance.
- [ ] A181 remaining: test add/accept/decline/block/unfriend with two **authorized QA** accounts; design private, RLS-safe realtime/fallback for `friendships`, verify Requests badge via live devices. No testing with production stranger accounts, real messages, or unreviewed table publication.
- [ ] A182 overall chats and membership cross-device completion, admin support push/email device receipt remain separate OPEN groups.

This is a narrow continuation of owner annotation **A181**, not a new owner annotation; Spec036 count remains A001–A182.
- Validate the actual `requestFriend` server result before showing success (pending/accepted only). If an existing incoming request was accepted, show **Connected**, not a false **Request sent**; a failed/unrecognised result is not stored as a successful pending request. No other friendship mutation was introduced.
