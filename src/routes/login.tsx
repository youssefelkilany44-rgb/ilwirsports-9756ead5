import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Loader2,
  Mail,
  Lock,
  User,
  MailCheck,
  RefreshCw,
  AlertTriangle,
  ShieldCheck,
  Clock,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { signInSchema, signUpSchema, emailSchema } from "@/lib/validators/auth";
import { APPLE_SIGN_IN_ENABLED } from "@/lib/auth-provider-availability";
import { suggestedAutomaticUsername } from "@/lib/auto-username";
import {
  CURRENT_GUIDELINES_VERSION,
  CURRENT_PRIVACY_VERSION,
  CURRENT_TERMS_VERSION,
} from "@/lib/legal-versions";
import { recordLegalAcceptance } from "@/lib/legal-acceptance";
import { track } from "@/lib/analytics";
import { authOrigin } from "@/lib/auth-origin";
import { AuthShell, AuthField, AuthPrimaryButton, AUTH_TOKENS } from "@/components/auth/auth-shell";
import { TurnstileWidget } from "@/components/auth/turnstile-widget";
import { verifyTurnstile } from "@/lib/turnstile.functions";
import { PasswordStrength, scorePassword } from "@/components/auth/PasswordStrength";
import { sanitizeLoginRedirect } from "@/lib/redirect-allowlist";
import { detectInAppWebView, openExternal } from "@/lib/external-open";
import { safeIsCapacitor } from "@/lib/native-bridge";
import { useI18n } from "@/lib/i18n";

import { resolveNextStep } from "@/lib/next-step";
import { withTimeout } from "@/lib/timeout";
import { CompletionScene } from "@/components/ui/ilwir/CompletionScene";
import { EmailCodeSignIn } from "@/components/auth/EmailCodeSignIn";

type Consents = { terms: boolean; privacy: boolean; guidelines: boolean };
const EMPTY_CONSENTS: Consents = { terms: false, privacy: false, guidelines: false };
const allAgreed = (c: Consents) => c.terms && c.privacy && c.guidelines;

type Tab = "signin" | "signup";
type VerificationState = "unverified" | "pending" | "verified";

// Client-side rate limit for "Resend verification" so users can't spam emails.
const RESEND_COOLDOWN_SECONDS = 60;
const RESEND_MAX_PER_WINDOW = 5;
const RESEND_WINDOW_MS = 60 * 60 * 1000; // 1 hour

// A provider call that has not settled after this long stops pretending to be
// "in progress": the form exposes explicit recovery instead of a dead spinner.
const SLOW_AUTH_MS = 20_000;

type ResendLog = { last: number; times: number[] };

