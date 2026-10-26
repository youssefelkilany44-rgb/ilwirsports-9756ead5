# WORKER PROMPT — lane RV4: Guest review matched by verified email (owner decision D2)

> Paste EVERYTHING below the line into one worker (Haiku 5.5, effort max, or any Claude/Codex session on the PC clone of the repo, branch `cloud/023`). One lane = one worker. Do not run lanes in parallel unless the table in `docs/agentic/bus/pc-lanes/README.md` says they are disjoint.

---

You are a worker on ILWIR SPORTS (repo = the PC clone of `youssefelkilany44-rgb/ilwirsports-9756ead5`, branch `cloud/023`).
The worktree may be SHARED with other workers: touch ONLY your allow-list. Work at maximum effort. Exact and evidence-based.
**Do not** commit, push, stage, stash, reset or checkout; do not run `tsc`, `vite build` or any install unless the lane says so
(the coordinator runs them); never call the Lovable agent; never print or write secrets; never apply migrations or run live SQL.
Read first: `AGENTS.md`, `docs/agentic/CLOUD_SESSION.md`, `docs/ai/GUARDRAILS.md`, `docs/agentic/OWNER_DECISIONS_2026-10-26.md`,
and the SESSION_BACKLOG rows named in your lane (`specs/023-session-lineup-and-clarity/SESSION_BACKLOG.md` §2 and §2b).
**Rules that break the build or the product** (violating any = rejected):
- In a `*.functions.ts` file a `*.server` module may only be imported inside a `.handler(` body. No `node:*`/`crypto`/`fs`/`path`
  in client-reachable files. `src/test/guardrail-*.test.ts` must stay green.
- Never ALTER `session_participants`; sessions/join/check-in/QR changes keep `node scripts/verify-session-core-contract.cjs` and
  `npx vitest run src/test/session-core-contract.test.ts` green (run them when the lane says CONTRACT: YES, and when in doubt).
- New SQL = new forward-only migration file, first line `SET lock_timeout = '8s';`, additive, idempotent where possible, header naming
  the purpose and a live verification SELECT. Never edit an applied migration. No TRUNCATE in refresh/cron functions.
- Never invent users, sessions, attendance, prices, XP amounts, reviews or prayer/mosque claims. HitPay stays sandbox.
- i18n: strings in all 7 locales (en, ms, ar, id, tr, ur, fr). Domain files live in `src/lib/i18n/domains/*.ts` (max 700 lines, never a
  spread inside); register a new domain file with one import + entry in `src/lib/i18n-domain-resources.ts`. Old `src/lib/i18n.tsx`
  still holds some keys (each locale has its own block). Source-text tests read via `src/test/helpers/i18n-domain-source.ts`.
- UI: mobile-first (375px is first-class), accessible (semantic HTML, labels, 44px targets, visible focus, aria-live for results),
  RTL-safe (logical properties), motion only under `motion-safe:`. Tone: disciplined, premium, respectful (Iman, Leadership, Workrate,
  Ikhlas, Respect). Generative sports visuals must show compression bottoms that fully cover the knees.
- TDD: write each test red first, then green, then a NEGATIVE CONTROL (mutate the behaviour it pins, see it go red, restore
  byte-identical, prove with `cmp`/md5). Prefer behaviour tests; say which of yours are source pins.
- New routes: do not edit `src/routeTree.gen.ts`; tell the coordinator to run `node scripts/regen-route-tree.mjs .`.
- Lint only your files: `npx eslint --fix <your files>`.
- Prefix anything you did not prove with `UNVERIFIED —`. Never claim tsc/build passed unless you ran it.

---

## YOUR LANE: RV4 — Guest review matched by verified email (owner decision D2)

Owner: "if the guest's email is an existing account that joined the session, match them… fast… secure… totally a guest or app installed on mobile." Existing guest flow: `submit_guest_session_review` (Turnstile, email SHA-256 hashed by `hashGuestEmail` in `src/lib/session-review-hash.server.ts`, IP hash, status `pending`, constraint `reviewer_kind='guest' AND reviewer_id IS NULL`), UI `SessionReviewForm` (guest branch), routes `sessions_.$sessionId.review.tsx` and `session_.$slug.review.tsx`.
DESIGN (decided; do not ask): (1) the guest still posts instantly as today. (2) After posting, the UI says (same text for everyone, no account enumeration): "Played this session with an ILWIR account? We'll email you a one-tap link to confirm it's you and count your attendance." The server fn `requestGuestReviewClaim({review_id, claim_token})` sends the sign-in link ONLY IF the hashed email matches an existing auth user (`signInWithOtp` with `shouldCreateUser:false`, `emailRedirectTo` = the review route with the review id) and ALWAYS returns the same generic response; rate-limit per email hash + IP. (3) After the user signs in through that link, the page calls `claimGuestReview({review_id})`: server derives the signed-in user's **verified** auth email (`email_confirmed_at` not null), hashes it with the same function, and requires equality with `session_reviews.guest_email_hash`; requires the user to have a `joined` participant row in that session (not waitlist, not host). (4) A new service_role-only SECURITY DEFINER SQL function `claim_guest_session_review(p_review_id uuid, p_user_id uuid, p_email_hash text)` converts the row: sets `reviewer_id`, `reviewer_kind='member'`, clears `guest_name/guest_email_hash/ip_hash`, keeps status `pending`, fixes the CHECK constraints (read the table constraints first), then calls `apply_review_attendance(p_review_id)` (idempotent). The review id alone is NOT a credential: the claim token must be unguessable and tied to the browser that created the review (store it in sessionStorage; server compares a hash stored with the review, so add a nullable `claim_token_hash` column in the new migration). (5) Mobile app installed: the review link and OTP link are normal HTTPS links; confirm the Capacitor deep-link config already opens `/sessions/<id>/review`; do not invent native work. Never show the verified tick for a claimed member review.
Files: new migration `20261026170000_guest_review_claim.sql` (forward-only; claim_token_hash column; the function; revokes), `src/lib/session-guest-claim.functions.ts` (+ a `.server.ts` helper), changes in `SessionReviewForm.tsx` guest success state + route glue, i18n (7 locales) in a new domain file `sessions-review-guest.ts`, tests: PGlite for the SQL function (wrong user, wrong email hash, waitlist, host, already claimed, double claim), unit tests for both server fns (generic response, rate limit, verified-email-only), UI test. CONTRACT: YES.

---

**Report format (final message):** `DID / EVIDENCE (red-first proofs, negative controls with counts, exact test lines) / FAILED /
BLOCKED / NOT DONE / NEXT / FILES (absolute paths) / SKILLS TABLE (only skills really loaded with the Skill tool) / self-score /10`.
