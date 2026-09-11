# ILWIR SPORTS — FINAL CONVERGENCE LEDGER

Durable foreman for the final convergence programme. Update this file at the end
of every wave. It exists so a compacted context or a new session can resume
without repeating discovery.

Read order for a resuming agent: `AGENTS.md` → `docs/ai/RELEASE_POINTER.md` →
this ledger → the domain row you are picking up.

Status vocabulary:
`DONE_AND_PROVEN`, `CODE_REQUIRED`, `TEST_REQUIRED`, `OWNER_GATED`,
`SANDBOX_PROVIDER_REQUIRED`, `DEPLOY_REQUIRED`, `PHYSICAL_DEVICE_REQUIRED`,
`STALE_OR_SUPERSEDED`.

---

## 2026-09-11 — LANE A PROVEN: fresh HitPay sandbox purchase through callback to PAID

Runtime proof on the deployed origin `https://ilwirsports.app` (signed-out guest, 420px viewport, Playwright):

- PDP `/product/ilwir-obsidian-energy` → size M → Buy now → `/checkout/guest`.
- Server-authoritative quote rendered: subtotal MYR 79.00 + delivery MYR 10.00 + tax MYR 0.00 = MYR 89.00.
- HitPay **sandbox** drop-in opened showing MYR 89.00; paid with test card 4111 1111 1111 1111.
- Return landed on `/checkout/success?order_id=2e9c4f28-40db-4910-88fd-49ba4c600d65`, showing the sandbox test-order banner.

Database transitions (production Cloud DB):

| Evidence | Value |
|---|---|
| Order | `2e9c4f28-40db-4910-88fd-49ba4c600d65` — `status=paid`, `total_cents=8900`, `currency=MYR`, `payment_mode=sandbox`, updated `03:21:18.958Z` |
| Payment | `1d3d9e19-8b69-423d-9292-3a8ae51a2bbd` — `provider=hitpay`, `status=succeeded`, `amount_cents=8900`, `provider_ref=a2b7a83c-9403-497c-abb2-1c38850e9746` |
| Webhook | `hitpay_webhook_events` row `event_type=completed`, `payment_request_id=a2b7a83c-…`, `reference_number` = the order id, `amount=89.00`, received `03:21:15.929Z` — i.e. the callback arrived BEFORE the paid transition, so PAID was webhook-driven, not client-asserted |
| Endpoint | `POST https://ilwirsports.app/api/public/webhooks/hitpay` with an unsigned body returns `401 Invalid signature` (negative control) |

Callback source file is the flat route `src/routes/api.public.webhooks.hitpay.ts` (not a `webhooks/` folder).
Replay/idempotency is enforced by the UNIQUE `(payment_request_id, event_type)` constraint plus existing
`hitpay-webhook-idempotency-sandbox` tests; a signed replay was NOT re-fired here because `HITPAY_SALT`
is runtime-secret-only. Live-mode cutover remains untouched and owner-gated.

Deployment note: `https://ilwirsports.app/version.json` reports build `b16833e86cefa09cc3cf83be6ec0dbb06667ea94`
on branch `edit/edt-17ecdc3f…`, while canonical local/remote `main` is `84c5814e9c1550e7d72b79faac3fda8b3d0dd65d`.
The deployed origin is therefore NOT the canonical main SHA.

---

## Wave log

| Wave | Date | Scope | Outcome |
|---|---|---|---|
| 1 | 2026-09-10 | Repository truth, race-free auth reads, canonical club-chat avatar, six guardrail regressions | Landed (`e55dfd67c`) |
| 2 | 2026-09-10 | Owner SQL gate truth, signed-action store applied, ledger created | This document |
| 3 | 2026-09-10 | Five parallel read-only audits; refund CAS + audit, kicked-leave bypass, atomic kick promotion | This document |
| 4 | 2026-09-11 | Commerce + competition convergence: public Flex projections, Team controls, type-aware creation, shared session-capacity realtime | Local implementation and focused evidence complete; external provider/device/deploy proof pending |

