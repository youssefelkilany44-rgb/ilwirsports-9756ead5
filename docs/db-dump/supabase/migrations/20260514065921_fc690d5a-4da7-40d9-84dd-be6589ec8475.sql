-- Capture failures from scheduled auto-publish so they appear in the audit log with an error message.
CREATE OR REPLACE FUNCTION public.process_scheduled_store_publishes()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _changed int := 0;
  _c int;
  _err_text text;
  _err_state text;
BEGIN
  BEGIN
    UPDATE public.products
      SET status = 'published'
      WHERE status = 'scheduled' AND publish_at IS NOT NULL AND publish_at <= now();
    GET DIAGNOSTICS _c = ROW_COUNT; _changed := _changed + _c;

    UPDATE public.store_collections
      SET status = 'published'
      WHERE status = 'scheduled' AND publish_at IS NOT NULL AND publish_at <= now();
    GET DIAGNOSTICS _c = ROW_COUNT; _changed := _changed + _c;

    UPDATE public.store_homepage_sections
      SET status = 'published'
      WHERE status = 'scheduled' AND publish_at IS NOT NULL AND publish_at <= now();
    GET DIAGNOSTICS _c = ROW_COUNT; _changed := _changed + _c;

    IF _changed > 0 THEN
      INSERT INTO public.store_audit_log(actor, action, entity, entity_id, after)
        VALUES (NULL, 'scheduled_publish', 'cron', NULL,
                jsonb_build_object('rows_promoted', _changed, 'at', now()));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS
      _err_text = MESSAGE_TEXT,
      _err_state = RETURNED_SQLSTATE;
    INSERT INTO public.store_audit_log(actor, action, entity, entity_id, after)
      VALUES (NULL, 'scheduled_publish_failed', 'cron', NULL,
              jsonb_build_object(
                'error', _err_text,
                'sqlstate', _err_state,
                'rows_promoted_before_failure', _changed,
                'at', now()
              ));
  END;
END $$;