-- Agent03 author-profile aggregate candidate. NOT reserved or applied.
-- Agent05 must apply these exact bytes in one transaction after native PG review.
-- Depends on public.user_roles and public.store_media_assets. No article rows are changed.
SET lock_timeout = '4s';
SET statement_timeout = '30s';

CREATE TABLE public.article_author_profiles (
  id uuid PRIMARY KEY,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 100),
  kind text NOT NULL CHECK (kind IN ('person', 'organization')),
  draft_name text NOT NULL CHECK (length(draft_name) BETWEEN 1 AND 120),
  seeded_key text UNIQUE CHECK (seeded_key IN ('founder', 'editorial')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  draft_revision integer NOT NULL CHECK (draft_revision > 0),
  published_revision integer CHECK (published_revision > 0),
  published_at timestamptz,
  published_by uuid,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((published_revision IS NULL) = (published_at IS NULL)),
  CHECK (seeded_key IS NULL OR archived_at IS NULL),
  CHECK (CASE WHEN seeded_key IS NULL THEN slug NOT IN ('yusuf-hatem', 'ilwir-editorial') ELSE
    (seeded_key = 'founder' AND slug = 'yusuf-hatem' AND kind = 'person') OR
    (seeded_key = 'editorial' AND slug = 'ilwir-editorial' AND kind = 'organization') END)
);
CREATE TABLE public.article_author_profile_revisions (
  profile_id uuid NOT NULL REFERENCES public.article_author_profiles(id) ON DELETE RESTRICT,
  revision integer NOT NULL CHECK (revision > 0),
  document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object' AND octet_length(document::text) <= 24000),
  portrait jsonb NOT NULL CHECK (jsonb_typeof(portrait) = 'object'),
  portrait_asset_id uuid REFERENCES public.store_media_assets(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  PRIMARY KEY (profile_id, revision)
);
ALTER TABLE public.article_author_profiles
  ADD CONSTRAINT article_author_draft_fk FOREIGN KEY (id, draft_revision)
    REFERENCES public.article_author_profile_revisions(profile_id, revision) DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT article_author_published_fk FOREIGN KEY (id, published_revision)
    REFERENCES public.article_author_profile_revisions(profile_id, revision) DEFERRABLE INITIALLY DEFERRED;

-- Claims are retained even after archival. A later profile cannot steal historical attribution.
CREATE TABLE public.article_author_profile_aliases (
  alias_key text PRIMARY KEY CHECK (length(alias_key) BETWEEN 1 AND 120 AND alias_key = lower(btrim(alias_key))),
  profile_id uuid NOT NULL REFERENCES public.article_author_profiles(id) ON DELETE RESTRICT,
  claimed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.article_author_profile_receipts (
  actor uuid NOT NULL,
  request_id uuid NOT NULL,
  profile_id uuid NOT NULL REFERENCES public.article_author_profiles(id) ON DELETE RESTRICT,
  request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  request_payload jsonb NOT NULL,
  confirm_nonce text UNIQUE,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor, request_id),
  CHECK (octet_length(request_payload::text) <= 28000),
  CHECK (confirm_nonce IS NULL OR confirm_nonce ~ '^[A-Za-z0-9_-]{20,64}$')
);
CREATE INDEX article_author_profile_revisions_recent
  ON public.article_author_profile_revisions(profile_id, revision DESC);

ALTER TABLE public.article_author_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_author_profile_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_author_profile_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_author_profile_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.article_author_profiles, public.article_author_profile_revisions,
  public.article_author_profile_aliases, public.article_author_profile_receipts
  FROM PUBLIC, anon, authenticated, service_role;
-- No direct application role may mutate the aggregate or bypass its confirmation boundary.
GRANT SELECT ON public.article_author_profiles, public.article_author_profile_revisions,
  public.article_author_profile_aliases, public.article_author_profile_receipts TO service_role;

CREATE FUNCTION public.reject_article_author_history_change()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'author_profile_immutable_history';
END $$;
CREATE TRIGGER article_author_revisions_immutable BEFORE UPDATE OR DELETE
  ON public.article_author_profile_revisions FOR EACH ROW EXECUTE FUNCTION public.reject_article_author_history_change();
CREATE TRIGGER article_author_aliases_immutable BEFORE UPDATE OR DELETE
  ON public.article_author_profile_aliases FOR EACH ROW EXECUTE FUNCTION public.reject_article_author_history_change();
CREATE TRIGGER article_author_receipts_immutable BEFORE UPDATE OR DELETE
  ON public.article_author_profile_receipts FOR EACH ROW EXECUTE FUNCTION public.reject_article_author_history_change();

CREATE FUNCTION public.guard_article_author_identity()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.slug IS DISTINCT FROM OLD.slug OR
     NEW.kind IS DISTINCT FROM OLD.kind OR NEW.seeded_key IS DISTINCT FROM OLD.seeded_key OR
     NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.created_by IS DISTINCT FROM OLD.created_by OR
     NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'author_profile_protected_identity';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER article_author_identity_immutable BEFORE UPDATE
  ON public.article_author_profiles FOR EACH ROW EXECUTE FUNCTION public.guard_article_author_identity();

CREATE FUNCTION public.validate_article_author_document(
  p_kind text, p_seed text, p_document jsonb, p_portrait jsonb
) RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE field text; item jsonb; max_items integer; max_length integer; a public.store_media_assets%ROWTYPE;
BEGIN
  IF p_document IS NULL OR jsonb_typeof(p_document) <> 'object' OR
     octet_length(p_document::text) > 24000 OR
     NOT (p_document ?& ARRAY['name','aliases','bio','role','expertise','sports','education','languages','projects','portraitAssetId']) OR
     EXISTS (SELECT 1 FROM jsonb_object_keys(p_document) AS k
       WHERE k <> ALL(ARRAY['name','aliases','bio','role','expertise','sports','education','languages','projects','portraitAssetId'])) THEN
    RAISE EXCEPTION 'author_profile_invalid_document';
  END IF;
  IF jsonb_typeof(p_document->'name') <> 'string' OR length(p_document->>'name') NOT BETWEEN 1 AND 120 OR
     btrim(p_document->>'name') <> p_document->>'name' OR (p_document->>'name') ~ '[[:cntrl:]]' OR
     jsonb_typeof(p_document->'bio') <> 'string' OR length(p_document->>'bio') > 2500 OR
     jsonb_typeof(p_document->'role') <> 'string' OR length(p_document->>'role') > 120 OR
     (p_document->>'role') ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'author_profile_invalid_document';
  END IF;
  FOREACH field IN ARRAY ARRAY['aliases','expertise','sports','education','languages','projects'] LOOP
    max_items := CASE field WHEN 'education' THEN 6 WHEN 'projects' THEN 6 ELSE 8 END;
    max_length := CASE field WHEN 'sports' THEN 80 WHEN 'education' THEN 180
      WHEN 'languages' THEN 40 WHEN 'projects' THEN 240 ELSE 120 END;
    IF jsonb_typeof(p_document->field) <> 'array' OR jsonb_array_length(p_document->field) > max_items THEN
      RAISE EXCEPTION 'author_profile_invalid_document';
    END IF;
    FOR item IN SELECT value FROM jsonb_array_elements(p_document->field) LOOP
      IF jsonb_typeof(item) <> 'string' OR length(item#>>'{}') NOT BETWEEN 1 AND max_length OR
        btrim(item#>>'{}') <> item#>>'{}' OR (item#>>'{}') ~ '[[:cntrl:]]' THEN
        RAISE EXCEPTION 'author_profile_invalid_document';
      END IF;
    END LOOP;
    IF (SELECT count(*) FROM jsonb_array_elements_text(p_document->field)) <>
       (SELECT count(DISTINCT lower(value)) FROM jsonb_array_elements_text(p_document->field)) THEN
      RAISE EXCEPTION 'author_profile_duplicate_value';
    END IF;
  END LOOP;
  IF NOT ((p_document->'aliases') ? (p_document->>'name')) THEN
    RAISE EXCEPTION 'author_profile_name_alias_required';
  END IF;
  IF p_kind = 'organization' AND ((p_document->>'role') <> '' OR
    jsonb_array_length(p_document->'education') > 0 OR jsonb_array_length(p_document->'languages') > 0) THEN
    RAISE EXCEPTION 'author_profile_organization_person_fields';
  END IF;
  IF p_portrait IS NULL OR jsonb_typeof(p_portrait) <> 'object' OR
     NOT (p_portrait ?& ARRAY['source','url','assetId','sha256','mime']) OR
     EXISTS (SELECT 1 FROM jsonb_object_keys(p_portrait) AS k
       WHERE k <> ALL(ARRAY['source','url','assetId','sha256','mime'])) THEN
    RAISE EXCEPTION 'author_profile_invalid_portrait';
  END IF;
  IF p_seed = 'founder' THEN
    IF p_kind <> 'person' OR p_document->>'name' <> 'Yusuf Hatem' OR
      p_document->'aliases' <> '["Yusuf Hatem","Yusuf Kilany"]'::jsonb OR
      p_document->'portraitAssetId' <> 'null'::jsonb OR
      p_portrait <> '{"source":"legacy","url":"/authors/yusuf-hatem-avatar.jpg","assetId":null,"sha256":null,"mime":"image/jpeg"}'::jsonb THEN
      RAISE EXCEPTION 'author_profile_protected_identity';
    END IF;
  ELSIF p_seed = 'editorial' THEN
    IF p_kind <> 'organization' OR p_document->>'name' <> 'ILWIR Editorial' OR
      p_document->'aliases' <> '["ILWIR Editorial"]'::jsonb OR
      p_document->'portraitAssetId' <> 'null'::jsonb OR
      p_portrait <> '{"source":"none","url":null,"assetId":null,"sha256":null,"mime":null}'::jsonb THEN
      RAISE EXCEPTION 'author_profile_protected_identity';
    END IF;
  ELSIF p_portrait->>'source' = 'none' THEN
    IF p_document->'portraitAssetId' <> 'null'::jsonb OR
      p_portrait <> '{"source":"none","url":null,"assetId":null,"sha256":null,"mime":null}'::jsonb THEN
      RAISE EXCEPTION 'author_profile_invalid_portrait';
    END IF;
  ELSIF p_portrait->>'source' = 'library' THEN
    IF jsonb_typeof(p_document->'portraitAssetId') <> 'string' OR
       p_document->>'portraitAssetId' IS DISTINCT FROM p_portrait->>'assetId' OR
       coalesce(p_portrait->>'url','') !~ '^https://[A-Za-z0-9.-]+/storage/v1/object/public/store-assets/library/[0-9a-f]{64}\.(jpg|png|webp)$' THEN
      RAISE EXCEPTION 'author_profile_invalid_portrait';
    END IF;
    SELECT * INTO a FROM public.store_media_assets
      WHERE id = (p_portrait->>'assetId')::uuid FOR SHARE;
    IF NOT FOUND OR a.archived OR a.mime NOT IN ('image/jpeg','image/png','image/webp') OR
       a.sha256 IS DISTINCT FROM p_portrait->>'sha256' OR a.mime IS DISTINCT FROM p_portrait->>'mime' OR
       right(p_portrait->>'url', length('/storage/v1/object/public/store-assets/' || a.path))
         IS DISTINCT FROM '/storage/v1/object/public/store-assets/' || a.path THEN
      RAISE EXCEPTION 'author_profile_portrait_unavailable';
    END IF;
  ELSE
    RAISE EXCEPTION 'author_profile_invalid_portrait';
  END IF;
END $$;

CREATE FUNCTION public.mutate_article_author_profile(
  p_actor uuid, p_request jsonb, p_request_hash text, p_portrait jsonb DEFAULT NULL, p_confirm_nonce text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '4s' AS $$
DECLARE
  r public.article_author_profile_receipts%ROWTYPE;
  p public.article_author_profiles%ROWTYPE;
  v public.article_author_profile_revisions%ROWTYPE;
  action text; target uuid; request_uuid uuid; expected integer; next_revision integer;
  document jsonb; portrait jsonb; alias text; result jsonb; allowed text[];
BEGIN
  IF p_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles
    WHERE user_id = p_actor AND role::text IN ('admin','super_admin')) THEN
    RAISE EXCEPTION 'author_profile_forbidden';
  END IF;
  IF p_request IS NULL OR jsonb_typeof(p_request) <> 'object' OR octet_length(p_request::text) > 28000 OR
     p_request_hash IS NULL OR p_request_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'author_profile_invalid_request';
  END IF;
  action := p_request->>'action';
  IF action NOT IN ('create','save','publish','archive') OR action IS NULL THEN
    RAISE EXCEPTION 'author_profile_invalid_request';
  END IF;
  allowed := ARRAY['id','requestId','action','expectedVersion'] ||
    CASE action
      WHEN 'create' THEN ARRAY['slug','kind','document']
      WHEN 'save' THEN ARRAY['document']
      WHEN 'publish' THEN ARRAY['targetRevision','approved','approvalNote']
      ELSE ARRAY['reason'] END;
  IF NOT (p_request ?& allowed) OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_request) AS k WHERE k <> ALL(allowed)) OR
    jsonb_typeof(p_request->'expectedVersion') <> 'number' OR coalesce(p_request->>'expectedVersion','') !~ '^[0-9]+$' THEN
    RAISE EXCEPTION 'author_profile_invalid_request';
  END IF;
  target := (p_request->>'id')::uuid;
  request_uuid := (p_request->>'requestId')::uuid;
  expected := (p_request->>'expectedVersion')::integer;
  IF target IS NULL OR request_uuid IS NULL THEN RAISE EXCEPTION 'author_profile_invalid_request'; END IF;

  -- Serialize the durable actor/request identity before checking state or consuming a nonce.
  PERFORM pg_advisory_xact_lock(hashtextextended('author-profile:' || p_actor::text || ':' || request_uuid::text, 0));
  SELECT * INTO r FROM public.article_author_profile_receipts
    WHERE actor = p_actor AND article_author_profile_receipts.request_id = request_uuid;
  IF FOUND THEN
    IF r.profile_id <> target OR r.request_hash <> p_request_hash OR r.request_payload <> p_request THEN
      RAISE EXCEPTION 'author_profile_idempotency_conflict';
    END IF;
    RETURN r.result;
  END IF;
  IF action IN ('publish','archive') AND
    (p_confirm_nonce IS NULL OR p_confirm_nonce !~ '^[A-Za-z0-9_-]{20,64}$') THEN
    RAISE EXCEPTION 'author_profile_confirmation_required';
  ELSIF action IN ('create','save') AND p_confirm_nonce IS NOT NULL THEN
    RAISE EXCEPTION 'author_profile_invalid_request';
  END IF;

  IF action = 'create' THEN
    IF expected <> 0 OR coalesce(p_request->>'slug','') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR
      length(p_request->>'slug') > 100 OR p_request->>'slug' IN ('yusuf-hatem','ilwir-editorial') OR
      coalesce(p_request->>'kind','') NOT IN ('person','organization') THEN
      RAISE EXCEPTION 'author_profile_invalid_request';
    END IF;
    document := p_request->'document'; portrait := p_portrait;
    PERFORM public.validate_article_author_document(p_request->>'kind', NULL, document, portrait);
    INSERT INTO public.article_author_profiles(id,slug,kind,draft_name,draft_revision,created_by)
      VALUES(target,p_request->>'slug',p_request->>'kind',document->>'name',1,p_actor) RETURNING * INTO p;
    next_revision := 1;
    INSERT INTO public.article_author_profile_revisions(profile_id,revision,document,portrait,portrait_asset_id,created_by)
      VALUES(target,next_revision,document,portrait,(document->>'portraitAssetId')::uuid,p_actor);
  ELSE
    SELECT * INTO p FROM public.article_author_profiles WHERE id = target FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'author_profile_not_found'; END IF;
    IF p.version <> expected THEN RAISE EXCEPTION 'author_profile_stale_version'; END IF;
    IF action = 'save' THEN
      document := p_request->'document'; portrait := p_portrait;
      PERFORM public.validate_article_author_document(p.kind,p.seeded_key,document,portrait);
      next_revision := p.draft_revision + 1;
      INSERT INTO public.article_author_profile_revisions(profile_id,revision,document,portrait,portrait_asset_id,created_by)
        VALUES(target,next_revision,document,portrait,(document->>'portraitAssetId')::uuid,p_actor);
      UPDATE public.article_author_profiles SET version = version + 1, draft_revision = next_revision, draft_name = document->>'name', updated_at = now()
        WHERE id = target RETURNING * INTO p;
    ELSIF action = 'publish' THEN
      IF jsonb_typeof(p_request->'targetRevision') <> 'number' OR coalesce(p_request->>'targetRevision','') !~ '^[1-9][0-9]*$' OR p_request->'approved' <> 'true'::jsonb OR
        jsonb_typeof(p_request->'approvalNote') <> 'string' OR length(btrim(p_request->>'approvalNote')) NOT BETWEEN 1 AND 1000 OR
        p.slug ~ '^qa(-|$)' THEN
        RAISE EXCEPTION 'author_profile_invalid_approval';
      END IF;
      next_revision := (p_request->>'targetRevision')::integer;
      SELECT * INTO v FROM public.article_author_profile_revisions WHERE profile_id = target AND article_author_profile_revisions.revision = next_revision;
      IF NOT FOUND THEN RAISE EXCEPTION 'author_profile_revision_not_found'; END IF;
      IF p_portrait IS DISTINCT FROM v.portrait THEN RAISE EXCEPTION 'author_profile_portrait_changed'; END IF;
      PERFORM public.validate_article_author_document(p.kind,p.seeded_key,v.document,v.portrait);
      -- Deterministic alias order prevents cross-profile multi-alias deadlocks.
      FOR alias IN SELECT lower(value) FROM jsonb_array_elements_text(v.document->'aliases') ORDER BY lower(value) LOOP
        INSERT INTO public.article_author_profile_aliases(alias_key,profile_id) VALUES(alias,target) ON CONFLICT DO NOTHING;
        IF NOT EXISTS (SELECT 1 FROM public.article_author_profile_aliases WHERE alias_key = alias AND profile_id = target) THEN
          RAISE EXCEPTION 'author_profile_alias_conflict';
        END IF;
      END LOOP;
      UPDATE public.article_author_profiles SET version = version + 1, published_revision = next_revision,
        published_at = now(), published_by = p_actor, archived_at = NULL, updated_at = now()
        WHERE id = target RETURNING * INTO p;
    ELSE
      IF p.seeded_key IS NOT NULL THEN RAISE EXCEPTION 'author_profile_protected_identity'; END IF;
      IF jsonb_typeof(p_request->'reason') <> 'string' OR length(btrim(p_request->>'reason')) NOT BETWEEN 1 AND 500 THEN
        RAISE EXCEPTION 'author_profile_invalid_request';
      END IF;
      IF p_portrait IS NOT NULL THEN RAISE EXCEPTION 'author_profile_invalid_request'; END IF;
      UPDATE public.article_author_profiles SET version = version + 1, archived_at = now(), updated_at = now()
        WHERE id = target RETURNING * INTO p;
      next_revision := NULL;
    END IF;
  END IF;
  result := jsonb_build_object(
    'id',p.id,'requestId',request_uuid,'action',action,'version',p.version,
    'draftRevision',p.draft_revision,'publishedRevision',p.published_revision,
    'appliedRevision',next_revision,'archived',p.archived_at IS NOT NULL,'committedAt',now()
  );
  INSERT INTO public.article_author_profile_receipts(actor,request_id,profile_id,request_hash,request_payload,confirm_nonce,result)
    VALUES(p_actor,request_uuid,target,p_request_hash,p_request,p_confirm_nonce,result);
  RETURN result;
END $$;

CREATE FUNCTION public.read_article_author_profile(p_slug text DEFAULT NULL, p_byline text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE result jsonb;
BEGIN
  IF (p_slug IS NULL) = (p_byline IS NULL) OR
    (p_slug IS NOT NULL AND (length(p_slug) > 100 OR p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$')) OR
    (p_byline IS NOT NULL AND (length(p_byline) NOT BETWEEN 1 AND 120 OR btrim(p_byline) <> p_byline)) THEN
    RAISE EXCEPTION 'author_profile_invalid_lookup';
  END IF;
  SELECT jsonb_build_object(
    'slug',p.slug,'kind',p.kind,'revision',v.revision,
    'name',v.document->'name','aliases',v.document->'aliases','bio',v.document->'bio',
    'role',v.document->'role','expertise',v.document->'expertise','sports',v.document->'sports',
    'education',v.document->'education','languages',v.document->'languages','projects',v.document->'projects',
    'portraitUrl',v.portrait->'url'
  ) INTO result FROM public.article_author_profiles p
    JOIN public.article_author_profile_revisions v ON v.profile_id = p.id AND v.revision = p.published_revision
    WHERE p.archived_at IS NULL AND p.published_at <= now() AND p.slug !~ '^qa(-|$)' AND
      ((p_slug IS NOT NULL AND p.slug = p_slug) OR
       (p_byline IS NOT NULL AND (v.document->'aliases') ? p_byline))
    LIMIT 1;
  RETURN result;
END $$;

REVOKE ALL ON FUNCTION public.reject_article_author_history_change() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.guard_article_author_identity() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.validate_article_author_document(text,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.mutate_article_author_profile(uuid,jsonb,text,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.mutate_article_author_profile(uuid,jsonb,text,jsonb,text) TO service_role;
REVOKE ALL ON FUNCTION public.read_article_author_profile(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.read_article_author_profile(text,text) TO anon,authenticated,service_role;

-- Preserve existing owner-confirmed public facts from c90120d10; this is legacy
-- provenance, not a fabricated authenticated approval or a newly verified credential.
DO $$
DECLARE founder uuid := gen_random_uuid(); editorial uuid := gen_random_uuid(); doc jsonb; portrait jsonb;
BEGIN
  doc := jsonb_build_object(
    'name','Yusuf Hatem','aliases',jsonb_build_array('Yusuf Hatem','Yusuf Kilany'),
    'bio','Yusuf Hatem founded ILWIR SPORTS. He is a BEM-registered Graduate Engineer in mechatronics, based in Kuala Lumpur, with an MEng in Mechatronic Engineering from De Montfort University (UK) and a BEng (Hons) from Asia Pacific University, Malaysia. His professional work covers industrial automation and product engineering. He built ILWIR SPORTS to make it simple for Muslim athletes in Malaysia to find, join and host games that honour their values.',
    'role','Graduate Mechatronics Engineer',
    'expertise',jsonb_build_array('Industrial automation','Machine and electrical controls','Product design for manufacture','Sports community building'),
    'sports','[]'::jsonb,
    'education',jsonb_build_array('De Montfort University','Asia Pacific University'),
    'languages',jsonb_build_array('ar','en','ms'),
    'projects',jsonb_build_array('IoT smart helmet for mine safety: gas, temperature and heart-rate sensing','Machine-vision defect inspection with YOLOv5','ABB IRB-120 robot path programming'),
    'portraitAssetId',NULL
  );
  portrait := '{"source":"legacy","url":"/authors/yusuf-hatem-avatar.jpg","assetId":null,"sha256":null,"mime":"image/jpeg"}';
  PERFORM public.validate_article_author_document('person','founder',doc,portrait);
  INSERT INTO public.article_author_profiles(id,slug,kind,draft_name,seeded_key,draft_revision,published_revision,published_at)
    VALUES(founder,'yusuf-hatem','person','Yusuf Hatem','founder',1,1,now());
  INSERT INTO public.article_author_profile_revisions(profile_id,revision,document,portrait)
    VALUES(founder,1,doc,portrait);
  INSERT INTO public.article_author_profile_aliases(alias_key,profile_id)
    VALUES('yusuf hatem',founder),('yusuf kilany',founder);

  doc := jsonb_build_object(
    'name','ILWIR Editorial','aliases',jsonb_build_array('ILWIR Editorial'),
    'bio','ILWIR Editorial is the in-house sports desk for ILWIR Sports — covering futsal, football, badminton, padel, pickleball, and the brotherhood that grows around them. We write for athletes who train with purpose and play with character.',
    'role','','expertise',jsonb_build_array('Sports community building','Pickup & league coverage','Venue guides','Player development','Faith-aligned athlete lifestyle'),
    'sports',jsonb_build_array('Futsal','Football','Badminton','Padel','Pickleball'),
    'education','[]'::jsonb,'languages','[]'::jsonb,'projects','[]'::jsonb,'portraitAssetId',NULL
  );
  portrait := '{"source":"none","url":null,"assetId":null,"sha256":null,"mime":null}';
  PERFORM public.validate_article_author_document('organization','editorial',doc,portrait);
  INSERT INTO public.article_author_profiles(id,slug,kind,draft_name,seeded_key,draft_revision,published_revision,published_at)
    VALUES(editorial,'ilwir-editorial','organization','ILWIR Editorial','editorial',1,1,now());
  INSERT INTO public.article_author_profile_revisions(profile_id,revision,document,portrait)
    VALUES(editorial,1,doc,portrait);
  INSERT INTO public.article_author_profile_aliases(alias_key,profile_id) VALUES('ilwir editorial',editorial);
END $$;

COMMENT ON TABLE public.article_author_profile_receipts IS
  'Private immutable operation receipts. Authenticated administrator approval is not external credential verification.';
COMMENT ON TABLE public.article_author_profile_aliases IS
  'Permanent normalized alias ownership; public matching uses only exact aliases on the currently approved immutable revision.';
