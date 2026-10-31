# US5 — assistant session actions (T033–T038)

Worktree `w-ms-1028`, branch `work/ms-1028`, baseline `a19798752`. Local evidence only: no live
MCP registration, no deployed assistant, no target database, no second account.

## DID

- Extended `src/test/023-mcp-lineup.test.ts` with a bench block (7 tests) and a tool-boundary
  confirmation matrix (6 tests). The in-memory RPC fake now enforces the same two guards the
  migration enforces: a player on a removed team (`TEAM_IN_USE`) and a bench smaller than the
  active SUBs plus vanishing slots on any team (`SUB_CAP_FULL`).
- Added `src/test/027-mcp-confirmation-matrix.test.ts` (13 tests) for the shared token helper.
- Added `src/test/027-mcp-links.test.ts` (20 tests) for review links and story URLs.
- Extended `src/lib/mcp/tools/host-set-lineup.ts` with `bench_per_team` (integer 0–99):
  validated before a token is minted, included in the preview summary and in the confirmation
  fingerprint, applied through the existing `saveLineupSettings` → `host_set_lineup_settings` RPC.
  No bench-only tool, no direct table write, no new column, no migration.
- Added `capacity` to `LineupView` so the preview can state the capacity-derived default instead of
  guessing. `loadSessionLineup` fills it; the guest view passes `null` because the public preview
  does not read it.
- Audited 150 registered tool files and recorded the session action matrix in
  `evidence/mcp-role-matrix.md`. No authority or confirmation gap was proven, so no guard was
  changed (T036 is audit + record only, as the task allows).

## EVIDENCE

### Bench, end to end in source

| Claim | Test |
|---|---|
| A preview shows `bench_per_team` and `bench_source`, and writes nothing | `023-mcp-lineup.test.ts` — "previews the bench and writes nothing…" |
| Confirm stores the number as `position_limits.SUB` and audits `bench_per_team` | same test |
| An omitted bench previews and saves the capacity-derived default (16 capacity, 2 teams, 5 starters → 3) | "an omitted bench previews and saves the capacity-derived default" |
| −1, 100 and 1.5 are refused as `INVALID_BENCH` before any token | "refuses a bench outside 0..99…" |
| A bench below the occupied SUBs is refused and drops nobody | "refuses a bench smaller than the occupied SUBs and drops nobody" |
| A larger bench never changes `sessions.capacity` | "a larger bench never changes the session's join capacity" |
| The bench is inside the confirmation fingerprint | "the bench is part of the confirmation fingerprint" |
| A non-host player cannot change the bench | "a player who is not the host cannot change the bench" |

### Confirmation matrix (shared helper + tool boundary)

| Case | Refusal | Side effect |
|---|---|---|
| missing token | a preview is returned, never an apply | none |
| malformed token (field count, version, truncation) | `confirm_token_invalid` | none |
| wrong actor | `confirm_token_invalid` | none |
| wrong tool | `confirm_token_invalid` | none |
| wrong target | `confirm_token_invalid` | none |
| changed state or changed arguments | `confirm_token_stale` | none |
| expired (at and after 15 minutes) | `confirm_token_expired` | none |
| reused nonce | `confirm_token_used` | none |
| ledger infrastructure error | `confirm_token_unavailable` | none |
| one invalid entry in a multi-entry redemption | the whole set is refused | no nonce is spent |
| missing signing key | throws; no weaker fallback | none |

### Links

| Claim | Test |
|---|---|
| The review path uses the readable slug | `027-mcp-links.test.ts` |
| A missing, blank or non-string slug falls back to the UUID path | same file |
| A slug needing encoding is encoded, not concatenated raw | same file |
| A private draft, an absent article and a published article with no slug all return `article_url: null` | same file |
| `live_indexed`, `live_noindex` and `pending` return the public blog URL; `live_noindex` keeps its reason | same file |
| Readiness (`article_status`) and the actual article (`session_article_status`) are separate fields and never disagree | same file, both tools |
| The review link is hidden outside the window while the recap and story links remain | same file |

### Browser versus assistant bench agreement

| Step | Browser (`TeamsLineupStep` → `lineup.functions.ts`) | Assistant (`host_set_lineup`) | Agreement |
|---|---|---|---|
| Field name on the wire | `bench_per_team` | `bench_per_team` | yes |
| Optional / omitted behaviour | omitted → `defaultLimits(...).subCap` | omitted → `defaultLimits(...).subCap`, shown in the preview | yes |
| Bound | clamped to 0–99 in the control; server refuses otherwise | refused before the preview | yes |
| Write path | `saveLineupSettings` | `saveLineupSettings` | yes |
| Storage | `session_lineup_settings.position_limits.SUB` | same | yes |
| Capacity | never changes `sessions.capacity` | never changes it (test) | yes |
| Unsafe reduction | RPC raises `SUB_CAP_FULL`, nobody drops | refused before the token, and the RPC still enforces it | yes |
| Editing an existing lineup | the edit sheet seeds `benchPerTeam` from the saved `SUB` | the caller must pass it; omitting resets to the derived default | **difference in defaults, documented** |

The browser half of that table is source-level (`027-lineup-bench.test.tsx` drives the control and
the payload, not a rendered browser). The assistant half is `023-mcp-lineup.test.ts`. A rendered
browser-versus-live-assistant comparison is **UNVERIFIED — no deployed build and no live MCP
registration**.

## FAILED

- None in the new suites.
- Pre-existing failures in the wider MCP/lineup batch, all in files this work did not touch
  (`git diff` for each referenced file is empty):
  1. `all-mcp-tools-registered.test.ts` expects 11 `_*.ts` helpers; HEAD contains 10 and the count
     is still 10 after this work.
  2. `mcp-premium-017.test.ts` expects `host-create-session.ts` to contain
     `fingerprintConfirmState({ actor: userId, action: "host_create_session", payload })`; that
     string is absent at HEAD.
  3. `mcp-premium-017.test.ts` expects 3 `requireSessionHost(ctx,` calls in
     `session-payment-ops.server.ts`; HEAD contains 5.
  4. `mcp-feed-read-errors.test.ts` mocks `@/lib/mcp/tools/_admin` without `supabaseForUser`, which
     the untouched `admin-get-channel-feed-status.ts` imports.
- `022-sm-session-mcp-matrix.test.ts` failed once in one parallel batch and passed alone and in the
  next batch. Recorded as a flake, not as a pass.

## BLOCKED

- Live MCP registration and the deployed assistant: no authorized MCP/database path in this
  worktree (`mcp__ilwir__*` is not available).
- A rendered browser-versus-assistant bench confirmation: no deployed build whose `/version.json`
  equals the pushed SHA.
- A second account for a real wrong-actor confirmation attempt.

## NOT DONE

- T036 changed no tool. The audit found no gap that T033 proved; a real repair would need a proven
  defect, which the evidence does not contain.
- `host_request_reviews` sends notifications without a preview or token. Recorded in the matrix as
  an observation, not repaired: it is host-only and per-player idempotent, and no test in this spec
  classifies it as a defect.
- `host_get_lineup` still does not return the bench cap, only the number of players on the bench.
  Left unchanged: it is a read-completeness gap, not the authority/confirmation gap T036 scopes.
