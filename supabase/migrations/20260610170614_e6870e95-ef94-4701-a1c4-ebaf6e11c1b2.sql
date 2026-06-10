CREATE OR REPLACE FUNCTION public.can_view_gallery_album(_album_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.gallery_albums ga
    WHERE ga.id = _album_id
      AND (
        ga.created_by = _user_id
        OR public.has_role(_user_id, 'admin'::public.app_role)
        OR public.has_role(_user_id, 'super_admin'::public.app_role)
        OR (
          ga.deleted_at IS NULL
          AND ga.hidden_at IS NULL
          AND ga.archived_at IS NULL
          AND (
            ga.visibility IN ('public'::public.album_visibility, 'link_access'::public.album_visibility)
            OR ga.is_public = true
            OR (ga.session_id IS NOT NULL AND public.can_view_session(ga.session_id, _user_id))
            OR (
              ga.club_id IS NOT NULL
              AND EXISTS (
                SELECT 1
                FROM public.club_members cm
                WHERE cm.club_id = ga.club_id
                  AND cm.user_id = _user_id
              )
            )
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_view_gallery_item(_item_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.gallery_items gi
    WHERE gi.id = _item_id
      AND public.can_view_gallery_album(gi.album_id, _user_id)
  );
$$;

GRANT EXECUTE ON FUNCTION public.can_view_gallery_album(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_view_gallery_item(uuid, uuid) TO authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.gallery_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gallery_comments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gallery_likes TO authenticated;
GRANT SELECT ON public.session_memories TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.player_shares TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.preview_cart_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.preview_order_items TO authenticated;

GRANT ALL ON public.gallery_items TO service_role;
GRANT ALL ON public.gallery_comments TO service_role;
GRANT ALL ON public.gallery_likes TO service_role;
GRANT ALL ON public.session_memories TO service_role;
GRANT ALL ON public.player_shares TO service_role;
GRANT ALL ON public.preview_cart_items TO service_role;
GRANT ALL ON public.preview_order_items TO service_role;

DROP POLICY IF EXISTS "Gallery items are readable for visible albums" ON public.gallery_items;
DROP POLICY IF EXISTS "Users can upload to visible albums as themselves" ON public.gallery_items;
DROP POLICY IF EXISTS "Users can update own gallery items" ON public.gallery_items;
DROP POLICY IF EXISTS "Users can delete own gallery items" ON public.gallery_items;

CREATE POLICY "Gallery items are readable for visible albums"
ON public.gallery_items
FOR SELECT
TO authenticated
USING (public.can_view_gallery_album(album_id, auth.uid()));

CREATE POLICY "Users can upload to visible albums as themselves"
ON public.gallery_items
FOR INSERT
TO authenticated
WITH CHECK (uploader_id = auth.uid() AND public.can_view_gallery_album(album_id, auth.uid()));

CREATE POLICY "Users can update own gallery items"
ON public.gallery_items
FOR UPDATE
TO authenticated
USING (uploader_id = auth.uid())
WITH CHECK (uploader_id = auth.uid() AND public.can_view_gallery_album(album_id, auth.uid()));

CREATE POLICY "Users can delete own gallery items"
ON public.gallery_items
FOR DELETE
TO authenticated
USING (uploader_id = auth.uid());

DROP POLICY IF EXISTS "Gallery comments are readable for visible items" ON public.gallery_comments;
DROP POLICY IF EXISTS "Users can comment on visible items as themselves" ON public.gallery_comments;
DROP POLICY IF EXISTS "Users can update own gallery comments" ON public.gallery_comments;
DROP POLICY IF EXISTS "Users can delete own gallery comments" ON public.gallery_comments;

CREATE POLICY "Gallery comments are readable for visible items"
ON public.gallery_comments
FOR SELECT
TO authenticated
USING (public.can_view_gallery_item(item_id, auth.uid()));

CREATE POLICY "Users can comment on visible items as themselves"
ON public.gallery_comments
FOR INSERT
TO authenticated
WITH CHECK (user_id = auth.uid() AND public.can_view_gallery_item(item_id, auth.uid()));

CREATE POLICY "Users can update own gallery comments"
ON public.gallery_comments
FOR UPDATE
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid() AND public.can_view_gallery_item(item_id, auth.uid()));

CREATE POLICY "Users can delete own gallery comments"
ON public.gallery_comments
FOR DELETE
TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Gallery likes are readable for visible items" ON public.gallery_likes;
DROP POLICY IF EXISTS "Users can like visible items as themselves" ON public.gallery_likes;
DROP POLICY IF EXISTS "Users can delete own gallery likes" ON public.gallery_likes;

CREATE POLICY "Gallery likes are readable for visible items"
ON public.gallery_likes
FOR SELECT
TO authenticated
USING (public.can_view_gallery_item(item_id, auth.uid()));

CREATE POLICY "Users can like visible items as themselves"
ON public.gallery_likes
FOR INSERT
TO authenticated
WITH CHECK (user_id = auth.uid() AND public.can_view_gallery_item(item_id, auth.uid()));

CREATE POLICY "Users can delete own gallery likes"
ON public.gallery_likes
FOR DELETE
TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can read memories for visible sessions" ON public.session_memories;

CREATE POLICY "Users can read memories for visible sessions"
ON public.session_memories
FOR SELECT
TO authenticated
USING (public.can_view_session(session_id, auth.uid()));

DROP POLICY IF EXISTS "Users can read related player shares" ON public.player_shares;
DROP POLICY IF EXISTS "Users can create own player shares" ON public.player_shares;
DROP POLICY IF EXISTS "Users can update own player shares" ON public.player_shares;
DROP POLICY IF EXISTS "Users can delete own player shares" ON public.player_shares;

CREATE POLICY "Users can read related player shares"
ON public.player_shares
FOR SELECT
TO authenticated
USING (sharer_user_id = auth.uid() OR public.can_view_session(session_id, auth.uid()));

CREATE POLICY "Users can create own player shares"
ON public.player_shares
FOR INSERT
TO authenticated
WITH CHECK (sharer_user_id = auth.uid() AND public.can_view_session(session_id, auth.uid()));

CREATE POLICY "Users can update own player shares"
ON public.player_shares
FOR UPDATE
TO authenticated
USING (sharer_user_id = auth.uid())
WITH CHECK (sharer_user_id = auth.uid() AND public.can_view_session(session_id, auth.uid()));

CREATE POLICY "Users can delete own player shares"
ON public.player_shares
FOR DELETE
TO authenticated
USING (sharer_user_id = auth.uid());

DROP POLICY IF EXISTS "Users can read own preview cart items" ON public.preview_cart_items;
DROP POLICY IF EXISTS "Users can add own preview cart items" ON public.preview_cart_items;
DROP POLICY IF EXISTS "Users can update own preview cart items" ON public.preview_cart_items;
DROP POLICY IF EXISTS "Users can delete own preview cart items" ON public.preview_cart_items;

CREATE POLICY "Users can read own preview cart items"
ON public.preview_cart_items
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.preview_carts pc
    WHERE pc.id = cart_id
      AND pc.user_id = auth.uid()
  )
);

CREATE POLICY "Users can add own preview cart items"
ON public.preview_cart_items
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.preview_carts pc
    WHERE pc.id = cart_id
      AND pc.user_id = auth.uid()
  )
);

