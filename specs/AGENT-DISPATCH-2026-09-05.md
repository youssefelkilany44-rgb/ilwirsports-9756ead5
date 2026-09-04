# Agent dispatch — 2026-09-05, after the four-lane merge

**Main is `0df459f46`.** All four lanes are merged. tsc 0 errors, vitest 615 files /
5495 tests / 0 failed. **Re-branch from main before doing anything** — your old lane
branch is behind and its conflicts have already been resolved.

**326 tasks are open across specs 001-011.** Nobody finishes them this round. Each lane
below has a ranked slice, and the first item in each is the one that matters.

---

## Rules that apply to all four lanes

**Ownership.** Work only in your own worktree, on your own branch, in your own files.
Never `git add -A`. Never push to `main`. Never touch another lane's files; if you need a
change there, write it in your report instead.

**Migration timestamp band.** A1 `20260905_01xxxx`, A2 `20260905_02xxxx`,
A3 `20260905_03xxxx`, A4 `20260905_04xxxx`. Two lanes picked the same prefix twice last
round and the ordering between two SQL files became undefined. Stay in your band.

**Secrets.** HitPay stays in **sandbox**. Never request, print, or commit a live key, a
salt value, a password, or a cron secret. Verify a secret's *presence*, never its value,
and fail closed when it is missing. Never print an email, a name, a user id, coordinates,
or any row-level personal data into evidence.

**Proof.** A green test is not proof that a screen works. HTTP 200 is not proof. A push to
main is not a deploy — only the owner's Lovable Publish reaches `ilwirsports.app`. Before
recording that something is missing, run a **negative control**: a grep that returns zero
is usually a naming mismatch. Four tests broke last round because they searched for a
string that a refactor had moved or a line-wrap had split, while the feature worked fine.

**Reporting.** Every report ends with:

```
DID: / EVIDENCE: / FAILED: / BLOCKED: / NOT DONE: / NEXT:
SKILLS TABLE: | Skill | Invoked how | What it changed |
self-score /10
```

`NOT DONE:` may not be empty while work remains. Anything you could not prove is prefixed
`UNVERIFIED —`. A **SKILLS TABLE row is only valid if the skill was actually loaded** — a
real tool call, or the SKILL.md read. "Applied the principles of X" with no invocation is
a fabricated row and is worse than leaving it out. **Do not self-score 10.** Nine is the
top of the honest range; if you think it is a ten, you have not looked hard enough.

---

## AGENT 1 — Customer lane

Branch `feat/a1-customer-2026-09-05` from `0df459f46`. Band `20260905_01xxxx`.

**Skills:** `/fable-5.1-intelligence-superpowers` `/spec-implement` `/better-interface`
`/better-ui` `/better-accessibility` `/better-layout` `/awwwards-ui` `/click-path-audit`
`/ai-regression-testing` `/wrap-up`
**ECC subagents:** `react-reviewer`, `a11y-architect`, `silent-failure-hunter`,
`typescript-reviewer`

### Your first task, before anything else

**S-Z28 — `getMyStreak` renders a failed read as "free".**
`src/lib/user-streaks.functions.ts` does `(tierData as MembershipTier | null) ?? "free"`.
An RPC error and a genuinely free account become the same value, so a paying member
silently loses their streak freezes. The house helper `resolveActiveMembershipTier`
returns `{ ok, tier }` for exactly this reason and is used in 18 other files. This is the
same class as the RM 0.00 receipt.
**Negative control:** force the RPC to error and assert the surface says it could not
load, never "free".

### Then, in order

- **S-Z10 / T009 (spec 011)** — `guest-account.server.ts`: `totalCents` becomes required, both `?? 0` removed. A total that cannot be proven refuses the send and writes an audit row. *Negative control:* call both senders with a null total; assert zero emails and one audit row.
- **T010** — receipt email uses the app's `formatPriceCents`, not its own `.toFixed(2)`. *Negative control:* email and order history render byte-identical strings.
- **T008** — walk the money path as a customer: PDP, cart, discount line, shipping line, order total, HitPay page, success screen, receipt email, order history. Nine surfaces, one number. Any disagreement, including one cent, is a defect.
- **T012** — discount, shipping and tax each get their own labelled line above the total.
- **S-Z14** — an Honours figure must appear somewhere. The owner decided honours stay out of displayed XP; a player whose total fell 99.5% still has no way to see where it went.
- **S-Z29** — head-to-head: `leagues.$leagueId.tsx` prints it in the tie-breaker ladder, and **no caller supplies the index** — both `compareStandings` call sites pass two arguments. Either wire it or stop printing it. `ORDERING_VERSION` also stamps `h2h` onto every stored snapshot. *Negative control:* two teams level on points, GD and goals scored with an away win between them; the stated rule and the rendered order must agree.
- **Spec 001** — the 21 open tasks, in file order.

