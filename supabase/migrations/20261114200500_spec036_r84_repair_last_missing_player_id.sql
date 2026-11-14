-- Spec036 R84: close the one remaining legacy profile with NULL username.
-- The auth UUID, email, membership and historical payments remain unchanged.
-- Refuse to proceed unless exactly one original name-backed account matches.
BEGIN;
SET LOCAL lock_timeout = '8s';

DO $repair$
DECLARE
  v_total integer;
  v_target uuid;
  v_display text;
  v_source text;
  v_candidate text;
  v_updated integer;
BEGIN
  SELECT count(*) INTO v_total FROM public.profiles WHERE username IS NULL;
  IF v_total <> 1 THEN
    RAISE EXCEPTION 'null_username_ambiguous_count: %', v_total;
  END IF;

  SELECT p.id, p.display_name,
    COALESCE(
      a.raw_user_meta_data->>'display_name',
      a.raw_user_meta_data->>'full_name',
      a.raw_user_meta_data->>'name',
      split_part(coalesce(a.email,''),'@',1)
    )
  INTO v_target, v_display, v_source
  FROM public.profiles p
  JOIN auth.users a ON a.id = p.id
  WHERE p.username IS NULL
  FOR UPDATE OF p;

  IF NOT FOUND OR v_target IS NULL OR
     nullif(btrim(v_display),'') IS NULL OR v_source IS DISTINCT FROM v_display THEN
    RAISE EXCEPTION 'null_username_identity_not_verified';
  END IF;

  -- Match R82/A109 automatic username seed exactly: lowercase BEFORE
  -- removing ASCII-disallowed characters, retain uppercase initials.
  v_candidate := substring(btrim(regexp_replace(
    lower(v_source), '[^a-z0-9_]+', '_', 'g'
  ), '_') from 1 for 16);
  IF coalesce(v_candidate,'') = '' THEN v_candidate := 'player'; END IF;
  IF char_length(v_candidate) < 3 THEN
    v_candidate := rpad(v_candidate, 3, '0');
  END IF;

  -- Coordinate with concurrent automatic registrations and retired aliases.
  PERFORM pg_advisory_xact_lock(hashtext('ilwir-auto-username:' || v_candidate));
  IF EXISTS (
    SELECT 1 FROM public.profiles p WHERE lower(p.username)=v_candidate AND p.id<>v_target
  ) OR EXISTS (
    SELECT 1 FROM public.profile_username_aliases a
    WHERE a.alias_username=v_candidate AND a.user_id<>v_target
  ) THEN
    RAISE EXCEPTION 'null_username_candidate_taken';
  END IF;

  UPDATE public.profiles SET username=v_candidate
  WHERE id=v_target AND username IS NULL;
  GET DIAGNOSTICS v_updated=ROW_COUNT;
  IF v_updated <> 1 THEN RAISE EXCEPTION 'null_username_concurrent_write'; END IF;
END;
$repair$;

COMMIT;