### Wave 3 — findings that were already closed (verified, not re-fixed)

Three audit P0/P1 claims did not survive live verification. Recorded so a later
pass does not "fix" them again:

- **Anon roster UUID exposure** — `league_team_players` has zero `anon` grants
  and three authenticated-only policies live. The proposed migration
  `20260905020150_tighten_league_roster_rls.sql` is **STALE**; do not apply.
- **Self-service participant status escalation via PostgREST** — the live
  trigger `guard_session_participant_update` already restricts self-writes to
  `joined|waitlist → left` and blocks all other transitions, so a kicked user
  cannot write themselves back to `joined`.
- **`cancel_tournament_registration` enforcement** — the live function body
  enforces ownership, already-cancelled, and the 48-hour window server-side.

---

## PRIORITY 2 — Owner SQL gates (resolved this wave)

Determined against the **live schema**, not against file headers. A file named
`*_NOT_APPLIED.sql` is not evidence of live state.

| Subject | Source artifact | Live evidence | Verdict |
|---|---|---|---|
| Signed-action consumption store | `supabase/migrations/20260909_laneC_signed_action_consumptions_NOT_APPLIED.sql` | `to_regclass` was NULL; shipped `src/lib/signed-action.server.ts` claims nonces in this table and fails **closed** (`CONFIG`) without it | **WAS REQUIRED → NOW APPLIED** (additive, non-destructive) |
| Signed-action outcome semantics | `supabase/drafts/release-0910/20260910_signed_action_consumption_outcomes.DRAFT.sql` | Code writes `outcome`/`failure_code`/`failure_detail`/`completed_at` | **SUPERSEDED** — folded into the single applied forward migration; do not apply the draft separately |
| Kicked-user session reactivation | `supabase/migrations/20260909120000_join_session_no_kicked_reactivation_NOT_APPLIED.sql` | `pg_get_functiondef(join_session)` contains the kicked rejection | **ALREADY_APPLIED** — the file itself is **STALE**: it predates the live phone/profile, `gender_restriction` and `joins_locked` behaviour and would regress `join_session` if replayed verbatim. Do not run it. |

Applied contract, verified live:
- table exists with the outcome columns and the three-value check constraint;
- RLS enabled, **no policy** (intentional: server-only table);
- `anon` SELECT = false, `authenticated` SELECT = false, `service_role` has
  SELECT/INSERT/UPDATE.

Focused proof: `src/test/signed-action.test.ts` + `src/test/release-db-contracts.test.ts`
— 16 passed.

Security linter after the migration reports 203 findings vs 202 before. The one
delta is `RLS Enabled No Policy` on the new server-only table, which is the
intended design (no PostgREST role may reach it). The other 202 are pre-existing
and out of scope for this migration.

---

## Domain ledger

### A. Store + inventory + HitPay
| Item | Status | Note |
|---|---|---|
| Server-authoritative quote, integer cents | DONE_AND_PROVEN | `commerce-quote.server.ts`, focused tests |
| Webhook HMAC verify before any write | DONE_AND_PROVEN | `wave1-money-webhook-handler.test.ts` all pass |
| Duplicate callback safety / dedupe claim + release | DONE_AND_PROVEN | `hitpay-idempotency.server.ts` |
| paid → pending downgrade blocked (compare-and-set) | DONE_AND_PROVEN | `payments-record.server.ts`, release notes |
| Guest checkout resume | DONE_AND_PROVEN | frozen-order/attempt tests |
| Admin refund/status change is compare-and-set + audited | DONE_AND_PROVEN | wave 3: `updatePaymentStatus` read the status but wrote unconditionally, so a double-click or two staff re-ran restock/commission reversal and left no actor record; now CAS on prior status + `logPaymentAudit` |
| Sandbox paid request + real dashboard webhook | SANDBOX_PROVIDER_REQUIRED | needs `HITPAY_API_KEY`/`HITPAY_SALT` sandbox pair + public origin |
| Live cutover | OWNER_GATED | `specs/011-store-cutover/runbook.md` C1–C3, owner only |
| Inventory reservation TTL under real concurrency | TEST_REQUIRED | PGlite fixture cannot prove multi-session Postgres |