// Optional UI metadata must not break the login route when storage is denied.
function readOptionalAuthStorage(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Coarse, non-identifying bucket for a post-login destination.
 *
 * Analytics must never receive the redirect itself: `/sessions/x?invite=…`
 * and `/sessions/x#…` both carry credentials. The first path segment is
 * enough to answer "which area do deep links land in" without leaking it.
 */
function redirectScope(redirect: string): string {
  const path = redirect.split(/[?#]/, 1)[0] ?? "";
  const segment = path.replace(/^\/+/, "").split("/")[0];
  return segment || "root";
}

function readResendLog(email: string): ResendLog {
  if (typeof window === "undefined") return { last: 0, times: [] };
  try {
    const raw = localStorage.getItem(`ilwir:resend:${email.toLowerCase()}`);
    if (!raw) return { last: 0, times: [] };
    const parsed = JSON.parse(raw) as ResendLog;
    return {
      last: parsed.last ?? 0,
      times: (parsed.times ?? []).filter((t) => Date.now() - t < RESEND_WINDOW_MS),
    };
  } catch {
    return { last: 0, times: [] };
  }
}

function writeResendLog(email: string, log: ResendLog) {
  try {
    localStorage.setItem(`ilwir:resend:${email.toLowerCase()}`, JSON.stringify(log));
  } catch {
    /* ignore */
  }
}

const OG_IMAGE = "https://ilwirsports.app/og-default.jpg";
const PAGE_URL = "https://ilwirsports.app/login";
const PAGE_TITLE = "Sign in — ILWIR Sports";
const PAGE_DESC =
  "Sign in or join ILWIR Sports — the elite football platform for sessions, clubs and culture.";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: PAGE_TITLE },
      { name: "description", content: PAGE_DESC },
      { name: "robots", content: "noindex,nofollow" },
      { property: "og:title", content: PAGE_TITLE },
      { property: "og:description", content: PAGE_DESC },
      { property: "og:url", content: PAGE_URL },
      { property: "og:image", content: OG_IMAGE },
      { property: "og:site_name", content: "ILWIR Sports" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: PAGE_TITLE },
      { name: "twitter:description", content: PAGE_DESC },
      { name: "twitter:image", content: OG_IMAGE },
    ],
    links: [{ rel: "canonical", href: PAGE_URL }],
  }),
  validateSearch: (
    search,
  ): {
    redirect?: string;
    tab?: Tab;
    oauth_error?: string;
    oauth_error_description?: string;
  } => {
    const r = (search as Record<string, unknown>).redirect;
    const safeRedirect = sanitizeLoginRedirect(r);
    const t = (search as Record<string, unknown>).tab;
    const oauthError = (search as Record<string, unknown>).oauth_error;
    const oauthDescription = (search as Record<string, unknown>).oauth_error_description;
    // Single source of truth for "what counts as a safe internal redirect",
    // and never a redirect back to /login itself (nested-login loop guard).
    return {
      ...(safeRedirect ? { redirect: safeRedirect } : {}),
      // Deep-linkable auth tab: /signup redirects here with tab=signup.
      ...(t === "signin" || t === "signup" ? { tab: t } : {}),
      ...(typeof oauthError === "string" ? { oauth_error: oauthError } : {}),
      ...(typeof oauthDescription === "string"
        ? { oauth_error_description: oauthDescription }
        : {}),
    };
  },
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const redirectTo = search.redirect ?? "/";
  // Deep-link entry (/signup → ?tab=signup). Tab taps stay local state;
  // this only syncs inbound navigation (redirects, back/forward).
  const [tab, setTab] = useState<Tab>(search.tab ?? "signin");
  const [emailCodeMode, setEmailCodeMode] = useState(false);
  useEffect(() => {
    if (search.tab === "signin" || search.tab === "signup") setTab(search.tab);
  }, [search.tab]);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const { t } = useI18n();
  // Client-only: the detector reads navigator, so SSR and first paint render
  // no banner (no hydration mismatch); the effect flips it on after mount.
  const [inAppWebView, setInAppWebView] = useState(false);
  useEffect(() => {
    setInAppWebView(!safeIsCapacitor() && detectInAppWebView() !== null);
  }, []);

  const verifyCaptcha = useServerFn(verifyTurnstile);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaStatus, setCaptchaStatus] = useState<"loading" | "ready" | "error">("loading");
  const [lastCaptchaReason, setLastCaptchaReason] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState<number>(() => {
    const n = Number(readOptionalAuthStorage("ilwir:auth:failed") ?? "0");
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
  const [showDiag, setShowDiag] = useState(false);
  const [oauthError, setOauthError] = useState<{
    provider: "google" | "apple" | "oauth";
    message: string;
    title?: string;
    hideRetry?: boolean;
  } | null>(null);

  // Surface ?oauth_error=... bounces from /auth/callback as inline error.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const err = params.get("oauth_error");
    if (!err) return;
    const desc = params.get("oauth_error_description") || "";
    const storedProvider = readOptionalAuthStorage("ilwir:last_oauth_provider");
    const lastProvider =
      storedProvider === "google" || storedProvider === "apple" ? storedProvider : "oauth";
    // An expired or already-used email link arrives as `access_denied`, which
    // used to be reported as a user cancellation. Say what actually happened.
    const expired =
      err === "otp_expired" || /expired|already used|invalid or has expired/i.test(desc);
    const cancelled = !expired && (err === "access_denied" || /cancel/i.test(desc));
    const friendly = expired
      ? "That link has expired or was already used. Request a new one and try again."
      : cancelled
        ? "Sign-in was cancelled. You can try again anytime."
        : err === "timeout"
          ? "Sign-in took too long. Check your connection and try again."
          : err === "no_session" ||
              err === "exchange_failed" ||
              err === "verify_failed" ||
              err === "session_failed"
            ? "We couldn't finish signing you in. Please try again."
            : err === "provider"
              ? desc || "The sign-in provider didn't complete. Please try again."
              : desc || `Sign-in failed (${err}). Please try again.`;
    setOauthError(
      expired
        ? {
            provider: "oauth",
            message: "Request a new sign-in link and try again.",
              title: "Sign-in link expired",
            hideRetry: true,
          }
          : {
          provider: lastProvider, message: friendly },
    );
    track("auth.oauth_error" as any, { provider: lastProvider, code: err });
    // Clean the URL so refreshes don't re-trigger.
    const url = new URL(window.location.href);
    url.searchParams.delete("oauth_error");
    url.searchParams.delete("oauth_error_description");
    window.history.replaceState(null, "", url.toString());
  }, []);
  const [successScene, setSuccessScene] = useState<{ name: string } | null>(null);

  // Sign-in recovery. A rejected promise, a hung provider call or a late reply
  // from a superseded attempt must never leave the form stuck on "Signing in…"
  // or silently repeat an uncertain signup.
  const [slowAuth, setSlowAuth] = useState(false);
  const [authRecovery, setAuthRecovery] = useState<string | null>(null);
  const [checkingSession, setCheckingSession] = useState(false);
  const authAttemptRef = useRef(0);
  // Synchronous re-entrancy guard: React state is still stale within one tick,
  // so `busy` alone cannot stop a double click from starting two attempts.
  const authInFlightRef = useRef(false);
  const slowAuthTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearSlowAuthTimer = () => {
    if (slowAuthTimerRef.current) {
      clearTimeout(slowAuthTimerRef.current);
      slowAuthTimerRef.current = null;
    }
  };

  /** Claim a new attempt. Any earlier attempt's completion is now superseded. */
  const beginAuthAttempt = () => {
    const attempt = ++authAttemptRef.current;
    authInFlightRef.current = true;
    setAuthRecovery(null);
    setSlowAuth(false);
    clearSlowAuthTimer();
    slowAuthTimerRef.current = setTimeout(() => {
      slowAuthTimerRef.current = null;
      if (authAttemptRef.current === attempt) setSlowAuth(true);
    }, SLOW_AUTH_MS);
    return attempt;
  };

  /** True when this attempt is still the current one; clears the slow timer. */
  const settleAuthAttempt = (attempt: number) => {
    if (authAttemptRef.current !== attempt) return false;
    authInFlightRef.current = false;
    clearSlowAuthTimer();
    setSlowAuth(false);
    return true;
  };

  // Unmount invalidates in-flight attempts and clears the 20-second timer.
  useEffect(
    () => () => {
      authAttemptRef.current += 1;
      authInFlightRef.current = false;
      if (slowAuthTimerRef.current) clearTimeout(slowAuthTimerRef.current);
    },
    [],
  );

  const checkSessionAgain = async () => {
    setCheckingSession(true);
    try {
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user ?? null;
      if (user?.email_confirmed_at) {
        setSlowAuth(false);
        setAuthRecovery(null);
        setVerification({ state: "verified", email: user.email ?? "" });
        const name =
          (user.user_metadata?.display_name as string | undefined)?.split(" ")[0] ??
          user.email?.split("@")[0] ??
          "champion";
        setSuccessScene({ name });
        return;
      }
      setAuthRecovery(
        tab === "signup"
          ? "No session yet. Your account may still be waiting for email confirmation — check your inbox before signing up again."
          : "No session yet. Nothing was changed, so it is safe to sign in again.",
      );
    } catch {
      setAuthRecovery("We couldn't check your session. Check your connection and try again.");
    } finally {
      setCheckingSession(false);
    }
  };

  const [verification, setVerification] = useState<{
    state: VerificationState;
    email: string;
  } | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const cooldownTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const username = suggestedAutomaticUsername(displayName);
  const [consents, setConsents] = useState<Consents>(EMPTY_CONSENTS);

  type FieldErrors = Partial<
    Record<"email" | "password" | "confirmPassword" | "displayName" | "username", string>
  >;
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const clearFieldError = (k: keyof FieldErrors) =>
    setFieldErrors((p) => (p[k] ? { ...p, [k]: undefined } : p));

  // Map Supabase auth errors to friendly, field-scoped messages.
  function mapAuthError(err: { code?: string; message?: string } | null): {
    field?: keyof FieldErrors;
    toast?: string;
  } {
    if (!err) return {};
    const code = (err.code ?? "").toLowerCase();
    const msg = (err.message ?? "").toLowerCase();
    if (code === "invalid_credentials" || msg.includes("invalid login credentials")) {
      return { field: "password", toast: "Incorrect email or password." };
    }
    if (msg.includes("email") && msg.includes("invalid")) {
      return { field: "email", toast: "Enter a valid email." };
    }
    if (msg.includes("user not found")) {
      return { field: "email", toast: "No account found for this email." };
    }
    if (msg.includes("password") && (msg.includes("weak") || msg.includes("short"))) {
      return { field: "password", toast: "Password is too weak." };
    }
    if (msg.includes("rate limit") || code === "over_request_rate_limit") {
      return { toast: "Too many attempts. Please wait a moment and try again." };
    }
    if (msg.includes("provider is not enabled") || msg.includes("unsupported provider")) {
      return { toast: "That sign-in method isn't available right now. Use email instead." };
    }
    if (msg.includes("redirect_uri") || msg.includes("redirect uri")) {
      return { toast: "Sign-in is misconfigured right now. Please use email for the moment." };
    }
    if (msg.includes("access_denied") || msg.includes("cancelled") || msg.includes("canceled")) {
      return { toast: "Sign-in was cancelled." };
    }
    if (code.includes("flow_state") || msg.includes("code verifier") || msg.includes("invalid flow state")) {
      return { toast: "That sign-in link expired. Please try again." };
    }
    if (msg.includes("network") || code === "network_error") {
      return { toast: "Network error. Check your connection and try again." };
    }
    return { toast: err.message ?? "Something went wrong." };
  }

  const bumpFailed = () => {
    const next = failedAttempts + 1;
    setFailedAttempts(next);
    try {
      localStorage.setItem("ilwir:auth:failed", String(next));
    } catch {
      /* ignore */
    }
  };
  const resetFailed = () => {
    setFailedAttempts(0);
    try {
      localStorage.removeItem("ilwir:auth:failed");
    } catch {
      /* ignore */
    }
  };

  // Human-verification CAPTCHA has been removed from signup per product
  // decision — these helpers are kept as no-ops so existing call sites
  // (sign-in, OAuth) don't need to change.
  const captchaRequired = (_action: string): boolean => false;
  const passCaptcha = async (_action: string): Promise<boolean> => true;

  useEffect(() => {
    if (!search.redirect) return;
    // The redirect can carry an invitation token or a private destination in
    // its query or fragment. Record only the coarse path bucket so aggregate
    // deep-link diagnostics survive without persisting the credential.
    track("auth.deeplink_login_landing", { scope: redirectScope(search.redirect) });
  }, [search.redirect]);

  const successTriggeredRef = useRef(false);
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (session?.user?.email_confirmed_at && !successTriggeredRef.current) {
        successTriggeredRef.current = true;
        setVerification({ state: "verified", email: session.user.email ?? "" });
        const name =
          (session.user.user_metadata?.display_name as string | undefined)?.split(" ")[0] ??
          session.user.email?.split("@")[0] ??
          "champion";
        setSuccessScene({ name });
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!verification?.email) {
      setCooldown(0);
      return;
    }
    const log = readResendLog(verification.email);
    const remaining = Math.max(
      0,
      Math.ceil((log.last + RESEND_COOLDOWN_SECONDS * 1000 - Date.now()) / 1000),
    );
    setCooldown(remaining);
  }, [verification?.email]);

  useEffect(() => {
    if (cooldown <= 0) {
      if (cooldownTimer.current) clearInterval(cooldownTimer.current);
      cooldownTimer.current = null;
      return;
    }
    cooldownTimer.current = setInterval(() => {
      setCooldown((c) => (c <= 1 ? 0 : c - 1));
    }, 1000);
    return () => {
      if (cooldownTimer.current) clearInterval(cooldownTimer.current);
    };
  }, [cooldown]);

  const signInGoogle = async () => {
    if (busy || authInFlightRef.current) return;
    if (tab === "signup" && !allAgreed(consents)) {
      return toast.error("Please accept all three agreements to continue.");
    }
    const attempt = beginAuthAttempt();
    setBusy(true);
    if (!(await passCaptcha("auth_oauth"))) {
      if (settleAuthAttempt(attempt)) setBusy(false);
      return;
    }
    track("signup.consent_accepted_oauth", {
      provider: "google",
      terms_version: CURRENT_TERMS_VERSION,
      privacy_version: CURRENT_PRIVACY_VERSION,
      guidelines_version: CURRENT_GUIDELINES_VERSION,
    });
    // SECURITY: always send Google back through our own /auth/callback handler.
    // Passing a user-controlled `redirect` straight into `redirect_uri` would
    // let an attacker craft /login?redirect=//evil.com and exfiltrate the
    // OAuth response. The intended post-login destination is preserved in the
    // `next` query param and consumed by /auth/callback after the session is
    // established.
    const safeNext = sanitizeLoginRedirect(redirectTo) ?? "/";
    const callback = new URL("/auth/callback", window.location.origin);
    if (safeNext !== "/") callback.searchParams.set("next", safeNext);
    try {
      localStorage.setItem("ilwir:last_oauth_provider", "google");
    } catch {}
    setOauthError(null);
    try {
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: callback.toString(),
        extraParams: { prompt: "select_account" },
      });
      if (!settleAuthAttempt(attempt)) return;
      if (result.error) {
        const mapped = mapAuthError(result.error as any);
        const msg = mapped.toast ?? "Google sign-in failed. Please try again.";
        setOauthError({ provider: "google", message: msg });
        toast.error(msg);
      }
    } catch {
      if (!settleAuthAttempt(attempt)) return;
      const msg = "Google sign-in didn't start. Check your connection and try again.";
      setOauthError({ provider: "google", message: msg });
      toast.error(msg);
    } finally {
      if (authAttemptRef.current === attempt) setBusy(false);
    }
  };

  const signInApple = async () => {
    if (busy || authInFlightRef.current) return;
    if (tab === "signup" && !allAgreed(consents)) {
      return toast.error("Please accept all three agreements to continue.");
    }
    const attempt = beginAuthAttempt();
    setBusy(true);
    if (!(await passCaptcha("auth_oauth"))) {
      if (settleAuthAttempt(attempt)) setBusy(false);
      return;
    }
    track("signup.consent_accepted_oauth", {
      provider: "apple",
      terms_version: CURRENT_TERMS_VERSION,
      privacy_version: CURRENT_PRIVACY_VERSION,
      guidelines_version: CURRENT_GUIDELINES_VERSION,
    });
    const safeNext = sanitizeLoginRedirect(redirectTo) ?? "/";
    const callback = new URL("/auth/callback", window.location.origin);
    if (safeNext !== "/") callback.searchParams.set("next", safeNext);
    try {
      localStorage.setItem("ilwir:last_oauth_provider", "apple");
    } catch {}
    setOauthError(null);
    try {
      const result = await lovable.auth.signInWithOAuth("apple", {
        redirect_uri: callback.toString(),
      });
      if (!settleAuthAttempt(attempt)) return;
      if (result.error) {
        const mapped = mapAuthError(result.error as any);
        const msg = mapped.toast ?? "Apple sign-in failed. Please try again.";
        setOauthError({ provider: "apple", message: msg });
        toast.error(msg);
      }
    } catch {
      if (!settleAuthAttempt(attempt)) return;
      const msg = "Apple sign-in didn't start. Check your connection and try again.";
      setOauthError({ provider: "apple", message: msg });
      toast.error(msg);
    } finally {
      if (authAttemptRef.current === attempt) setBusy(false);
    }
  };

  const resendVerification = async () => {
    const target = verification?.email ?? email;
    const parsed = emailSchema.safeParse(target);
    if (!parsed.success) return toast.error("Enter a valid email first.");
    const log = readResendLog(parsed.data);
    const sinceLast = Date.now() - log.last;
    if (sinceLast < RESEND_COOLDOWN_SECONDS * 1000) {
      const wait = Math.ceil((RESEND_COOLDOWN_SECONDS * 1000 - sinceLast) / 1000);
      return toast.error(`Please wait ${wait}s before requesting another email.`);
    }
    if (log.times.length >= RESEND_MAX_PER_WINDOW) {
      return toast.error("Too many verification emails sent. Try again in an hour.");
    }
    setResending(true);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: parsed.data,
      options: { emailRedirectTo: `${authOrigin()}/auth/callback` },
    });
    setResending(false);
    if (error) return toast.error(error.message);
    const now = Date.now();
    writeResendLog(parsed.data, {
      last: now,
      times: [...log.times.filter((t) => now - t < RESEND_WINDOW_MS), now],
    });
    setCooldown(RESEND_COOLDOWN_SECONDS);
    toast.success(`Verification email resent to ${parsed.data}.`);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    // Repeated submit: one attempt at a time, never a second uncertain sign-in.
    if (busy || authInFlightRef.current) return;
    setFieldErrors({});
    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) {
      const fe: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const k = issue.path[0] as keyof FieldErrors;
        if (k && !fe[k]) fe[k] = issue.message;
      }
      setFieldErrors(fe);
      return;
    }
    const attempt = beginAuthAttempt();
    setBusy(true);
    try {
      if (!(await passCaptcha("auth_signin"))) {
        if (settleAuthAttempt(attempt)) setBusy(false);
        return;
      }
      const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
      // A newer attempt (or unmount) supersedes this reply: never navigate,
      // toast or clear fields on behalf of a stale request.
      if (!settleAuthAttempt(attempt)) return;
      setBusy(false);
      if (error) {
        const msg = error.message?.toLowerCase() ?? "";
        if (
          msg.includes("not confirmed") ||
          msg.includes("not verified") ||
          msg.includes("email_not_confirmed")
        ) {
          setVerification({ state: "unverified", email: parsed.data.email });
          setFieldErrors({ email: "Email not verified — check your inbox." });
          return;
        }
        bumpFailed();
        setCaptchaToken(null);
        const mapped = mapAuthError(error as any);
        if (mapped.field) {
          setFieldErrors({ [mapped.field]: mapped.toast ?? "Invalid" } as FieldErrors);
        } else if (mapped.toast) {
          toast.error(mapped.toast);
        }
        return;
      }
      resetFailed();
      if (data.user && !data.user.email_confirmed_at) {
        setVerification({ state: "unverified", email: parsed.data.email });
        try {
          await supabase.auth.signOut();
        } catch {
          /* the unverified state is already shown; a failed cleanup must not mask it */
        }
        toast.error("Please verify your email to continue.");
      }
    } catch {
      // Rejected promise (offline, provider outage, aborted request). The form
      // must become usable again and say what is actually known.
      if (!settleAuthAttempt(attempt)) return;
      setBusy(false);
      bumpFailed();
      setAuthRecovery(
        "We couldn't reach the sign-in service. Check your connection, then try again — nothing was created.",
      );
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || authInFlightRef.current) return;
    setFieldErrors({});
    if (!allAgreed(consents)) {
      return toast.error("Please accept all three agreements to continue.");
    }
    const parsed = signUpSchema.safeParse({
      email,
      password,
      confirmPassword,
      displayName,
      username: suggestedAutomaticUsername(displayName),
    });
    if (!parsed.success) {
      const fe: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const k = issue.path[0] as keyof FieldErrors;
        if (k && !fe[k]) fe[k] = issue.message;
      }
      setFieldErrors(fe);
      return;
    }
    if (scorePassword(parsed.data.password).score < 2) {
      setFieldErrors({ password: "Choose a stronger password (mix letters, numbers, symbols)." });
      return;
    }
    const attempt = beginAuthAttempt();
    setBusy(true);
    if (!(await passCaptcha("auth_signup"))) {
      if (settleAuthAttempt(attempt)) setBusy(false);
      return;
    }
    const acceptedAt = new Date().toISOString();
    const tz =
      typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : null;
    const language = typeof navigator !== "undefined" ? navigator.language : null;
    const device =
      typeof navigator !== "undefined"
        ? `${navigator.platform ?? ""} · ${navigator.userAgent ?? ""}`.slice(0, 240)
        : null;

    let data: Awaited<ReturnType<typeof supabase.auth.signUp>>["data"];
    let error: Awaited<ReturnType<typeof supabase.auth.signUp>>["error"];
    try {
      ({ data, error } = await supabase.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
        options: {
          emailRedirectTo: `${authOrigin()}/auth/callback`,
          data: {
            display_name: parsed.data.displayName,
            username: parsed.data.username,
            terms_accepted_at: acceptedAt,
            terms_version_accepted: CURRENT_TERMS_VERSION,
            privacy_accepted_at: acceptedAt,
            privacy_version_accepted: CURRENT_PRIVACY_VERSION,
            guidelines_accepted_at: acceptedAt,
            guidelines_version_accepted: CURRENT_GUIDELINES_VERSION,
            legal_accepted_region: tz,
            legal_accepted_language: language,
            legal_accepted_device: device,
          },
        },
      }));
    } catch {
      if (!settleAuthAttempt(attempt)) return;
      setBusy(false);
      setAuthRecovery(
        "We couldn't reach the sign-up service, so we don't know whether your account was created. Check your inbox before trying again — that avoids a duplicate signup.",
      );
      return;
    }
    if (!settleAuthAttempt(attempt)) return;
    setBusy(false);
    if (error) {
      const msg = error.message?.toLowerCase() ?? "";
      if (
        msg.includes("already registered") ||
        msg.includes("already exists") ||
        msg.includes("user already")
      ) {
        setFieldErrors({ email: "An account with this email already exists." });
        toast.error("Try signing in instead.");
        setTab("signin");
        return;
      }
      const mapped = mapAuthError(error as any);
      if (mapped.field) {
        setFieldErrors({ [mapped.field]: mapped.toast ?? "Invalid" } as FieldErrors);
      } else {
        toast.error(mapped.toast ?? error.message);
      }
      return;
    }
    // Supabase's email-enumeration protection: a duplicate-email signup
    // returns HTTP 200 with an empty identities array and no error. Detect
    // this so we don't show a fake "verification sent" screen.
    if (!data.user || (Array.isArray(data.user.identities) && data.user.identities.length === 0)) {
      toast.error(
        "An account with this email already exists. Try signing in, or use Forgot password.",
      );
      setTab("signin");
      return;
    }
    // mailer_autoconfirm: signUp already returned a session. The SIGNED_IN
    // handler above shows the success scene and routes to onboarding; no
    // email was sent, so never show a "check your email" state here.
    // D-057: with a session in hand, record the agreements the user just
    // accepted on profiles_private (same idempotent write as the consent
    // gate). Without a session (email confirm) the gate backfills from the
    // signup metadata on the first in-app page.
    if (data.session) {
      void recordLegalAcceptance(
        data.user.id,
        { terms: true, privacy: true, guidelines: true },
        { ip: null, region: tz, language, device },
        acceptedAt,
      );
      return;
    }
    if (data.user && !data.user.email_confirmed_at) {
      try {
        await supabase.auth.signOut();
      } catch {
        /* the pending state below is already truthful */
      }
    }
    // The signup email template contains a confirmation LINK only (no code).
    setVerification({ state: "pending", email: parsed.data.email });
    toast.success(t("auth.signup.linkSent"));
  };

  return (
    <AuthShell
      title={
        tab === "signin" ? (
          <>
            Welcome <span className="text-gradient-gold">back</span>.
          </>
        ) : (
          <>
            Join the <span className="text-gradient-gold">movement</span>.
          </>
        )
      }
      subtitle={
        tab === "signin" ? "Sign in to continue your journey." : "Create your ILWIR Sports account."
      }
      footer={
        <div className="flex flex-col items-center gap-4">
          <button
            type="button"
            onClick={() => {
              setEmailCodeMode(false);
              setTab(tab === "signin" ? "signup" : "signin");
            }}
            className="group inline-flex min-h-[44px] items-center justify-center rounded-full px-4 py-2 text-[11px] font-bold uppercase tracking-[0.3em] text-mist transition-colors hover:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            {tab === "signin" ? (
              <>
                Join ILWIR Sports{" "}
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </>
            ) : (
              <>{t("lgn.have")}</>
            )}
          </button>
          <Link
            to="/"
            data-testid="login-back-home"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 py-2 text-[11px] font-bold uppercase tracking-[0.25em] text-mist transition-colors hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to ILWIR
          </Link>
        </div>
      }
    >
      {/* role=tab buttons require a role=tablist parent (axe
          aria-required-parent): without it every render is a critical
          violation. See tab-roles-have-parents contract test. */}
      <div
        className="relative flex gap-1 rounded-full border border-white/10 bg-black/30 p-1"
        role="tablist"
        aria-label="Sign-in method"
      >
        {(["signin", "signup"] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => {
              setTab(t);
              setEmailCodeMode(false);
            }}
            className="relative flex-1 min-h-[44px] flex items-center justify-center rounded-full px-3 py-2 text-[11px] font-bold uppercase tracking-[0.25em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
          >
            {tab === t && (
              <motion.span
                layoutId="login-tab-pill"
                className="absolute inset-0 rounded-full bg-gradient-emerald shadow-emerald-soft"
                transition={{ type: "spring", stiffness: 400, damping: 32 }}
              />
            )}
            <span className={`relative ${tab === t ? "text-primary-foreground" : "text-mist"}`}>
              {t === "signin" ? "Sign in" : "Sign up"}
            </span>
          </button>
        ))}
      </div>

      {search.redirect && search.redirect !== "/" ? (
        <p
          data-testid="login-redirect-context"
          className="mt-4 rounded-2xl border border-emerald-400/25 bg-emerald-500/5 px-4 py-2.5 text-center text-[12px] leading-relaxed text-pearl"
        >
          Sign in to continue — you&apos;ll go straight back to the page you opened.
        </p>
      ) : null}

      <VerificationBanner
        verification={verification}
        resending={resending}
        cooldown={cooldown}
        onResend={resendVerification}
      />

      <AnimatePresence mode="wait">
        <motion.div
          key={emailCodeMode ? "email-code" : tab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22 }}
          className="mt-4 space-y-3"
        >
          {emailCodeMode ? (
            <EmailCodeSignIn
              email={email}
              onEmailChange={(v) => {
                setEmail(v);
                clearFieldError("email");
              }}
              onBack={() => setEmailCodeMode(false)}
            />
          ) : tab === "signin" ? (
            <form onSubmit={handleSignIn} className="space-y-3" noValidate>
              <AuthField
                icon={<Mail className="h-4 w-4" />}
                type="email"
                placeholder="Email"
                value={email}
                onChange={(v) => {
                  setEmail(v);
                  clearFieldError("email");
                }}
                autoComplete="email"
                error={fieldErrors.email}
              />
              <AuthField
                icon={<Lock className="h-4 w-4" />}
                type="password"
                placeholder="Password"
                value={password}
                onChange={(v) => {
                  setPassword(v);
                  clearFieldError("password");
                }}
                autoComplete="current-password"
                error={fieldErrors.password}
              />
              <div className="flex justify-end">
                <Link
                  to="/forgot-password"
                  className="inline-flex min-h-[44px] items-center rounded-md px-2 py-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-mist transition-colors hover:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                >
                  {t("lgn.forgot")}
                </Link>
              </div>
              <AuthPrimaryButton busy={busy} label={busy ? "Signing in…" : "Sign in"} />
              <button
                type="button"
                onClick={() => {
                  setFieldErrors({});
                  setOauthError(null);
                  setEmailCodeMode(true);
                }}
                className="min-h-[44px] w-full rounded-full border border-emerald-400/30 bg-emerald-500/10 px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-100 transition-colors hover:bg-emerald-500/20"
              >
                Email me a sign-in code
              </button>
            </form>
          ) : (
            <form onSubmit={handleSignUp} className="space-y-3" noValidate>
              <AuthField
                icon={<User className="h-4 w-4" />}
                placeholder="Full name"
                value={displayName}
                onChange={(v) => {
                  setDisplayName(v);
                  clearFieldError("displayName");
                }}
                autoComplete="name"
                error={fieldErrors.displayName}
              />
              <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/5 px-4 py-3 text-xs">
                <span className="font-bold text-pearl">{t("lgn.pidTitle")}</span>
                <span className="mt-1 block font-mono text-emerald-glow">@{username}</span>
                <span className="mt-1 block text-mist">
                  {t("lgn.pidBody")}
                </span>
              </div>
              <AuthField
                icon={<Mail className="h-4 w-4" />}
                type="email"
                placeholder="Email"
                value={email}
                onChange={(v) => {
                  setEmail(v);
                  clearFieldError("email");
                }}
                autoComplete="email"
                error={fieldErrors.email}
              />
              <AuthField
                icon={<Lock className="h-4 w-4" />}
                type="password"
                placeholder="Password (min 8 chars)"
                value={password}
                onChange={(v) => {
                  setPassword(v);
                  clearFieldError("password");
                }}
                autoComplete="new-password"
                error={fieldErrors.password}
              />
              <PasswordStrength password={password} />
              <AuthField
                icon={<Lock className="h-4 w-4" />}
                type="password"
                placeholder="Confirm password"
                value={confirmPassword}
                onChange={(v) => {
                  setConfirmPassword(v);
                  clearFieldError("confirmPassword");
                }}
                autoComplete="new-password"
                error={fieldErrors.confirmPassword}
              />

              <ConsentBlock value={consents} onChange={setConsents} />
              <AuthPrimaryButton
                busy={busy}
                label={busy ? "Creating account…" : "Create account"}
              />
              <button
                type="button"
                onClick={() => {
                  setFieldErrors({});
                  setOauthError(null);
                  setEmailCodeMode(true);
                }}
                className="min-h-[44px] w-full rounded-full border border-white/15 bg-white/[0.06] px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-pearl transition-colors hover:border-gold/40 hover:bg-white/[0.10]"
              >
                Sign up with an email code
              </button>
            </form>
          )}
        </motion.div>
      </AnimatePresence>

      {(slowAuth || authRecovery) && (
        <div
          role="status"
          aria-live="polite"
          data-testid="auth-recovery"
          className="mt-3 rounded-xl border border-sky-400/30 bg-sky-500/10 p-3 text-sm text-sky-50"
        >
          <p className="font-medium">{slowAuth ? "Still working…" : "Sign-in didn't finish"}</p>
          <p className="mt-0.5 text-xs text-sky-50/80">
            {authRecovery ??
              "This is taking longer than usual. Check whether you're already signed in before trying again."}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={checkingSession}
              onClick={() => void checkSessionAgain()}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-full bg-sky-400/20 px-3 py-1 text-xs font-semibold text-sky-50 hover:bg-sky-400/30 disabled:opacity-50"
            >
              <RefreshCw className="h-3 w-3" aria-hidden />
              {checkingSession ? "Checking…" : "Check again"}
            </button>
            {slowAuth ? (
              <button
                type="button"
                onClick={() => {
                  // Deliberate restart only: never resubmit automatically.
                  authAttemptRef.current += 1;
                  authInFlightRef.current = false;
                  clearSlowAuthTimer();
                  setSlowAuth(false);
                  setAuthRecovery("You can try again now. Nothing was submitted twice.");
                  setBusy(false);
                }}
                className="min-h-[44px] rounded-full px-3 py-1 text-xs font-semibold text-sky-50/80 hover:text-sky-50"
              >
                Start over
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthRecovery(null)}
                className="min-h-[44px] rounded-full px-3 py-1 text-xs font-semibold text-sky-50/70 hover:text-sky-50"
              >
                Dismiss
              </button>
            )}
          </div>
        </div>
      )}

      <div className="my-4 flex items-center gap-3">
        <span className="h-px flex-1 bg-white/10" />
        <span className="text-[10px] font-semibold uppercase tracking-[0.3em] text-mist">or</span>
        <span className="h-px flex-1 bg-white/10" />
      </div>

      {oauthError && (
        <div
          role="alert"
          className="mb-3 flex items-start gap-3 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-sm text-amber-100"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div className="flex-1">
            <p className="font-medium capitalize">
              {oauthError.title ?? t("lgn.oauthFail", { provider: oauthError.provider })}
            </p>
            <p className="mt-0.5 text-xs text-amber-100/80">{oauthError.message}</p>
            <div className="mt-2 flex gap-2">
              {!oauthError.hideRetry && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => (oauthError.provider === "apple" ? signInApple() : signInGoogle())}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-3 py-1 text-xs font-semibold text-amber-50 hover:bg-amber-400/30 disabled:opacity-50"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden /> Try again
                </button>
              )}
              <button
                type="button"
                onClick={() => setOauthError(null)}
                className="rounded-full px-3 py-1 text-xs font-semibold text-amber-100/70 hover:text-amber-50"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {inAppWebView && (
        <div
          role="status"
          data-testid="inapp-google-banner"
          className="mb-3 flex items-start gap-3 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-sm text-amber-100"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="break-words text-xs leading-relaxed">{t("auth.inApp.googleBlocked")}</p>
            <button
              type="button"
              onClick={() =>
                openExternal(window.location.href, {
                  context: "login_inapp_google",
                  methods: ["anchor", "window_open", "window_top"],
                })
              }
              className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-amber-400/20 px-4 py-2 text-xs font-semibold text-amber-50 hover:bg-amber-400/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              {t("auth.inApp.openInBrowser")}
            </button>
          </div>
        </div>
      )}

      <button disabled={busy} onClick={signInGoogle} className={AUTH_TOKENS.ghostBtn}>
        <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden>
          <path
            fill="#EA4335"
            d="M12 10v4h5.6c-.3 1.6-2 4.6-5.6 4.6-3.4 0-6.1-2.8-6.1-6.2S8.6 6.2 12 6.2c1.9 0 3.2.8 4 1.5l2.7-2.6C16.9 3.6 14.7 2.6 12 2.6 6.8 2.6 2.6 6.8 2.6 12s4.2 9.4 9.4 9.4c5.4 0 9-3.8 9-9.1 0-.6-.1-1.1-.2-1.5H12z"
          />
        </svg>
        {t("lgn.google")}
      </button>

      {APPLE_SIGN_IN_ENABLED && (
      <button disabled={busy} onClick={signInApple} className={`${AUTH_TOKENS.ghostBtn} mt-2`}>
        <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden fill="currentColor">
          <path d="M16.365 1.43c0 1.14-.46 2.23-1.21 3.02-.81.85-2.13 1.51-3.21 1.42-.13-1.11.42-2.27 1.16-3.02.83-.85 2.24-1.49 3.26-1.42zM20.5 17.36c-.55 1.27-.82 1.84-1.53 2.96-.99 1.57-2.39 3.53-4.12 3.55-1.54.02-1.93-1-4.02-.99-2.09.01-2.52 1.01-4.06.99-1.73-.02-3.06-1.79-4.05-3.36C.04 16.99-.27 11.84 1.96 9.1c1.58-1.94 4.07-3.08 6.42-3.08 2.39 0 3.89 1.31 5.86 1.31 1.91 0 3.07-1.31 5.83-1.31 2.09 0 4.31 1.14 5.89 3.11-5.17 2.83-4.33 10.2-5.46 8.23z" />
        </svg>
        {t("lgn.apple")}
      </button>
      )}

      <CompletionScene
        open={!!successScene}
        tone="mixed"
        eyebrow="Welcome to ILWIR Sports"
        title={successScene ? `Let's go, ${successScene.name}.` : ""}
        subtitle="Your elite journey starts now."
        autoCloseMs={900}
        onDone={async () => {
          setSuccessScene(null);
          // Resolve the real next step (onboarding gate + safe redirect)
          // with strict 2s timeout so a slow profile read can never freeze login.
          let dest: string;
          try {
            const { currentSession } = await import("@/lib/current-user");
            const session = await withTimeout(currentSession(), 2000, "login session");
            const user = session?.user ?? null;
            let onboarded: boolean | null = null;
            if (user) {
              const { data: profile } = await withTimeout(
                Promise.resolve(supabase
                  .from("profiles")
                  .select("onboarded")
                  .eq("id", user.id)
                  .maybeSingle()),
                2000,
                "login profile check",
              );
              onboarded = Boolean(profile?.onboarded);
            }
            dest = resolveNextStep({
              redirect: search.redirect ?? null,
              onboardingComplete: onboarded,
            });
          } catch {
            dest = sanitizeLoginRedirect(search.redirect) ?? "/";
          }
          // Guarantee we leave /login even if soft router navigation stalls on mobile.
          if (typeof window !== "undefined") {
            const safeDest = sanitizeLoginRedirect(dest) ?? "/";
            window.setTimeout(() => {
              if (window.location.pathname === "/login") {
                window.location.replace(safeDest);
              }
            }, 1500);
          }
          navigate({ to: dest as never, replace: true });
        }}
      />
    </AuthShell>
  );
}

