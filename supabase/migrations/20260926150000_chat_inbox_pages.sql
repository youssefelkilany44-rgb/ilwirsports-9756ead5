-- SOURCE ONLY / NOT APPLIED. One bounded preview per owned thread, under RLS.
-- Stable identity pagination avoids activity updates moving rows between pages.
CREATE OR REPLACE FUNCTION public.get_my_chat_inbox_page(p_after text DEFAULT NULL, p_limit integer DEFAULT 100)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  result jsonb;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 OR length(p_after) > 128 THEN
    RAISE EXCEPTION 'Invalid inbox page' USING ERRCODE = '22023';
  END IF;

  WITH private_threads AS (
    SELECT DISTINCT m.session_id, m.participant_user_id, s.host_id, s.title
    FROM public.session_dm_messages m
    LEFT JOIN public.sessions s ON s.id = m.session_id
    WHERE m.participant_user_id = actor OR s.host_id = actor
  ), candidates AS (
    SELECT 'direct:' || t.id AS key, 'direct'::text AS kind, t.id AS ref_id,
      NULL::uuid AS participant_id,
      CASE WHEN t.user_a = actor THEN t.user_b ELSE t.user_a END AS peer_id,
      false AS is_host, NULL::text AS title, NULL::text AS avatar_url,
      NULL::jsonb AS session, t.last_message_at AS last_at
    FROM public.dm_threads t WHERE t.user_a = actor OR t.user_b = actor
    UNION ALL
    SELECT 'session:' || s.id, 'session', s.id, NULL, NULL, s.host_id = actor,
      s.title, NULL,
      jsonb_build_object('id',s.id,'title',s.title,'start_at',s.start_at,'end_at',s.end_at,
        'venue_name',s.venue_name,'host_id',s.host_id,'status',s.status,
        'chat_status',s.chat_status,'chat_read_only',s.chat_read_only,'chat_locked_at',s.chat_locked_at), s.start_at
    FROM public.sessions s
    WHERE s.host_id = actor OR EXISTS (
      SELECT 1 FROM public.session_participants p
      WHERE p.session_id = s.id AND p.user_id = actor AND p.status IN ('joined','attended')
    )
    UNION ALL
    SELECT 'session_dm:' || m.session_id || ':' || m.participant_user_id,
      'session_dm', m.session_id, m.participant_user_id,
      CASE WHEN m.participant_user_id = actor THEN m.host_id ELSE m.participant_user_id END,
      m.host_id = actor, NULL, NULL,
      jsonb_build_object('id',m.session_id,'title',m.title,'host_id',m.host_id), NULL
    FROM private_threads m
    UNION ALL
    SELECT 'club:' || c.id, 'club', c.id, NULL, NULL, false, c.name, c.logo_url, NULL, NULL
    FROM public.clubs c
    WHERE EXISTS (
      SELECT 1 FROM public.club_members m
      WHERE m.club_id = c.id AND m.user_id = actor AND m.role IN ('member','admin','owner')
        AND NOT (coalesce(c.listing_kind,'directory') = 'directory' AND m.role = 'owner')
    )
  ), page_window AS MATERIALIZED (
    SELECT * FROM candidates WHERE p_after IS NULL OR key COLLATE "C" > p_after COLLATE "C"
    ORDER BY key COLLATE "C" LIMIT p_limit + 1
  ), page AS (
    SELECT * FROM page_window ORDER BY key COLLATE "C" LIMIT p_limit
  ), enriched AS (
    SELECT page.key, jsonb_build_object(
      'key',page.key,'kind',page.kind,'ref_id',page.ref_id,'participant_id',page.participant_id,
      'peer_id',page.peer_id,'is_host',coalesce(page.is_host,false),'title',page.title,
      'avatar_url',page.avatar_url,'session',page.session,'last_at',coalesce(latest.created_at,page.last_at),
      'profile',CASE WHEN prof.id IS NULL THEN NULL ELSE jsonb_build_object(
        'display_name',prof.display_name,'username',prof.username,'avatar_url',prof.avatar_url,
        'display_tier',prof.display_tier,'is_verified',prof.is_verified,'last_seen_at',presence.last_seen_at) END,
      'last',CASE WHEN latest.id IS NULL THEN NULL ELSE jsonb_build_object(
        'body',CASE WHEN latest.deleted THEN NULL ELSE left(latest.body,240) END,
        'kind',latest.kind,'sender_id',latest.sender_id,'created_at',latest.created_at,'deleted',latest.deleted) END
    ) AS payload
    FROM page
    LEFT JOIN public.profiles prof ON prof.id = page.peer_id
    LEFT JOIN public.user_presence presence ON presence.user_id = page.peer_id AND page.kind = 'direct'
    LEFT JOIN LATERAL (
      SELECT m.id, m.body, m.kind, m.sender_id, m.created_at, m.deleted_at IS NOT NULL AS deleted
      FROM public.dm_messages m WHERE page.kind = 'direct' AND m.thread_id = page.ref_id
      UNION ALL
      SELECT m.id, m.body, CASE WHEN m.media_url IS NOT NULL AND coalesce(trim(m.body),'') = '' THEN 'image' ELSE 'text' END,
        m.sender_id, m.created_at, m.hidden_at IS NOT NULL
      FROM public.session_dm_messages m WHERE page.kind = 'session_dm'
        AND m.session_id = page.ref_id AND m.participant_user_id = page.participant_id
      UNION ALL
      SELECT m.id, m.body, 'text', m.sender_id, m.created_at, false
      FROM public.club_chat_messages m JOIN public.club_chat_channels ch ON ch.id = m.channel_id
      WHERE page.kind = 'club' AND ch.club_id = page.ref_id AND m.deleted_at IS NULL
      ORDER BY created_at DESC, id DESC LIMIT 1
    ) latest ON true
  )
  SELECT jsonb_build_object('actor_id',actor,
    'rows',coalesce((SELECT jsonb_agg(payload ORDER BY key COLLATE "C") FROM enriched),'[]'::jsonb),
    'next',CASE WHEN (SELECT count(*) FROM page_window) > p_limit
      THEN (SELECT key FROM page ORDER BY key COLLATE "C" DESC LIMIT 1) ELSE NULL END)
  INTO result;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_chat_inbox_page(text,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_chat_inbox_page(text,integer) TO authenticated;
COMMENT ON FUNCTION public.get_my_chat_inbox_page(text,integer) IS
  'Actor-owned, invoker-RLS inbox summaries. Stable identity cursor; max100 threads and240 preview characters each. No read acknowledgements or message-history transfer.';
