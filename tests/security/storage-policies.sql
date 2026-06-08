-- ============================================================================
-- Storage RLS regression — mirrors the SECDEF lockdown for storage.objects.
-- Verifies:
--   1. Private buckets (dm-media, chat-media, manual-payments) are NOT public.
--   2. Every storage bucket has at least one INSERT policy AND at least one
--      SELECT policy (no orphaned buckets reachable only via service-role).
--   3. dm-media INSERT policy still keys on the {threadId}/{senderId}/ path
--      contract documented in mem://design/dm-media-storage-path.md.
-- ============================================================================
\set ON_ERROR_STOP on

-- 1. Private buckets must not be flipped to public.
SELECT 'FAIL: private bucket marked public -> ' || string_agg(id, ', ') AS finding
FROM storage.buckets
WHERE id IN ('dm-media','chat-media','manual-payments') AND public = true
HAVING count(*) > 0;

-- 2. Every bucket has INSERT + SELECT policy coverage.
WITH bucket_cmds AS (
  SELECT b.id AS bucket, p.cmd
  FROM storage.buckets b
  LEFT JOIN pg_policies p
    ON p.schemaname = 'storage' AND p.tablename = 'objects'
   AND (p.qual ILIKE '%' || b.id || '%' OR p.with_check ILIKE '%' || b.id || '%')
)
SELECT 'FAIL: bucket missing INSERT or SELECT policy -> ' || bucket AS finding
FROM bucket_cmds
GROUP BY bucket
HAVING NOT bool_or(cmd = 'INSERT') OR NOT bool_or(cmd = 'SELECT');

-- 3. dm-media INSERT policy enforces sender-in-path contract.
SELECT 'FAIL: dm-media insert policy no longer references auth.uid() path guard'
       AS finding
WHERE NOT EXISTS (
  SELECT 1 FROM pg_policies
   WHERE schemaname='storage' AND tablename='objects'
     AND cmd='INSERT'
     AND policyname ILIKE '%dm%media%'
     AND with_check ILIKE '%auth.uid()%'
);
