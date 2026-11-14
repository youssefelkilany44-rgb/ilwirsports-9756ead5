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
