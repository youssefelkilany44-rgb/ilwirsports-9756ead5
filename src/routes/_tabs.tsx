import { createFileRoute, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { PageTransition } from "@/components/ui/page-transition";
import { FullPageLoader } from "@/components/ui/loading";
import { supabase } from "@/integrations/supabase/client";
import { authBoot } from "@/lib/auth-boot";
import { useGeoStore } from "@/lib/geo";

export const Route = createFileRoute("/_tabs")({
  beforeLoad: async ({ location }) => {
    if (typeof window === "undefined") return;
    // Wait for the auth boot module (hard 2s timeout inside) so we never
    // bounce a signed-in user whose session is still hydrating, and never
    // stall a signed-out user on a skeleton.
    await authBoot.ready();
    const { user, optimisticUser } = authBoot.getState();
    // Optimistic path: snapshot says "was signed in" → let the route render.
    // The soft auth-lapse listener will catch a true 401 and redirect.
    if (!user && !optimisticUser) {
      throw redirect({ to: "/login", search: { redirect: location.href } as never });
    }
    if (user && !user.email_confirmed_at) {
      await supabase.auth.signOut();
      throw redirect({ to: "/login" });
    }
  },
  component: TabsLayout,
  pendingComponent: () => (
    <AppShell>
      <FullPageLoader />
    </AppShell>
  ),
});

function TabsLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const { data: p } = await supabase
        .from("profiles")
        .select("onboarded")
        .eq("id", u.user.id)
        .maybeSingle();
      if (!cancelled && p && !p.onboarded) navigate({ to: "/onboarding" });
    };
    check();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  // Warm location instantly: hydrate from last-known cache so nearby surfaces
  // render with content on first paint, then silently upgrade to a fresh fix
  // if the user previously granted permission (no prompt is shown).
  useEffect(() => {
    const store = useGeoStore.getState();
    store.hydrateFromCache();
    if (typeof navigator === "undefined" || !navigator.permissions) {
      return;
    }
    navigator.permissions
      .query({ name: "geolocation" as PermissionName })
      .then((p) => {
        if (p.state === "granted") store.request();
      })
      .catch(() => {});
  }, []);

  // NOTE: no AnimatePresence + no mode="wait". The previous setup blocked the
  // incoming tab on the outgoing tab's exit animation, which is the single
  // biggest source of "tab switching feels laggy". Keeping a keyed fade-in
  // gives a subtle polish without ever delaying the new content paint.
  return (
    <AppShell>
      <PageTransition key={pathname}>
        <Outlet />
      </PageTransition>
    </AppShell>
  );
}