CREATE POLICY "Users can update own preview cart items"
ON public.preview_cart_items
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.preview_carts pc
    WHERE pc.id = cart_id
      AND pc.user_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.preview_carts pc
    WHERE pc.id = cart_id
      AND pc.user_id = auth.uid()
  )
);

CREATE POLICY "Users can delete own preview cart items"
ON public.preview_cart_items
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.preview_carts pc
    WHERE pc.id = cart_id
      AND pc.user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Users can read own preview order items" ON public.preview_order_items;
DROP POLICY IF EXISTS "Users can add own preview order items" ON public.preview_order_items;
DROP POLICY IF EXISTS "Users can update own preview order items" ON public.preview_order_items;
DROP POLICY IF EXISTS "Users can delete own preview order items" ON public.preview_order_items;

CREATE POLICY "Users can read own preview order items"
ON public.preview_order_items
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.preview_orders po
    WHERE po.id = order_id
      AND po.user_id = auth.uid()
  )
);

CREATE POLICY "Users can add own preview order items"
ON public.preview_order_items
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.preview_orders po
    WHERE po.id = order_id
      AND po.user_id = auth.uid()
  )
);

CREATE POLICY "Users can update own preview order items"
ON public.preview_order_items
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.preview_orders po
    WHERE po.id = order_id
      AND po.user_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.preview_orders po
    WHERE po.id = order_id
      AND po.user_id = auth.uid()
  )
);

CREATE POLICY "Users can delete own preview order items"
ON public.preview_order_items
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.preview_orders po
    WHERE po.id = order_id
      AND po.user_id = auth.uid()
  )
);