
-- 1. Drop unused internal test table with no RLS
DROP TABLE IF EXISTS public._flex_proof_run;

-- 2. Remove buggy chat-media DELETE policy (uses wrong folder index [1]);
--    'chat-media own delete' already covers DELETE with correct index [2].
DROP POLICY IF EXISTS "owner_delete_chat_media" ON storage.objects;

-- 3. Restrict profiles SELECT: only public profiles or self
DROP POLICY IF EXISTS "profiles read" ON public.profiles;

CREATE POLICY "profiles read public or self"
ON public.profiles
FOR SELECT
TO authenticated, anon
USING (is_public = true OR id = auth.uid());
