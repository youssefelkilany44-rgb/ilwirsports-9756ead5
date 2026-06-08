# ILWIR Stabilization Plan — Reliability First

Goal: harden the app before adding features. Each phase is independently shippable and ends with a passing test gate.

## Phase 1 — Audit (read-only, ~1 session)

Produce an `audit/` report with concrete file:line findings. No code changes.

1. **Undefined / null access**
   - Run `tsc --noEmit --strict` and capture violations into `audit/ts-strict.log`.
   - Grep for risky patterns: `\.\w+\(\)\?\.|\.[a-z]+!\.|as any` in `src/`.
   - Flag every `data!`, `session!.user`, `profile!.username` — these crash on logout/empty state.

2. **Auth inconsistencies**
   - List all components that read `supabase.auth` directly vs. via `useAuth` / `authBoot`.
   - List `useQuery` calls hitting Supabase without `enabled: !!user` (race on cold load).
   - Verify single `onAuthStateChange` subscriber lives in `__root.tsx` only.
   - Verify `attachSupabaseAuth` is in `src/start.ts` `functionMiddleware`.

3. **RLS inconsistencies**
   - Run `supabase--linter` and snapshot results.
   - Cross-check every public table in `tables.txt` against `pg_policies` for: RLS enabled, SELECT+INSERT+UPDATE+DELETE coverage where used, `WITH CHECK` on INSERT/UPDATE, `TO authenticated` clause, matching `GRANT`s.
   - Focus list (already known hot spots): `dm_*`, `session_chat_*`, `session_participants`, `session_polls`, `gallery_*`, `notifications`, `reward_unlocks`.

4. **Storage inconsistencies**
   - Enumerate buckets and policies; verify path layout in code matches RLS path layout (esp. `dm-media` = `{threadId}/{senderId}/{uuid}`, per memory).
   - Confirm no public-read on private buckets (`chat-media`, `dm-media`).

5. **Duplicate / drifted migrations**
   - Diff `supabase/migrations/` vs `docs/db-dump/supabase/migrations/`.
   - Detect filename collisions, same-day re-runs, and dropped-then-recreated policies.

6. **Dead code**
   - `npx knip` (or `ts-prune`) for unused exports.
   - Grep unused routes (files in `src/routes/` not linked from `Link`/`navigate`).
   - Flag legacy: `src/routes/_app/`, leftover Supabase edge functions used nowhere.

7. **Test coverage gaps**
   - Map `src/test/` + `tests/security/` + `e2e/` to features. Identify untested critical paths: reactions, DMs, session join/leave, venue picker buckets, share poster.

Deliverable: `audit/REPORT.md` with severity-ranked findings.

## Phase 2 — Quick wins (1 PR per area, no feature work)

P0 — must fix:
- Add `enabled: isReady && !!user` to every authenticated `useQuery` flagged in 1.2.
- Replace non-null assertions on auth/session/profile with safe fallbacks + skeleton.
- Add missing `GRANT`s and `WITH CHECK` clauses on tables flagged in 1.3.
- Consolidate `onAuthStateChange` to root only.

P1 — should fix:
- Remove dead routes/files from 1.6 (with grep proof of zero references).
- De-dup migrations from 1.5; lock with a CI check (`scripts/db-dump-diff.mjs` already exists — wire to required check).

## Phase 3 — Test gates (block regressions)

- Add Vitest cases per P0 fix (auth-race, RLS expectations as SQL string checks like `src/test/rls-regression.test.ts`).
- Extend `tests/security/` SQL regression files for any new policies.
- Add a Playwright smoke covering: cold load → tab nav → DM open → reaction add/remove → sign-out. Wire into `.github/workflows/seven-tabs-smoke` or its sibling.
- Add CI job: `supabase--linter` must return 0 errors.

## Phase 4 — Guardrails (prevent re-introduction)

- Lint rule / `query-keys-have-queryfn.test.ts`-style AST test forbidding raw `supabase.auth.getSession()` outside `auth-boot`/middleware.
- ESLint rule banning non-null assertions on `user`, `session`, `profile`.
- CI step rejecting any new `public.*` table without matching `GRANT` + RLS in the same migration (extend `scripts/migration-preflight-db.mjs`).
- Required PR checklist item: "touched RLS? added regression test?".

## Exit criteria

- `tsc --noEmit` clean; `vitest run` green; `supabase--linter` 0 errors; seven-tabs smoke green; no migrations diff between `supabase/migrations` and `docs/db-dump`.

## Out of scope

New features, redesigns, venue/session UX changes. Reliability only.
