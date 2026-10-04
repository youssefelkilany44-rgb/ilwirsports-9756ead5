# Spec 015 — Independent code review (T091)

**Fixed point:** `c3fad8c6c` · **Branch:** `feat/015-omni-store` · **Worktree:** `_codex_work/phase-c-0929`
**Range:** 27 commits, 247 files, +27 841 / −735
**Method:** two-axis review (Standards + Spec) run as parallel sub-agents, then **every
finding re-verified by the coordinator against the repository** — negative control per
reported absence. Verdict vocabulary: **fixed / accepted / blocked**.

Verification gates after the fixes: `git diff --check` clean · `tsc --noEmit` exit 0 ·
**24/24 PGlite harnesses** · 88/88 focused tests (8 files).

---

## Standards axis

| # | Finding | Verdict |
|---|---|---|
| S1 | **Two migrations shared version `20261003108000`** (`_public_view_capabilities.sql`, `_team_sheet_standings_gate.sql`). Supabase keys migrations by version prefix; a duplicate can be de-duplicated and **silently skipped** on apply. | **FIXED** |
| S2 | `team_sheet_standings_gate.sql:35` used `SET search_path = public`. The 015 contract (`contracts/rpc-and-routes.md:3`) requires `''` **or `public, pg_temp`**. Bare `public` leaves `pg_temp` searched *implicitly first* — the SECURITY DEFINER shadowing hazard. | **FIXED** |
| S3 | Raw `error.message` re-surfaced to callers at `src/lib/ask-ilwir/registry.ts:399,475,513`, `src/lib/store/store-trust.functions.ts`, and MCP `_staff.ts:57` / `_admin.ts:49`. Contract line 3: "user-safe error codes (never raw SQL text)". | **ACCEPTED** |
| S4 | Baseline smell *Duplicated Code / Shotgun Surgery*: `throw new Error(error.message)` repeated ~20× in `product-authority.server.ts` + `admin.functions.ts`; no single error-mapping helper. | **ACCEPTED** |

### S1 — FIXED

`git mv …20261003108000_team_sheet_standings_gate.sql → …20261003108500_team_sheet_standings_gate.sql`
(free slot between `…108000` and `…109000`). `public_view_capabilities` keeps `108000` —
it has more references (`store-public-catalogue.server.ts:34,113`,
`store-view-migration-chain.test.ts:67`, its own harness). References updated:
`src/test/015-competition-staff.test.ts:17`,
`scripts/verify-team-sheet-standings-gate-migration.cjs:23`,
`evidence/015/T073.md:5`, `evidence/015/security.md:49`.
Harness `verify-team-sheet-standings-gate-migration.cjs` → **PASS**.

### S2 — FIXED

`SET search_path = public` → `SET search_path = public, pg_temp`. The function body
qualifies every table (`public.league_seasons`, `public.league_standings`, …), so the
change cannot alter resolution; it only removes the implicit-`pg_temp`-first hazard.

### S3 — ACCEPTED (rationale + citation)

These paths are **staff-only** (`requireStaff` / `has_role('admin'|'store_manager')`) and
**fail closed** — an error denies the action. The messages reach an authenticated staff
operator (or the MCP/chat client acting for one), never a customer. This is the same
rationale already recorded for triaged item (a) and is consistent with it. **Not** a
customer-facing leak; recorded as a sweep candidate (see "Follow-ups"), not a blocker.

### S4 — ACCEPTED (judgement)

A shared error-mapping helper would be an improvement, but introducing one now would touch
the whole product-authority surface late in the release for no behaviour change. Recorded
as a follow-up.

**Clean (verified, not assumed):** every new table has `ENABLE ROW LEVEL SECURITY` +
`REVOKE ALL` from anon/PUBLIC + explicit policies; policies are idempotent; no secrets in
the diff; `staff-guard.server.ts` de-duplicating three `has_role` copies is a genuine
improvement.

---

## Spec axis

| # | Finding (spec line) | Verdict |
|---|---|---|
| P1 | **FR-G02 breached by FR-G07.** FR-G02 (`spec.md:238-239`): *"only distance, accuracy and result are stored, **never raw coordinates**"*; FR-G07 (`spec.md:250`) inherits *"the same rotating-code + distance model"*. `20261003105000_flex_rotating_scan.sql:75-76,172` persisted `issuer_lat/issuer_lng/issuer_geo_at` with **no purge**. | **FIXED** |
| P2 | **FR-D02 partial.** `spec.md:202-203` *"Claims are idempotent per (product, user\|email)"*; US-1 (`spec.md:98`) *"a second claim with the same email returns the same entitlement"*. `20261003102000_free_claim_rail.sql:111-113` dedupes on `idempotency_key` only, and the client mints a **fresh UUID per attempt** (`useAddToCartFlow.ts:265-267`, `free-claim.functions.ts:161`) → a repeat hits `FREE_CLAIM_LIMIT` (`:166`) instead of returning the first entitlement. | **ACCEPTED** |
| P3 | **FR-B02 partial.** `spec.md:180` *"`draft_edit_product_fields` patches are applied on publish"*. `store-publish-product-with-confirmation.ts:50` makes `apply_draft_id` **optional**; the patch is applied only `if (apply_draft_id)` (`:120`). | **ACCEPTED** |
| P4 | **FR-I01 over-restricted.** `spec.md:267` allows the splash on *"`/` and PWA launch"*; `intro-splash-scope.ts:37` additionally requires `display-mode: standalone`, so a browser tab on `/` never splashes. | **ACCEPTED** |

