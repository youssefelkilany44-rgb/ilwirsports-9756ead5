
-- Revoke EXECUTE on trigger-only SECURITY DEFINER functions from public/anon/authenticated
DO $$
DECLARE fn text;
BEGIN
  FOR fn IN SELECT unnest(ARRAY[
    'public.handle_new_user()',
    'public.touch_updated_at()',
    'public.club_members_count_sync()',
    'public.clubs_after_insert()',
    'public.orders_recompute_totals()',
    'public.promote_waitlist()',
    'public.tournament_match_advance_winner()',
    'public.tournament_match_settle()',
    'public.tournament_mvp_resolve()',
    'public.create_notification(uuid,text,text,text,text)',
    'public.admin_broadcast_notification(text,text,text)'
  ])
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
  END LOOP;
END $$;
