CREATE TABLE public.club_delete_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  club_id uuid NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('success','blocked','error')),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.club_delete_audit TO authenticated;
GRANT ALL ON public.club_delete_audit TO service_role;

ALTER TABLE public.club_delete_audit ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own delete audit entries"
ON public.club_delete_audit
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

CREATE INDEX idx_club_delete_audit_user ON public.club_delete_audit(user_id, created_at DESC);
CREATE INDEX idx_club_delete_audit_club ON public.club_delete_audit(club_id, created_at DESC);