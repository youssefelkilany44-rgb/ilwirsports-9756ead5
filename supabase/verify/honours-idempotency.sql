-- Runtime idempotency proof for Honours awards — 004/T164.
--
-- WHY THIS IS SQL AND NOT VITEST.
-- Honours are awarded inside public.flex_confirm_result, which calls
--   award_xp(user, amount, 'flex_honours', 'flex_match_result', <result_id>, meta)
-- Idempotency is enforced by the partial unique index xp_events_dedupe_idx on
--   (user_id, reason, ref_type, ref_id) WHERE ref_id IS NOT NULL
-- That guarantee lives in Postgres. A vitest test with a mocked Supabase client
-- cannot exercise a unique index — it can only assert that some text appears in a
-- file, which is what the previous honours-idempotency.test.ts did. A file that
-- contains the right string is not proof that a second award is rejected.
--
-- This script proves it by actually awarding twice inside a transaction and
-- reading the row count back. It ROLLS BACK, so it writes nothing permanent.
-- Run it in the Supabase SQL editor and paste the three NOTICE lines.

BEGIN;

DO $proof$
DECLARE
    v_user   uuid;
    v_ref    uuid := gen_random_uuid();   -- stands in for a flex_match_result id
    v_count  int;
    v_meta   jsonb;
    v_amount int;
BEGIN
    SELECT id INTO v_user FROM public.profiles LIMIT 1;
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'No profiles row to test against.';
    END IF;

    -- First award, carrying the metadata T164 requires.
    PERFORM public.award_xp(
        v_user, 6, 'flex_honours', 'flex_match_result', v_ref,
        jsonb_build_object(
            'outcome', 'win',
            'winner_side', 'a',
            'match_id', gen_random_uuid(),
            'result_id', v_ref,
            'actor', v_user
        )
    );

    -- Second award on the SAME stable key, with a different amount and different
    -- metadata. If idempotency holds, this must not create a row and must not
    -- overwrite the first one.
    PERFORM public.award_xp(
        v_user, 999, 'flex_honours', 'flex_match_result', v_ref,
        jsonb_build_object('outcome', 'THIS_MUST_NOT_WIN')
    );

    SELECT count(*) INTO v_count
      FROM public.xp_events
     WHERE user_id = v_user AND reason = 'flex_honours'
       AND ref_type = 'flex_match_result' AND ref_id = v_ref;

    SELECT metadata, amount INTO v_meta, v_amount
      FROM public.xp_events
     WHERE user_id = v_user AND reason = 'flex_honours'
       AND ref_type = 'flex_match_result' AND ref_id = v_ref;

    RAISE NOTICE 'ROWS AFTER TWO AWARDS ON THE SAME KEY: % (must be 1)', v_count;
    RAISE NOTICE 'AMOUNT PRESERVED: % (must be 6, not 999)', v_amount;
    RAISE NOTICE 'METADATA KEYS PRESERVED: % (must include match_id, result_id, actor)',
        (SELECT string_agg(k, ',' ORDER BY k) FROM jsonb_object_keys(v_meta) AS k);

    IF v_count <> 1 THEN
        RAISE EXCEPTION 'IDEMPOTENCY FAILED: % rows for one stable key', v_count;
    END IF;
    IF v_amount <> 6 THEN
        RAISE EXCEPTION 'IDEMPOTENCY FAILED: replay overwrote the original amount';
    END IF;
    IF NOT (v_meta ? 'match_id' AND v_meta ? 'result_id' AND v_meta ? 'actor') THEN
        RAISE EXCEPTION 'METADATA INCOMPLETE: got %', v_meta;
    END IF;

    RAISE NOTICE 'HONOURS IDEMPOTENCY: PASS';
END
$proof$;

ROLLBACK;
