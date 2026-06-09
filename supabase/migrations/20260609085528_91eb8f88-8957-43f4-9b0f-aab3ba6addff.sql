CREATE TABLE public.seo_finding_approvals (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  finding_id TEXT NOT NULL,
  approver_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  approver_label TEXT NOT NULL,
  notes TEXT,
  approved_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_seo_finding_approvals_finding ON public.seo_finding_approvals(finding_id, approved_at DESC);
GRANT SELECT, INSERT ON public.seo_finding_approvals TO authenticated;
GRANT ALL ON public.seo_finding_approvals TO service_role;
ALTER TABLE public.seo_finding_approvals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins view approvals" ON public.seo_finding_approvals FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins insert approvals" ON public.seo_finding_approvals FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin') AND approver_id = auth.uid());