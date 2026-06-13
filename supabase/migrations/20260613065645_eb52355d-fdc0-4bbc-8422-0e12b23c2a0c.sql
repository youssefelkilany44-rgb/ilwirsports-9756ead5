ALTER TABLE public.sessions ADD COLUMN IF NOT EXISTS golden_source text;
UPDATE public.sessions SET golden_source = 'auto' WHERE is_golden = true AND golden_source IS NULL;
ALTER TABLE public.sessions ADD CONSTRAINT sessions_golden_source_check CHECK (golden_source IS NULL OR golden_source IN ('auto','admin'));