### B. Membership + paid rails
| Item | Status | Note |
|---|---|---|
| Single initial-activation idempotency key | DONE_AND_PROVEN | one payment cannot grant two initial periods |
| Renewal / past_due / expiry transitions | DONE_AND_PROVEN | focused tests |
| Recurring provider callbacks | SANDBOX_PROVIDER_REQUIRED | |
| Advertised perk ↔ entitlement parity audit | TEST_REQUIRED | `docs/entitlements-inventory.md` is the source list |

### C. Sessions + host operations
| Item | Status | Note |
|---|---|---|
| Kicked user cannot rejoin | DONE_AND_PROVEN | live `join_session` guard + `guard_session_participant_update` trigger; wave 3 also closed the **service-role bypass** in `leaveSession`, which cleared a kick and reopened rejoin |
| Host kick promotes waitlist atomically | DONE_AND_PROVEN | wave 3: `removeParticipant` now uses `promote_next_waitlist_player`, ending a double-promote race |
| join / waitlist / promotion / leave / capacity race | DONE_AND_PROVEN | RPC-level, existing suites |
| Leave-then-rejoin actually releases the spot | TEST_REQUIRED | psql-seeded suites cannot run under the restricted sandbox role |
| Signed one-tap RSVP / release-spot | DONE_AND_PROVEN | store now exists; replay-safe, single-use, scoped, audited |

### D. Flex / Team League / Tournament
| Item | Status | Note |
|---|---|---|
| Self-rating manipulation blocked | DONE_AND_PROVEN | `guard_flex_player_rating` |
| Result dispute / confirm guard | DONE_AND_PROVEN | `guard_flex_match_result_update` |
| Captain self-approval blocked | DONE_AND_PROVEN | league team triggers |
| Roster eligibility schema issue | STALE_OR_SUPERSEDED | superseded by `league_team_players` authenticated-only policy |
| Full screen-by-screen competition journeys | DEPLOY_REQUIRED | needs a published candidate + authenticated browser |
| Signed-out Flex discovery/divisions | DONE_AND_PROVEN | `/compete` and Flex league browser checks produced no direct private-table or signed-out capability failures |
| Team registration rejection + captain transfer | DONE_AND_PROVEN | server-authorized controls and focused Team/roster suites |
| Type-aware admin creation | DONE_AND_PROVEN | seven-step wizard; Team dispatches to `createSeason`, Flex to `createFlexSeason` |

### E. FCM / realtime / email
| Item | Status | Note |
|---|---|---|
| Single per-user realtime hub, no channel proliferation | DONE_AND_PROVEN | `9a3741e89` |
| Session-card capacity subscriptions shared per session | DONE_AND_PROVEN | reference-counted hub; realtime cleanup tests pass |
| Token registration / refresh / dedupe / invalid cleanup | DONE_AND_PROVEN | contract tests |
| Managed email send, idempotency, suppression, unsubscribe | DONE_AND_PROVEN | `src/lib/email/send.server.ts`, events receiver |
| Email actually delivering | OWNER_GATED | `updates.ilwirsports.app` awaiting DNS verification |
| Device delivery, lock-screen action buttons | PHYSICAL_DEVICE_REQUIRED | never fabricate this evidence |

### F. Clubs + chat
| Item | Status | Note |
|---|---|---|
| Canonical avatar in club chat | DONE_AND_PROVEN | wave 1 |
| Membership-checked in-session DMs | DONE_AND_PROVEN | |
| Chat search injection hardened | DONE_AND_PROVEN | `searchChatsUniverse` |
| Offline / reconnect / retry states at 320px | DEPLOY_REQUIRED | browser evidence |

