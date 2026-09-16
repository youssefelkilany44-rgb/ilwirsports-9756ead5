# T083 + T088 — Session recovery UI and structural guard

**Branch** `implement/spec-kit-phase-b-2026-09-16`
**Date** 2026-09-16
**Spec** 012-final-release-convergence — Phase 8 (session detail reliability)
**Evidence class** `PROVEN_SOURCE` / `SOURCE_READY` — **not** `CI_GREEN`, **not** `PROVEN_RUNTIME`
**ACTIONS_INFRA** `OWNER_GATED` / `NO_RUNNER_ALLOCATED` (see `evidence/ci/actions-infrastructure-2026-09-16.md`)

Nothing in this document may be read as a runtime, CI or live claim. No
GitHub-hosted runner has executed this branch; every statement below is
verifiable only by reading the committed source.

---

## 1. T083 — professional recovery UI

**File** `src/components/sessions/SessionDetailParts.tsx`
**Commit** `59209f4050d644da943500aab3ee3b0018f54df7`

The previous surface was a single generic card ("Session not ready") used
for every non-success state, with the same icon, the same headline and a
"Try again" button that was offered even where retrying cannot change the
answer. That is a developer placeholder, not a product state.

### 1.1 What now exists

`SessionDetailRecovery` renders one deliberate surface per classifier
kind. `sessionRecoveryCopy(kind)` is a **pure** function holding the
copy and the affordance decision, which is why the contract is testable
without a renderer.

| Classifier kind | Eyebrow / headline intent | Primary affordance | AT severity |
| --- | --- | --- | --- |
| `LOADING` | not handled here — the route keeps rendering the skeleton, and only while the classifier still says LOADING (bounded by the 10s settle deadline) | — | — |
| `NOT_FOUND` | honest absence, explicitly not the player's fault | Find a session (`/sessions`) | `role=status` polite |
| `OFFLINE` | connectivity-specific, reassures that an existing place in a session is safe | Retry, **disabled while still offline**, plus a waiting-for-connection line | polite |
| `RETRYABLE_ERROR` | states ownership ("this is on our side, not yours") | Retry with `aria-busy` + spinner while in flight | `role=alert` assertive |
| `TERMINAL_ERROR` | honest non-retryable treatment; does **not** offer a retry that cannot work | Find a session | assertive |
| `AUTH_REQUIRED` | sign-in, promising return to the same place | Sign in, carrying `signInRedirect` | polite |
| `PRIVATE_OR_INVITE_REQUIRED` | invite-only, directs the player to the host | none (no false retry) | polite |

### 1.2 Quality properties (source-verifiable)

- **No leaked internals.** The component renders only authored copy or a
  caller-supplied authored `message`. There is no `error.message`, no
  PostgREST/Supabase vocabulary, no code, no identifier, no stack.
- **Targets and focus.** A shared `CONTROL_BASE` class enforces
  `min-h-[44px]`, `focus-visible:ring-2` with an offset ring, and a
  disabled treatment. All affordances are real `<button>` / `<Link>`
  elements, so keyboard and screen-reader semantics come for free.
- **Focus handling.** The headline is `tabIndex={-1}` and receives focus
  on mount and on kind change, so keyboard and screen-reader users land
  on the explanation instead of the top of the document.
- **Live regions.** Genuine failures use `role=alert` / `aria-live=assertive`;
  absence and access states use `role=status` / `aria-live=polite`. An
  unavailable session is information, not an interruption.
- **Layout.** Card is `max-w-sm` with `overflow-hidden` and only logical
  spacing utilities, so it is RTL-safe and cannot overflow horizontally
  at 320px. Container padding is
  `calc(var(--bottom-nav-h) + 6rem + env(safe-area-inset-bottom))`,
  clearing BottomNav, the floating Ask ILWIR pill and the iOS inset.
- **Motion.** No entrance animation at all, so there is no layout shift
  and nothing to suppress under `prefers-reduced-motion`. The only
  animation is the retry spinner, which appears solely while a retry is
  in flight.
- **Visual language.** Obsidian surface, per-tone ring/icon treatment
  (neutral / amber / rose / emerald), `font-display` headline, uppercase
  tracked eyebrow — consistent with the existing ILWIR session surfaces
  rather than a generic error page.

### 1.3 Compatibility decision

`SessionDetailUnavailable` is retained as a thin wrapper delegating to
`SessionDetailRecovery`, with `kind` optional. Reason: the route file
(`src/routes/sessions.$sessionId.tsx`, 79.6 KB) is rewritten whole by the
available write mechanism, so wiring it is its own commit. Until that
commit lands, the route compiles unchanged and already benefits from the
new layout, focus, target-size and live-region behaviour — but the
**per-kind copy and affordances are not yet selected by the route**.

> **Open, stated honestly:** route wiring of `kind` (and therefore
> AUTH_REQUIRED sign-in + deep-link preservation) is **NOT DONE**. It is
> tracked as the T084 wiring commit.

### 1.4 Tests

**File** `src/test/session-recovery-copy.test.ts` — commit
`bdf71513e55f91a264c99e9f00c62bc8f4200ff0`

Eight assertions over the pure copy map:

1. every kind returns complete copy, headline <= 48 chars (320px scan);
2. no forbidden vocabulary (postgrest, supabase, pgrst, rls, sql, jwt,
   token, 401/403/404/500, undefined, null, exception, stack,
   `QUERY_FAILED`, `SERVICE_FAILED`, `CONFIG_MISSING`, uuid, …);
3. retry is offered **only** for `OFFLINE` and `RETRYABLE_ERROR`;
4. `signIn` is the primary affordance of `AUTH_REQUIRED` and nothing else;
5. failure copy never blames the player, and `RETRYABLE_ERROR` states
   ownership explicitly;
