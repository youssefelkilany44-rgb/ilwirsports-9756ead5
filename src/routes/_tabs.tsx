import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useLocation,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { PageTransition } from "@/components/ui/page-transition";
import { supabase } from "@/integrations/supabase/client";
import { authBoot } from "@/lib/auth-boot";
import { useGeoStore } from "@/lib/geo";
import { useDiscoveryMode } from "@/lib/discovery-origin";
import { withTimeout } from "@/lib/timeout";
import { bootFcmAfterAuth } from "@/lib/fcm";
import { VerificationJourneyStrip } from "@/components/identity/VerificationJourneyStrip";
import { PushPromptBanner } from "@/components/notifications/PushPromptBanner";
import { Sparkles, X } from "lucide-react";

import {
  evaluateTabsAuthGuard,
  isBrowseWithoutOnboardingPath,
  isPublicTabPath,
} from "@/lib/tabs-auth-guard";
import { buildInternalTarget, sanitizeLoginRedirect } from "@/lib/redirect-allowlist";

function TabsPending() {
  return (
    <div className="flex min-h-[calc(100dvh-var(--bottom-nav-h))] items-center justify-center bg-background px-4">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-glow/30 border-t-emerald-glow" />
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-mist">
          Loading Arena…
        </p>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/_tabs")({
  // Optimistic fast-path + race-free fallback guard (D05 / T172).
  // Evaluates fast-paths synchronously and falls back to bounded await authBoot.ready() (<=900ms)
  // to avoid bouncing authenticated users on refreshed tabs or cold storage.
  beforeLoad: async ({ location }) => {
    // Always hand the guard an internal path (never a full URL): the redirect
    // target becomes /login?redirect=... and must pass the same-origin
    // allowlist, so a full href would silently degrade the return trip to "/".
    const internalHref = buildInternalTarget(
      location.pathname,
      location.searchStr,
      location.hash,
    );
    const result = await evaluateTabsAuthGuard({
      pathname: location.pathname,
      href: internalHref,
      authBoot,
    });
    if (!result.allow) {
      const target =
        sanitizeLoginRedirect(result.search?.redirect ?? internalHref) ??
        sanitizeLoginRedirect(internalHref) ??
        "/";
      throw redirect({
        to: "/login",
        search: { redirect: target } as never,
      });
    }
  },

  pendingComponent: TabsPending,
  component: TabsLayout,
});

function TabsLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const location = useLocation();
  const onboardingCheckedFor = useRef<string | null>(null);
  // Cleared on the next navigation once profiles.onboarded is true, so the
  // "Finish your profile" invite never lingers after onboarding saves.
  const onboardingIncompleteRef = useRef(false);
  // Commerce stays browsable for a signed-in account that has not finished
  // onboarding, so the redirect below is skipped on those paths and this flag
  // drives an invitation banner instead of a gate.
  const [onboardingIncomplete, setOnboardingIncomplete] = useState(false);
  // Dismissal is per tab session and per account: closing the invitation is a
  // "not now", never a permanent opt-out.
  const [onboardingInviteDismissed, setOnboardingInviteDismissed] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      const id = authBoot.getState().user?.id ?? "anon";
      return window.sessionStorage.getItem(`ilwir:onboarding-invite:dismissed:${id}`) === "1";
    } catch {
      return false;
    }
  });

  // Defensive redirect — but only on an EXPLICIT sign-out event from
  // Supabase. A null user after boot can also mean a transient refresh
  // failure (e.g. "Invalid Refresh Token: Refresh Token Not Found") which
  // should NOT eject a user that never asked to sign out. In that case we
  // keep the optimistic snapshot and let Supabase retry in the background.
  useEffect(() => {
    const goLogin = () => {
      // Public tabs — never eject guests from home, store, product, or sessions discovery pages.
      const p = window.location.pathname;
      if (isPublicTabPath(p)) return;
      // Never bounce /login onto itself: a second guard firing during the
      // transition to /login used to nest the redirect param and produce
      // /login?redirect=%2Flogin%3Fredirect%3D%252Fprofile.
      if (p === "/login") return;
      const target = sanitizeLoginRedirect(p + window.location.search) ?? "/";
      navigate({
        to: "/login",
        search: { redirect: target } as never,
      });
    };

    const handle = (s: ReturnType<typeof authBoot.getState>) => {
      if (!s.ready) return;
      if (s.user && !s.user.email_confirmed_at) {
        const p = window.location.pathname;
        if (isPublicTabPath(p)) return;
        // Capture where they were BEFORE the sign-out, and carry it — an
        // unconfirmed email is an interruption, not a decision to leave. The
        // redirect branch fourteen lines above already does this; this one
        // dropped them at Home after they confirmed.
        const back =
          sanitizeLoginRedirect(window.location.pathname + window.location.search) ?? "/";
        void supabase.auth
          .signOut()
          .finally(() => navigate({ to: "/login", search: { redirect: back } as never }));
        return;
      }
      if (!s.user && !authBoot.hasOptimisticUser()) goLogin();
    };
    handle(authBoot.getState());
    const unsubBoot = authBoot.subscribe(handle);

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") goLogin();
    });

    return () => {
      unsubBoot();
      subscription.unsubscribe();
    };
  }, [navigate]);

  // Onboarding check — runs once per authenticated user, not on every nav.
  // IMPORTANT: only redirect when we can affirmatively read `onboarded === false`.
  // A query error or RLS/GRANT misconfig must NOT bounce the user to /onboarding.
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const auth = authBoot.getState();
      const userId = auth.user?.id;
      if (!userId) return;
      const alreadyChecked = onboardingCheckedFor.current === userId;
      if (alreadyChecked && !onboardingIncompleteRef.current) return;
      onboardingCheckedFor.current = userId;
      const started = performance.now();
      const result = await withTimeout(
        Promise.resolve(
          supabase.from("profiles").select("onboarded").eq("id", userId).maybeSingle(),
        ).then((r) => r),
        2500,
        "profile onboarding check",
      ).catch((err) => ({ data: null, error: err }));
      const ms = Math.round(performance.now() - started);
      const { data, error } = (result ?? {}) as {
        data: { onboarded: boolean } | null;
        error: any;
      };
      if (cancelled) return;
      if (error) {
        const message =
          error instanceof Error
            ? error.message
            : String((error as { message?: unknown } | null)?.message ?? error ?? "unknown");
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        // A timeout is a slow network / busy main thread on first paint, not a
        // broken query; the check is advisory, so skip quietly without a
        // console.warn (and never log an object, which serialises as
        // "[object Object]" in browser captures).
        if (timedOut) {
          console.info(`[onboarding-check] timed out after ${ms}ms — skipping redirect`);
        } else {
          console.warn(
            `[onboarding-check] query failed — skipping redirect (${message})`,
          );
        }
        return;
      }
      if (data === null) {
        console.info(`[onboarding-check] no profile row — skipping redirect (${ms}ms)`);
        return;
      }
      console.info("[onboarding-check] resolved", {
        userId,
        onboarded: data.onboarded,
        ms,
      });
      if (data.onboarded === false) {
        onboardingIncompleteRef.current = true;
        setOnboardingIncomplete(true);
        // Commerce is browsable and buyable without finishing the identity
        // flow: a reel, a bio link or a referral signup lands on a product, and
        // a shopper asked to complete six steps first does not come back. Those
        // paths get an invitation banner instead of a redirect gate.
        if (isBrowseWithoutOnboardingPath(location.pathname)) return;
        // Thread the deep link: a first-time user who signed up from a
        // session/QR/chat link must land back on it after onboarding, not
        // on Home. onboarding.tsx finish() reads search.redirect and
        // isSafeInternalPath gates the receiving end.
        // NOTE: location.search is the PARSED search OBJECT (truthy even when
        // empty) — concatenating it produced "/<path>[object Object]" in
        // production. Always use the string forms via buildInternalTarget.
        const target = buildInternalTarget(
          location.pathname,
          location.searchStr,
          location.hash,
        );
        navigate({ to: "/onboarding", search: { redirect: target } });
      } else {
        onboardingIncompleteRef.current = false;
        setOnboardingIncomplete(false);
      }
    };
    check();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate, authBoot.getState().user?.id, pathname]);

  // Warm location instantly: hydrate from last-known cache so nearby surfaces
  // render with content on first paint, then silently upgrade to a fresh fix
  // if the user previously granted permission (no prompt is shown).
  useEffect(() => {
    const store = useGeoStore.getState();
    useDiscoveryMode.getState().hydrate();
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

  // Refresh nearby distances after returning to the app, but only after a
  // previously granted browser permission. No repeated permission prompts,
  // no background GPS tracking, and never claim a stale cached coordinate is
  // the current device position.
  useEffect(() => {
    const refreshOnReturn = () => {
      if (document.visibilityState !== "visible" || !navigator.permissions) return;
      const last = useGeoStore.getState().lastRequestedAt;
      if (last != null && Date.now() - last < 2 * 60_000) return;
      void navigator.permissions.query({ name: "geolocation" as PermissionName })
        .then((permission) => {
          if (permission.state !== "granted") return;
          const refreshed = useGeoStore.getState().lastRequestedAt;
          if (refreshed == null || Date.now() - refreshed >= 2 * 60_000) {
            useGeoStore.getState().request();
          }
        }).catch(() => {});
    };
    window.addEventListener("focus", refreshOnReturn);
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => {
      window.removeEventListener("focus", refreshOnReturn);
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, []);

  // Silently refresh the FCM token for the signed-in user when push is
  // already granted (covers account switch + new-install-on-known-device).
  useEffect(() => {
    void bootFcmAfterAuth();
  }, []);

  // NOTE: no AnimatePresence + no mode="wait". The previous setup blocked the
  // incoming tab on the outgoing tab's exit animation, which is the single
  // biggest source of "tab switching feels laggy". Keeping a keyed fade-in
  // gives a subtle polish without ever delaying the new content paint.
  return (
    <AppShell>
      <PushPromptBanner />
      {/* Verification progress sits ABOVE the page as a card, invite first then
          the step strip, so a new member meets it before they start reading
          rather than having it cut the page in half. Both are progress
          indicators, not gates, so neither can block a flow. */}
      {onboardingIncomplete && isBrowseWithoutOnboardingPath(pathname) && !onboardingInviteDismissed ? (
        <section
          role="status"
          data-testid="onboarding-invite"
          className="mx-auto mb-3 mt-3 flex max-w-6xl items-start gap-3 rounded-2xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-pearl"
        >
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
          <div className="flex-1">
            <p className="font-semibold">Finish your profile when you are ready.</p>
            <p className="mt-0.5 text-xs text-mist">
              You can browse and buy now. Adding your details keeps your orders, rewards and session
              history in one place.
            </p>
            <Link
              to={"/onboarding" as never}
              search={{ redirect: pathname + location.searchStr + location.hash } as never}
              className="mt-2 inline-flex min-h-11 items-center text-xs font-bold uppercase tracking-wide text-gold underline"
            >
              Finish profile
            </Link>
          </div>
          <button
            type="button"
            onClick={() => {
              try {
                window.sessionStorage.setItem(
                  `ilwir:onboarding-invite:dismissed:${authBoot.getState().user?.id ?? "anon"}`,
                  "1",
                );
              } catch {
                /* storage denied — the banner simply stays for this render */
              }
              setOnboardingInviteDismissed(true);
            }}
            aria-label="Dismiss"
            data-testid="onboarding-invite-dismiss"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-mist hover:bg-white/10"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </section>
      ) : null}

      <VerificationJourneyStrip />

      <PageTransition key={pathname}>
        <Outlet />
      </PageTransition>

    </AppShell>
  );
}