### G. UI / mobile / a11y / navigation
| Item | Status | Note |
|---|---|---|
| Safe-area + bottom-nav token correctness | DONE_AND_PROVEN | `bottom-nav-height` fix |
| 320–1280 sweep with real DOM measurement | DEPLOY_REQUIRED | Storybook browser project needs Chromium, unavailable here |

### H. Admin / AdSense / SEO
| Item | Status | Note |
|---|---|---|
| Admin surfaces wired (no fake buttons) | MOSTLY_PROVEN | wave 3 sampled users/orders/products: all destructive actions confirm-gated; `unknown` health never renders green. Two dead handlers remain: `admin.ai-calls.tsx:687` (no-op) and `admin.store.settings.tsx:376` (console-only) |
| Mobile 320px overflow / nav collision | DONE_AND_PROVEN | wave 3 measured 7 routes at 320×800: no horizontal overflow, no bottom-nav collision |
| Tap targets ≥44px on secondary chips/toggles | DONE_AND_PROVEN (/chats) | Wave 4 applied `.tap-44` (or real 44px sizing where an overlay would collide) across TopBar, StaffLensToggle, MembershipEntry, chats tabs/filters, root footer chips, PlaybookPill, VerificationJourneyStrip and PeopleYouMightKnowRail. Live re-measure: 390px `TOTAL 32 SMALL 0 OVERFLOW 0`; 320px `TOTAL 38 SMALL 0 OVERFLOW 0`. Other routes still unmeasured — the utility and the pattern are now established, remaining routes are mechanical. |
| UI text ≥12px | GENUINELY_MISSING_CODE_TASK | wave 3 measured 9–11px on taglines/badges across most public routes |
| Maps | DONE_AND_PROVEN | Leaflet, lazy-loaded, no `watchPosition`, no Mapbox token exposure; no migration warranted |
| Static SEO (robots, ads.txt, sitemaps, OG) | DONE_AND_PROVEN | files present in `public/` |
| ADSENSE_READY | DEPLOY_REQUIRED | must come from deployed evidence only |

### J. Club chat (Wave 4)

| Item | Status | Evidence |
| --- | --- | --- |
| Club chat reads/writes run as the signed-in user, not the service role | DONE_AND_PROVEN | `src/lib/club-chat.functions.ts` now uses `context.supabase` for message reads, inserts and soft deletes, so `club_chat_messages` RLS re-checks membership, channel enablement and blocks in the database. Admin moderation logging still uses the service role deliberately. Soft delete selects `id` and treats zero affected rows as unauthorised. Pinned by `src/test/club-chat-rls-defence-in-depth.test.ts` (7 tests). |
| Club chat room never loaded (pre-existing defect, found by browser verification) | DONE_AND_PROVEN | Both the read and the send embedded `sender:profiles(...)`, but `club_chat_messages.sender_id` has a FK to `auth.users`, not `public.profiles`, so PostgREST rejected the whole query: *"Could not find a relationship between 'club_chat_messages' and 'profiles' in the schema cache"*. The room sat on its skeleton and no message could send. Fixed by selecting plain message columns and resolving senders in one bounded lookup of `id, display_name, avatar_url` for sender ids already returned under RLS. A failed sender lookup logs and continues rather than taking down the room. **No migration** — no FK was added. Live proof: room renders, composer present, message inserted through the user-scoped path (`club_chat_messages` row confirmed in the database, then deleted) and rendered back as `YUSUF — RLS verification ping`; 0 console errors; 0 new server errors. |
| Branded auth email templates | DONE_AND_PROVEN | All six templates (signup, recovery, magic-link, invite, email-change, reauthentication) now render through the shared branded shell with brand, motto, emerald/gold and the auth URL preserved; render check passed 6/6. Sending still blocked on DNS (owner action 1). |

### I. Specs 001–011
Baseline bookkeeping: 486 / 778 checked, 292 unresolved, 35 owner-gated,
8 explicitly stale. Reconciliation is row-by-row and deliberately NOT mass-checked.
Status: `TEST_REQUIRED` (bookkeeping), with the SQL-gate rows above now resolvable.

