
-- Revoke EXECUTE from public/anon/authenticated for internal-only SECURITY DEFINER functions.
-- Trigger functions don't need any role grants; admin/cron helpers should not be RPC-callable.
DO $$
DECLARE fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public.handle_new_user()',
    'public.create_profile_private()',
    'public.club_members_count_sync()',
    'public.clubs_after_insert()',
    'public.promote_waitlist()',
    'public.orders_recompute_totals()',
    'public.reward_unlocks_set_expiry()',
    'public.touch_updated_at()',
    'public.tournament_match_settle()',
    'public.tournament_match_advance_winner()',
    'public.tournament_mvp_resolve()',
    'public.xp_on_prayer()',
    'public.xp_on_session_hosted()',
    'public.xp_on_participant_change()',
    'public.xp_on_mvp()',
    'public.award_xp_on_plan_complete()',
    'public.award_xp(uuid,integer,public.xp_reason,text,uuid,jsonb)',
    'public.admin_broadcast_notification(text,text,text)',
    'public.send_weekly_plan_reminders()'
  ]
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
  END LOOP;
END $$;

-- Drop broad SELECT policies on public buckets to prevent enumeration via storage.objects.
-- Files remain publicly accessible via the public URL endpoint (which bypasses RLS for public buckets).
DROP POLICY IF EXISTS "club-media read" ON storage.objects;
DROP POLICY IF EXISTS "gallery-media public read" ON storage.objects;
DROP POLICY IF EXISTS "store-assets public read" ON storage.objects;
