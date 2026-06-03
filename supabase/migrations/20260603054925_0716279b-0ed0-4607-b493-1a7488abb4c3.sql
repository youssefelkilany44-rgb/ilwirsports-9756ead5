-- ============================================================
-- Logging
-- ============================================================
GRANT INSERT ON public.client_errors TO anon, authenticated;
GRANT ALL ON public.client_errors TO service_role;
CREATE POLICY "Anyone can submit client errors" ON public.client_errors
  FOR INSERT TO anon, authenticated
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());
CREATE POLICY "Admins can read client errors" ON public.client_errors
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- ============================================================
-- Store: carts, cart_items, orders, order_items, wishlists
-- ============================================================
GRANT SELECT, INSERT, UPDATE, DELETE ON public.carts TO authenticated;
GRANT ALL ON public.carts TO service_role;
CREATE POLICY "Users manage own carts" ON public.carts
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.cart_items TO authenticated;
GRANT ALL ON public.cart_items TO service_role;
CREATE POLICY "Users manage own cart items" ON public.cart_items
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_items.cart_id AND c.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_items.cart_id AND c.user_id = auth.uid()));

GRANT SELECT, INSERT, UPDATE ON public.orders TO authenticated;
GRANT ALL ON public.orders TO service_role;
CREATE POLICY "Users view own orders" ON public.orders
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Users create own orders" ON public.orders
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT ON public.order_items TO authenticated;
GRANT ALL ON public.order_items TO service_role;
CREATE POLICY "Users view own order items" ON public.order_items
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_items.order_id AND (o.user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))));
CREATE POLICY "Users insert own order items" ON public.order_items
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_items.order_id AND o.user_id = auth.uid()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.wishlists TO authenticated;
GRANT ALL ON public.wishlists TO service_role;
CREATE POLICY "Users manage own wishlists" ON public.wishlists
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ============================================================
-- Notifications
-- ============================================================
GRANT SELECT, UPDATE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
CREATE POLICY "Users read own notifications" ON public.notifications
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Users update own notifications" ON public.notifications
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

GRANT SELECT, UPDATE ON public.notification_deliveries TO authenticated;
GRANT ALL ON public.notification_deliveries TO service_role;
CREATE POLICY "Users read own deliveries" ON public.notification_deliveries
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Users update own deliveries" ON public.notification_deliveries
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- ============================================================
-- Social: friendships, user_blocks
-- ============================================================
GRANT SELECT, INSERT, UPDATE, DELETE ON public.friendships TO authenticated;
GRANT ALL ON public.friendships TO service_role;
CREATE POLICY "Users view own friendships" ON public.friendships
  FOR SELECT TO authenticated
  USING (requester_id = auth.uid() OR addressee_id = auth.uid());
CREATE POLICY "Users create friendship requests" ON public.friendships
  FOR INSERT TO authenticated
  WITH CHECK (requester_id = auth.uid());
CREATE POLICY "Users update own friendships" ON public.friendships
  FOR UPDATE TO authenticated
  USING (requester_id = auth.uid() OR addressee_id = auth.uid())
  WITH CHECK (requester_id = auth.uid() OR addressee_id = auth.uid());
CREATE POLICY "Users delete own friendships" ON public.friendships
  FOR DELETE TO authenticated
  USING (requester_id = auth.uid() OR addressee_id = auth.uid());

GRANT SELECT, INSERT, DELETE ON public.user_blocks TO authenticated;
GRANT ALL ON public.user_blocks TO service_role;
CREATE POLICY "Users manage own blocks" ON public.user_blocks
  FOR ALL TO authenticated
  USING (blocker_id = auth.uid())
  WITH CHECK (blocker_id = auth.uid());

-- ============================================================
-- Reports + Support
-- ============================================================
GRANT SELECT, INSERT ON public.reports TO authenticated;
GRANT ALL ON public.reports TO service_role;
CREATE POLICY "Users create reports" ON public.reports
  FOR INSERT TO authenticated WITH CHECK (reporter_id = auth.uid());
