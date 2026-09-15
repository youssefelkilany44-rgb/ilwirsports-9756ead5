# T086 — Sibling Session Route Audit

- Task: Spec 012 Phase 8, T086 (sibling session audit)
- Branch: `implement/spec-kit-phase-b-2026-09-16`
- Audited at SHA: `b8098673e726c6b4839753df0c039244e2dd965f`
- Evidence class: `PROVEN_SOURCE` (source inspection only; no runtime, no CI — `ACTIONS_INFRA=OWNER_GATED`)
- Outcome: **no sibling route is modified.** Zero routes classify as `SAME_ANTI_PATTERN`.

## Anti-pattern definition being searched for

The defect T082 repaired on `/sessions/$sessionId` was:

1. the route rendered a skeleton based on a truthy loading-ish condition, and
2. the query's `isError` / `error` were **not consumed at the route boundary**, and
3. therefore a **settled failure** (or a settled `null` payload) could fall through to an
   **indefinite skeleton** with no error state, no retry affordance and no exit.

A route is `SAME_ANTI_PATTERN` only if all three hold. A route that consumes no error but
still *settles into a rendered surface* is a different (usually copy/honesty) defect, not the
permanent-skeleton defect.

## Evidence matrix

| ROUTE | QUERY | LOADING CONDITION | ERROR CONSUMED? | SETTLED NULL BEHAVIOUR | PERMANENT SKELETON RISK? | CHANGE_REQUIRED? | CLASSIFICATION | REASON |
|---|---|---|---|---|---|---|---|---|
| `sessions.$sessionId.tsx` | `getSessionDetail` via `useQuery` | `classifySessionDetail(...).kind === "LOADING"` | YES (`isError`, `error`, `payload.error`) | classifier emits `NOT_FOUND` / `RETRYABLE_ERROR` / `TERMINAL_ERROR` / `OFFLINE` | NO — settle deadline (10s) forces a terminal classification | n/a (this is the T082 subject) | reference implementation | Route boundary consumes error; `pastDeadline` cannot classify `LOADING`. |
| `sessions_.$sessionId.recap.tsx` | `getSessionDetail` + `getSessionMvpAwards`, two `useQuery` | `detailQ.isLoading \|\| awardsQ.isLoading` -> full-screen `Loader2` spinner | **NO** — `isError`/`error` never read | falls through and renders the page with `s = undefined`: header title becomes `"Session"`, MVP block renders *"No MVP selected yet"*, breakdown renders *"No awards yet for this session"*, total XP renders `+0` | **NO** — on settle `isLoading` is false (react-query `isPending` clears on error), so the spinner is escaped | **NO** (out of T086 scope) | `DIFFERENT_DEFECT` | A settled backend failure is presented as a **truthful-looking empty result** ("no awards yet", `+0 XP`) instead of an error state. This is a data-honesty defect, not a permanent skeleton. Also note cache coupling: it reuses queryKey `["session", sessionId]`, the same key as the detail route. |
| `sessions_.$sessionId.settings.tsx` | `sessions` row via `useQuery` (queryFn rethrows `error.message`) | `isLoading` -> `Loader2` spinner | **NO** — only `data`/`isLoading` destructured | falls through to `!sportName` branch and renders *"This session has no sport assigned, so there are no sport-specific settings to edit."* | **NO** — spinner is escaped once settled | **NO** (out of T086 scope) | `DIFFERENT_DEFECT` | A load failure is misreported as a **product fact** ("no sport assigned"). Host also loses the save bar because `sportName` is null. Honesty defect, not permanent skeleton. |
| `sessions_.$sessionId.requests.tsx` | `sessions` meta via `useQuery` | none — no loading gate at all | n/a (render is unconditional) | `meta?.title ?? "Approve or decline"`; body is `SessionAccessRequestsSection` | NO | NO | `SAFE` | No skeleton gate exists, so the anti-pattern is structurally impossible. Host authorisation is enforced in `beforeLoad` (redirect, not a fake denial). |
| `sessions.$sessionId.checkin.tsx` | none (imperative `checkInWithQr` in `useEffect`) | local `state === "loading"` | YES — `try/catch` sets `state="error"` | n/a — 3-state machine always settles to `ok` or `error` | NO | NO | `SAFE` | Deterministic state machine with `role="status"` / `aria-live` on both outcomes. Minor note (not T086): the unknown-error branch renders the server `msg` verbatim as fallback copy. |
| `session.$slug.tsx` (+ `components/sessions/PublicSessionPreview.tsx`) | `previewSessionBySlug` via `useQuery`, `retry: 1` | `loading = q.isLoading \|\| authLoading` | partially — query error is not read, **but** the preview settles to a rendered surface | `PublicSessionPreview` renders headline `data?.title ?? "Session unavailable"` and keeps the sign-in CTA | **CONDITIONAL** — the query half settles safely; the `authLoading` half is the open question: if the auth provider never resolves, the headline stays *"Loading session…"* with a spinning `Loader2` indefinitely | NO (not from this route's own query) | `NEEDS_RUNTIME_PROOF` | The permanent-loading risk here is owned by the auth provider's settle behaviour, not by this route's query. Proving it requires runtime (blocked: OG-8 browser lane + `ACTIONS_INFRA`). Do not edit on suspicion. |
| `sessions.$sessionId.qr.tsx` | none | none | n/a | `beforeLoad` throws `redirect` to `/sessions/$sessionId` | NO | NO | `NOT_APPLICABLE` | Redirect-only shim, `component: () => null`. |
| `sessions.mine.tsx` | none | none | n/a | `beforeLoad` throws `redirect` to `/sessions` preserving `tab`/`highlight` | NO | NO | `NOT_APPLICABLE` | Redirect-only shim. |

## Not yet audited in this wave (honest boundary)

These session surfaces were **enumerated but not source-read** in this wave. They are large
enough that reading them exhausts the inspection budget of a single pass, and this
environment has no local checkout to grep. They are therefore recorded as `PENDING_AUDIT`,
not as `SAFE`:

| Route | Size (bytes) |
|---|---|
| `sessions_.$sessionId.arena.tsx` | 164,791 |
| `sessions_.$sessionId.payments.tsx` | 82,579 |
| `sessions_.$sessionId.chat.tsx` | 77,644 |
| `sessions_.$sessionId.host.tsx` | 68,954 |
| `sessions_.$sessionId.info.tsx` | 43,443 |
| `sessions_.$sessionId.scan.tsx` | 25,989 |
| `sessions_.$sessionId.dm.$participantUserId.tsx` | 20,810 |
| `$locale.session.$slug.tsx` | 6,788 |
| `join.$slug.tsx` | 4,688 |

**Mechanism to close this gap without guesswork:** T088's structural guard is written to scan
`src/routes/sessions*.tsx` (and the `$slug` entry points) for the invariant itself, so these
files are audited mechanically and repeatably in CI rather than by one-off manual reading.
That is the intended owner of the remaining coverage; this document does not claim they are
clean.

## Decisions

1. **No sibling route source is edited under T086.** Nothing classified `SAME_ANTI_PATTERN`.
   Per the task contract, healthy routes are not mass-refactored.
2. The two `DIFFERENT_DEFECT` findings (`recap`, `settings`) are **real** but out of T086's
   contract: they are *false-empty / false-fact* states on load failure, not permanent
   skeletons. They are raised for `/speckit.converge` to append as their own tasks rather
   than being smuggled into a Phase 8 task that does not cover them.
3. The `recap` queryKey collision with the detail route (`["session", sessionId]`) is recorded
   as an observation only. It is not proven harmful and is not changed here.
4. `session.$slug` is left untouched pending runtime proof of auth-provider settle behaviour.

## Evidence boundary

- `PROVEN_SOURCE` for every row in the evidence matrix.
- `UNKNOWN` for every row in the PENDING_AUDIT table.
- No `CI_GREEN`, `PROVEN_RUNTIME` or `PROVEN_LIVE` claim is made anywhere in this document.
- `ACTIONS_INFRA=OWNER_GATED` (`NO_RUNNER_ALLOCATED`) at the time of writing; see
  `evidence/ci/actions-infrastructure-2026-09-16.md`.
