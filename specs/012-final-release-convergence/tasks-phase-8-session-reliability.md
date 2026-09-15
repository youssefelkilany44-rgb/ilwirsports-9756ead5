# Tasks 012 — Phase 8: Session-Detail Settled-State Reliability

**Additive task file.** Appends Phase 8 to [`tasks.md`](tasks.md) without rewriting it.
Owns [`spec-addendum-2026-09-16.md`](spec-addendum-2026-09-16.md) FR-016/017/018 and
SC-011/012/013. Task ids `T080`–`T089` are chosen to not collide with `T001`–`T077`.

**Ordering:** Phase 8 runs **before** Phase 7 (release) and may run in parallel with
Phases 1–6 only where the `[P]` marker appears. `T080` is strictly first.

**Do not modify** (out of scope for every task here): `join_session` or any SQL function;
`getSessionDetail`'s success payload shape; the `lastGoodRef` / `servingStale` /
`placeholderData` last-known-good machinery; the `UUID_RE` `beforeLoad` redirect;
anything under Specs 001–011.

---

## T080 — [P0] Instrument and classify the real failure, before changing behaviour

**User-visible objective:** none yet. This produces the evidence that tells the next five
tasks which of the three §12.3 paths the owner actually hit.

**Investigation requirement — do NOT skip to the fix.** Three paths reach the indefinite
skeleton and they need different handling. Determine which one(s) fire in reality.

**Owning files:** `src/routes/sessions.$sessionId.tsx`, `src/lib/sessions.functions.ts`
(read first — the `getSessionDetail` error contract is authoritative and was not read in
Phase A).

**Steps:**
1. Read `getSessionDetail` and enumerate **every** value its `error` field can take, and
   every condition under which it returns `{ session: null }`. Record the closed set.
2. Add a temporary dev-only classifier log at the query boundary emitting:
   `queryKey`, `status`, `fetchStatus`, `isLoading`, `isError`, `error?.message`,
   `rawData?.error`, `missStreakRef`, `!!lastGoodRef.current`, `servingStale`, and the
   wall-clock ms since mount.
3. Reproduce the owner's case. Capture browser console, the network request, HTTP status,
   and the raw response payload.
4. Classify the observed outcome against the three §12.3 paths.

**Proof required:** console capture + network capture + HTTP status + response payload +
the enumerated `error` value set, committed under `evidence/session-detail/`.

**Acceptance:** the closed set of `getSessionDetail` error values is written down, and the
owner-observed failure is mapped to a named path. **If the observed payload does not match
any of the three hypothesised paths, record the new path and update the addendum §12.3
before proceeding** — do not force the evidence into the hypothesis.

**Owner gate:** OG-8 if no browser is available; then this task degrades to step 1 only
(the error-value enumeration, which is source-provable) and T081 proceeds on the closed
set alone.

---

## T081 — [P0] Introduce the settled-state model (pure, tested, no UI change)

**Depends on:** T080 step 1.

**User-visible objective:** none directly; this is the seam every later task consumes.

**Owning file:** new `src/lib/session-detail-state.ts`.

**Data authority:** derived only from the query result + navigator online state. It owns no
server truth and performs no fetching.

**Contract:**
```ts
export type SessionDetailState =
  | { kind: "LOADING" }
  | { kind: "LOADED" }
  | { kind: "STALE_SERVING" }
  | { kind: "AUTH_REQUIRED" }
  | { kind: "PRIVATE_OR_INVITE_REQUIRED" }
  | { kind: "NOT_FOUND" }
  | { kind: "OFFLINE" }
  | { kind: "RETRYABLE_ERROR"; errorId: string }
  | { kind: "TERMINAL_ERROR"; errorId: string };

export function classifySessionDetail(input: {
  isLoading: boolean; isError: boolean; error: unknown;
  payload: { session: unknown | null; error?: string } | undefined;
  hasLastGood: boolean; missStreak: number; online: boolean;
  msSinceMount: number;
}): SessionDetailState;
```

**Binding rules the function MUST encode:**
- `isError === true` → `OFFLINE` when `!online`, else `RETRYABLE_ERROR`. **Never** `LOADING`.
- `payload.error` is mapped through the **closed set from T080**, with an explicit
  `default:` arm that returns `TERMINAL_ERROR`. An unrecognised code may never fall
  through to a loading state.