6. **T085 invariant at the copy layer** — no kind other than
   `PRIVATE_OR_INVITE_REQUIRED` may use "invite" or "private" language,
   so an UNKNOWN or failed state cannot be dressed up as a denial;
7. assertive AT escalation only for real failures;
8. a labelled primary affordance exists exactly when one is offered.

Status: `SOURCE_READY / CI_PENDING`. These tests have **not** executed —
no runner exists on this repository yet, and there is no local Node/vitest
environment able to resolve this project's `@/` aliases.

---

## 2. T088 — structural regression guard

**File** `scripts/guard-session-detail-integration.mjs`
**Commit** `e508abbc038a5c72bbaf2028c1ae2ee390d08bb9`

T081 proved the classifier is correct in isolation. A pure classifier
test cannot stop the **route** from drifting back to rendering a skeleton
on a settled failure. This guard protects the route integration.

### 2.1 Invariants encoded (not a source snapshot)

| Code | Invariant |
| --- | --- |
| `ROUTE_ERROR_NOT_CONSUMED` | the `useQuery` result must destructure `isError` **and** `error` — the exact omission that caused the original defect |
| `ROUTE_SKELETON_UNGUARDED` | every `<*Skeleton>` element in the route must be reachable only from a branch mentioning `LOADING` |
| `ROUTE_CLASSIFIER_MISSING` | loading/error state may not be decided ad hoc; the classifier must own it |
| `ROUTE_CLASSIFIER_INPUTS_INCOMPLETE` | the classifier call must receive `isLoading`, `isError`, `error`, `msSinceMount`, `online` — dropping the elapsed-time or connectivity input silently restores unbounded LOADING |
| `ROUTE_RAW_ERROR_LEAK` | no `{error.message}`-style expression may reach JSX |
| `CLASSIFIER_DEADLINE_MISSING` / `CLASSIFIER_DEADLINE_UNUSED` | the classifier must own a settle deadline and actually evaluate it |
| `CLASSIFIER_ORDER_REGRESSION` | no LOADING result may be produced before `isError` is examined |

Skeleton detection is by **shape** (`<…Skeleton`), not by a hardcoded
component name, so renaming the skeleton does not silently disable the
protection.

### 2.2 The guard proves it detects the real failure mode

Per §6 of the release command, a guard that merely passes today is
worthless. The script ships negative controls and runs them **before**
checking the repository:

| Fixture | Must be detected as |
| --- | --- |
| error never destructured (the original defect) | `ROUTE_ERROR_NOT_CONSUMED` |
| skeleton rendered straight from `isLoading` | `ROUTE_SKELETON_UNGUARDED` |
| classifier bypassed entirely | `ROUTE_CLASSIFIER_MISSING` |
| deadline/connectivity inputs dropped | `ROUTE_CLASSIFIER_INPUTS_INCOMPLETE` |
| raw backend message rendered | `ROUTE_RAW_ERROR_LEAK` |
| settle deadline removed from classifier | `CLASSIFIER_DEADLINE_MISSING` |
| loading decided before error | `CLASSIFIER_ORDER_REGRESSION` |

A compliant positive control must report **zero** violations. If any
negative control stops being detected, the guard fails rather than
reporting a false green.

### 2.3 Coverage note (links to T086)

The T086 audit (`evidence/session-detail/T086-sibling-route-audit.md`)
left nine large sibling routes as `PENDING_AUDIT` because they cannot be
read manually within one working context. Extending this guard to scan
`src/routes/sessions*.tsx` and the `$slug` entry points is the mechanism
that closes them **mechanically in CI**. That extension is **NOT DONE**
in this commit; today the guard checks the detail route and the
classifier module only.

---

## 3. CI wiring

**File** `.github/workflows/typecheck.yml` — commit
`b0192a9c5de627cd470e00b591ffc72b49ac34cd`

- the existing focused-vitest step now also runs
  `src/test/session-recovery-copy.test.ts`;
- a new step runs `node scripts/guard-session-detail-integration.mjs`
  (self-test, then repository invariant) with an `::error::` annotation
  on failure.

No new workflow was created. Session-detail regression protection stays
in one job, consistent with §5 of the Phase B command (extend the most
appropriate existing test job; do not duplicate CI).

**This wiring has never executed.** Every run on this repository, on
every branch, for the last 198 Typecheck runs, terminated in ~3 s with no
steps array, `runner_id` absent, `total_ms: 0` and HTTP 404 on job logs.
The wiring is `CODE_READY`, not `CI_GREEN`.

---

## 4. Evidence boundary — what is NOT proven

| Claim | Status |
| --- | --- |
| Recovery UI compiles under strict TS | `CI_PENDING` — no runner |
| Recovery copy tests pass | `CI_PENDING` — never executed |
| Structural guard passes against the real route | `CI_PENDING` — never executed |
| Route selects the correct kind per state | **NOT DONE** — T084 wiring commit |
| AUTH_REQUIRED derives from real auth state | **NOT DONE** — T084 |
| Deep link + `?invite=` survive sign-in round trip | **NOT DONE** — T084, needs runtime proof afterwards |
| Access truth (UNKNOWN != DENIED) enforced at the data layer | **OPEN** — T085; copy layer already refuses to imply denial |
| Rendered appearance at 320/360/375/390/430/768/1280 | `EXTERNAL_BLOCKED` / OG-8 — T087, no browser lane |
| Focus order, live-region announcement, contrast in a real browser | `EXTERNAL_BLOCKED` / OG-8 |
| Phase 8 converged | **NOT converged** — T089 remains open |

T087 and T089 are deliberately left open. No fake green.
