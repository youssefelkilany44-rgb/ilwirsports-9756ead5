-- Rollback for 20261217090000_sec_profiles_privileged_columns.sql
-- Removes the guard trigger and its function. After this, the profiles
-- self-update policy is back to id = auth.uid() with no column restriction.

drop trigger if exists profiles_guard_privileged_columns on public.profiles;
drop function if exists public.profiles_guard_privileged_columns();