---

## Known non-code test failures in this sandbox (do not "fix" in code)

- psql-seeded session suites — restricted database role.
- specs-location gate — expects a path absent from this checkout.
- one live-database permission check — times out against PostgREST.
- Storybook browser project — Playwright Chromium not installed in this sandbox.

---

## Owner actions outstanding (max 3)

1. Verify DNS for `updates.ilwirsports.app` so transactional email can send.
2. Provide HitPay **sandbox** key + salt and configure the dashboard webhook at
   the deployed origin, so the paid rail can be proven end-to-end.
3. Publish a candidate so deployed browser, SEO/AdSense and competition
   journey evidence can be collected.

---

## Wave 5 — canonical convergence, recovery, and release candidate

### Phase 1 — Git archaeology (COMPLETE)

Method: `git cherry HEAD <branch>` (patch-id equivalence, not commit messages)
across all 48 remote refs.

| Result | Evidence |
|---|---|
| 47 of 48 remote branches | zero unmerged commits — fully contained in HEAD |
| `origin/lovable-backup-main-1787431347` | 7 commits not patch-equivalent to HEAD |

Those 7 commits classified **STALE_OR_SUPERSEDED — do not integrate**. The diff
from HEAD to that branch is a *regression* in every touched file:

- `src/lib/chats-search.functions.ts` — branch predates `likeContains`
  (`src/lib/postgrest-like.ts`); HEAD's sanitiser is the hardened one.
- `src/lib/sessions.functions.ts` — branch lacks `assertSessionPayment`,
  lacks the fail-closed `resolveActiveMembershipTier` gate (it fails OPEN on
  RPC error), and lacks the club-vs-club challenge fixture validation.
- `supabase/migrations/20260822203444_*.sql` — already present in HEAD.
- remainder: `public/version.json`, `types.ts`, `routeTree.gen.ts` (generated).

**Nothing was recovered because nothing was missing.** No cherry-pick, no
force-push, no history rewrite.

### Phase 2 — visible defects

| Item | Status | Evidence |
|---|---|---|
| Homepage "empty blocks" | NOT_REPRODUCIBLE | Signed-in render at 390x844 shows the full hero, location card, Live Near You (counts 0/0/1), rails and footer; `animate-pulse` count 0, 2,344 chars of text, no console errors. The blank region appears only in a 390x1800 headless capture — a screenshot paint artifact of the fixed background layers, not a product defect. Screenshot: `/tmp/browser/home/home844.png`. |
| Chat unread — single source of truth | FIXED_AND_TESTED | see below |
| Map/discovery mobile sweep | NOT_ATTEMPTED_THIS_WAVE | queued |

### Chat unread drift (real, now closed)

Two independent implementations of session-chat lifecycle disagreed:

- `/chats` list: 3h post-end grace, `kicked` → blocked.
- bottom-nav badge (`use-chats-unread-total.ts`): **30 minute** grace, no
  kicked handling.

So for up to 2.5h after a session ended, the list showed an unread session chat
the tab badge had already stopped counting. Both now call
`src/lib/session-chat-lifecycle.ts` (`classifySessionChatLifecycle` /
`isSessionChatActive`), which also treats `status='completed'` as ended.
Regression: `src/test/session-chat-lifecycle-single-source.test.ts` (5 tests).

Still open (recorded, not fixed): the chats list, the bottom-nav badge and
`session-unread.ts` each open their own realtime channel over the same tables.
Notifications already solve this with `user-realtime-hub.ts`; chats should
adopt the same ref-counted hub. Classified `GENUINELY_MISSING_CODE_TASK`.

## Money run — guest store → HitPay sandbox (verified in browser)

