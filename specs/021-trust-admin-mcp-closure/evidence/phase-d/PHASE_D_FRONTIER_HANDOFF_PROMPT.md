# PHASE D — HANDOFF PROMPT FOR A FRONTIER MODEL

Copy everything below the line into a fresh frontier-model session. It is self-contained:
it names the repo, the branch, the SHA, every account, every tool command, what is already
proven, and exactly what remains. Read `PHASE_D_FINAL_REPORT.md` first if you want the
summary; the prompt below is the full brief.

---

You are taking over **Phase D** — the live verification pass for ILWIR Sports before launch.
Your job is to finish it and then tell the owner, honestly, whether it exits.

## 0. Orientation (do this before anything else)

```
repo   : D:/app/ilwirsports2/_codex_work/phase-c-0929
branch : fix/017-launch-blockers
HEAD   : 932255fbe1706de571c6a1a424b0720bb1cf845c
url    : https://ilwirsports.app
db     : Lovable project 30f83fcd-12f5-4c50-9ee3-df47d5332543
        (Supabase ref mvsmlwgemeyhdeaecimf)
```

Read these first, in this order:
1. `specs/021-trust-admin-mcp-closure/evidence/PHASE_D_PROMPT.md` — the spec for this phase.
2. `specs/021-trust-admin-mcp-closure/evidence/phase-d/PHASE_D_FINAL_REPORT.md` — where it stands now.
3. `specs/021-trust-admin-mcp-closure/evidence/phase-d/PHASE_D_ALL_RESULTS.md` — every lane, defect and script.

**The exit rule (do not soften it):** Phase D exits only when D1–D8 are
`DEPLOYED_BROWSER_PROVEN`, D10 has 0 findings, the error-log diff vs the G5 baseline is 0,
and `NOT DONE` lists only owner-only items (the HitPay live flip). If you cannot meet it,
say so and list what blocks it. Do not declare success by narrowing the rule.

## 1. Accounts (verified live against `auth.users` / `user_roles` / `memberships`)

| Email | Password | Roles | Membership |
|---|---|---|---|
| `qa-admin@ilwirsports.app` | owner vault (D:/qa-auth/accounts.md) | **admin** | elite active (to 2026-12-02) + pro active |
| `youssefelkilany44@gmail.com` | owner vault (D:/qa-auth/accounts.md) | **admin (founder)** | pro active to 2027-08-16, plus expired |
| `e2e-accept-20260923-user2@ilwirsports.app` | owner vault (D:/qa-auth/accounts.md) | **user only — NOT admin** | none |
| `e2e_tester_0924@example.com` | owner vault (D:/qa-auth/accounts.md) | user | plus, period ended 2026-10-01 |
| `qa-member@ilwirsports.app` | owner vault (D:/qa-auth/accounts.md) | user | elite **cancelled** + pro active + plus active |
| `tariq.ibrahim.qa.20260909@gmail.com` | owner vault (D:/qa-auth/accounts.md) | user | none |
| `qa-buyerpro@ilwirsports.app` | owner vault (D:/qa-auth/accounts.md) | user | pro |
| `qa-playerf@ilwirsports.app` | owner vault (D:/qa-auth/accounts.md) | user | — |

Saved Playwright states live in `D:/qa-auth/*.json`. **Re-mint before each lane** —
refresh tokens are single-use:

```
QA_EMAIL=<email> QA_PASSWORD='<pw>' TEMP=/d/tmp-claude TMP=/d/tmp-claude \
  "C:/Users/joo/.workbuddy-ai/binaries/node/versions/22.22.2-6/node.exe" \
  scripts/qa/mint-auth-state.mjs <name> https://ilwirsports.app
```

## 2. Tooling rules (these are hard-won; breaking them costs an hour)

- **Node**: managed binary `C:/Users/joo/.workbuddy-ai/binaries/node/versions/22.22.2-6/node.exe`.
- **Playwright**: always set `TEMP=/d/tmp-claude TMP=/d/tmp-claude` or it hangs.
- **Vitest**: `node_modules/vitest/vitest.mjs`, **one file at a time**, never `npx`, never the
  npm lifecycle (it rewrites `public/version.json`). A full-suite run did not finish in 51 minutes.
- **Type check**: direct `node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` only.
  **Never** `vite build`, `npm build`, `tsc -b`, or the pre-push guard `--build`.
- **Production SQL**: via the Lovable `query_database` tool, always prefixed
  `SET lock_timeout = '8s';`. Never `TRUNCATE` a cron refresh table.
- **Never** close an owner process to free memory.
- **Never** broad `git add`, `reset --hard`, `checkout --`, `clean`, `stash`, history rewrite or force push.
- **Evidence classes are never mixed**: `SOURCE_READY` / `LOCAL_TESTED` / `LIVE_DB_PROVEN` /
  `DEPLOYED_BROWSER_PROVEN`. Tag every claim.

## 3. Already closed — do not redo, but DO re-verify after the pending deploy

- **D4-F1** `clubs.verified` migration applied to production. `/admin/clubs` renders, 0 console errors.
- **D8-F1** 303 worship analytics events purged (`remaining = 0`); `distance_m` no longer emitted.
- **D3-F4** `updateOrderStatusCore` now refuses a direct jump to `refunded`.
- **D3-F6** `getFeedDiff` splits `<uuid>:<pkg>` ids and no longer swallows `productsError`.
- **D12-F1** `admin.notifications.audit.tsx` fixed: `actor_id`→`user_id`, `tool_name`→`tool`, `input` removed.
- **D8-F2** membership badge shows an end date for a cancelled plan, not "Active".
- **P0-1/3/4** `queryCache.onError` no longer reports locally-handled query errors.
- **P0-7** realtime flaps are console-only, no longer written to `client_errors`.
- **35 regression tests** in `src/test/021-*.test.ts(x)`, all passing.