---

## AGENT 2 — Admin and payments lane

Branch `feat/a2-admin-2026-09-05` from `0df459f46`. Band `20260905_02xxxx`.

**Skills:** `/fable-5.1-intelligence-superpowers` `/spec-implement`
`/engineering-payments-billing-engineer` `/security-review` `/database-migrations`
`/postgres-patterns` `/better-ui` `/production-audit` `/wrap-up`
**ECC subagents:** `security-reviewer`, `database-reviewer`, `code-reviewer`

### Your first task, before anything else

**Spec 011 T001 — prove the HitPay webhook shape.**
The owner created an endpoint at `https://ilwirsports.app/api/public/webhooks/hitpay`
subscribing ~25 topics, with a per-endpoint salt. The handler verifies a **form field
named `hmac`** (`api.public.webhooks.hitpay.ts` lines 7-18, 76-77, 117). Topic
subscriptions plus a per-endpoint salt look like the newer event webhooks, which post
JSON and sign the raw body in a header. **This is UNVERIFIED and reading more code will
not settle it.** Send one sandbox payment and record what actually arrives: content type,
whether an `hmac` field exists, whether a signature header exists, and the topic.
**Negative control:** if nothing arrives at all, that is the finding — record the absence.
Do not infer success from the dashboard showing the endpoint as created.

### Then, in order

- **T002-T006** — the second verification path if needed, the salt presence check that never prints a value, an audit row plus non-2xx on rejection, 2xx-and-ignore on unknown topics, and a proven replay-once.
- **`20260904020100_season_close_jobs_rls.sql` failed to apply** with a bare "Server Error". Two hypotheses, in order of likelihood: (a) `public.season_close_jobs` does not exist because `20260903020500_season_close_scheduler.sql` was never applied, which would raise `42P01`; (b) the inline `EXISTS (SELECT 1 FROM public.user_roles ...)` in the policy. **The house pattern is `public.has_role(auth.uid(), 'admin')` and it appears in 135 migration files** — `has_role` is SECURITY DEFINER precisely so a policy does not query an RLS-protected table. Rewrite the policy to use it, and give the owner a one-line probe for (a) before he runs anything.
- **`20260904030650_honours_award_metadata.sql`** still reverts the deep-link fix. Three migrations `CREATE OR REPLACE` the same `confirm_flex_match_result`, and last-applied wins regardless of timestamp. Merge the honours metadata into the fixed body so applying it does not send organiser notifications to a route that does not exist.
- **T013-T017** — product creation walked in the UI with no SQL, image upload with a working retry, publish refused with the missing field named, destructive actions naming the product, and then actually buying the product you created.
- **T018-T023** — each promo type created and observed changing a customer total.
- **T028-T030** — all 27 `admin.store.*` routes, five states each. *Negative control:* force a read to error and assert the failed state preempts the empty state.
- **Spec 006** — the 46 open tasks. **Spec 009** — the 12 open.

---

## AGENT 3 — Verification lane

Branch `feat/a3-verify-2026-09-05` from `0df459f46`. Band `20260905_03xxxx`.

**Skills:** `/fable-verification` `/testing-reality-checker` `/testing-evidence-collector`
`/browser-qa` `/webapp-testing` `/e2e-testing` `/verification-loop`
`/workspace-surface-audit` `/wrap-up`
**ECC subagents:** `e2e-runner`, `testing-test-results-analyzer`, `silent-failure-hunter`

### Your first task, before anything else

**S-Z19 — every CI workflow on main is failing and nobody has looked.**
The owner's inbox carried ~19 `Run failed:` emails at 03:49, all for `main (a4619c8)`:
Vite Build, Typecheck, Seven Tabs Smoke, Admin Auth E2E, SECDEF Reachability, RLS
inventory drift, console-threshold, and more. **`a4619c8b9` changed one file** —
`specs/004-.../tasks.md`, +68 lines. A docs-only commit cannot break a Vite build.
`scripts/audit-hardcoded-refs.sh` exits 0 with 0 hits locally, and that workflow needs no
npm at all.

