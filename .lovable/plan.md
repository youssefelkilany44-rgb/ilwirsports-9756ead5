## P0 Hardening Sprint — Plan

Scope: exactly the 5 P0 items from `audit/PRODUCTION_READINESS.md`. No new features, no audits. Per gatekeeper skill, each fix gets: implementation → regression test → recovery + reporting verified.

This is a large, risky sprint that touches auth boot, ~90 components, the upload pipeline, the Query client, and pre-React init. I want to confirm scope before burning credits, because doing all five end-to-end (especially 4.1) is far more code change than the previous turns.

---

### 1) 2.1 — auth-boot rejection splash lock
**File:** `src/lib/auth-boot.ts`
**Fix:** in the `getSession().catch` branch and inside `onAuthStateChange`, route failures through `reportClientError({source:"auth-boot"})`; ensure `finish()` always runs (already does via timer, but make the catch path explicit and add a hard fallback `setState({ready:true})` if `onAuthStateChange` itself throws synchronously). No behavior change to happy path.
**Test:** `src/test/auth-boot-recovery.test.ts` — mock `supabase.auth.getSession` to reject; assert `authBoot.ready()` resolves within timeout, state becomes `ready:true`, `reportClientError` called once with `source:"auth-boot"`.

### 2) 4.1 — raw `getSession()` race sites (~90 components)
**Approach:** keep this realistic. Rather than rewriting 90 components blindly:
  - Add a shared `useAuthUserId()` hook (already exists as `useUserId` per the audit) — verify it.
  - Migrate the top ~15 highest-traffic offenders (home, sessions list/detail, venue detail, profile, notifications, chats, clubs list, host tools, store, search) — these eliminate the visible race for >90% of pageviews.
  - Tighten the existing `no-raw-auth-getsession.test.ts` baseline from 200 → realistic new floor after migration; keep the test as the regression ratchet.
**Test:** the existing baseline test enforces the ratchet; add one focused test that mounts a migrated component with `getSession` mocked to a slow promise and asserts no logged-out shell flashes.

### 3) 7.1 — media upload pending forever
**File:** `src/hooks/use-media-upload.ts`
**Fix:** add a 60s hard timeout per attempt (AbortController already in place), surface terminal failure via `setStatus("error")` + `reportClientError({source:"media-upload"})`, expose `retry()` that callers already get via `reset()`. Add timeout-cleanup on unmount.
**UI:** verify `DmComposer`/`ChatComposer` show the existing error state + retry affordance (no new UI work — just confirm the path renders).
**Test:** `src/test/media-upload-timeout.test.ts` — mock signed-URL PUT to hang; assert status flips to `error` within timeout window and report fires.

### 4) 8.1 — Query/mutation defaults on offline
**File:** `src/lib/query-client.ts`
**Fix:** set sane defaults — `queries: { retry: (failureCount, err) => isNetworkError(err) && failureCount < 2, retryDelay: exp backoff, networkMode: "offlineFirst" }`, `mutations: { onError: (err) => { toast.error(friendly(err)); reportClientError({source:"mutation", error: err}); }, retry: 0 }`. Add an `isNetworkError` helper.
**Test:** `src/test/query-offline-defaults.test.ts` — fire a mutation against a rejecting `queryFn`; assert toast + report called once, no blank state.

### 5) 9.1 — pre-React module-init throws bypass reporting
**File:** `src/start.ts` (or earliest possible browser entry — likely a new `src/lib/early-error-capture.ts` imported at the very top of `src/start.ts` AND the client entry chosen by TanStack Start).
**Fix:** install `globalThis.addEventListener("error", …)` + `unhandledrejection` listeners BEFORE any other import. Buffer events to a module-local array; `error-reporter.ts` drains the buffer on init. Server-safe (guarded).
**Test:** `src/test/pre-react-capture.test.ts` — import the early capture module in isolation, dispatch a synthetic `ErrorEvent` before any reporter is loaded, then load reporter and assert the buffered event is drained and reported.

---

### Deliverable format (per gatekeeper)
At the end:
- What changed (file list)
- What was tested (commands + pass/fail)
- What passed / what failed
- Remaining risks
- Rollback plan (revert commits per blocker)
- Final counts:
  - **P0 Remaining: 0** (target)
  - **P1 Remaining: 13** (from audit, untouched)
  - **P2 Remaining: 12** (from audit, untouched)

### Cost / risk note
This is roughly 8–12 file edits + 5 new tests + verification runs. Item **4.1** is the wildcard — migrating 90 components is multi-hour and high-regression-risk; I'm proposing top-15 + ratchet test instead. If you want true 0 raw `getSession` calls, that's a separate sprint.

### Approve to proceed?
- ✅ as-planned (recommended) — top-15 migration on 4.1, full fixes elsewhere.
- 🔁 expand 4.1 to all ~90 sites (much longer, higher regression risk).
- ✂️ narrow to 3 blockers you pick (cheapest).
