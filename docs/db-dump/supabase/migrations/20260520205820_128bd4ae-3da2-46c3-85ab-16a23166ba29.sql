-- Fix handle_new_user to read Google OAuth metadata keys and copy avatar
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_name text;
  v_avatar text;
  v_base_username text;
  v_username text;
  v_suffix int := 0;
begin
  v_name := nullif(trim(coalesce(
    new.raw_user_meta_data->>'display_name',
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'name',
    split_part(new.email, '@', 1)
  )), '');

  v_avatar := nullif(trim(coalesce(
    new.raw_user_meta_data->>'avatar_url',
    new.raw_user_meta_data->>'picture'
  )), '');

  v_base_username := lower(regexp_replace(
    coalesce(new.raw_user_meta_data->>'username', v_name, 'player'),
    '[^a-z0-9_]+', '_', 'g'
  ));
  v_base_username := substring(trim(both '_' from v_base_username) from 1 for 16);
  if v_base_username is null or v_base_username = '' then
    v_base_username := 'player';
  end if;

  v_username := v_base_username;
  while exists (select 1 from public.profiles where username = v_username) loop
    v_suffix := v_suffix + 1;
    v_username := substring(v_base_username from 1 for 16) || v_suffix::text;
  end loop;

  insert into public.profiles (id, display_name, username, avatar_url)
  values (new.id, v_name, v_username, v_avatar)
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role) values (new.id, 'user')
  on conflict do nothing;

  return new;
end;
$$;

-- Backfill: populate empty display_name/username/avatar_url for existing rows
-- using auth.users.raw_user_meta_data.
do $$
declare
  r record;
  v_name text;
  v_avatar text;
  v_base_username text;
  v_username text;
  v_suffix int;
begin
  for r in
    select p.id, u.email, u.raw_user_meta_data
    from public.profiles p
    join auth.users u on u.id = p.id
    where coalesce(nullif(trim(p.display_name), ''), nullif(trim(p.username), ''), p.avatar_url) is null
       or p.display_name is null or p.display_name = ''
       or p.username is null or p.username = ''
  loop
    v_name := nullif(trim(coalesce(
      r.raw_user_meta_data->>'display_name',
      r.raw_user_meta_data->>'full_name',
      r.raw_user_meta_data->>'name',
      split_part(r.email, '@', 1)
    )), '');

    v_avatar := nullif(trim(coalesce(
      r.raw_user_meta_data->>'avatar_url',
      r.raw_user_meta_data->>'picture'
    )), '');

    v_base_username := lower(regexp_replace(
      coalesce(r.raw_user_meta_data->>'username', v_name, 'player'),
      '[^a-z0-9_]+', '_', 'g'
    ));
    v_base_username := substring(trim(both '_' from v_base_username) from 1 for 16);
    if v_base_username is null or v_base_username = '' then
      v_base_username := 'player';
    end if;

    v_username := v_base_username;
    v_suffix := 0;
    while exists (select 1 from public.profiles where username = v_username and id <> r.id) loop
      v_suffix := v_suffix + 1;
      v_username := substring(v_base_username from 1 for 16) || v_suffix::text;
    end loop;

    update public.profiles
    set display_name = coalesce(nullif(trim(display_name), ''), v_name),
        username     = coalesce(nullif(trim(username), ''), v_username),
        avatar_url   = coalesce(avatar_url, v_avatar)
    where id = r.id;
  end loop;
end$$;