-- DM reactions RLS regression tests.
-- Run: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/security/dm-reactions-rls-regression.sql
--
-- Verifies that dm_message_reactions has:
--   1. RLS enabled
--   2. SELECT / INSERT / DELETE policies for `authenticated`
--   3. INSERT policy with a WITH CHECK clause referencing auth.uid()
--      AND a participant check against dm_threads
--   4. Correct grants (no anon access)
--   5. End-to-end participant-vs-non-participant behavior under
--      simulated `authenticated` JWTs.

\set ON_ERROR_STOP on

-- ---------------------------------------------------------------------------
-- 1. RLS enabled
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_tables
    WHERE schemaname='public' AND tablename='dm_message_reactions' AND rowsecurity=true
  ) THEN
    RAISE EXCEPTION 'RLS is disabled on dm_message_reactions';
  END IF;
END$$;

-- ---------------------------------------------------------------------------
-- 2. Required policies exist for authenticated
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  needed text[] := ARRAY['SELECT','INSERT','DELETE'];
  cmd text;
BEGIN
  FOREACH cmd IN ARRAY needed LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname='public' AND tablename='dm_message_reactions'
        AND (pg_policies.cmd = cmd OR pg_policies.cmd = 'ALL')
        AND 'authenticated' = ANY(roles)
    ) THEN
      RAISE EXCEPTION 'dm_message_reactions missing % policy for authenticated', cmd;
    END IF;
  END LOOP;
END$$;

-- ---------------------------------------------------------------------------
-- 3. INSERT policy must constrain user_id = auth.uid() AND check participation
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  check_expr text;
BEGIN
  SELECT with_check INTO check_expr
  FROM pg_policies
  WHERE schemaname='public' AND tablename='dm_message_reactions'
    AND (cmd='INSERT' OR cmd='ALL')
    AND 'authenticated' = ANY(roles)
  LIMIT 1;

  IF check_expr IS NULL THEN
    RAISE EXCEPTION 'dm_message_reactions INSERT policy has no WITH CHECK clause';
  END IF;
  IF check_expr !~* 'auth\.uid\(\)' THEN
    RAISE EXCEPTION 'dm_message_reactions INSERT policy does not reference auth.uid(): %', check_expr;
  END IF;
  IF check_expr !~* 'dm_threads|dm_messages' THEN
    RAISE EXCEPTION 'dm_message_reactions INSERT policy does not enforce thread participation: %', check_expr;
  END IF;
END$$;

-- ---------------------------------------------------------------------------
-- 4. Grants — anon must NOT have any privileges
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  priv text;
BEGIN
  FOREACH priv IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
    IF has_table_privilege('anon', 'public.dm_message_reactions', priv) THEN
      RAISE EXCEPTION 'anon should NOT have % on dm_message_reactions', priv;
    END IF;
  END LOOP;

  FOREACH priv IN ARRAY ARRAY['SELECT','INSERT','DELETE'] LOOP
    IF NOT has_table_privilege('authenticated', 'public.dm_message_reactions', priv) THEN
      RAISE EXCEPTION 'authenticated is missing % on dm_message_reactions', priv;
    END IF;
  END LOOP;
END$$;

-- ---------------------------------------------------------------------------
-- 5. End-to-end behavior under simulated authenticated JWTs.
--    Creates a throwaway thread + message between user A and user B, then
--    verifies:
--      - participant A can INSERT / SELECT / DELETE own reaction
--      - participant A cannot INSERT a reaction with user_id = B (impersonation)
--      - non-participant C cannot INSERT or SELECT reactions
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  uid_a uuid := gen_random_uuid();
  uid_b uuid := gen_random_uuid();
  uid_c uuid := gen_random_uuid();
  thread_id bigint;
  msg_id uuid;
  reaction_id uuid;
  visible_count int;
  blocked boolean;
BEGIN
  -- Seed thread + message as service_role (bypasses RLS).
  INSERT INTO public.dm_threads(user_a, user_b)
    VALUES (LEAST(uid_a, uid_b), GREATEST(uid_a, uid_b))
    RETURNING id INTO thread_id;
  INSERT INTO public.dm_messages(thread_id, sender_id, body)
    VALUES (thread_id, uid_a, 'rls-test')
    RETURNING id INTO msg_id;

  -- --- Participant A: should be able to insert + select + delete ---
  SET LOCAL role = 'authenticated';
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', uid_a::text, 'role', 'authenticated')::text, true);

  INSERT INTO public.dm_message_reactions(message_id, user_id, emoji)
    VALUES (msg_id, uid_a, '🔥')
    RETURNING id INTO reaction_id;

  SELECT count(*) INTO visible_count
    FROM public.dm_message_reactions WHERE message_id = msg_id;
  IF visible_count <> 1 THEN
    RAISE EXCEPTION 'Participant A expected to see 1 reaction, saw %', visible_count;
  END IF;

  -- Impersonation attempt: A inserts a reaction claiming to be B.
  blocked := false;
  BEGIN
    INSERT INTO public.dm_message_reactions(message_id, user_id, emoji)
      VALUES (msg_id, uid_b, '💀');
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    blocked := true;
  END;
  IF NOT blocked THEN
    RAISE EXCEPTION 'A was able to impersonate B when inserting a reaction';
  END IF;

  RESET role;
  PERFORM set_config('request.jwt.claims', NULL, true);

  -- --- Non-participant C: should be blocked from insert + see 0 reactions ---
  SET LOCAL role = 'authenticated';
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', uid_c::text, 'role', 'authenticated')::text, true);

  SELECT count(*) INTO visible_count
    FROM public.dm_message_reactions WHERE message_id = msg_id;
  IF visible_count <> 0 THEN
    RAISE EXCEPTION 'Non-participant C should see 0 reactions, saw %', visible_count;
  END IF;

  blocked := false;
  BEGIN
    INSERT INTO public.dm_message_reactions(message_id, user_id, emoji)
      VALUES (msg_id, uid_c, '👀');
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    blocked := true;
  END;
  IF NOT blocked THEN
    RAISE EXCEPTION 'Non-participant C was able to insert a reaction';
  END IF;

  RESET role;
  PERFORM set_config('request.jwt.claims', NULL, true);

  -- --- Participant A deletes their reaction ---
  SET LOCAL role = 'authenticated';
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', uid_a::text, 'role', 'authenticated')::text, true);

  DELETE FROM public.dm_message_reactions WHERE id = reaction_id;

  SELECT count(*) INTO visible_count
    FROM public.dm_message_reactions WHERE message_id = msg_id;
  IF visible_count <> 0 THEN
    RAISE EXCEPTION 'After delete, A should see 0 reactions, saw %', visible_count;
  END IF;

  RESET role;
  PERFORM set_config('request.jwt.claims', NULL, true);

  -- Cleanup
  DELETE FROM public.dm_messages WHERE id = msg_id;
  DELETE FROM public.dm_threads WHERE id = thread_id;
END$$;

SELECT 'dm-reactions-rls-regression: OK' AS result;
