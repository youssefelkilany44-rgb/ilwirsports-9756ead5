# ILWIR all-spec coordination

Date: 2026-09-03
Repository checkout: `D:/app/ilwirsports2/_codex_work/workspace-move-recovery`
Branch: `feat/001-connected-competition-platform`
HEAD: `48ba89361`

This is the coordinator ledger for the current implementation pass. It does not
replace any spec, task ledger, or owner-gated production evidence.

## Canonical spec map

| Spec | Directory | Scope | Current source-of-truth state |
| --- | --- | --- | --- |
| 001 | `specs/001-connected-competition-platform` | Connected competition platform and annotated club UI | Mostly implemented; open UI, owner, runtime, and evidence debt remains |
| 003 | `specs/003-competition-operations` | Competition operations, brackets, close, disputes, refunds, notifications | 25 implementation/release tasks are still open |
| 004 | `specs/004-ilwir-experience-expansion` | Broader ILWIR experience and user journeys | Partially implemented; runtime, upload, metadata, and ledger decisions remain |
| 005 | `specs/005-mcp-staff-operations` | Staff/MCP operations and capability governance | Implementation boxes mostly checked; matrix/header drift and owner proofs remain |
| 006 | `specs/006-store-commerce-operations` | Store, commerce, checkout, fulfilment, admin Store, MCP Store tools | 40 tasks are open; two source fixes are checked but runtime proof is open |

Important: Store is already Spec 006. Do not create a competing `003 Store`
spec or move tasks between ledgers. If product wants a shorter public label,
call it "Store / Commerce" while preserving the canonical directory and IDs.

## Evidence snapshot

These are local checkout findings, not a production completion claim.

- 001: 124 checked and 15 open checkbox rows. Open items include D04, D05,
  D06, D08, owner-gated T153-T155, and the migration/evidence debt recorded in
  the ledger. The recent club header, duplicate Overview renderer, and missing
  club guard are committed on this feature branch, not deployed here.
- 003: 0 of 25 implementation/release task rows checked. The production
  scheduler, migrations, HitPay sandbox, refunds, and dispute/roster reads
  remain owner or runtime work.
- 004: 75 checked and 51 open checkbox rows. T161, T164a, T164b, D09a/D09b,
  E02/E03, and browser/owner evidence remain open. Some older prose says Spec
  005 does not exist; that text is stale and must not drive execution.
- 005: T001-T031 checked; T032-T034 are owner-only. The capability matrix
  claims 58 registrations in its header while its totals and the current source
  inventory disagree. Regenerate and reconcile before treating T026 as complete.
- 006: S-C12 and S-C13 source fixes checked; 40 tasks open. Customer journeys,
  S-A01 Mark Packed, admin Store tabs, 25 Store MCP tools, webhook idempotency,
  and runtime checkout proof are not complete merely because migrations exist.

## Local gates

- TypeScript: passed, `tsc --noEmit --pretty false`.
- Spec 006 analyze gate: passed; 40 unique open tasks and 27 matrix rows were
  parsed, with 0 rows marked proven.
- `git diff --check`: passed.
- Full unit gate: failed locally because five
  `build-version-emitter.test.ts` cases spawn `bash`, which is unavailable in
  this Windows shell. Result: 507 files passed, 18 skipped, 4,950 tests
  passed, 180 skipped, 5 failed.
- `npm run build`: failed before Vite because its prebuild wrapper invokes
  `bash`. Direct Vite client and SSR transforms completed, then the Nitro
  Cloudflare build ran out of Node heap. The build is not green.
- TestSprite CLI is installed, but auth status could not open
  `C:/Users/joo/.testsprite/credentials`; no billed run was made. The connected
  Chrome extension can be used for browser evidence, but every result still
  needs URL, deployed SHA, role, viewport, and observable assertion.

## Findings that must survive convergence

1. A checked task is a claim until its acceptance evidence is present.
2. A migration file or a successful SQL editor run is not proof that the
   deployed application uses the intended function, policy, trigger, or key.
3. The club annotations expose real UI risks: duplicate Overview content,
   incorrect `ilwir.com` copy, non-functional logo/banner controls, squeezed
   mobile header, incomplete image framing, and a need to audit every tab. The
   duplicate renderer and missing-club crash are fixed in the current feature
   branch; deployed proof is still required.
4. "Admin tabs look fake" is a hypothesis, not a finding. Prove each tab with
   input, request, response, persistence or audit effect, reload, and denied or
   empty state. Fix only the failed contract.
