BEGIN;
SET LOCAL lock_timeout = '8s';

-- 022 / lane SEC / T041 — D10-F5: participant rows over-expose booking metadata.
--
-- d10-security-rls.md D10-F5: `session_participants?select=*` returns rows for a
-- session the caller is not in. That part is BY DESIGN — "participants read
-- relevant" (20260603053807) hands any authenticated caller who can VIEW the
-- session the whole roster. What is not by design is what those rows carry:
-- `reference_id` (the player's booking reference), `last_payment_id`,
-- `moderation_reason` and `moderated_by`. A participant list should expose
-- identity and status, not another player's booking reference or payment id.
--
-- Row visibility is not column secrecy. RLS answers "may I see this row"; it
-- cannot answer "may I see this field of a row I may legitimately see". Once the
-- roster is public, a column ACL is the only boundary left, so this narrows the
-- grant the way 20260930103000 narrowed `sessions`.
--
-- REALTIME CHECK REQUIRED in Phase D: column-level SELECT can affect
-- postgres_changes subscribers. Realtime filters change events by the
-- subscriber's column privileges, so a client subscribed to session_participants
-- may stop receiving the four narrowed columns. Prove on the live project
-- before relying on the realtime path. Not verified by this file.
--
-- Re-runnable: if the table-wide grant is already gone (an earlier apply
-- narrowed it), the narrowing is skipped. If a private column is still readable
-- in that state, the apply stops rather than guess.
--
-- The four fields are NOT simply dead weight: the host of the session needs them
-- (attendance CSV reconciliation, the payment console's block/remove badges).
-- Column grants are role-wide, so they cannot say "host only". Hence the paired
-- view below — `session_participants_host` — which is the host-scoped door, and
-- the base table loses the four fields to everyone else.

DO $$
BEGIN
  IF to_regclass('public.session_participants') IS NULL THEN
    RAISE EXCEPTION 'participant grants preflight: session_participants missing';
  END IF;
  IF to_regprocedure('public.is_session_host(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION 'participant grants preflight: is_session_host missing';
  END IF;
  IF to_regprocedure('public.has_role(uuid, public.app_role)') IS NULL THEN
    RAISE EXCEPTION 'participant grants preflight: has_role missing';
  END IF;
  -- If any of the four is already gone the revoke below is a silent no-op.
  IF (
    SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'session_participants'
      AND column_name IN ('reference_id', 'last_payment_id', 'moderation_reason', 'moderated_by')
  ) <> 4 THEN
    RAISE EXCEPTION 'participant grants preflight: expected all four private participant columns to exist';
  END IF;
END $$;

-- A table-wide SELECT overrides column-level REVOKEs. Snapshot each role's
-- existing column permissions BEFORE revocation; never grant a column added
-- after the previous allowlist was applied. PostgreSQL removes old column
-- grants during a table REVOKE, so restore only those already readable and
-- exclude the four private fields. Fail closed on an unexpected table grant.
DO $allowlist$
DECLARE
  auth_cols text;
BEGIN
  IF has_table_privilege('authenticated', 'public.session_participants', 'SELECT') THEN
  -- pg_attribute (not information_schema): auth.session_participants shares the
  -- table name, and has_column_privilege(..., 'public.session_participants',
  -- <auth column>) raises 42703. Read only this relation's live columns.
  SELECT string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum)
    INTO auth_cols
  FROM pg_attribute a
  WHERE a.attrelid = 'public.session_participants'::regclass
    AND a.attnum > 0 AND NOT a.attisdropped
    AND a.attname NOT IN ('reference_id', 'last_payment_id', 'moderation_reason', 'moderated_by')
    AND has_column_privilege('authenticated', 'public.session_participants'::regclass, a.attname, 'SELECT');
  IF auth_cols IS NULL THEN
    RAISE EXCEPTION 'participant grants preflight: participant column allowlist empty';
  END IF;
  REVOKE SELECT ON public.session_participants FROM PUBLIC, anon, authenticated;
  REVOKE SELECT (reference_id, last_payment_id, moderation_reason, moderated_by)
    ON public.session_participants FROM PUBLIC, anon, authenticated;
  EXECUTE format('GRANT SELECT (%s) ON public.session_participants TO authenticated', auth_cols);
  ELSIF EXISTS (
    SELECT 1
      FROM unnest(ARRAY['reference_id', 'last_payment_id', 'moderation_reason', 'moderated_by']) AS c(name)
     WHERE has_column_privilege('authenticated', 'public.session_participants', c.name, 'SELECT')
  ) THEN
    RAISE EXCEPTION 'participant grants preflight: a private participant column is still readable and the table-wide grant is already gone; refusing to guess';
  ELSE
    -- Re-run: an earlier apply already narrowed the grant. Nothing to change.
    RAISE NOTICE 'participant grants: column narrowing already applied, skipping';
  END IF;
  -- The service role is the admin/staff reader (admin-player-command,
  -- admin-pulse, admin-live-globe, staff-surfaces). It must keep every column.
  GRANT ALL ON public.session_participants TO service_role;
END
$allowlist$;

-- The host-scoped door. Owner-evaluated on purpose (security_invoker = false):
-- the caller is `authenticated`, which holds no grant on the four columns, so a
-- security_invoker view would refuse the very read this exists to permit. The
-- view owner reads the base table; the WHERE clause is the boundary, and it is
-- the SAME predicate "participants read relevant" already trusts for rows.
--
-- `sp.*` expands at creation time. That is deliberate and fail-closed: a column
-- added later is invisible to the host view until someone re-runs this
-- migration, rather than silently widening what the view exposes.
CREATE OR REPLACE VIEW public.session_participants_host
WITH (security_barrier = true, security_invoker = false) AS
SELECT sp.*
FROM public.session_participants sp
WHERE public.is_session_host(sp.session_id, auth.uid())
   OR public.has_role(auth.uid(), 'admin'::public.app_role);

REVOKE ALL ON public.session_participants_host FROM PUBLIC, anon;
GRANT SELECT ON public.session_participants_host TO authenticated;

DO $$
BEGIN
  IF has_table_privilege('anon', 'public.session_participants', 'SELECT')
    OR has_table_privilege('authenticated', 'public.session_participants', 'SELECT') THEN
    RAISE EXCEPTION 'participant grants postflight: table-wide participant SELECT remains';
  END IF;
  IF has_column_privilege('authenticated', 'public.session_participants', 'reference_id', 'SELECT')
    OR has_column_privilege('authenticated', 'public.session_participants', 'last_payment_id', 'SELECT')
    OR has_column_privilege('authenticated', 'public.session_participants', 'moderation_reason', 'SELECT')
    OR has_column_privilege('authenticated', 'public.session_participants', 'moderated_by', 'SELECT') THEN
    RAISE EXCEPTION 'participant grants postflight: a private participant column remains selectable';
  END IF;
  IF NOT has_column_privilege('authenticated', 'public.session_participants', 'id', 'SELECT')
    OR NOT has_column_privilege('authenticated', 'public.session_participants', 'user_id', 'SELECT')
    OR NOT has_column_privilege('authenticated', 'public.session_participants', 'session_id', 'SELECT')
    OR NOT has_column_privilege('authenticated', 'public.session_participants', 'status', 'SELECT')
    OR NOT has_column_privilege('authenticated', 'public.session_participants', 'joined_at', 'SELECT')
    OR NOT has_column_privilege('authenticated', 'public.session_participants', 'moderation_status', 'SELECT') THEN
    RAISE EXCEPTION 'participant grants postflight: a public roster column became unreadable';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.session_participants_host', 'SELECT') THEN
    RAISE EXCEPTION 'participant grants postflight: host view unreadable to authenticated';
  END IF;
  IF has_table_privilege('anon', 'public.session_participants_host', 'SELECT') THEN
    RAISE EXCEPTION 'participant grants postflight: host view readable by anon';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.session_participants', 'SELECT') THEN
    RAISE EXCEPTION 'participant grants postflight: service_role lost the participant table';
  END IF;
  -- UPDATE and DELETE are out of T041's scope. A blanket REVOKE that also took
  -- them would break host-ops; assert they survived.
  IF NOT has_table_privilege('authenticated', 'public.session_participants', 'UPDATE')
    OR NOT has_table_privilege('authenticated', 'public.session_participants', 'DELETE') THEN
    RAISE EXCEPTION 'participant grants postflight: participant write grants were lost';
  END IF;
END $$;

COMMIT;
