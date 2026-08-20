# Spec: Supabase Env Hotfix — Restore Public Anon Keys for Lovable File-Build

## User Story
As a visitor, I want `/store` to load without crashing, so I can browse and buy the ILWIR Home Kit. As an operator, I want Lovable Cloud file-builds to have `VITE_SUPABASE_*` at Vite build time without committing secrets.

## Current State (broken)
- Commit `06dd221` deleted `.env` from git + added `.gitignore` `.env` (intent: avoid committing secrets).
- Lovable Cloud pulls `main` and runs `vite build` — it needs `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` via `import.meta.env`.
- Lovable Cloud secrets for `VITE_SUPABASE_*` were not set, so `src/integrations/supabase/client.ts:12` throws `Missing Supabase environment variable(s): SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY`.
- Result: `/store` renders "This page didn't load" error boundary (see screenshot 2026-08-21). Local dev also broken if `.env` absent.

## Desired State
- `/store` loads for anon + authed users (no env throw).
- `.env` with **public** anon keys is present in git for Lovable file-build (anon key is safe to expose by Supabase design).
- `.env.example` documents required vars and warns: NEVER commit `SUPABASE_SERVICE_ROLE_KEY` (use Lovable Cloud secrets / CI secrets only).
- `.gitignore` allows `.env` (tracked) but still ignores `.env.local`, `.env.*.local`, etc. for secrets.
- Server-side `client.server.ts` service_role remains via env secrets, not file.

## Acceptance Criteria
1. `Test-Path .env` == true on disk and `git ls-files .env` == tracked.
2. `.env` contains `VITE_SUPABASE_URL` + `VITE_SUPABASE_PUBLISHABLE_KEY` matching Supabase project `mvsmlwgemeyhdeaecimf` (from git history).
3. `.env.example` exists and contains same keys + comment about service_role.
4. `.gitignore` contains `!.env` (allow) and `!.env.example`.
5. `vitest run src/test/store-e2e-comprehensive.test.ts` == 36/36 pass.
6. `node node_modules/typescript/lib/tsc.js --noEmit -p tsconfig.json` == 0 errors.
7. `/store` no longer throws env error (verify via `supabase` proxy init without throw).
8. No `SUPABASE_SERVICE_ROLE_KEY` in `.env` or `.env.example` (grep fails).

## Non-Goals
- Rotating anon key.
- Adding service_role to file.
- Changing `client.ts` throw behavior (intentionally fail-closed when truly missing).

## Evidence
- File reads: `client.ts:8-20`, `client.server.ts:9-17`, `.env:1-6`, `.gitignore:44-47`.
- Tests: `store-e2e-comprehensive.test.ts` 36/36, unit 298/298, TSC clean.
- Git: `f16f303` restores `.env`, pushed to `origin/main`.
