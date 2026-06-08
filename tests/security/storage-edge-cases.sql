-- ============================================================================
-- Storage RLS edge cases — overwrites, deletes, directory listing.
-- Ensures the SECDEF lockdown is mirrored for every real file-access path,
-- not just INSERT/SELECT.
-- ============================================================================
\set ON_ERROR_STOP on

-- 1. Every private bucket must have an UPDATE policy (overwrite control).
WITH private_buckets(id) AS (
  VALUES ('dm-media'),('chat-media'),('manual-payments')
)
SELECT 'FAIL: private bucket missing UPDATE policy -> ' || pb.id AS finding
FROM private_buckets pb
WHERE NOT EXISTS (
  SELECT 1 FROM pg_policies p
   WHERE p.schemaname='storage' AND p.tablename='objects'
     AND p.cmd='UPDATE'
     AND (p.qual ILIKE '%'||pb.id||'%' OR p.with_check ILIKE '%'||pb.id||'%')
);

-- 2. Every private bucket must have a DELETE policy.
WITH private_buckets(id) AS (
  VALUES ('dm-media'),('chat-media'),('manual-payments')
)
SELECT 'FAIL: private bucket missing DELETE policy -> ' || pb.id AS finding
FROM private_buckets pb
WHERE NOT EXISTS (
  SELECT 1 FROM pg_policies p
   WHERE p.schemaname='storage' AND p.tablename='objects'
     AND p.cmd='DELETE'
     AND (p.qual ILIKE '%'||pb.id||'%' OR p.with_check ILIKE '%'||pb.id||'%')
);

-- 3. UPDATE/DELETE policies on dm-media must keep the sender-folder guard.
SELECT 'FAIL: dm-media ' || cmd || ' policy lost auth.uid() path guard' AS finding
FROM pg_policies
WHERE schemaname='storage' AND tablename='objects'
  AND cmd IN ('UPDATE','DELETE')
  AND (qual ILIKE '%dm-media%' OR with_check ILIKE '%dm-media%')
  AND COALESCE(qual,'') NOT ILIKE '%auth.uid()%'
  AND COALESCE(with_check,'') NOT ILIKE '%auth.uid()%';

-- 4. Directory listing: storage.objects SELECT policies must scope by bucket.
--    A policy that selects across buckets would let anon "ls" a private folder.
SELECT 'FAIL: cross-bucket SELECT policy on storage.objects -> ' || policyname AS finding
FROM pg_policies
WHERE schemaname='storage' AND tablename='objects' AND cmd='SELECT'
  AND COALESCE(qual,'') NOT ILIKE '%bucket_id%';

-- 5. RLS must be enabled on storage.objects (defence in depth).
SELECT 'FAIL: RLS disabled on storage.objects' AS finding
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname='storage' AND c.relname='objects' AND NOT c.relrowsecurity;

SELECT 'ok' AS storage_edge_cases;
