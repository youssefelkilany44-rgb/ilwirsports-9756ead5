DROP POLICY IF EXISTS "Public read club verification audit" ON public.club_verification_audit;
CREATE POLICY "Admins read club verification audit" ON public.club_verification_audit
FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'super_admin'));