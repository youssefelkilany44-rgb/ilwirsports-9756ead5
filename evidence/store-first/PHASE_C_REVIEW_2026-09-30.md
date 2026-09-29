# PHASE C — Independent review + repair — 2026-09-30

Base (prod main / Lovable source): `08547e3b24967bace12dcb124a8b630eb50c263d`
Reviewed range: `08547e3b2...dad5c6a28` (PR15 head, `repair/runtime-0924`)
Repair branch: `review/phase-c-0929` (pushed; merges fast-forward into `repair/runtime-0924`)
HitPay: SANDBOX. No production SQL ran. No merge to main. No Publish. No Lovable agent invoked.

## Review coverage
- OCR (alibaba open-code-review) 1.12.9 **delegation mode** (host agent reasons, no code sent to a
  third-party model): `ocr delegate preview --from 08547e3b2 --to dad5c6a28` → 296 files, 159
  reviewable (all 137 excluded are .md docs / lockfile). Ruleset from `ocr delegate rule` applied.
- 6 independent read-only reviewers, non-overlapping scopes, full 159-file range + membership baseline:
  money path, SQL train (14 migrations), store UI, membership baseline, spec axis, standards/security.
- Findings files (full evidence, file:line, repro): `_codex_work/phase-c-review-0929/findings-*.md`.
- Owner requirements ledger (170 lines, deduplicated): `_codex_work/phase-c-review-0929/OWNER_REQUIREMENTS_LEDGER.md`.

## Findings → status
| ID | Sev | Area | Status |
|---|---|---|---|
| SQL-01 | P0 | quoted-order guard blocked restock/manufacturing/refund settlement | FIXED (20260926162000) + harness regression proves old SQL fails |
| MEM-01 | P0 | re-subscribe to previously held tier charged but not granted | FIXED (20260930101000 + webhook/return page treat `skipped` as not applied) |
| SQL-02 | P1 | plain physical items could never restock | FIXED |
| SQL-03 | P1 | refund guard rejected deployed webhook/claim inserts | FIXED (tolerant for provider path; over-refund cap kept) |
| SQL-04 | P1 | team captain transfer frozen for all callers | OPEN — owner decision (may be intentional) |
| SQL-05 | P1 | flex migration breaks deployed scan; no lock timeout | FIXED (txn + lock_timeout; must ship with code publish) |
| MONEY-01 | P1 | paid guest never gets order link / welcome email | FIXED (20260930100000) |
| MONEY-02 | P1 | pay after 30-min reservation → money stranded | FIXED (HitPay `expiry_date`; paid-after-close records capture + admin alert) |
| MONEY-03 | P1c | `failed` webhook closed a still-payable request | FIXED |
| MEM-02 | P1c | renewals possibly deduped as initial | FIXED (heuristic; needs sandbox renewal payload) |
| MEM-03 | P1 | refunded membership kept entitlement | FIXED (full refund revokes + cancels recurring) |
| MEM-04 | P1 | Flex League charged full fee while UI showed Pro/Elite discount | FIXED (server tier resolution, shared helper) |
| MEM-05 | P1 | member could re-point pending club-fee row | FIXED (20260930102000 trigger) |
| STD-01 | P1 | host payment QR served to anonymous | FIXED |
| STD-02 | P1 | flex QR self-verify without presence | FIXED (issuer can't self-scan; one opposing scan proves both) |
| STORE-01..06 | P1 | stuck "Checking price", silent 12-char truncation, curly apostrophe, qty>1 notice, dead Buy CTA | FIXED |
| A1/SF09 | P1 | sandbox orders counted as real sales | FIXED |
| MEM-07 | P2 | Team League wizard showed Store % | FIXED |
| MONEY-04/05/06, STD-08, STD-09 | P2 | dispatcher batch abort, webhook body cap, raw DB errors, swallowed dispatch errors, build hard-fail w/o SHA | FIXED |
| STORE P2 (labels, number wipe, safe-area, member reason) | P2 | | FIXED |
| MEM-06/08/09, STD-03/04/05/06/07/10, A2 durable push, A3/A4/A7/A8/A9, B1 fflate, store_manager refund | P2 / owner | | OPEN — logged, non-blocking |

## Gates (on working tree = committed repair)
- `tsc --noEmit`: exit 0.
- Changed/new test files: 240/243 pass; the 3 failures reproduce identically on untouched `dad5c6a28`.
- Wide revenue suite (211 files: store/commerce/checkout/cart/order/refund/hitpay/membership/flex/league/guest/webhook/boost/club-fee):
  2062 passed / 9 failed / 67 skipped. **The same 9 fail on untouched dad5c6a28** → 0 regressions.
- PGlite actual-SQL harnesses: 11/11 PASS (incl. new `verify-phase-c-guards-migration.cjs`).
- Production build (client + SSR + Nitro cloudflare-module): exit 0; without SHA it now warns instead of failing (Lovable-safe).
- NOT RUN: Docker PostgreSQL17 independent-session suites (Docker EBUSY), CI (31 workflows fail with zero steps — cause unverified), browser/live.

## Migration train for owner approval (17 files, in order)
sha256 recorded in the Phase C report commit (see `sha256sum supabase/migrations/2026092512*.sql 20260926*.sql 20260927*.sql 20260930*.sql`).
Files 20260925120000, 20260926101000, 20260926102000 must be applied in the SAME window as the code publish (old-client breaks otherwise).

## Owner decisions required before Phase D
1. Approve the 17-file SQL train (apply via Lovable Cloud SQL, verify readbacks).
2. Merge PR15 (`repair/runtime-0924`, now including this repair) into `main` → Lovable syncs main.
3. Publish in Lovable.
4. SQL-04 captain-transfer freeze: keep or relax.
5. Flex QR: one opposing-side scan now proves attendance for both sides (STD-02 fix). Confirm.
6. store_manager refund: permission table says yes, server says admin-only.
