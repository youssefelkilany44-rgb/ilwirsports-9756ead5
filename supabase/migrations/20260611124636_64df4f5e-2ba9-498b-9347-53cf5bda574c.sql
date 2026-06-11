CREATE OR REPLACE FUNCTION public.create_notification(
  _user_id uuid,
  _type text,
  _title text,
  _body text DEFAULT NULL::text,
  _link text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _id uuid;
BEGIN
  INSERT INTO public.notifications(user_id, type, title, body, link)
  VALUES (_user_id, _type, _title, _body, _link)
  RETURNING id INTO _id;

  -- Mirror into notification_history so the unread bell + /notifications inbox
  -- pick it up. Best-effort: if a dedupe collision happens we ignore it.
  BEGIN
    INSERT INTO public.notification_history(
      user_id, title, body, url, category, status, delivered_at
    )
    VALUES (
      _user_id,
      _title,
      COALESCE(_body, ''),
      _link,
      _type,
      'delivered',
      now()
    );
  EXCEPTION WHEN OTHERS THEN
    -- Don't fail the caller if mirror insert errors.
    NULL;
  END;

  RETURN _id;
END
$function$;