- FIXED_CODE: `src/components/store/DevPdpTools.tsx` — the dev-only PDP debug
  panel rendered expanded at `bottom:12/z-9999` and physically covered the
  sticky "Buy now" bar at 390px, so the CTA was untappable in the preview
  build. Panel now starts collapsed and sits above the sticky bar
  (`bottom: calc(env(safe-area-inset-bottom) + 168px)`, `z-index: 40`).
  Evidence: Playwright click was intercepted by `[data-testid=dev-pdp-debug]`
  before the fix; after the fix rects no longer overlap (panel bottom 676,
  Buy-now top 694) and the click succeeds.
- VERIFIED_LIVE: guest PDP `/product/ilwir-obsidian-energy` renders packages,
  sizes and price for signed-out users; "Buy now" routes to
  `/checkout/guest?variant=…&qty=1&slug=…`.
- VERIFIED_LIVE: guest checkout server quote = MYR 79.00 + 10.00 delivery =
  89.00. Submitting created order `0b28a9e9-…` (`status=pending`,
  `total_cents=8900`, `currency=MYR`, `payment_mode=sandbox`) and opened the
  real HitPay **sandbox** drop-in (`sandbox.hit-pay.com/hitpay-iframe.html`).
  No console/page errors.
- BLOCKED_EXTERNAL: paid-state transition is unproven from the sandbox
  container — HitPay cannot POST the webhook back to `localhost:8080`. Repeat
  the same journey on the published/preview public URL to capture the webhook
  event and the `paid` order row.

## 2026-09-11 — Monetization proof wave (bounded run)

### Deploy
- Repository HEAD: `51660ab39f9583677cb025975cdda76f5e63d489`.
- Remote `main`: `51660ab39f9583677cb025975cdda76f5e63d489` (in sync).
- Deployed `https://ilwirsports.app/version.json` build:
  `adf15f8289b68dc13a17b3dc0a9ae01e56f43cc4`, branch
  `edit/edt-6633feb8-e301-49e9-9109-5b3c5edf6184`. Production is therefore NOT
  serving canonical main. Publishing canonical main remains an owner action.
- Production origin returns HTTP 200.

### HitPay purchase (unchanged, previously proven)
- Order `2e9c4f28-40db-4910-88fd-49ba4c600d65`, MYR 89.00, `payment_mode=sandbox`,
  status `paid`. 23 webhook events, 6 succeeded payments recorded.

### Refund — three real defects found and repaired (RED -> code-fixed, provider run still owed)
1. `public.refund_requests` (the exactly-once refund ledger) existed only as an
   unapplied repo migration; it was ABSENT from the live database. Every admin
   refund would have called HitPay with no idempotency record at all.
   Applied as a forward migration with GRANTs, RLS, admin policy and an
   `updated_at` trigger.
2. The admin order screen minted a NEW idempotency key on each click
   (`refund:<order>:<attempt++>`), so a double-click sent a second real refund.
   Key is now stable per order (`refund:<order>:full`).
3. The refund rail read `payment_method` / `hitpay_payment_id` / `payment_ref`,
   none of which exist on the live `payments` table (real columns: `provider`,
   `provider_ref`). Every HitPay refund would have thrown "missing payment id".
   Rail resolution and the adapter now read the live columns.
- Ledger reads/claims now fail closed: an unreachable or already-claimed ledger
  aborts BEFORE any provider call; an order with a `refunded`/`processing` row
  returns `alreadyApplied` instead of re-refunding under a different key.
- Verification: `tsgo --noEmit` clean; 41 focused refund/restock/closure tests pass.
- NOT DONE: no sandbox refund was executed against HitPay in this run.

### Competition data truth
- Live counts: `flex_players` = 0, `league_teams` = 0, `league_fixtures` = 0.
- Flex League and Team League end-to-end journeys therefore have NO real data
  behind them and cannot be claimed green. Screens exist; journeys unproven.

### Not attempted in this bounded run
Member/membership purchase proof with a real paid account, admin store back
office wiring sweep, Flex/Team seeded journeys, feed-latency telemetry, device
push proof.
