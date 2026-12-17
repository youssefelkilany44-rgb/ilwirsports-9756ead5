-- A user may edit their own profile, but not the columns that decide trust,
-- identity and paid status. The self-update policy on public.profiles only
-- checks id = auth.uid(), so before this any signed-in user could set
-- is_verified = true and wear the VerifiedTick badge on their public profile,
-- or flip can_organize / display_tier / payout_bank_verified_at.
--
-- Server functions write these columns through the service role, which is not
-- the 'authenticated' role, so they keep working unchanged. Columns a user is
-- meant to toggle themselves (allow_ai_calls) are deliberately not listed.

create or replace function public.profiles_guard_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') then
    if new.is_verified is distinct from old.is_verified
      or new.verified_at is distinct from old.verified_at
      or new.verified_by is distinct from old.verified_by
      or new.verified_trigger is distinct from old.verified_trigger
      or new.verification_celebrated_at is distinct from old.verification_celebrated_at
      or new.can_organize is distinct from old.can_organize
      or new.organizer_approved_at is distinct from old.organizer_approved_at
      or new.display_tier is distinct from old.display_tier
      or new.payout_bank_verified_at is distinct from old.payout_bank_verified_at
      or new.phone_verified_at is distinct from old.phone_verified_at
    then
      raise exception 'profiles_privileged_column' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_privileged_columns on public.profiles;
create trigger profiles_guard_privileged_columns
before update on public.profiles
for each row
execute function public.profiles_guard_privileged_columns();