function ConsentRow({
  checked,
  onToggle,
  label,
  href,
  version,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
  href: string;
  version: string;
}) {
  const { t } = useI18n();
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-2xl border px-3 py-2.5 text-[11px] leading-relaxed transition-all ${
        checked
          ? "border-emerald-core/60 bg-emerald-core/5 text-pearl shadow-[0_0_0_1px_oklch(0.42_0.12_160/0.15)_inset]"
          : "border-border bg-background/40 text-mist hover:border-emerald-core/40"
      }`}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        onClick={onToggle}
        className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border transition-all ${
          checked
            ? "border-emerald-core bg-gradient-emerald shadow-emerald-soft"
            : "border-border bg-background"
        }`}
      >
        <AnimatePresence>
          {checked && (
            <motion.span
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0, opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              <CheckIcon className="h-3.5 w-3.5 text-primary-foreground" strokeWidth={3} />
            </motion.span>
          )}
        </AnimatePresence>
      </button>
      <span className="flex-1 pt-0.5">
        {t("lgn.agree")}{" "}
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="font-semibold text-pearl underline decoration-emerald-core/60 underline-offset-2 hover:text-emerald-glow"
        >
          {label}
        </a>
        <span className="ml-1.5 text-[9px] uppercase tracking-[0.2em] text-mist">
          v{version}
        </span>
      </span>
    </label>
  );
}

