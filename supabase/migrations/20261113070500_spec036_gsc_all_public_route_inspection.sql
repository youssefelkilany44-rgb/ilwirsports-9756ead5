-- Spec036 A101: URL Inspection storage must accept EVERY vetted public
-- canonical sitemap family, not only /blog. Prior narrow CHECK made one
-- legitimate /session, /product, /club, /sports or /venues observation abort
-- the whole batch with private_monitor_storage_unavailable (HTTP 503).
-- Keep origin, safe route-shape, reserved-root, QA-probe and length controls.
BEGIN;
SET LOCAL lock_timeout = '3s';

ALTER TABLE public.seo_index_inspections
  DROP CONSTRAINT seo_index_inspections_url_check;

ALTER TABLE public.seo_index_inspections
  ADD CONSTRAINT seo_index_inspections_url_check
  CHECK (
    length(url) <= 450
    AND url ~ '^https://ilwirsports[.]app/(|[a-z0-9][a-z0-9-]*|blog(/[a-z0-9][a-z0-9-]*)?|club/[a-z0-9][a-z0-9-]*|session/[a-z0-9][a-z0-9-]*|sports/[a-z0-9][a-z0-9-]*(/[a-z0-9][a-z0-9-]*)?|product/[a-z0-9][a-z0-9-]*|venues/[a-z0-9][a-z0-9-]*)$'
    AND url !~ '^https://ilwirsports[.]app/(admin|account|auth|login|register|logout|profile|checkout|settings|dashboard|internal|api|my-sessions)(/|$)'
    AND url !~ '^https://ilwirsports[.]app/(club|session|product)/(qa|test|probe|fixture)(-|_|$)'
  ) NOT VALID;

ALTER TABLE public.seo_index_inspections
  VALIDATE CONSTRAINT seo_index_inspections_url_check;

COMMENT ON CONSTRAINT seo_index_inspections_url_check
  ON public.seo_index_inspections IS
  'Public canonical sitemap route families only, aligned to Spec036 seo-index-monitor-policy; excludes restricted roots, QA probes, query/hash and external hosts.';

COMMIT;
