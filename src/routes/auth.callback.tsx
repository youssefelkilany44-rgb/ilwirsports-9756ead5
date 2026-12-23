import { createFileRoute, useNavigate } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { FullPageLoader } from "@/components/ui/loading";
import { reportClientError } from "@/lib/error-reporter";
import { waitForOAuthSession } from "@/lib/oauth-callback-session";
import { isSafeInternalPath, sanitizeLoginRedirect } from "@/lib/redirect-allowlist";
import { resolveNextStep } from "@/lib/next-step";
import { readCallbackTokens, scrubCallbackUrl } from "@/lib/oauth-callback-tokens";
import { peekDeepLink, consumeDeepLink } from "@/lib/deferred-deeplink";
import { withTimeout, TimeoutError } from "@/lib/timeout";
import { track } from "@/lib/analytics";

/**
 * R202: No mobile OAuth callback step is allowed to hold the spinner forever.
 * A timeout is a FAILED authentication attempt, never permission to skip the
 * server's authentication, gender/phone or session payment gates.
 */
export const AUTH_CALLBACK_EXCHANGE_MS = 5_000;
export const AUTH_CALLBACK_PROFILE_MS = 2_500;
export const AUTH_CALLBACK_WATCHDOG_MS = 14_000;
export const AUTH_CALLBACK_SLOW_NOTICE_MS = 4_000;
/** Even if TanStack's soft navigation promise stalls, leave the callback. */
export const AUTH_CALLBACK_ROUTER_FALLBACK_MS = 1_500;

/** R203: route change was REQUESTED is not route change COMPLETED. */
export function shouldForceOAuthCallbackRedirect(pathname: string, target: string | null): boolean {
  return pathname === "/auth/callback" && typeof target === "string" &&
    isSafeInternalPath(target) && !target.startsWith("/auth/callback");
}

/** Injectable boundary for tests; does not use a router completion guess. */
export function forceOAuthCallbackRedirect(
  pathname: string,
  target: string | null,
  replace: (href: string) => void,
): boolean {
  if (!shouldForceOAuthCallbackRedirect(pathname, target)) return false;
  replace(target!);
  return true;
}