function CheckIcon(props: any) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function ConsentBlock({ value, onChange }: { value: Consents; onChange: (v: Consents) => void }) {
  const { t } = useI18n();
  const all = allAgreed(value);
  const toggleAll = () =>
    onChange(all ? EMPTY_CONSENTS : { terms: true, privacy: true, guidelines: true });
  return (
    <div className="space-y-2 rounded-3xl border border-emerald-core/20 bg-background/30 p-3 backdrop-blur">
      <div className="flex items-center justify-between px-1 pb-1">
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
          <ShieldCheck className="h-3 w-3" /> {t("lgn.consent")}
        </p>
        <button
          type="button"
          onClick={toggleAll}
          className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold hover:underline"
        >
          {all ? t("lgn.clear") : t("lgn.acceptAll")}
        </button>
      </div>
      <ConsentRow
        checked={value.terms}
        onToggle={() => onChange({ ...value, terms: !value.terms })}
        label={t("lg.termsTitle")}
        href="/terms"
        version={CURRENT_TERMS_VERSION}
      />
      <ConsentRow
        checked={value.privacy}
        onToggle={() => onChange({ ...value, privacy: !value.privacy })}
        label={t("lg.privacyTitle")}
        href="/privacy"
        version={CURRENT_PRIVACY_VERSION}
      />
      <ConsentRow
        checked={value.guidelines}
        onToggle={() => onChange({ ...value, guidelines: !value.guidelines })}
        label={t("lgn.guidelines")}
        href="/guidelines"
        version={CURRENT_GUIDELINES_VERSION}
      />
      <p className="px-1 pt-1 text-center text-[10px] uppercase tracking-[0.25em] text-mist">
        NO EGO. JUST ILWIR.
      </p>
    </div>
  );
}

