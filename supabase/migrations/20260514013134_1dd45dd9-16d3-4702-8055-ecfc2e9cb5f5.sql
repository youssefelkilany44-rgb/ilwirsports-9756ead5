ALTER TABLE public.session_participants
  ADD COLUMN IF NOT EXISTS reference_id text,
  ADD COLUMN IF NOT EXISTS confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_payment_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'session_participants_reference_id_key'
  ) THEN
    ALTER TABLE public.session_participants
      ADD CONSTRAINT session_participants_reference_id_key UNIQUE (reference_id);
  END IF;
END $$;

ALTER TABLE public.participant_payments
  ADD COLUMN IF NOT EXISTS reference_id text;

CREATE OR REPLACE FUNCTION public.gen_participant_reference(_session_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _prefix text;
  _date_part text;
  _suffix text;
  _candidate text;
  _exists boolean;
  _attempt int := 0;
  _alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  _start timestamptz;
  _title text;
  _i int;
BEGIN
  SELECT start_at, title INTO _start, _title FROM public.sessions WHERE id = _session_id;
  IF _start IS NULL THEN
    RAISE EXCEPTION 'Session not found: %', _session_id;
  END IF;

  _prefix := upper(substring(regexp_replace(coalesce(_title, 'KB'), '[^A-Za-z]', '', 'g') from 1 for 2));
  IF length(_prefix) < 2 THEN
    _prefix := 'KB';
  END IF;
  _date_part := to_char(_start, 'MMDD');

  LOOP
    _attempt := _attempt + 1;
    _suffix := '';
    FOR _i IN 1..4 LOOP
      _suffix := _suffix || substr(_alphabet, 1 + floor(random() * length(_alphabet))::int, 1);
    END LOOP;
    _candidate := _prefix || '-' || _date_part || '-' || _suffix;
    SELECT EXISTS (
      SELECT 1 FROM public.session_participants WHERE reference_id = _candidate
    ) INTO _exists;
    IF NOT _exists THEN
      RETURN _candidate;
    END IF;
    IF _attempt >= 8 THEN
      RAISE EXCEPTION 'Could not generate unique reference id after % attempts', _attempt;
    END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.assign_participant_reference()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.reference_id IS NULL THEN
    NEW.reference_id := public.gen_participant_reference(NEW.session_id);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_assign_participant_reference ON public.session_participants;
CREATE TRIGGER trg_assign_participant_reference
  BEFORE INSERT ON public.session_participants
  FOR EACH ROW EXECUTE FUNCTION public.assign_participant_reference();

CREATE OR REPLACE FUNCTION public.assign_payment_reference()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _ref text;
BEGIN
  IF NEW.reference_id IS NULL THEN
    SELECT reference_id INTO _ref
      FROM public.session_participants
      WHERE session_id = NEW.session_id AND user_id = NEW.user_id;
    NEW.reference_id := _ref;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_assign_payment_reference ON public.participant_payments;
CREATE TRIGGER trg_assign_payment_reference
  BEFORE INSERT ON public.participant_payments
  FOR EACH ROW EXECUTE FUNCTION public.assign_payment_reference();

DO $backfill$
DECLARE r record;
BEGIN
  FOR r IN SELECT id, session_id FROM public.session_participants WHERE reference_id IS NULL LOOP
    UPDATE public.session_participants
       SET reference_id = public.gen_participant_reference(r.session_id)
     WHERE id = r.id;
  END LOOP;
END $backfill$;

UPDATE public.participant_payments pp
   SET reference_id = sp.reference_id
  FROM public.session_participants sp
 WHERE pp.reference_id IS NULL
   AND sp.session_id = pp.session_id
   AND sp.user_id = pp.user_id;

CREATE INDEX IF NOT EXISTS idx_pp_session_status
  ON public.participant_payments(session_id, status);