- `hasLastGood && payload?.session == null` → `STALE_SERVING` (preserves today's banner).
- `NOT_FOUND` with `missStreak < 2` is allowed to remain `LOADING` **only** until the
  settle deadline, then it becomes `NOT_FOUND`. This closes §12.3 path 3.
- A settle deadline of **10000 ms** since mount: once exceeded with no `LOADED` and no
  `hasLastGood`, return `RETRYABLE_ERROR`. This is the backstop that makes an indefinite
  skeleton unreachable by construction.

**Unit tests (required, this task is not done without them):** one case per enumerated
`error` value; `isError` + online; `isError` + offline; unknown error code → `TERMINAL_ERROR`;
deadline exceeded → `RETRYABLE_ERROR`; `hasLastGood` + null payload → `STALE_SERVING`;
`NOT_FOUND` at `missStreak` 1 pre-deadline → `LOADING`, post-deadline → `NOT_FOUND`.

**Negative control:** a test asserting that **no** input combination returns `LOADING`
once `msSinceMount > 10000` and `hasLastGood === false`. This test is the guard against
regression and must be named so its purpose is obvious.

**Acceptance:** `tsc` clean; all cases green; the negative control green.

**What NOT to modify:** no route file changes in this task.

---

## T082 — [P0] Wire the route to the settled-state model

**Depends on:** T081.

**User-visible objective:** a session that cannot load now says what happened and offers a
way out, instead of spinning forever.

**Owning file:** `src/routes/sessions.$sessionId.tsx`.

**Client state changes:**
- Destructure `isError` and `error` from the detail `useQuery`. They are currently
  discarded; that omission is the primary defect.
- Track `mountedAt` once; feed `msSinceMount` to the classifier.
- Replace both skeleton `return`s with a single switch on `classifySessionDetail(...)`.
- Keep `retry: 2`, `retryDelay`, `placeholderData`, `refetchOnWindowFocus: false`,
  `lastGoodRef`, `missStreakRef` and the `servingStale` banner exactly as they are.

**UI behaviour per state:** `LOADING` → `SessionDetailSkeleton` (transient only).
`LOADED` → page. `STALE_SERVING` → page + existing amber banner.
Everything else → `SessionDetailUnavailable` variant from T083.

**Preserve:** the `ReportingErrorBoundary` wrapper, the `errorComponent` and
`notFoundComponent` route options, and the rule that raw `error.message` is never rendered.

**Tests:** component tests driving the query to each state via a mocked server fn, asserting
the rendered state and that the skeleton is absent in all seven settled states.

**Acceptance:** SC-011 cases 1, 5, 11 pass locally. **Proof:** component test output +
screenshots per state.

**Owner gate:** OG-8 for the browser half.

---

## T083 — [P0] Honest recovery UI for every settled state (owns FR-017)

**Depends on:** T081.

**User-visible objective:** each failure names itself truthfully and gives the one action
that actually helps.

**Owning files:** `src/routes/sessions.$sessionId.tsx` (`SessionDetailUnavailable`),
or extract to `src/components/sessions/SessionDetailUnavailable.tsx` if it grows.

**Per-state copy + affordance:**
| State | Title | Primary action |
|---|---|---|
| AUTH_REQUIRED | Sign in to view this session | Sign in, carrying `redirect=/sessions/{id}` |
| PRIVATE_OR_INVITE_REQUIRED | This session is private | Request access, or Back to sessions |
| NOT_FOUND | Session not found | Browse sessions |
| OFFLINE | You're offline | Retry (auto-retries on `online` event) |
| RETRYABLE_ERROR | We couldn't load this session | Try again |
| TERMINAL_ERROR | Something went wrong | Try again + visible short error id |

**Required behaviours:** never render raw backend text; `aria-live="polite"` on the state
region; retry button disabled while a refetch is in flight (no double-submit); ≥44px tap
targets; keyboard reachable; `errorId` is a short correlation id, not a stack trace.

**A11y / RTL / dark / reduced-motion:** verify each state at 320 and 430 in light and dark,
LTR and RTL, with reduced motion. Safe-area aware; must not sit under the bottom nav.

**Tests:** a11y assertions per state; a double-click-retry test asserting one in-flight
refetch; an RTL snapshot at 320.

**Acceptance:** SC-012 — three distinct labelled recoverable captures.

---

## T084 — [P0] AUTH_REQUIRED on the detail read, not only on join

**Depends on:** T081.

**User-visible objective:** an expired session on a deep link asks you to sign in and
returns you to the session, instead of spinning or bouncing you home.

**Root-cause note:** `beforeLoad` early-returns on the server (`typeof window === "undefined"`),
so `requireAuthClient` never runs during SSR; and the detail query has no `UNAUTHORIZED`
handling at all (only `doJoin` does).

**Requirements:** map the unauthenticated/`UNAUTHORIZED` outcome to `AUTH_REQUIRED`;
sign-in must carry `redirect` back to `/sessions/$sessionId` **preserving `?invite=`**;
do not change the existing client-side `requireAuthClient` call or introduce an SSR auth
redirect in this task (that is a separate architectural decision — record it, don't do it).

**Negative tests:** signed-out deep link does not land on `/`; the invite token survives
the round trip; a signed-in user sees no auth state.

**Acceptance:** SC-011 cases 7 and 8. **Owner gate:** OG-8.

---

## T085 — [P1] Stop rendering "Invite required" from a failed access read (owns FR-018)

**Depends on:** T081.

**User-visible objective:** a club member is never wrongly told they need an invite.

**Root cause:** the `session-access-state` query uses `retry: false`; on failure
`accessState` is `undefined`, so `evaluateSessionAccess` receives
`isClubMember: false, hasInvite: false` and returns `invite_required` — indistinguishable
from a real denial.

**Requirements:** distinguish *denied* from *unknown*. On an errored/absent access read,
render an indeterminate state with a retry, not a denial. Do not widen any server-side
permission, and do not change `evaluateSessionAccess`'s decision table for known inputs.

**Tests:** access query errors → no "Invite required"; genuine non-member → still denied;
club member with a successful read → Join.

**Acceptance:** SC-013. **What NOT to modify:** RLS, `getMySessionAccessState` server logic.

---

## T086 — [P1] [P] Apply the settled-state contract to the sessions list and sibling routes

**Depends on:** T081. Parallel-safe with T083–T085 (disjoint files).

**User-visible objective:** the same guarantee on the Sessions tab and session sub-pages,
since the owner's report names "Sessions/session navigation".

**Owning files:** `src/routes/_tabs.sessions.tsx`, `src/routes/sessions.mine.tsx`,
`src/routes/sessions.map.tsx`, `src/routes/session.$slug.tsx`, `src/routes/join.$slug.tsx`,
`src/routes/sessions_.$sessionId.info.tsx`.

**Investigation first:** for each file, record whether it reads `isError`. Only refactor the
ones that do not. Reuse `classifySessionDetail`; do not fork the classifier.

**Acceptance:** no listed route can rest on a skeleton after its query settles; one test per
refactored route. **Proof:** per-route test output + a table of which files needed a change.

---

## T087 — [P1] Six-width browser matrix for the twelve session-detail cases

**Depends on:** T082, T083, T084.

**Owning files:** new `e2e/session-detail-settled-states.spec.ts`; reuse the existing
Playwright config and the six-width harness already used by `e2e:seven-tabs`.

**Matrix:** the twelve cases of addendum §12.4 × widths 320/360/375/390/430/768, plus
desktop for cases 1, 5, 11. Roles: player, host, staff where relevant.

**Per case capture:** settled state, console, network, HTTP status, payload class, query key,
ms-to-settle, retry count, screenshot.

**Also assert:** zero horizontal overflow, exactly one `<main>` landmark, bottom nav intact,
sticky CTA clear of the safe area, back behaviour, refresh, stale-cache re-entry.

**Acceptance:** SC-011 — 12/12 settled, zero skeletons at rest, at every width.

**Owner gate:** OG-8. If Playwright cannot launch (a known condition on the owner's
machine — `main`'s own commit message records routing around it via CDP), fall back to the
recorded CDP DOM-measurement method and **label the evidence as CDP, not Playwright**.
Do not report a CDP measurement as a Playwright pass.

---

## T088 — [P1] Regression guard: indefinite skeleton becomes structurally impossible

**Depends on:** T081, T082, T086.

**Requirements:** a repo-level test asserting that no route module returns a skeleton
component from a branch reachable after query settle — implemented as a lint/AST or
source-scan check over `src/routes/**` for the anti-pattern "skeleton returned while
`isError` is not consumed". Plus the T081 negative control kept in the unit suite.

**Acceptance:** the check fails on a deliberately reintroduced defect (prove it by
reverting one line temporarily) and passes on the fixed tree. **Proof:** both runs.

---

## T089 — [P0] Phase 8 honest completion report

**Depends on:** T080–T088.

**Requirements:** report per the constitution template — `VERIFIED` (action + exact command
+ output), `FAILED`, `BLOCKED`, `NOT DONE` (mandatory, unsoftened), `NEXT SAFE ACTION`.
Separate source-level passes from browser proof. Name OG-8 wherever a live proof is blocked.
State explicitly which of the three §12.3 paths were observed versus only defended against.

**Acceptance:** no claim in the report lacks a named evidence class.

---

## Phase 8 summary

| | |
|---|---|
| Tasks | 10 (T080–T089) |
| P0 | 6 (T080, T081, T082, T083, T084, T089) |
| P1 | 4 (T085, T086, T087, T088) |
| Parallel `[P]` | 1 (T086) |
| Requirements owned | FR-016, FR-017, FR-018 |
| Success criteria owned | SC-011, SC-012, SC-013 |
| Owner/external gates | OG-8 (browser) |
| Strict order | T080 → T081 → {T082, T083, T084, T085, T086} → T087 → T088 → T089 |
