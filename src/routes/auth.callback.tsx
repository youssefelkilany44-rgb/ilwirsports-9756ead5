import { createFileRoute, useNavigate } from "@tanstack/react-router";
import type { EmailOtpType, Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { FullPageLoader } from "@/components/ui/loading";
import { reportClientError } from "@/lib/error-reporter";
import { waitForOAuthSession } from "@/lib/oauth-callback-session";
import { isSafeInternalPath, sanitizeLoginRedirect } from "@/lib/redirect-allowlist";
import { resolveNextStep } from "@/lib/next-step";
import { readCallbackTokens, scrubCallbackUrl } from "@/lib/oauth-callback-tokens";
import {
  classifyAuthLinkError,
  classifyRecoveryError,
  readCallbackLink,
  type CallbackLink,
} from "@/lib/password-recovery";
import { peekDeepLink, consumeDeepLink } from "@/lib/deferred-deeplink";
import { withTimeout, TimeoutError } from "@/lib/timeout";
import { track } from "@/lib/analytics";

/**
 * Snapshot of the URL as the module was evaluated, before any Supabase client
 * initialiser could consume and clear the one-time credentials in the hash.
 */
const INITIAL_CALLBACK_HREF =
  typeof window !== "undefined" ? window.location.href : "";

/** Prefer the live URL; fall back to the arrival snapshot if the URL was scrubbed. */
function resolveArrivalLink(): CallbackLink {
  if (typeof window === "undefined") return { kind: "none" };
  const live = readCallbackLink(window.location.href);
  if (live.kind !== "none") return live;
  const initial = readCallbackLink(INITIAL_CALLBACK_HREF);
  if (initial.kind !== "none") {
    try {
      const liveUrl = new URL(window.location.href);
      const initialUrl = new URL(INITIAL_CALLBACK_HREF);
      if (liveUrl.pathname === initialUrl.pathname) return initial;
    } catch { /* fall through */ }
  }
  return live;
}

/** Read `?next=` from the live URL, falling back to the arrival snapshot. */
function readNextParam(): string | null {
  if (typeof window === "undefined") return null;
  const take = (href: string): string | null => {
    try {
      const url = new URL(href, window.location.origin);
      return url.searchParams.get("next");
    } catch {
      return null;
    }
  };
  const live = take(window.location.href);
  if (live !== null) return live;
  return take(INITIAL_CALLBACK_HREF);
}

export const AUTH_CALLBACK_EXCHANGE_MS = 5_000;
export const AUTH_CALLBACK_PROFILE_MS = 2_500;
export const AUTH_CALLBACK_WATCHDOG_MS = 14_000;
export const AUTH_CALLBACK_SLOW_NOTICE_MS = 4_000;
export const AUTH_CALLBACK_ROUTER_FALLBACK_MS = 1_500;

export function shouldForceOAuthCallbackRedirect(pathname: string, target: string | null): boolean {
  return pathname === "/auth/callback" && typeof target === "string" &&
    isSafeInternalPath(target) && !target.startsWith("/auth/callback");
}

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
      { title: "Signing you in - ILWIR" },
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
  const raw = readNextParam();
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
      try {
        track("auth.callback.result", {
          outcome,
          stage,
          duration_ms: Math.max(0, Math.min(30_000, Date.now() - began)),
        });
      } catch { /* telemetry cannot affect sign-in */ }
    };
    let next = callbackDestination();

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

    const slowTimer = window.setTimeout(() => {
      if (!cancelled && window.location.pathname === "/auth/callback") setSlow(true);
    }, AUTH_CALLBACK_SLOW_NOTICE_MS);
    const watchdog = window.setTimeout(() => {
      if (cancelled || window.location.pathname !== "/auth/callback") return;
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
      const explicitNext = readNextParam();
      next = explicitNext === null ? savedJoinDestination() : (sanitizeLoginRedirect(explicitNext) ?? "/");
      const arrivalHref = window.location.href;

      const link = resolveArrivalLink();
      if (link.kind === "error") {
        const kind = classifyRecoveryError({ code: link.code, description: link.description });
        if (kind === "expired") {
          login("otp_expired", "provider", link.description || undefined);
        } else if (kind === "cancelled") {
          login("access_denied", "provider", link.description || undefined);
        } else {
          login("provider", "provider", link.description || link.code || undefined);
        }
        return;
      }

      const brokerTokens =
        link.kind === "tokens"
          ? { access_token: link.accessToken, refresh_token: link.refreshToken }
          : readCallbackTokens(arrivalHref);
      const code = link.kind === "code" ? link.code : null;

      if (brokerTokens || code || link.kind === "token_hash") {
        try {
          window.history.replaceState(window.history.state, "", scrubCallbackUrl(arrivalHref));
        } catch { /* safe URL scrubbing is best effort */ }
      }

      let establishedSession: Session | null = null;
      const storedSession = async (): Promise<Session | null> => {
        try {
          const res = await withTimeout(supabase.auth.getSession(), 1_800, "session restore");
          return res.data.session ?? null;
        } catch {
          return null;
        }
      };

      if (brokerTokens) {
        let lastError: unknown = null;
        let settled = false;
        try {
          const { data, error } = await withTimeout(
            supabase.auth.setSession(brokerTokens),
            AUTH_CALLBACK_EXCHANGE_MS,
            "oauth setSession",
          );
          if (error) lastError = error;
          else {
            settled = true;
            establishedSession = data?.session ?? null;
          }
        } catch (error) {
          if (error instanceof TimeoutError) {
            login("timeout", "broker");
            return;
          }
          lastError = error;
        }
        if (!settled) {
          establishedSession = await storedSession();
          if (!establishedSession) {
            const info = classifyAuthLinkError(lastError as never);
            if (info.kind === "network") login("timeout", "broker");
            else login("session_failed", "broker");
            return;
          }
        }
      } else if (code) {
        let lastError: unknown = null;
        let settled = false;
        try {
          const { data, error } = await withTimeout(
            supabase.auth.exchangeCodeForSession(code),
            AUTH_CALLBACK_EXCHANGE_MS,
            "oauth PKCE exchange",
          );
          if (error) lastError = error;
          else {
            settled = true;
            establishedSession = data?.session ?? null;
          }
        } catch (error) {
          if (error instanceof TimeoutError) {
            login("timeout", "pkce");
            return;
          }
          lastError = error;
        }
        if (!settled) {
          establishedSession = await storedSession();
          if (!establishedSession) {
            const info = classifyAuthLinkError(lastError as never);
            if (info.kind === "network") login("timeout", "pkce");
            else if (info.kind === "expired") login("otp_expired", "pkce");
            else login("exchange_failed", "pkce");
            return;
          }
        }
      } else if (link.kind === "token_hash") {
        let lastError: unknown = null;
        let settled = false;
        try {
          const { data, error } = await withTimeout(
            supabase.auth.verifyOtp({
              token_hash: link.tokenHash,
              type: link.type as EmailOtpType,
            }),
            AUTH_CALLBACK_EXCHANGE_MS,
            "auth token_hash verify",
          );
          if (error) lastError = error;
          else {
            settled = true;
            establishedSession = data?.session ?? null;
          }
        } catch (error) {
          if (error instanceof TimeoutError) {
            login("timeout", "token_hash");
            return;
          }
          lastError = error;
        }
        if (!settled) {
          establishedSession = await storedSession();
          if (!establishedSession) {
            const info = classifyAuthLinkError(lastError as never);
            if (info.kind === "network") login("timeout", "token_hash");
            else if (info.kind === "expired") login("otp_expired", "token_hash");
            else login("verify_failed", "token_hash");
            return;
          }
        }
      }

      const hadPayload = Boolean(brokerTokens || code || link.kind === "token_hash");
      const session = establishedSession ?? await waitForOAuthSession(
        supabase.auth,
        hadPayload ? 3_500 : 1_200,
      );
      if (cancelled || navigated) return;
      if (!session) {
        login("no_session", hadPayload ? "session_restore" : "bare_callback");
        return;
      }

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
        logResult("timeout", "profile_lookup");
      }
      if (cancelled || navigated) return;
      const destination = resolveNextStep({
        redirect: next,
        // null (profile lookup timed out) is NOT "not onboarded": the tabs
        // onboarding check owns that decision once the session is live.
        onboardingComplete: onboarded,
      });
      if (isSafeInternalPath(savedJoinDestination())) {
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
