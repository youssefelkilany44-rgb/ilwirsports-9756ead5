# R81 — Guest Sessions page RLS regression (14 Nov 2026)

## Phase A: reproduced production failure
- Read-only real Chrome 375px signed-out on https://ilwirsports.app/sessions: HTTP 200 but visible error boundary "Something went wrong on Sessions" and "permission denied for function can_view_session".
- Browser captured three Supabase REST 401 responses selecting session_split_halves public tier fields. Other guest smoke routes passed (26/27 total).
- Live PostgreSQL checked read-only: public.can_view_session(uuid,uuid) SECURITY DEFINER, EXECUTE anon=false/authenticated=true. session_split_halves RLS combined TO anon,authenticated references that helper in one OR branch, causing privilege error in anon query planning. Other can_view_session policies are authenticated-only.
- Reproduction and 375px screenshot: _codex_work/_checks/sessions-guest-r81.png (local only).

## Phase B: minimal security-preserving forward migration
- supabase/migrations/20261114093000_spec036_split_halves_guest_read_rls.sql drops the combined policy, creates separate TO anon public-only and TO authenticated existing visibility/host/member policies.
- Does NOT grant can_view_session to anon (would expose arbitrary-user security-definer function); does not change payment, session, booking, private participant or raw QR grants.
- Disposable PGlite 3/3: reproduces anonymous denial before, public-only read and no private/cancelled data after, host retains own private/cancelled access while ordinary signed-in user sees public only. Session-core contract 39/39 passed.
- Rollback if needed: deploy a NEW reviewed forward migration to restore the old combined policy only after a safe alternative public read path is installed; never just re-grant can_view_session to anon.

## Phase C/D acceptance
- Run 8GB protected pre-push-main guard; review SQL/code; commit, push isolated branch, PR review, merge normal; apply the single migration after lock preflight and rollback dry-run; verify saved migration tracking, anon/helper ACL, policies.
- Phase D: read-only guest 320/375/491 Chrome /sessions + public Split-Halves config, public/private/cancelled role negatives, no JavaScript errors; verify exact production x-deployment-id and authenticated host/player journeys separately.
- Do not mark production fixed before SQL application and real guest page recheck.

## Release receipts — independently confirmed
- R81 source commit 1e50ca14a96fa8ac7cd754d03bee0ff448db9b4f, GitHub PR #54 merged into main 4be603c9a9086ab0bec45a04cfc7e793984d36cf.
- Lovable latest_commit_sha matched main. New deploy request 7f04c793-ad9a-418d-87f9-bc41844f146a; both https://ilwirsports.app/ and https://ilwirsports-app.lovable.app/ returned that exact x-deployment-id, HTTP 200. /version.json still has build unknown, so do not claim its build field proves SHA.
- Production migration 20261114093000 applied after rollback-only live dry run, 0 idle-in-transaction and lock-waiters; tracked in supabase_migrations. Only two correctly scoped policies remain; anon cannot EXECUTE can_view_session; split configuration/booking counts 0; no player, payment or QR row changed.
- Read-only real Chrome guest directory: original failure reproduced; same test after migration returned HTTP200, showed 2 real upcoming sessions and zero 401/JS errors. Whole 375px smoke 27/27; 320,375,491,1280 page + /join/rsx-9pm-to-11pm read-only acceptance 8/8, zero overflow/error boundary/network 5xx.
- Next: staff-controlled global split_halves_hosting OFF (not present) and authenticated two-account real QA remain open. Do not mark 102 owner annotations complete.
