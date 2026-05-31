-- Case-insensitive uniqueness for profiles.username.
-- Wrapped in a DO block so re-applying in environments where the migration
-- runs as a non-owner role does not fail; the index is idempotent.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'profiles'
      AND indexname = 'profiles_username_lower_uidx'
  ) THEN
    EXECUTE 'CREATE UNIQUE INDEX profiles_username_lower_uidx
             ON public.profiles (lower(username))
             WHERE username IS NOT NULL';
  END IF;
END
$$;