-- Privacy-safe analytics for payment scan attempts.
-- Records only outcome, confidence, error code, device class, and image source.
-- Never stores images, OCR text, account numbers, or any user-identifying data.
CREATE TABLE public.payment_scan_analytics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES public.sessions(id) ON DELETE SET NULL,
  payment_id UUID REFERENCES public.participant_payments(id) ON DELETE SET NULL,
  -- Outcome of the scan attempt
  scan_kind TEXT NOT NULL CHECK (scan_kind IN ('receipt_ocr', 'host_qr', 'participant_qr')),
  outcome TEXT NOT NULL CHECK (outcome IN ('success', 'low_confidence', 'rejected', 'failed', 'unreadable')),
  error_code TEXT,
  -- Confidence 0..1 when applicable (OCR / model). Null for pure QR decodes.
  confidence NUMERIC(4,3) CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  missing_fields TEXT[],
  -- Privacy-safe device/source classification (no UA strings stored).
  device_type TEXT CHECK (device_type IN ('mobile', 'tablet', 'desktop', 'unknown')),
  os_family TEXT CHECK (os_family IN ('ios', 'android', 'macos', 'windows', 'linux', 'other', 'unknown')),
  image_source TEXT CHECK (image_source IN ('camera', 'gallery', 'screenshot', 'file', 'unknown')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_psa_session ON public.payment_scan_analytics(session_id, created_at DESC);
CREATE INDEX idx_psa_kind_outcome ON public.payment_scan_analytics(scan_kind, outcome, created_at DESC);

ALTER TABLE public.payment_scan_analytics ENABLE ROW LEVEL SECURITY;

-- Any authenticated user can insert their own scan event (no user_id stored).
CREATE POLICY "auth insert scan analytics"
ON public.payment_scan_analytics
FOR INSERT
TO authenticated
WITH CHECK (true);

-- Only the host of the related session can read aggregated rows for their session.
CREATE POLICY "host reads own session scan analytics"
ON public.payment_scan_analytics
FOR SELECT
TO authenticated
USING (
  session_id IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id = payment_scan_analytics.session_id
      AND s.host_id = auth.uid()
  )
);