### P1 — FIXED

Added `purge_flex_issuer_geo()` + a guarded pg_cron job (`15 20 18 * * *` local) to
`20261003105000_flex_rotating_scan.sql`. It nulls `issuer_lat/issuer_lng/issuer_geo_at`
once the row is older than the **24 h** retention window FR-G02 itself names. This is
provably safe: `record_flex_scan` only honours the geo for **10 minutes**
(`issuer_geo_at < now() - interval '10 minutes'` → review, line ~338), and nulling all
three columns makes the sweep **idempotent** (a purged row stops matching). Scanner
coordinates were already never stored (only `pair_distance_m`).

Harness extended: asserts the aged geo is nulled, a fresh geo is **not**, a second sweep
returns 0, and `authenticated` cannot execute it. **PASS.**

**Residual (owner decision, see below):** a strict reading of "never raw coordinates"
would forbid *any* retention. The Flex ceremony needs the issuer's point at scan time
(the issuer is not present when the scanner scans), so zero retention is not
architecturally possible without changing the ceremony. 24 h matches FR-G02's own
presence-ping remedy; the owner may instead want the geo nulled immediately after the
first successful consume.

### P2 — ACCEPTED (safety intact; recorded for the owner)

The **safety** properties all hold: no duplicate entitlement is ever created, stock
decrements once, and the per-holder limit is enforced. The gap is UX/spec-literal: a
same-email repeat with a *new* key returns an error instead of the first entitlement. The
recovery path exists (FR-D04's passwordless link). Fixing it means changing the RPC's
error contract (`FREE_CLAIM_LIMIT` would stop being raised) and would invalidate T031's
committed tests — a deliberate owner decision, not a silent re-fix. **Follow-up listed.**

### P3 — ACCEPTED (capability present; auto-apply is the gap)

The two-step publish **is** implemented and the patch **can** be applied at publish. What
is missing is *automatic* application when `apply_draft_id` is omitted. The MCP caller is
told to pass it (`:91`). Recorded as a follow-up.

### P4 — ACCEPTED (deliberate T080 decision, stricter than the literal spec)

T080 chose "deny everything except an installed-app root launch". That is *stricter* than
FR-I01's literal wording but matches the cinematic's intent (an app-launch moment). Flagged
for owner awareness: relaxing it would show the splash on a web visit to `/`.

---

## Triage re-verification (the 6 items carried in from the prior reviewer)

Each was re-checked against the repository, not accepted on report.

| Item | Verification | Verdict |
|---|---|---|
| (a) raw `error.message` in product-authority + staff-guard `getRoles` | Callers are `admin.functions.ts`, `ask-ilwir/registry.ts`, `mcp/tools/store-*` (all `requireStaff`/`has_role`-gated). `staff-guard.server.ts:45` + `product-authority.server.ts:116…365`. Staff-only, fail-closed. | **ACCEPTED** (same rationale as S3) |
| (b) literal "Kit printing…" in `commerce-quote.server.ts:170` + `cart.functions.ts:192` | Present at the **base** `c3fad8c6c` (`commerce-quote.server.ts:110`, `cart.functions.ts:191`) → pre-existing, outside the 015 diff. | **ACCEPTED** |
| (c) `issuer_lat/lng` vs FR-G02 | **The triage under-called this.** Columns at `20261003105000:75-76,172,330`; no purge anywhere (`grep` for delete/purge/interval on `flex_match_secrets` → none). FR-G07 (`spec.md:250`) inherits FR-G02's "never raw coordinates". | **FIXED** (P1) |
| (d) MCP competition enum lacks cancel/postpone/close | `competition-staff-action.ts:14` = `["void_fixture","auto_confirm_stale_sheets","notify_captains"]`. The admin UI + `admin_close_season` MCP tool cover the rest. | **ACCEPTED** |
| (e) free-claim guest has no guest-account link | `evidence/015/T031.md:24-25` — guest branch uses `email_hash` only; no user, no account. Deliberate, documented. | **ACCEPTED** |
| (f) contract 403 vs code 404 | `evidence/015/T022.md:37-41` documents the anti-enumeration choice; code matches (`digital-delivery.server.ts:23-26,137`). | **ACCEPTED** |

---

## Owner decisions required before Phase C applies the migrations

1. **Flex issuer-geo retention (P1 residual).** Keep the 24 h purge (default, matches
   FR-G02), or tighten to null-immediately-after-consume (strict "never raw coordinates",
   costs a re-scan path). Migration is authored-not-applied, so either is free to change now.
2. **Free-claim holder idempotency (P2).** Leave as-is (repeat → `FREE_CLAIM_LIMIT`, safety
   intact) or implement holder-idempotent return (changes the RPC error contract).
3. **Splash scope (P4).** Keep installed-app-only, or allow a web visit to `/`.

## Follow-ups (non-blocking, recorded — not silently re-fixed)

- S3/S4 sweep: a shared `toUserSafeError()` helper replacing the ~20
  `throw new Error(error.message)` sites across `product-authority.server.ts` and
  `admin.functions.ts`, and the `ask-ilwir` / MCP re-throws.
- P3: auto-apply the pending draft patch on publish when `apply_draft_id` is omitted.