5. Store payment keys, HitPay mode, DNS/email verification, cron secrets, and
   production SQL are owner-gated. Agents must never print secret values or
   silently switch sandbox to live.

## Required execution cycle

Every agent follows this order for its lane:

1. **CONVERGE**: read the canonical spec, clarify, plan, tasks, current source,
   current branch, and prior handoff. Reconcile checked boxes against code and
   evidence. Produce a finding table with task ID, severity, owner, file, and
   proof gap.
2. **CLARIFY**: record only decisions needed to implement. Mark owner or
   credential questions as blocked; do not guess business, payment, privacy,
   or scheduling policy.
3. **PLAN**: select exact task IDs, dependencies, files, tests, and rollback.
   Split into small waves. Do not claim an entire phase from a broad scan.
4. **ANALYZE**: run the spec analyze gate plus focused static/schema/test
   checks. Reject stale task IDs, duplicate ownership, and contradictory docs.
5. **IMPLEMENT**: edit only the assigned lane. Keep existing user changes.
   Never use `git add -A`; never push `main`; do not tick a task without its
   acceptance evidence.
6. **VERIFY**: run focused tests, typecheck, build path, and connected Chrome
   checks where available. Test all relevant empty, loading, denied, failed,
   success, timeout, retry, and reload states.
7. **CONVERT**: update only the task rows actually proven, append evidence
   paths, commit the lane, and report `DID / EVIDENCE / NOT DONE / NEXT`.


## Coordinator verification, 2026-09-03 (supersedes the snapshot above where they disagree)

Every line below was re-measured in the coordinator checkout. Where this
section contradicts the earlier snapshot, this section wins.

### Confirmed as written

| Claim | Verification |
| --- | --- |
| `f5f85e766` + `48ba89361` pushed to `origin/feat/001-connected-competition-platform` | TRUE. `git ls-remote --heads origin` returns `48ba89361` for that ref. A local `git branch -r` shows only `origin/main` because the tracking ref was never fetched — that absence is NOT evidence the push failed. |
| Branch not merged or deployed | TRUE. `origin/main` is `7c97b1467`; the feature branch is 2 commits ahead. |
| Checkbox counts 001/003/004/005/006 | TRUE, all five re-counted exactly: 124/15, 0/25, 75/51, 31/3, 2/40. |
| Spec 006 analyze gate passes | TRUE. Exit 0, 40 unique open tasks, 27 matrix rows, 0 proven. |
| TypeScript clean | TRUE. `tsc --noEmit --pretty false` exit 0. |

### Corrected — do not act on the superseded version

**C1. The unit gate is GREEN, not failing.** Re-run in a shell that has `bash`:
**508 files passed, 18 skipped, 4,955 tests passed, 180 skipped, 0 failed**,
exit 0. The previously reported "5 failed" was entirely
`build-version-emitter.test.ts` spawning `bash` in a shell that lacked it — an
environment artefact, not a regression. **No agent may "fix" those five tests.**
They are correct; they execute the real emitter script on purpose, which is the
only reason the emitter bug was ever caught.

**C2. Spec 005 MCP drift is documentation-only. Registration is COMPLETE.**
Measured: 68 files in `src/lib/mcp/tools/`, 62 imports in `src/lib/mcp/index.ts`,
62 registration entries (control: a nonsense import pattern returns 0, so the
grep discriminates). The 6-file gap is entirely `_`-prefixed shared helpers:
`_admin-audit`, `_admin`, `_mask`, `_prayer-context`, `_staff`,
`_store-catalog-guard`. These are modules, not tools, and **must not be
registered.** Therefore:
- `capability-matrix.md` line 19 (`Registered tools | 62`) is **correct**.
- `capability-matrix.md` line 5, `plan.md` line 17, `spec.md` lines 12/51/85
  (all saying "58") are **stale prose** and are the actual T026 defect.
- The fix is a text reconciliation to 62 plus a guard test, **not** new
  registrations. An agent that registers those six helper files has introduced
  a bug, not closed a task.

**C3. `specs/ALL-SPECS-COORDINATION.md` was untracked.** It is now committed, so
both lanes read the same ledger.

### Standing correction to method

Two of this session's four investigations produced a wrong negative that a
control caught inside a minute (the missing remote branch; the six "unregistered"
tools). Both would have been reported as defects without the control. The rule in
`plan.md` §1 is not ceremony: **report no defect without its negative control.**