Open **one** failed run and read the **first red step**. If it is `Set up job` or
`checkout`, this is billing, minutes, or permissions after the repo transfer, and it is
one fix. If it is later, it is per-workflow. **Do not start fixing workflows until the
first red step is known** — nineteen failures with one cause treated as nineteen bugs is
a week of wasted work.

### Then, in order

- **S-Z18** — a merge-all-lanes job. Four lanes were each green alone and the merged tree had 1 TS error and 10 failing suites. A lane's own green is not evidence about main. *Negative control:* re-introduce the `formatRelative` orphan and require the job to fail.
- **S-Z25** — inventory every test that reads source text. Four broke last round for reasons unrelated to behaviour: a string moved during decomposition, a handler was inlined, a guard got *stronger* than the regex pinning it, and JSX wrapped "Goal Difference" across two lines. The dangerous direction is the other one: **a string can sit in dead code and the test stays green** — `cancelOrder` was defined with no call site and only a sibling assertion caught it. Rank them and say which belong in render tests.
- **S-Z30** — 25 of the 91 denied-side rows were never probed. Reach them through their server functions with a member token. *Negative control:* grant the member an admin role and require at least one of the 25 to stop refusing; a check that cannot flip is not a check.
- **T011 (spec 011)** — read-only count of paid orders with a null or zero total. Report the number before anything changes.
- **T031-T033** — audit trail coverage, and write then **execute** the cutover runbook against sandbox. A runbook that has never been run is a draft.
- **Spec 007** — the 78 open tasks, CUJ order.

---

## AGENT 4 — Experience lane

Branch `feat/a4-experience-2026-09-05` from `0df459f46`. Band `20260905_04xxxx`.

**Skills:** `/fable-5.1-intelligence-superpowers` `/spec-implement` `/better-ui`
`/better-typography` `/better-layout` `/frontend-a11y` `/web-design-guidelines`
`/motion-ui` `/ai-regression-testing` `/wrap-up`
**ECC subagents:** `a11y-architect`, `react-reviewer`, `code-reviewer`

### Your first task, before anything else

**S-Z15 / S-Z16 — remove the leaderboard boards that restate Flex and Team League.**
The owner: *"the owners will be only on the flex league and the team league… It got its
leaderboard there in the flex league and team league already. Why need it again?"*

Audit `src/routes/leaderboards.tsx` and list every board, naming for each the surface
that already shows it in place. Keep XP, Streak and Club — those are global and have no
other home. **Post the list and get one confirmation before deleting anything.** Deleting
a board is cheap; deleting the wrong one is a regression the owner finds on his own
screen.

### Then, in order

- **S-Z06 / S-Z07 / S-Z08** — the streak as a real surface. A1 built `streak-mechanic.ts` with hours and minutes remaining, freeze cap by tier, and at-risk/broken status. It is a good engine with no product around it. Build the surface: current run, longest run, what breaks it, what protects it, and the countdown. *Negative control:* render every streak surface for one seeded account and assert all figures agree — two surfaces already disagreed once, `LONGEST 1D` against `BEST 3`.
- **S-Z05** — board copy derived from the same condition that renders the control, so the two can never disagree again.
- **S-Z26 follow-through** — the contrast gate caught `text-mist/60` and `/40` in club chat on the way in. Sweep the rest of the new club chat surface for the same class before it ships.
- **T024-T027 (spec 011)** — cart abandonment at most once per cart and never after purchase, a one-click unsubscribe that works, marketing and transactional kept separable, and `admin.email-health.tsx` saying "no sends yet" rather than 0%.
- **Spec 004** — the remaining Phase 12-16 tasks. **Spec 002** — the 6 open.

---

## What no agent may do

- Apply a migration to the live database. Propose it; the owner applies it.
- Set, request, or read a live HitPay key, a salt value, or the cron secret.
- Push to `main`, force-push, rewrite history, or run `git reset`, `checkout`, `restore`,
  `clean` or `stash` against another lane's work.
- Publish. Only the owner's Lovable Publish reaches `ilwirsports.app`.
- Spec 011 **T035** — the first live transaction. That is the owner's alone.