export const Route = createFileRoute("/auth/callback")({
  head: () => ({
    meta: [
      { title: "Signing you in — ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: CallbackPage,
});

function savedJoinDestination(): string | null {
  try {
    const pending = peekDeepLink()?.href ?? null;
    return sanitizeLoginRedirect(pending);
  } catch {
    return null;
  }
}

function callbackDestination(): string | null {
  if (typeof window === "undefined") return null;
  const raw = new URLSearchParams(window.location.search).get("next");
  return raw === null ? savedJoinDestination() : (sanitizeLoginRedirect(raw) ?? "/");
}

function CallbackPage() {
  const navigate = useNavigate();
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let navigated = false;
    let fallbackHref: string | null = null;
    let navigationFallbackTimer: number | undefined;
    const began = Date.now();
    const logResult = (outcome: "success" | "failed" | "timeout", stage: string) => {
      // Do not include OAuth code, token, full redirect, path, email or user ID.
      try {
        track("auth.callback.result", {
          outcome,
          stage,
          duration_ms: Math.max(0, Math.min(30_000, Date.now() - began)),
        });
      } catch { /* telemetry cannot affect sign-in */ }
    };
    let next = callbackDestination();

    // A successful call to navigate() only means the router ACCEPTED work;
    // it is not proof the destination rendered. Android Chrome can remain on
    // the spinner if route hydration hangs. Recheck the real pathname and
    // enforce a same-origin, allowlisted redirect after 1.5s.
    const armHardNavigationFallback = (href: string) => {
      if (!isSafeInternalPath(href) || href.startsWith("/auth/callback")) return;
      fallbackHref = href;
      if (navigationFallbackTimer) window.clearTimeout(navigationFallbackTimer);
      navigationFallbackTimer = window.setTimeout(() => {
        if (!cancelled) forceOAuthCallbackRedirect(
          window.location.pathname, fallbackHref,
          (href) => window.location.replace(href),
        );
      }, AUTH_CALLBACK_ROUTER_FALLBACK_MS);
    };

    const login = (
      reason: string,
      stage: string,
      detail?: string,
    ) => {
      if (cancelled || navigated) return;
      navigated = true;
      logResult(reason === "timeout" ? "timeout" : "failed", stage);
      void reportClientError({
        source: "oauth-callback",
        message: reason === "timeout" ? "OAuth callback timed out" : "OAuth callback failed",
        // Keep the context limited to bounded, non-identifying stage/reason.
        context: { stage, reason },
      });
      const search = {
        oauth_error: reason,
        ...(detail ? { oauth_error_description: detail.slice(0, 160) } : {}),
        ...(next ? { redirect: next } : {}),
      };
      const retry = new URL("/login", window.location.origin);
      retry.searchParams.set("oauth_error", reason);
      if (detail) retry.searchParams.set("oauth_error_description", detail.slice(0, 160));
      if (next) retry.searchParams.set("redirect", next);
      armHardNavigationFallback(retry.pathname + retry.search);
      navigate({ to: "/login", search, replace: true });
    };

    // Users must always see a recovery link even if a third-party SDK hangs.
    const slowTimer = window.setTimeout(() => {
      if (!cancelled && window.location.pathname === "/auth/callback") setSlow(true);
    }, AUTH_CALLBACK_SLOW_NOTICE_MS);
    const watchdog = window.setTimeout(() => {
      if (cancelled || window.location.pathname !== "/auth/callback") return;
      // The router may itself be waiting on hydration. Navigate via a hard
      // same-origin login URL rather than showing a dead spinner indefinitely.
      logResult("timeout", navigated ? "router_navigation_stalled" : "watchdog");
      void reportClientError({
        source: "oauth-callback",
        message: "OAuth callback watchdog reached",
        context: { stage: navigated ? "router_navigation_stalled" : "watchdog" },
      });
      const retry = new URL("/login", window.location.origin);
      retry.searchParams.set("oauth_error", "timeout");
      if (next) retry.searchParams.set("redirect", next);
      const target = fallbackHref ?? retry.pathname + retry.search;
      forceOAuthCallbackRedirect(window.location.pathname, target,
        (href) => window.location.replace(href));
    }, AUTH_CALLBACK_WATCHDOG_MS);

    const go = async () => {
      if (typeof window === "undefined") return;
      const params = new URLSearchParams(window.location.search);
      const oauthError = params.get("error") || params.get("error_code");
      if (oauthError) {
        login(oauthError, "provider", params.get("error_description") ?? undefined);
        return;
      }

      // Capture the intended destination BEFORE scrubbing broker credentials.
      const explicitNext = params.get("next");
      next = explicitNext === null ? savedJoinDestination() : (sanitizeLoginRedirect(explicitNext) ?? "/");
      const brokerTokens = readCallbackTokens(window.location.href);
      // The trusted SDK may return a fully established session immediately.
      // Re-reading it from browser storage can lag on mobile; do not wait on
      // that second lookup when the exchange has already authenticated.
      let establishedSession: Session | null = null;
      const code = params.get("code");
      const hadPayload = Boolean(brokerTokens || code);

      if (brokerTokens) {
        try {
          window.history.replaceState(window.history.state, "", scrubCallbackUrl(window.location.href));
        } catch { /* safe URL scrubbing is best effort */ }
        try {
          const { data, error } = await withTimeout(
            supabase.auth.setSession(brokerTokens),
            AUTH_CALLBACK_EXCHANGE_MS,
            "oauth broker setSession",
          );
          if (cancelled || navigated) return;
          if (error) {
            login("session_failed", "broker");
            return;
          }
          establishedSession = data?.session ?? null;
        } catch (error) {
          login(error instanceof TimeoutError ? "timeout" : "session_failed", "broker");
          return;
        }
      } else if (code) {
        try {
          const { data, error } = await withTimeout(
            supabase.auth.exchangeCodeForSession(code),
            AUTH_CALLBACK_EXCHANGE_MS,
            "oauth PKCE exchange",
          );
          if (cancelled || navigated) return;
          if (error) {
            login("exchange_failed", "pkce");
            return;
          }
          establishedSession = data?.session ?? null;
        } catch (error) {
          login(error instanceof TimeoutError ? "timeout" : "exchange_failed", "pkce");
          return;
        }
      }

      const session = establishedSession ?? await waitForOAuthSession(
        supabase.auth,
        hadPayload ? 3_500 : 1_000,
      );
      if (cancelled || navigated) return;
      if (!session) {
        login("no_session", hadPayload ? "session_restore" : "bare_callback");
        return;
      }

      // Only the onboarding hint may be degraded: never skip a server auth
      // check, and let the actual onboarding route enforce its own gate.
      let onboarded: boolean | null = null;
      try {
        const { data: profile, error } = await withTimeout(
          Promise.resolve(
            supabase.from("profiles")
              .select("onboarded")
              .eq("id", session.user.id)
              .maybeSingle(),
          ),
          AUTH_CALLBACK_PROFILE_MS,
          "oauth profile lookup",
        );
        if (!error) onboarded = Boolean(profile?.onboarded);
      } catch {
        // Preserve a valid session; the destination still enforces its auth.
        logResult("timeout", "profile_lookup");
      }
      if (cancelled || navigated) return;
      // Prioritize explicit ?next=, then the preserved WhatsApp session link.
      const destination = resolveNextStep({
        redirect: next,
        onboardingComplete: onboarded ?? false,
      });
      if (isSafeInternalPath(savedJoinDestination())) {
        // Consume only after auth succeeded. A login failure keeps the intent.
        consumeDeepLink();
      }
      navigated = true;
      logResult("success", "complete");
      armHardNavigationFallback(destination);
      navigate({ href: destination, replace: true });
    };

    go().catch(() => login("callback_crashed", "unexpected"));

    return () => {
      cancelled = true;
      window.clearTimeout(slowTimer);
      window.clearTimeout(watchdog);
      if (navigationFallbackTimer) window.clearTimeout(navigationFallbackTimer);
    };
  }, [navigate]);

  return (
    <div data-testid="auth-callback-gate" className="min-h-[60vh]">
      <FullPageLoader label={slow ? "Sign-in is taking longer than expected" : "Securing your sign-in"} />
      {slow && (
        <div role="status" className="mx-auto max-w-sm space-y-3 px-6 pb-10 text-center">
          <p className="text-sm text-mist">
            Your session link is saved. If sign-in is not finishing, retry safely below.
          </p>
          <a data-testid="auth-callback-retry"
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-emerald-core px-6 text-sm font-semibold text-pearl"
            href={(() => {
              const url = new URL("/login", typeof window === "undefined" ?
                "https://ilwirsports.app" : window.location.origin);
              const redirect = callbackDestination();
              if (redirect) url.searchParams.set("redirect", redirect);
              return url.pathname + url.search;
            })()}>
            Retry sign in
          </a>
          <p><a className="text-xs text-emerald-glow underline" href="/sessions">
            Browse sessions instead
          </a></p>
        </div>
      )}
    </div>
  );
}