## Agent 1 packet: customer and experience lane

Give Agent 1 this prompt:

> Work from the current feature branch and the canonical spec directories. The
> connected Chrome extension is available; use it for rendered browser proof
> and do not ask to reconnect it. Do not assume a checked box, migration, or
> Claude handoff is proof.
>
> First CONVERGE all open and claimed work in Specs 001, 004, and 006 that is
> customer-facing. Then CLARIFY unanswered product decisions, PLAN exact task
> IDs and file ownership, run the relevant ANALYZE gates, and only then
> IMPLEMENT in bounded waves. Finish with focused tests, TypeScript, build
> diagnostics, and Chrome evidence.
>
> Own the customer/UI lane: Spec 001 D04, D05, D06, D08 and remaining
> non-owner annotation debt; Spec 004 customer journeys, club/team/profile,
> upload-crop UX, recurring-session truthfulness, and browser evidence; Spec
> 006 S-C01 through S-C11 plus S-C12r/S-C13r when the owner fixtures are
> available. Re-audit every visible club tab and the full 11-step club creation
> journey, including correct `ilwirsports.app` URL copy, real logo/banner
> controls, responsive header/image framing, duplicate sections, keyboard
> semantics, mobile, RTL, and all five UI states.
>
> Do not touch admin Store routes, MCP tools, server pricing/order functions,
> migrations, payment keys, cron secrets, or production data. Do not edit
> shared files without first recording the conflict for the coordinator. A
> browser result must include URL, deployed SHA if applicable, role, viewport,
> action, expected result, actual result, and screenshot or DOM assertion.
> Separate "implemented locally" from "proven in production". Do not mark a
> task complete when fixtures, authentication, DNS, or owner SQL is missing.

## Agent 2 packet: operations, server, admin, and MCP lane

Give Agent 2 this prompt:

> Work from the current feature branch and the canonical spec directories. The
> connected Chrome extension is available; use it for admin browser proof.
> Start with CONVERGE, then CLARIFY, PLAN, ANALYZE, IMPLEMENT, VERIFY, and
> CONVERT. Treat current task checkboxes and old handoffs as claims requiring
> evidence.
>
> Own Spec 003 end to end: T003-001 through T003-043, excluding actions that
> require the owner to run production SQL, choose HitPay mode, or provide
> credentials. Own Spec 005 convergence: regenerate the MCP capability matrix
> from current registrations, reconcile the 58/62 and role-total drift, run
> the capability tests, and leave T032-T034 explicitly owner-gated unless the
> owner supplies proof. Own Spec 006 S-A01 through S-A10, S-M01 through S-M05,
> S-X02, S-X03, and S-X06. Reproduce/fix Mark Packed first, then audit every
> admin Store tab for real request/response/persistence/audit behavior,
> reservation release, order state transitions, payment review, shipping,
> cancellation/refund, notes/RLS, product lifecycle, webhooks, idempotency,
> and the 25 Store MCP tool boundary.
>
> Also take the server/migration/evidence items in Spec 004 that do not overlap
> Agent 1: T164a, T164b, and the server side of E02/E03. Do not touch Agent
> 1's customer route/component lane. Do not use `git add -A`, do not push main,
> do not expose secrets, and do not apply production migrations or cron setup
> from an agent worktree. For every admin action capture actor/role, request,
> response, database or audit effect, reload result, negative control, and
> rollback/duplicate-submit behavior. Keep payment and DNS/email status
> UNVERIFIED without owner evidence.

## Coordinator merge gate

Before accepting either lane:

- inspect the complete diff and ownership boundary;
- run each touched spec's analyze/clarify consistency checks;
- run focused tests, typecheck, and the platform-compatible build command;
- reconcile task rows with actual evidence, not commit size;
- run targeted TestSprite only after auth works and the target URL serves the
  exact deployed SHA; never use localhost and never spend credits for a dry run;
- re-run the full cross-spec CONVERGE and publish a severity-ranked residual
  list;
- keep owner-gated items open and state the exact next SQL, credential, DNS,
  or deployment action.

## Current NOT DONE boundary

No claim of full completion is authorized. The local unit/build gates are not
green, Spec 003 is not implemented in its ledger, Spec 006 runtime/admin/MCP
proof is open, Spec 005 has matrix drift and owner proofs, Spec 004 retains
runtime/evidence debt, and the current club fixes are not deployed. Production
payment, email/DNS, cron, migration, and authenticated TestSprite evidence
remain separate owner-controlled gates.

