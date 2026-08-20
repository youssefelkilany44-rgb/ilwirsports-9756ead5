# Tasks: Supabase Env Hotfix

## Phase 1 — Diagnose
- [x] Confirm `git show HEAD~1:.env` has public anon keys, disk `.env` missing, `.gitignore` blocks `.env`
- [x] Read `src/integrations/supabase/client.ts:12` throw site + `client.server.ts:12`

## Phase 2 — Fix
- [x] Write `.env` with 6 public VITE_ + SUPABASE_ vars (from history, anon key safe)
- [x] Write `.env.example` with same + service_role warning
- [x] Edit `.gitignore` to add `!.env` (allow tracked .env for Lovable file-build)
- [x] `git add -f .env .env.example .gitignore` (force-track despite ignore)

## Phase 3 — Verify
- [x] `vitest run src/test/store-e2e-comprehensive.test.ts` — 36/36 pass
- [x] `tsc --noEmit` — 0 errors
- [x] `git ls-files .env` — tracked
- [x] grep `SERVICE_ROLE` in `.env*` — 0 hits (except comment)

## Phase 4 — Ship + Handoff
- [x] Commit `f16f303` + push `origin/main`
- [x] Update `specs/supabase-env-hotfix/spec.md` + `HANDOFF.md` + `AGENT_RESUME_GUIDE.md` CURRENT STATE
- [ ] Owner Publish — makes fix live on `ilwirsports.app` (GIT ≠ LIVE)
- [ ] Post-Publish: verify `/store` loads, re-run TestSprite
