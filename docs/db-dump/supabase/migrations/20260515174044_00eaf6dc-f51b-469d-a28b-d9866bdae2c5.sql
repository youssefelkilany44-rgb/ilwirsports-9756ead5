-- 1. Drop sensitive tables from realtime publication
DO $$
BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime DROP TABLE public.payment_messages; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime DROP TABLE public.payment_audit_logs; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime DROP TABLE public.attendance_audit_log; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime DROP TABLE public.session_qr_scan_attempts; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime DROP TABLE public.payment_refund_events; EXCEPTION WHEN OTHERS THEN NULL; END;
END$$;

-- 2. Revoke anon column access to sensitive session columns
REVOKE SELECT (qr_token) ON public.sessions FROM anon;
REVOKE SELECT (payment_qr_url) ON public.sessions FROM anon;

-- 3. Tighten gallery_items SELECT to inherit album visibility
DROP POLICY IF EXISTS "items read" ON public.gallery_items;
CREATE POLICY "items read"
ON public.gallery_items
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.gallery_albums a
    WHERE a.id = gallery_items.album_id
      AND (
        a.is_public = true
        OR a.created_by = auth.uid()
        OR gallery_items.uploader_id = auth.uid()
        OR (a.club_id IS NOT NULL AND public.is_club_member(a.club_id, auth.uid()))
        OR public.has_role(auth.uid(), 'admin'::app_role)
      )
  )
);