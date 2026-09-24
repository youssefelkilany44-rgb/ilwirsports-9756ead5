REVOKE SELECT ON public.flex_matches FROM anon, authenticated;
GRANT SELECT (id,season_id,division_id,side_a_player_id,side_b_player_id,partner_a_id,partner_b_id,session_id,scheduled_at,deuce_format,status,cross_division,created_at,side_a_scanned_at,side_b_scanned_at,qr_token_expires_at) ON public.flex_matches TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_flex_match_qr_token(_match_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT m.qr_token
  FROM public.flex_matches m
  WHERE m.id = _match_id
    AND auth.uid() IS NOT NULL
    AND (
      public.has_role(auth.uid(), 'admin')
      OR EXISTS (
        SELECT 1 FROM public.flex_players p
        WHERE p.user_id = auth.uid()
          AND p.id IN (m.side_a_player_id, m.side_b_player_id, m.partner_a_id, m.partner_b_id)
      )
    )
$$;
REVOKE ALL ON FUNCTION public.get_flex_match_qr_token(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_flex_match_qr_token(uuid) TO authenticated;