CREATE POLICY "Users view own reports" ON public.reports
  FOR SELECT TO authenticated
  USING (reporter_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

GRANT SELECT, INSERT, UPDATE ON public.support_threads TO authenticated;
GRANT ALL ON public.support_threads TO service_role;
CREATE POLICY "Users manage own support threads" ON public.support_threads
  FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

GRANT SELECT, INSERT ON public.support_messages TO authenticated;
GRANT ALL ON public.support_messages TO service_role;
CREATE POLICY "Users view messages in own threads" ON public.support_messages
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.support_threads t WHERE t.id = support_messages.thread_id AND (t.user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))));
CREATE POLICY "Users send messages in own threads" ON public.support_messages
  FOR INSERT TO authenticated
  WITH CHECK (sender_id = auth.uid() AND EXISTS (SELECT 1 FROM public.support_threads t WHERE t.id = support_messages.thread_id AND (t.user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))));

-- ============================================================
-- Session interactions
-- ============================================================
GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_dm_messages TO authenticated;
GRANT ALL ON public.session_dm_messages TO service_role;
CREATE POLICY "Session DMs visible to sender or recipient" ON public.session_dm_messages
  FOR SELECT TO authenticated USING (sender_id = auth.uid());
CREATE POLICY "Users send their own session DMs" ON public.session_dm_messages
  FOR INSERT TO authenticated WITH CHECK (sender_id = auth.uid());

GRANT SELECT, INSERT, UPDATE ON public.session_dm_reads TO authenticated;
GRANT ALL ON public.session_dm_reads TO service_role;
CREATE POLICY "Users manage own DM read state" ON public.session_dm_reads
  FOR ALL TO authenticated
  USING (reader_user_id = auth.uid())
  WITH CHECK (reader_user_id = auth.uid());

GRANT SELECT, INSERT, DELETE ON public.session_chat_reactions TO authenticated;
GRANT ALL ON public.session_chat_reactions TO service_role;
CREATE POLICY "Users manage own chat reactions" ON public.session_chat_reactions
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_polls TO authenticated;
GRANT ALL ON public.session_polls TO service_role;
CREATE POLICY "Authenticated can view polls" ON public.session_polls
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Hosts create polls" ON public.session_polls
  FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
CREATE POLICY "Creators manage polls" ON public.session_polls
  FOR UPDATE TO authenticated USING (created_by = auth.uid()) WITH CHECK (created_by = auth.uid());
CREATE POLICY "Creators delete polls" ON public.session_polls
  FOR DELETE TO authenticated USING (created_by = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_poll_votes TO authenticated;
GRANT ALL ON public.session_poll_votes TO service_role;
CREATE POLICY "Users manage own poll votes" ON public.session_poll_votes
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

GRANT INSERT, SELECT ON public.session_views TO authenticated;
GRANT ALL ON public.session_views TO service_role;
CREATE POLICY "Users log own session views" ON public.session_views
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users read own session views" ON public.session_views
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- ============================================================
-- Misc user-owned
-- ============================================================
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_custom_achievements TO authenticated;
GRANT ALL ON public.user_custom_achievements TO service_role;
CREATE POLICY "Users manage own custom achievements" ON public.user_custom_achievements
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT, DELETE ON public.user_favorite_venues TO authenticated;
GRANT ALL ON public.user_favorite_venues TO service_role;
CREATE POLICY "Users manage own favorite venues" ON public.user_favorite_venues
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

GRANT SELECT ON public.reward_points_ledger TO authenticated;
GRANT ALL ON public.reward_points_ledger TO service_role;
CREATE POLICY "Users read own reward ledger" ON public.reward_points_ledger
  FOR SELECT TO authenticated USING (user_id = auth.uid());

GRANT SELECT, UPDATE ON public.profiles_private TO authenticated;
GRANT ALL ON public.profiles_private TO service_role;
CREATE POLICY "Users read own private profile" ON public.profiles_private
  FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY "Users update own private profile" ON public.profiles_private
  FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- ============================================================
-- User roles: read-only for self, admin-managed
-- ============================================================
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
CREATE POLICY "Users read own roles" ON public.user_roles
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Admins manage roles" ON public.user_roles
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
