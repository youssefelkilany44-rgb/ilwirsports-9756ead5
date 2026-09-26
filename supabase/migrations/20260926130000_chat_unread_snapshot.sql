-- Read-only snapshot over existing markers. Apply only through the approved cutover.
-- JSON avoids PostgREST's row limit silently truncating an account's thread set.
CREATE OR REPLACE FUNCTION public.get_my_chat_unreads()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  result jsonb;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  WITH direct_threads AS (
    SELECT t.id, greatest(coalesce(r.last_read_at, 'epoch'::timestamptz),
      coalesce(max(m.created_at) FILTER (WHERE m.sender_id = actor), 'epoch'::timestamptz)) AS cutoff
    FROM public.dm_threads t
    LEFT JOIN public.dm_reads r ON r.thread_id = t.id AND r.user_id = actor
    LEFT JOIN public.dm_messages m ON m.thread_id = t.id
    WHERE t.user_a = actor OR t.user_b = actor
    GROUP BY t.id, r.last_read_at
  ), owned_sessions AS (
    SELECT s.id, s.status::text AS status, s.chat_status::text AS chat_status, s.start_at, s.end_at
    FROM public.sessions s
    WHERE s.host_id = actor OR EXISTS (
      SELECT 1 FROM public.session_participants p
      WHERE p.session_id = s.id AND p.user_id = actor AND p.status IN ('joined','attended')
    )
  ), session_cutoffs AS (
    SELECT s.id, greatest(coalesce(r.last_read_at, 'epoch'::timestamptz),
      coalesce(max(m.created_at) FILTER (WHERE m.user_id = actor), 'epoch'::timestamptz)) AS cutoff
    FROM owned_sessions s
    LEFT JOIN public.session_chat_reads r ON r.session_id = s.id AND r.user_id = actor
    LEFT JOIN public.session_chat_messages m ON m.session_id = s.id
    GROUP BY s.id, r.last_read_at
  ), private_messages AS (
    SELECT m.*, s.host_id
    FROM public.session_dm_messages m
    LEFT JOIN public.sessions s ON s.id = m.session_id
    WHERE m.participant_user_id = actor OR s.host_id = actor
  ), rows AS (
    SELECT 'direct'::text AS kind, t.id::text AS key,
      count(m.id)::bigint AS unread_count, NULL::jsonb AS lifecycle
    FROM direct_threads t
    LEFT JOIN public.dm_messages m ON m.thread_id = t.id AND m.sender_id <> actor
      AND m.created_at > t.cutoff AND m.deleted_at IS NULL
    GROUP BY t.id
    UNION ALL
    SELECT 'session', s.id::text, count(m.id),
      jsonb_build_object('status',s.status,'chat_status',s.chat_status,'start_at',s.start_at,'end_at',s.end_at)
    FROM owned_sessions s
    JOIN session_cutoffs c ON c.id = s.id
    LEFT JOIN public.session_chat_messages m ON m.session_id = s.id AND m.user_id <> actor
      AND m.kind <> 'system' AND m.deleted_at IS NULL AND m.created_at > c.cutoff
    GROUP BY s.id, s.status, s.chat_status, s.start_at, s.end_at
    UNION ALL
    SELECT 'session_dm', m.session_id::text || ':' || m.participant_user_id::text,
      count(m.id) FILTER (WHERE m.sender_id <> actor AND m.hidden_at IS NULL
        AND m.created_at > coalesce(r.last_read_at, 'epoch'::timestamptz)), NULL::jsonb
    FROM private_messages m
    LEFT JOIN public.session_dm_reads r ON r.session_id = m.session_id AND r.reader_user_id = actor
      AND r.peer_user_id = CASE WHEN m.participant_user_id <> actor THEN m.participant_user_id
        ELSE coalesce(m.host_id, m.sender_id) END
    GROUP BY m.session_id, m.participant_user_id
    UNION ALL
    SELECT 'request', 'pending', count(f.id), NULL::jsonb
    FROM public.friendships f WHERE f.addressee_id = actor AND f.status = 'pending'
  )
  SELECT jsonb_build_object('actor_id',actor,'rows',coalesce(jsonb_agg(to_jsonb(rows) ORDER BY kind,key),'[]'::jsonb))
  INTO result FROM rows;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_chat_unreads() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_chat_unreads() TO authenticated;
COMMENT ON FUNCTION public.get_my_chat_unreads() IS
  'Actor-owned unread snapshot under existing RLS. Session lifecycle is applied by the shared client helper. Club/support counters are not part of this contract.';
