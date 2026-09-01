-- Migration: 20260904010000_profile_no_show_security_definer_rpc.sql
-- Description: Provide SECURITY DEFINER RPC functions for public profile no-show queries (FR-E73 / T160).
-- RLS on attendance_audit_log is host/admin-only; these RPCs safely expose aggregate no-show facts
-- without leaking raw attendance audit rows.

CREATE OR REPLACE FUNCTION public.get_user_no_show_participant_ids(_participant_ids uuid[])
RETURNS TABLE(participant_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT a.participant_id
  FROM public.attendance_audit_log a
  WHERE a.participant_id = ANY(_participant_ids)
    AND a.action = 'no_show';
$$;

GRANT EXECUTE ON FUNCTION public.get_user_no_show_participant_ids(uuid[]) TO authenticated, anon;

CREATE OR REPLACE FUNCTION public.get_player_no_show_count(_user_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(DISTINCT a.participant_id)::integer
  FROM public.attendance_audit_log a
  JOIN public.session_participants p ON p.id = a.participant_id
  WHERE p.user_id = _user_id
    AND a.action = 'no_show';
$$;

GRANT EXECUTE ON FUNCTION public.get_player_no_show_count(uuid) TO authenticated, anon;