const BANNER_STYLES: Record<
  VerificationState,
  {
    wrap: string;
    icon: React.ReactNode;
    accent: string;
    titleKey: string;
    bodyKey: string;
  }
> = {
  unverified: {
    wrap: "border-amber-500/30 bg-amber-500/5",
    icon: <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />,
    accent: "text-amber-200",
    titleKey: "lgn.b.unverified",
    bodyKey: "lgn.b.unverifiedBody",
  },
  pending: {
    wrap: "border-emerald-500/30 bg-emerald-500/5",
    icon: <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-glow" />,
    accent: "text-emerald-glow",
    titleKey: "lgn.b.pending",
    bodyKey: "lgn.b.pendingBody",
  },
  verified: {
    wrap: "border-emerald-500/40 bg-emerald-500/10",
    icon: <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-glow" />,
    accent: "text-emerald-glow",
    titleKey: "lgn.b.verified",
    bodyKey: "lgn.b.verifiedBody",
  },
};

function VerificationBanner({
  verification,
  resending,
  cooldown,
  onResend,
}: {
  verification: { state: VerificationState; email: string } | null;
  resending: boolean;
  cooldown: number;
  onResend: () => void;
}) {
  const { t } = useI18n();
  const bannerBody = (state: VerificationState, email: string) => {
    const marker = "\u0000";
    const [pre, post = ""] = t(BANNER_STYLES[state].bodyKey, { e: marker }).split(marker);
    return (
      <>
        {pre}
        <span className={`font-semibold ${state === "unverified" ? "text-amber-200" : "text-emerald-glow"}`}>{email}</span>
        {post}
      </>
    );
  };
  return (
    <AnimatePresence>
      {verification && (
        <motion.div
          key={verification.state + verification.email}
          initial={{ opacity: 0, y: -6, height: 0 }}
          animate={{ opacity: 1, y: 0, height: "auto" }}
          exit={{ opacity: 0, y: -6, height: 0 }}
          transition={{ duration: 0.22 }}
          className={`mt-4 overflow-hidden rounded-2xl border p-3 ${BANNER_STYLES[verification.state].wrap}`}
          role="status"
          aria-live="polite"
        >
          <div className="flex items-start gap-2.5">
            {BANNER_STYLES[verification.state].icon}
            <div className="flex-1 text-[12px] leading-relaxed text-pearl">
              <div
                className={`text-[10px] font-bold uppercase tracking-[0.25em] ${BANNER_STYLES[verification.state].accent}`}
              >
                {t(BANNER_STYLES[verification.state].titleKey)}
              </div>
              <div className="mt-1">
                {bannerBody(verification.state, verification.email)}
              </div>
              {verification.state !== "verified" && (
                <button
                  type="button"
                  onClick={onResend}
                  disabled={resending || cooldown > 0}
                  aria-label={t("lgn.resendAria")}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-400/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-100 transition-colors hover:bg-emerald-400/20 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {resending ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : cooldown > 0 ? (
                    <Clock className="h-3 w-3" />
                  ) : (
                    <RefreshCw className="h-3 w-3" />
                  )}
                  {cooldown > 0 ? t("lgn.resendIn", { n: cooldown }) : t("lgn.resend")}
                </button>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
