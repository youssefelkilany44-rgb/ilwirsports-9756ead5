
-- Lock down search_path on touch_updated_at
create or replace function public.touch_updated_at()
returns trigger language plpgsql security invoker set search_path = public as $$
begin new.updated_at = now(); return new; end;
$$;

-- Revoke broad execute access from helper SECURITY DEFINER functions.
-- Authenticated users still reach them indirectly via RLS policies.
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
revoke execute on function public.is_club_member(uuid, uuid) from public, anon;
revoke execute on function public.is_club_admin(uuid, uuid) from public, anon;
revoke execute on function public.is_session_participant(uuid, uuid) from public, anon;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
