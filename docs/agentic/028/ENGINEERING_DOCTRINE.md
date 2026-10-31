# Spec 028 — Engineering doctrine (how the frontier reviewer wants code written)

Read before every task. Violations = task not done.

## 1. Truth
- Server is the truth for money, tiers, stock, rails, attendance. Client renders server results.
- Remote truth wins: re-read live DB / origin before assuming. Never trust memory or old logs.
- Never invent a column, table, enum value, route or env var. If `rg` finds nothing → naming mismatch → search harder or ESCALATE.

## 2. TypeScript
- `strict` everywhere; no `any`, no `as unknown as`, no `@ts-ignore`. Use `satisfies` for config objects.
- Zod at every boundary with `.strict()` (plain `.parse` silently strips unknown keys). Parse env with Zod in `*.server.ts` only.
- `*.server.ts` never imported from client code. `hitpay-mode.ts` stays pure (no imports from server files).
- Exhaustive `switch` with `const _exhaustive: never = x`.
- No `return true && X` style proofs; no dead branches; no TODO without a task id.

## 3. Data & SQL
- Migrations additive, forward-only, `if not exists`, `set lock_timeout = '8s'`, explicit REVOKE/GRANT next to RLS.
- SECURITY DEFINER functions: `set search_path = ''`, fully-qualified names, service_role-only EXECUTE for admin RPCs.
- Never edit an applied migration. Never add enum values (commit-ordering hazard).
- Fixtures/inputs must use live enum spellings (22P02 otherwise).
- `200 + []` from PostgREST is a no-op, not success. `400 PGRST204` is a schema mismatch, not a refusal.
- Audits for payment settings → `admin_audit_log` (`payment.*`). `payment_audit_logs` needs a real `payment_id`.

## 4. Mutations
- Idempotency key on every user-facing mutation; disable button while pending; compare-and-set in SQL (`where status = …`).
- MCP mutations: plan hash → confirm token (15 min, single use) → execute → `store_audit_log`.
- Error shape `[code] message — hint`; map Postgres codes (23505 duplicate, 23503 FK, 42501 permission, 55P03 lock) to friendly hints.

## 5. Realtime & resilience ("live 24/7")
- `safeSubscribe` pattern: unique channel name, cleanup with `removeChannel`, invalidate queries on event, poll 15 s on error, back-off resubscribe.
- Section-level error boundaries with a retry button; never a whole-page boundary for one failing widget.
- Timeouts on every external call (8 s), `AbortController`, cached fallback.

## 6. React / TanStack
- Derive, don't sync state. Keys stable. No effects for data fetching — TanStack Query.
- Optimistic UI only where the server can reject cleanly; roll back on error with a toast.
- Lazy-load heavy parts (xlsx, QR scanner, video). Images: explicit width/height or aspect-ratio (CLS).

## 7. Security
- No secrets in client bundles, logs, toasts or errors. Mask to last 4.
- SSRF guard for any URL fetch (reuse `store_attach_digital_asset` guard). Signed URLs for private receipts (≤ 10 min).
- Role checks server-side on every admin fn even if the route is guarded.

## 8. Scope discipline
- Stay inside the lane write set. Shared files → REQUEST on bus.
- Stage by explicit path (never `git add -A`); no amend, no force, no push in Phase B.
- No new tests (D1), no new docs beyond lane evidence notes, no package installs, no lockfile regeneration, no local builds, no dev servers in Phase B.
- Do not message the Lovable bot. Do not touch `skills-external.zip`.

## 9. Proof before "done"
`tsc --noEmit` 0 errors · `git diff --check` clean · `node scripts/review-diff.cjs` · grep proof that old path is gone (if replaced) · evidence class stated honestly (SOURCE in Phase B unless a read-only DB check applies).