- **D4-F2** `assertAdmin` in `campaigns.functions.ts` and `deep-link-test.functions.ts` detached
  `supabase.rpc` from its instance, so `this` was `undefined` and supabase-js died on `this.rest`,
  killing 7 notification routes. Now `.bind(supabase)`. **Root cause was proven on the wire
  (HTTP 200 + error envelope), not guessed — if you see "reading 'rest'" anywhere, look for a
  detached method, not a schema problem.**
- **35 + 4 regression tests** in `src/test/021-*.test.ts(x)`. A targeted run of 11 files /
  58 tests is green in 12 s. The full `021-*` set did not finish in 32 min (PGlite SQL suites).

**All of the code fixes are UNDEPLOYED.** Re-run the affected lanes after the owner deploys,
and re-read the live `/version.json` to bind your evidence to a SHA.

## 4. What is left — do these, in this order

1. **D6-F1 (P1) — the Flex match flow is unreachable.** All four flex leagues have a season but
   **zero fixtures** (`league_fixtures` has 6 rows, all belonging to the *team* league). So
   `flexmatch.$leagueId.$matchId` always resolves to "Match not found" and score entry, sheets
   and disputes cannot be exercised. Fix by seeding a real flex fixture **or** by making
   `admin_season_close_readiness` refuse to report READY on an empty season (§4 row 10). The
   empty state itself is already correct — do not "fix" it.
2. **D11-F1 (P2) — `/sessions` INP is POOR.** Median 144 ms but p98 **1 232 ms**: one click
   blocks the main thread for over a second. `/store` is fine at 136 ms. Measure with
   `scripts/qa/d11-inp.mjs` (real Playwright clicks — synthetic `dispatchEvent` yields no
   Event Timing entries). `/` and `/leagues` are still **UNVERIFIED** for INP.
3. **D5-F2 (P2) — internal scaffold copy is customer-visible.** `/sessions/<id>/info` and
   `/sessions/<id>/recap` render `SOURCE PENDING`, `FRESHNESS — Unknown` and a literal
   `DO NEXT — Audit this surface and …`. Gate behind staff or replace.
4. **D5 paid join + waitlist.** All paid *surfaces* are proven on session `8e138526`
   (MYR 5.00, FUTSAL 5v5 @ RSX) and the host gate correctly refuses a non-host admin. The
   payment QR / host payment decision / refund-on-paid-seat and the waitlist are not.
5. **D7** — creating a fixture, submitting a team sheet, confirming a result via the organizer
   console. 12 FR-047 rows remain unproven.
6. **D8** — purchasing a membership (needs HitPay sandbox). Note `/membership/billing` already
   reads **real HitPay history** (ELITE monthly RM 59.00 COMPLETED) for `qa-admin`.
7. **D13 every `✍` step.** These need the owner's hands (sign-up submit, OTP entry, wrong/expired
   OTP, resend, the confirmation email, a real reset round trip, sign-out-everywhere, two-device,
   phone verification). Everything else in D13 is proven — including that `/reset-password` with
   no token politely refuses, and that `/admin/auth-emails` redirects to
   `/admin/login?redirect=…` so the admin gate holds. Sign-out exists at the bottom of
   `/profile`; an earlier "missing sign-out" finding was withdrawn, do not re-report it.
8. **D9** MCP OAuth. Blocked: needs the owner to approve one test client, then a 75-minute soak.
   110 tools inventoried, `[code]` error contract proven, consent page degrades gracefully.
9. **D12** TestSprite + `speckit-converge`. Not run.
10. **P3 cleanups:** `D5-F3` transient "Account changed while loading sessions" race;
    `D9-F2` consent `beforeLoad` logs a console error while rendering a clean message;
    `D8-F3` `nearest_mosque_retry` is emitted without its required `attempt` prop.

## 5. Owner-only — do NOT attempt, ask instead

- Archive the 8 indexable QA sessions and the 3 QA fixture products.
- Decide the refund rule (P0 #5): status precondition and a ceiling of refund ≤ paid.
- HitPay sandbox salt check; the live flip after exit.
- Rotate `qa-admin`'s weak password (P0 #7b).
- Decide whether to clean the duplicate membership rows (P0 #7a).
- Approve the MCP OAuth test client (D9).

## 6. Reporting format — mandatory

For every lane: **`DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS / self-score`**,
with the evidence class on every row and a 375 px screenshot for every UI PASS.

Finish with one plain paragraph: *is Phase D finished, yes or no*, and the exact list of
what blocks the exit. The current honest answer is **no** — D6-F1 (no flex fixtures at all),
the D5 paid join + waitlist, D7 sheet/result flow, the D8 purchase, D13's `✍` steps, D9
OAuth, D11-F1 INP and D12 TestSprite are outstanding, and the code fixes above are not yet
deployed.

## 7. Lane status at handoff (do not re-derive this)

| Lane | Status |
|---|---|
| D1, D2, D3, D4 | proven live (first pass) |
| D5 | surfaces proven on a paid session; **paid join + waitlist not done** |
| D6 | surfaces proven, **flow unreachable — zero flex fixtures (D6-F1)** |
| D7 | surfaces proven; **fixture/sheet/result flow not done** |
| D8 | surfaces proven incl. real HitPay history; **purchase not done** |
| D9 | graceful + 110 tools + `[code]` contract; **OAuth blocked on owner** |
| D10 | 1 finding open |
| D11 | `/store` INP GOOD 136 ms; **`/sessions` POOR 1 232 ms**; `/`, `/leagues` unverified |
| D12 | regression lock green (58 tests / 11 files); **TestSprite + converge not run** |
| D13 | 13/13 routes proven signed out; **`✍` steps owner-only** |
