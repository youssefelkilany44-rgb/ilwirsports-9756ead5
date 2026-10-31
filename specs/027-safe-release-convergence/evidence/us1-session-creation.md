# US1 — Duplicate-Safe Session Creation

Spec 027, Phase 3 (T006–T009). Worktree `w-ms-1028`, branch `work/ms-1028`,
baseline HEAD `a197987527fe8a770326b4190ed849e67c3a81ae`.

Evidence class: **FIXED LOCALLY / LOCALLY TESTED**. Nothing here is
deployed-browser evidence.

## Red first (T006)

New file `src/test/027-session-create-recovery.test.tsx` (9 tests) written and
run before any implementation change:

```text
Tests  6 failed | 3 passed (9)
× immediate creation > creates once and navigates only to the persisted UUID
× delayed outcome > shows recovery after the threshold without issuing a second create
× delayed outcome > keeps the same request alive and navigates once when it later succeeds
× delayed outcome > lets the host check existing sessions with the draft retained
× unknown and refused outcomes > treats a lost response as unknown: no automatic retry, draft kept
× unknown and refused outcomes > never navigates on an optimistic or malformed id
✓ unknown and refused outcomes > returns a definite refusal to editable failure instead of recovery
✓ duplicate protection > admits one create for a rapid double click
✓ duplicate protection > keeps the session when secondary lineup setup fails
```

The three pre-existing passes are the existing `useOnceAction` double-tap
guard, the existing membership-refusal toast, and the existing soft lineup
failure. They were preserved, not rebuilt.

## T007 — CompletionScene

**No component change was required.** `CompletionScene` already exposes the
three slots the recovery needs:

- `pending` holds the auto-close timer (`CompletionScene.tsx:99`) and the
  success chime/haptic (`CompletionScene.tsx:118`);
- `pendingLabel` renders the status pill only while pending;
- `children` renders an arbitrary panel inside the scene.

The route now drives those props from the create outcome, so the existing
reduced-motion behaviour and the "no cue before success" rule are untouched.
Adding a duplicate recovery prop would have been dead code.

## T008 — Outcome model

`src/routes/sessions.new.tsx`:

| Anchor | Change |
|---|---|
| `sessions.new.tsx:201` | `SESSION_CREATE_RECOVERY_MS = 8000` — UI-only delayed threshold |
| `sessions.new.tsx:209` | Definite-refusal allowlist; everything else is unknown |
| `sessions.new.tsx:452` | Recovery timer armed on submit; flips only `submitting → delayed` |
| `sessions.new.tsx:586` | A response without a persisted UUID rolls back the optimistic rows and becomes `unknown` |
| `sessions.new.tsx:640` | Success: timer cleared, outcome `succeeded`, draft cleared |
| `sessions.new.tsx:707` | Catch: definite refusal → editable failure; anything else → `unknown`, scene stays open |
| `sessions.new.tsx:738` | `keepWaiting` returns to pending and re-arms the prompt — no new request |
| `sessions.new.tsx:749` | `checkMySessions` navigates to `/sessions` with the draft untouched |
| `sessions.new.tsx:838` | Recovery panel, `data-testid="session-create-recovery"` |

Behaviour:

| Case | UI | Create calls | Navigation | Draft |
|---|---|---|---|---|
| Immediate success | pending → success scene | 1 | one `/sessions/$sessionId` with returned UUID | cleared |
| Delayed (>8s) | recovery: “Keep waiting”, “Check my sessions” | 1 | none | kept |
| Keep waiting, later success | back to pending → success | 1 | one UUID destination | cleared |
| Check my sessions | `/sessions` | 1 | list only, no session detail | kept |
| Lost response (`Failed to fetch`) | “We couldn't confirm your session”, only “Check my sessions” | 1, never retried | none | kept |
| Definite refusal (`MEMBERSHIP_REQUIRED:` etc.) | scene closes, editable wizard, existing toast | 1 | none | kept |
| Response with `optimistic-*` id | unknown recovery | 1 | none | kept |
| Double click | one attempt | 1 | — | — |
| Secondary lineup failure | soft notice, session stays | 1 | one UUID destination | cleared |

Definite refusals are limited to errors the server raises before it writes
(`MEMBERSHIP_REQUIRED:`, sport-settings validation, club-challenge validation,
membership resolution, capacity unavailable). A gateway/transport/unexpected
message is treated as unknown on purpose: the safe error is to ask the host to
look, never to invite a second create.

## Negative control found during implementation

The first green run still failed the immediate test: `localStorage` held the
draft after success. Cause: the 350 ms draft debounce scheduled on mount fired
*after* `clearDraft()` and rewrote the draft. Fixed by re-checking
`createSucceededRef` inside the timeout callback
(`sessions.new.tsx:307,313`) as well as at effect setup. This is a real
production bug — a host who creates a session within 350 ms of the last edit
would have been offered their own old draft on the next visit.

## T009 — Commands and counts

```bash
cd "D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-ms-1028" && \
NODE_OPTIONS="--experimental-loader=file:///D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-ms-1028/.tmp/vitest-pinned-runner-loader.mjs" \
node ./node_modules/vitest/vitest.mjs run \
  --workspace .tmp/vitest.unit.config.ts \
  src/test/027-session-create-recovery.test.tsx \
  src/test/023-wizard-lineup.test.tsx
```

Result: **2 files passed, 34 tests passed, 0 failed** (9 new + 25 existing).

Full focused baseline plus the new suite:

```text
Test Files  13 passed (13)
Tests       222 passed (222)
```

That is the 213-test baseline from `test-baseline.md` plus the 9 new tests.

TypeScript:

```bash
node --max-old-space-size=8192 ./node_modules/typescript/bin/tsc --noEmit
```

Exit 0. Note: `npm run typecheck` (default 4 GB heap) aborts with
`JavaScript heap out of memory` in this environment; the same compiler and
config pass with 8 GB. `npm run typecheck` also runs `pretypecheck`, which
rewrites `public/version.json`; that generated diff was reverted.

Focused lint (`node ./node_modules/eslint/bin/eslint.js <file>`):

- `src/routes/sessions.new.tsx`: only pre-existing `no-explicit-any` and
  prettier findings outside the edited regions.
- `src/test/027-session-create-recovery.test.tsx`: 4 `no-explicit-any`
  findings in the same harness pattern the existing
  `023-wizard-lineup.test.tsx` uses (that file has 6). The two prettier
  findings in the new file were auto-fixed.

## Not proven

- **UNVERIFIED —** real duplicate prevention after an ambiguous server commit.
  The component test proves the client never re-issues the request; it does not
  prove the server is idempotent, because `createSession` has no end-to-end
  idempotency key. The contract already records this split.
- **UNVERIFIED —** the deployed screen. No build was deployed; Phase D remains
  blocked until production `/version.json` equals the pushed SHA.
- **NOT DONE —** the recovery copy is English-only, matching the rest of the
  wizard. It is added to the spec 007 T051 literal sweep rather than shipping
  machine-drafted translations inside US1.
