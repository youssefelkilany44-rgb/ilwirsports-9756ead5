# Phase 2 — Stabilization (one PR per item)

Each PR is small, reviewable, reverts independently. No new features. Reliability only.

---

## PR 1 — Null-safe codemod for `data!` assertions

**Scope:** the 15 sites identified in `audit/REPORT.md` §1.

**Approach:**
- Write `scripts/codemod-null-safe.mjs` (ts-morph) that rewrites `q.data!.X` patterns into a `data?.X ?? []` (arrays) or early-return guard (objects/scalars) with a friendly fallback UI (`<EmptyState/>` or toast).
- Apply across only the 15 listed files; no broad sweep.
- Add ESLint rule `@typescript-eslint/no-non-null-assertion: error` for `src/routes/**` and `src/components/**` to prevent regression.

**Tests:**
- New `src/test/null-safe-codemod.test.tsx` rendering 3 representative routes with `useQuery` returning `undefined` and asserting no throw + fallback rendered.

**Exit:** `tsc --noEmit` + `vitest run` green; ESLint rule firing on a deliberate violation in a fixture.

---

## PR 2 — Centralize auth, kill raw `supabase.auth.get*`

**Scope:** the ~90 raw call sites in `audit/REPORT.md` §2.

**Approach:**
- Add `src/hooks/use-user-id.ts` = `useAuth().user?.id` and `src/hooks/use-auth-ready.ts` = `{ user, isReady }` (already partly via `authBoot`; expose a thin React hook).
- Codemod `src/lib/gallery.ts` (12 sites) and the 18 settings routes to accept `userId` arg or call `useUserId()`.
- Tabs (`_tabs.chats`, `_tabs.sessions`, `_tabs.profile`, tournaments): replace `useState(uid)` race with `useUserId()`; gate every `useQuery` with `enabled: isReady && !!user`.
- Add AST test `src/test/no-raw-auth-getsession.test.ts` that greps `src/` (excluding `auth-boot.ts`, `auth-middleware.ts`, `auth-attacher.ts`, `auth.tsx`) for `supabase.auth.getSession|getUser` and fails if any match.

**Exit:** AST test green; cold-load Playwright (`e2e/seven-tabs-smoke.spec.ts`) green; no auth flash on hard refresh.

---

## PR 3 — Deduplicate `onAuthStateChange` + listener regression test

**Scope:** `src/lib/auth.tsx` adds a 2nd subscriber; collapse into the root one.

**Approach:**
- Move the lapse/deeplink side-effects from `useAuth`'s `useEffect` into the single subscriber inside `auth-boot.ts` (or a dedicated `src/lib/auth-side-effects.ts` invoked from `__root.tsx`).
- Delete the `useEffect(() => supabase.auth.onAuthStateChange(...))` in `auth.tsx`.
- New `src/test/auth-listener-count.test.ts`: mock `supabase.auth.onAuthStateChange`, mount `<RouterProvider/>`, assert `mock.calls.length === 1`.

**Exit:** test green; manual sign-in still replays deferred deeplink; sign-out still marks lapse.

---

## PR 4 — Resolve `docs/db-dump` 60-file drift

**Scope:** 214 vs 154 migrations.

**Approach:**
- Run `node scripts/db-dump-diff.mjs` → review report.
- Decision: treat `supabase/migrations/` as source of truth. Regenerate `docs/db-dump/supabase/migrations/` by copying the 60 missing files verbatim (they are already applied to prod).
- Add `scripts/check-migration-drift.mjs` (file-count + filename diff). Wire into `.github/workflows/db-migration-preflight.yml` as a required check that fails on drift.
- Add pre-commit hook entry in `scripts/install-git-hooks.mjs` running the same check.

**Exit:** diff script reports 0; new CI check green; PR adding a stray migration in only one dir fails CI.

---

## PR 5 — Lock down 14 `SECURITY DEFINER` functions

**Scope:** WARN list from `supabase--linter`.

**Approach:**
- Enumerate via `supabase--read_query` against `pg_proc` filtered by `prosecdef = true` AND `pronamespace = 'public'::regnamespace`.
- Classify each:
  - **Trigger-only** (`handle_new_user`, `touch_updated_at`, etc.) → `REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated`.
  - **User-callable** (`join_session`, `deploy_store_live`) → `REVOKE FROM anon; GRANT TO authenticated;` + add `auth.uid() IS NOT NULL` guard inside the function body.
  - **Admin-only** (`admin_broadcast_notification`) → `REVOKE FROM anon, authenticated; GRANT TO service_role;` + internal `has_role(auth.uid(), 'admin')` guard.
- Single migration `2026XXXX_lockdown_security_definer.sql` doing all REVOKE/GRANT in one transaction.
- New `tests/security/security-definer-grants.sql` asserting each function's `proacl` matches the expected role set; wired into `.github/workflows/grants-and-e2e.yml`.

**Exit:** `supabase--linter` 0 SECURITY DEFINER warns; grants test green; no app breakage in `seven-tabs-smoke.spec.ts`.

---

## Order & sequencing

PRs are independent and can ship in any order, but recommended sequence is **3 → 1 → 2 → 5 → 4** (smallest blast radius first; migration drift cleanup last so concurrent in-flight migrations from other PRs don't re-introduce drift).

## Out of scope

- New features, UI redesign, venue/session UX changes.
- Phase 3 (test gates) and Phase 4 (guardrails) — separate plan after Phase 2 lands.

## Exit criteria for Phase 2

- `tsc --noEmit` clean
- `vitest run` green incl. new regression tests
- `supabase--linter` 0 ERROR, 0 SECURITY DEFINER WARN
- `seven-tabs-smoke` Playwright green
- `scripts/db-dump-diff.mjs` reports 0 drift
