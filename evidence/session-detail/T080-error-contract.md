# T080 — getSessionDetail error contract (evidence)

**Task:** Spec 012, Phase 8, T080.
**Source read:** `src/lib/sessions.functions.ts` @ `origin/main` `1aff5d5d15dbdaf1355945523e1efa4f0a073a54`
(blob `b676ed73d978d1066fbfd6af5def5aee0f0fb983`).
**Route read:** `src/routes/sessions.$sessionId.tsx` @ same main (blob `1e0b5d97c6827bd24e232e885c569756c92533e2`).
**Evidence class:** `CURRENT_GITHUB` + `SOURCE_ONLY` for the enumeration; browser
reproduction is `OG-8 / EXTERNAL_BLOCKED`.

## Step 1 — the closed set of `error` values (source-proven)

`getSessionDetail` is a `createServerFn({ method: "POST" })` with **no**
`.middleware([requireSupabaseAuth])`. It is therefore callable unauthenticated
and **never returns `UNAUTHORIZED`**. On success it returns
`{ session: <row>, participants, host, club_fixture }` with **no** `error` field.
On every failure it returns `{ session: null, participants: [], host: null, error: <CODE> }`
where `<CODE>` is exactly one of:

| Code | Trigger in `getSessionDetail` | Nature |
|---|---|---|
| `CONFIG_MISSING` | `!SUPABASE_URL \|\| !SUPABASE_PUBLISHABLE_KEY` | server misconfig; retry is futile → TERMINAL |
| `QUERY_FAILED` | the `sessions` SELECT returns a PostgREST `error` | transient RLS/db blip → RETRYABLE |
| `NOT_FOUND` | `maybeSingle()` returns no row | genuine miss **or** RLS-hidden private/no-access row |
| `SERVICE_FAILED` | unhandled exception in the outer `try/catch` | likely transient → RETRYABLE |

**This is the complete closed set.** There is no other `return` path that sets
`error`. The participants/host/venue-badge/slug-backfill sub-queries only `log`
their errors and never change the top-level `error` value.

### Consequence for the settled-state model (T081)

- Because a private/no-access session is hidden by RLS and surfaces as
  `NOT_FOUND` (not a distinct code), the classifier **cannot** synthesise
  `PRIVATE_OR_INVITE_REQUIRED` from this payload. That state is owned by the
  access-state layer (T085), from a different query.
- Because there is no `UNAUTHORIZED` from this function, `AUTH_REQUIRED` is a
  route-level derivation (T084) via `requireAuthClient` in `beforeLoad`, not a
  payload code.

## The three indefinite-skeleton paths in current main (addendum 12.3)

Confirmed present in `sessions.$sessionId.tsx` at the SHA above:

1. **Thrown/rejected query** after `retry: 2` → `rawData` is `undefined`,
   `stable404` is `false` → `if (!s) { if (!stable404) return <SessionDetailSkeleton/> }`.
   `isError`/`error` are **never destructured** from `useQuery`.
2. **Non-`NOT_FOUND` code** (`QUERY_FAILED`, `SERVICE_FAILED`, `CONFIG_MISSING`):
   `stable404` requires `error === "NOT_FOUND"`, so any other code keeps
   `stable404` false → indefinite skeleton.
3. **`NOT_FOUND` with `missStreak === 1`** and nothing scheduled to refetch
   (`refetchOnWindowFocus: false`, no interval) → `stable404` needs
   `missStreak >= 2` → indefinite skeleton.

## Steps 2–4 — browser reproduction (OG-8, not performed)

No browser/Playwright/CDP is available in this implementation environment.
Per T080's owner-gate clause, the task degrades to step 1 (done above) and T081
proceeds on the closed set alone. The owner-observed "session loads forever"
report is **consistent with all three source paths**; which one(s) fire in the
owner's session is deferred to T087's browser matrix (OG-8). This file does not
claim a runtime reproduction.

## Verdict

Closed error set enumerated and written down (acceptance met for the
source-provable half). The owner-observed failure maps to the
indefinite-skeleton class (one or more of paths 1–3); the exact path is OG-8.
