
CREATE TABLE public.eta_predictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  reward_level integer NOT NULL,
  predicted_eta_days integer NOT NULL,
  predicted_low_days integer,
  predicted_high_days integer,
  predicted_unlock_date date NOT NULL,
  current_level integer NOT NULL,
  current_xp integer NOT NULL,
  recent_xp integer NOT NULL,
  recent_days integer NOT NULL,
  per_day_xp numeric NOT NULL,
  velocity_stddev numeric,
  actual_unlock_date date,
  accuracy_days integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE INDEX idx_eta_predictions_user_level ON public.eta_predictions(user_id, reward_level);
CREATE INDEX idx_eta_predictions_unresolved ON public.eta_predictions(user_id, reward_level) WHERE actual_unlock_date IS NULL;

ALTER TABLE public.eta_predictions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "eta_predictions read own"
  ON public.eta_predictions FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "eta_predictions insert own"
  ON public.eta_predictions FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "eta_predictions update own"
  ON public.eta_predictions FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
