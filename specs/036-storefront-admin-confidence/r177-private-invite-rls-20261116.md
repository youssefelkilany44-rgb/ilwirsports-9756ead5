# Spec036 R177 — G1/G8 private-session invitation and access-request RLS

Date: 16 November 2026 MYT. **Critical security hardening from Lovable scanner follow-up**, not a new owner screenshot ID. No customer sessions, payment rows, rosters, user roles or access requests are altered by this migration.

## Live read-only evidence (before repair)

- `public.session_access_requests` has current INSERT policy `access_requests insert own` with only `user_id=auth.uid()` and UPDATE policy `access_requests update requester or host` with matching requester ID but no allowable status constraint. Table's `status` is a plain text column default `pending`. A requester may therefore attempt to insert or edit an **approved** status without host authorization. No trigger exists on that table to restrict transitions.
- `public.session_invites` has INSERT/UPDATE policy allowing `invited_user_id=auth.uid()` independent of host authority. `created_by` is client-settable non-null and `token` is nullable. `has_session_invite` tests the personal invite row and revoked/expiry status, so a self-created grant is a possible private-access bypass.
- `public.session_invite_joins` permits unrestricted user-owned INSERT records (`sij_insert_self`), while the actual `redeem_session_invite(token)` security-definer function is responsible for token validation and inserting honest join records.
- `can_view_session` erroneously accepts pending **or approved** access requests as a private-read grant. R173/R174 earlier identified that risk; it is distinct from retained, legitimate joined participant access.
- Read-only private-session aggregate at investigation: 2 nonpublic sessions, 0 pending/approved private requests, 0 revoked private invites and 0 join rows on revoked tokens. **No production exploit/writes performed**.

## Transactional R177 migration

File: `supabase/migrations/20261116231000_spec036_r177_private_invite_rls.sql`

1. `can_view_session` preserves public, host, actual joined/waitlisted/attended player, unrevoked personal invite and **approved** access-request grants, while removing pending as an access right.
2. `session_access_requests` INSERT requires `status='pending'`; own UPDATE only accepts request status `pending/cancelled` while host/admin remain authorized to decide. Existing audited `decide_session_access_request_with_audit` RPC unaffected.
3. `session_invites` INSERT/UPDATE becomes host/admin only. The existing token-validated `redeem_session_invite` is SECURITY DEFINER and writes personal invite and join rows using trusted function ownership; self-insertion is not necessary.
4. Drops ordinary signed-in `session_invite_joins` self-INSERT policy; role-restricted security-definer redemption remains.
5. No row DELETE/UPDATE/INSERT performed by the migration. Idempotent `DROP POLICY IF EXISTS` and `CREATE OR REPLACE FUNCTION` preserve other policies and prior function privileges, wrapped in transaction.

## Verified in isolated PostgreSQL PGlite

`src/test/036-r177-private-invite-rls.pglite.test.ts` has **8/8 passing actual PostgreSQL RLS role tests**:

- Pending/unknown denied private read; host, approved request, joined player, unrevoked invite, public session retained.
- Requester cannot INSERT preapproved nor self-update to approved; can pending→cancelled→pending; host can decide.
- Self-created personal invite denied; host-created personal invite allowed.
- Invitee cannot un-revoke own personal grant.
- Direct spoofed invite-join insert denied.
- Valid host-issued token through actual modeled SECURITY DEFINER redemption still creates the personal invite, audit row and authorized access.

Production verification must re-read actual `pg_policies` and `can_view_session` only after guarded release/migration. Do not claim a scanner finding cleared without a rescan.

## External references and remaining acceptance

- PostgreSQL CREATE POLICY semantics: https://www.postgresql.org/docs/current/sql-createpolicy.html (USING checks old row; WITH CHECK checks new row).
- Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security (server-side grants + policies; SECURITY DEFINER ownership matters).
- [ ] Final full 8 GB TypeScript + protected pre-push guard, code review, reviewed PR and merge onto latest main including G5 R176.
- [ ] Apply live SQL only after passing protected gates; verify policy/function definitions and aggregate counts; do not mutate actual user data for QA.
- [ ] Lovable imports exact merged SHA, publish and verify custom-domain `x-deployment-id`; browser authenticated private/host negative-case QA if approved QA identities permit.
- [ ] Full revoked private session semantics beyond invite grant (genuine joined participant) require product decision and dedicated host moderation tests. Do not revoke actual joined players merely because a share URL is revoked.
