import { createFileRoute, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { PageTransition } from "@/components/ui/page-transition";
import { supabase } from "@/integrations/supabase/client";
import { authBoot } from "@/lib/auth-boot";
import { useGeoStore } from "@/lib/geo";
import { withTimeout } from "@/lib/timeout";

export const Route = createFileRoute("/_tabs")({
  // Synchronous, optimistic guard. We do NOT await authBoot here — that
  // caused tab navigation to block on a network round-trip when the session
  // was being refreshed. Instead:
  //   - If a live session is already known → allow.
  //   - If an optimistic snapshot exists (signed-in last time) → allow and
  //     let the in-component effect downgrade to /login if boot resolves
  //     with no user.
  //   - Otherwise → redirect to /login with the intended destination.
  beforeLoad: ({ location }) => {
    if (typeof window === "undefined") return;
    const { user } = authBoot.getState();
    if (user) return;
    if (authBoot.hasOptimisticUser()) return;
    throw redirect({ to: "/login", search: { redirect: location.href } as never });
  },
  component: TabsLayout,
});


function TabsLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const onboardingCheckedFor = useRef<string | null>(null);

  // Defensive redirect: if our optimistic guard let the user in but the real
  // auth boot resolves with no session (or an unconfirmed email), bounce to
  // /login while preserving the intended destination.
  useEffect(() => {
    const handle = (s: ReturnType<typeof authBoot.getState>) => {
      if (!s.ready) return;
      if (!s.user) {
        navigate({
          to: "/login",
          search: { redirect: window.location.pathname + window.location.search } as never,
        });
        return;
      }
      if (!s.user.email_confirmed_at) {
        void supabase.auth.signOut().finally(() => {
          navigate({ to: "/login" });
        });
      }
    };
    // Fire once for the current snapshot, then subscribe.
    handle(authBoot.getState());
    return authBoot.subscribe(handle);
  }, [navigate]);

  // Onboarding check — runs once per authenticated user, not on every nav.
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const auth = authBoot.getState();
      const userId = auth.user?.id;
      if (!userId) return;
      if (onboardingCheckedFor.current === userId) return;
      onboardingCheckedFor.current = userId;
      const p = await withTimeout(
        Promise.resolve(
          supabase
            .from("profiles")
            .select("onboarded")
            .eq("id", userId)
            .maybeSingle(),
        ).then(({ data }) => data ?? { onboarded: false }),
        2500,
        "profile onboarding check",
      ).catch(() => null);
      if (!cancelled && p && !p.onboarded) navigate({ to: "/onboarding" });
    };
    check();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate, authBoot.getState().user?.id]);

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
