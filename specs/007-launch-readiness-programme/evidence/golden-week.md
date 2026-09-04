# T050 Golden Session weekly-selection evidence

Date: 2026-09-04  
Branch: `feat/agent4-experience-lane`  
Verdict: **OWNER-GATED / not runtime-proven**

Repository evidence shows the intended path:

- `src/routes/api/public/hooks/golden-session-pick.ts:23-91` authenticates a POST with `requireCronAuth`, selects eligible public sessions in the next seven days, and idempotently sets `is_golden=true` with `golden_source="auto"` once per city.
- `supabase/migrations/20260614082759_3b808a61-027e-4f44-8a7e-56e5bd834d1a.sql:74-91` declares the `golden-session-pick-weekly` pg_cron job at `0 3 * * 1` and posts to the picker endpoint.
- `src/components/sessions/GoldenWeekTeaser.tsx:24-30,73-111` renders only supplied rows where `is_golden === true`; with no such rows it renders the translated empty state. It does not synthesize a session.

This does not prove that the job is installed and executing in the published environment. The repository runbook identifies owner-only prerequisites and application for scheduled migrations, and this lane is prohibited from applying production migrations or querying production state. No live database `cron.job` row, scheduler invocation, picker response, or post-run session row was observed here. The Golden Week surface must remain **unverified** until the owner supplies a production-safe scheduler check and a picker run/result bound to the intended deployment.

No secret, token, or credential is reproduced in this evidence.
