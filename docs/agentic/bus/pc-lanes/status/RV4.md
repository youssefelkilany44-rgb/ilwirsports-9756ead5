# RV4 — guest review matched by verified email (owner D2)

Worktree: `D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-rv4-1027` (detached 792a0ea79).
State: implementation complete, **uncommitted**. Migration written, **not applied** (coordinator applies).

## Done

- Guest submit keeps its instant, anonymous behaviour and now also stores a SHA-256 hash of a
  browser-generated claim token (`claim_token`, optional, 32–128 chars) through a new nine-argument
  `submit_guest_session_review` overload. The eight-argument form is untouched.
- `requestGuestReviewClaim({review_id, claim_token, guest_email})` — one response `{ok:true}` for
  every outcome; sends `signInWithOtp({shouldCreateUser:false, emailRedirectTo})` only when the hashed
  email, the claim-token hash and a PUBLIC session all match. Throttled per email hash (3/h) and per
  IP (10/h) with the shared `checkRateLimit` from `src/lib/rate-limit.server.ts`.
- `claimGuestReview({review_id, claim_token})` — signed-in only; the email comes from
  `auth.admin.getUserById` and must have `email_confirmed_at`; every refusal is `claim_refused`.
- `claim_guest_session_review(p_review_id, p_user_id, p_email_hash, p_claim_token_hash)` — service
  role only, SECURITY DEFINER. Requires guest row + email hash + token hash + public session +
  `joined` participant + not host + no existing review by that account. Converts to `member`, clears
  `guest_name/guest_email_hash/ip_hash/claim_token_hash`, keeps `pending`, never sets
  `verified_attendance`, never writes `session_participants`, then calls the shipped
  `apply_review_attendance` (a pending review is `held_for_check`: no XP).
- UI: `GuestReviewClaimPanel` in the guest success state; route claims on return via
  `?claim_review=<id>` with the token from sessionStorage.
- i18n: new `src/lib/i18n/domains/sessions-review-guest.ts`, 8 keys × 7 locales, registered.

## Tests (run from the worktree root, one file per command)

| Command | Result |
|---|---|
| `node ../node_modules/vitest/vitest.mjs run src/test/023-rv4-guest-claim.pglite.test.ts` | 15/15 pass |
| `node ../node_modules/vitest/vitest.mjs run src/test/023-rv4-guest-claim-server.test.ts` | 16/16 pass |
| `node ../node_modules/vitest/vitest.mjs run src/test/023-rv4-guest-claim-ui.test.tsx` | 5/5 pass |
| `... src/test/022-rv-turnstile-guest.test.ts` | 2/2 |
| `... src/test/022-rv-review-route-submit.test.tsx` | 6/6 |
| `... src/test/022-rv-review-link.test.ts` | 7/7 |
| `... src/test/022-rv-review-ui-kinds.test.tsx` | 5/5 |
| `... src/test/023-review-form-member-xp.test.tsx` | 4/4 |
| `... src/test/023-review-claim-server.test.ts` | 26/26 |
| `... src/test/023-review-claim-wiring.test.ts` | 15/15 |
| `... src/test/i18n-domain-files-structure.test.ts` | 10/10 |
| `... src/test/guardrail-no-node-builtins-in-client-reachable.test.ts` | 10/10 |
| `... src/test/session-core-contract.test.ts` | 9/9 |
| `NODE_PATH=../phase-c-release/node_modules node scripts/verify-session-core-contract.cjs` | PASS, 39 assertions |

Negative controls (mutate → red → restore → `cmp` identical):
1. `IF NOT v_joined` → `IF false AND NOT v_joined` in the migration: 1 failed / 14 passed.
2. drop the claim-token comparison: 1 failed / 15 passed.
3. drop `!confirmedAt`: 1 failed / 15 passed.
4. remove the panel from the form: 4 failed / 1 passed.
All four restored byte-identical (md5 migration `ee80d98316c6b76c9e6e95d2d4bc144b`,
functions `f65f20240f126b367960e19c45a5adcd`, form `2c05410183834313d9af3b0ca5a2a07c`).

## Deviations / notes

- PGlite is not resolvable through the parent `node_modules`; the suite loads it by computed
  absolute path from the first node_modules root that has it (documented in the file).
- The lane's `requestGuestReviewClaim({review_id, claim_token})` signature cannot send a link without
  the address, so `guest_email` is an input. It is never stored, logged, echoed or put in a URL.
- The SQL claim function takes a fourth argument (`p_claim_token_hash`) so the token check is inside
  the transaction, not a separate read.
- `readPublicSession` does not exist; the fail-closed visibility check follows the inline pattern in
  `listPublicSessionReviews`/`getRecapPublicData`.
- "Verify the invite exists" is implemented as: the guest review row exists for that session, its
  `guest_email_hash` equals the verified account's hash, and the account holds a `joined` row.
  `session_invites` is a private-link/user invite (no email), so it is not used.

## Not done / open

- Migration not applied; `UNVERIFIED —` runtime behaviour on the live database.
- `UNVERIFIED —` Supabase `emailRedirectTo` allow-list for `/sessions/<id>/review`; OTP delivery.
- `UNVERIFIED —` Capacitor deep link to `/sessions/<id>/review` (no native change made).
- `UNVERIFIED —` 375px visual, tsc (coordinator owns), lint delta beyond my files.
- Pre-existing: `src/routes/sessions_.$sessionId.review.tsx:320` `as any` was already at HEAD:295.

## Next

Coordinator: review the diff, apply `20261026170000_guest_review_claim.sql`, run tsc.
