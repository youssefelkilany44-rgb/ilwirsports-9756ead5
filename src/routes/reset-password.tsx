import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Loader2, ShieldAlert, RefreshCw, Clock, MailCheck, Lock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { resetSchema } from "@/lib/validators/auth";
import { sanitizeLoginRedirect } from "@/lib/redirect-allowlist";
import {
  classifyAuthLinkError,
  classifyRecoveryError,
  readRecoveryLink,
  scrubRecoveryParams,
  RECOVERY_EXPIRED_MESSAGE,
  RECOVERY_FAILED_MESSAGE,
  RECOVERY_MISSING_MESSAGE,
  type RecoveryLink,
} from "@/lib/password-recovery";
import {
  getCooldownSeconds,
  RESEND_COOLDOWN_SECONDS,
  resendVerificationEmail,
} from "@/lib/resend-verification";
import {
  AuthShell,
  AuthField,
  AuthPrimaryButton,
  AuthSkeleton,
} from "@/components/auth/auth-shell";

const OG_IMAGE = "https://ilwirsports.app/og-default.jpg";
const PAGE_URL = "https://ilwirsports.app/reset-password";
const PAGE_TITLE = "Reset password — ILWIR Sports";
const PAGE_DESC = "Choose a new password for your ILWIR Sports account.";

type InvalidReason = "expired" | "missing" | "failed";

const INITIAL_RESET_HREF = typeof window !== "undefined" ? window.location.href : "";

function resolveArrivalLink(): RecoveryLink {
  if (typeof window === "undefined") return { kind: "none" };
  const live = readRecoveryLink(window.location.href);
  if (live.kind !== "none") return live;
  const initial = readRecoveryLink(INITIAL_RESET_HREF);
  if (initial.kind !== "none") {
    try {
      const liveUrl = new URL(window.location.href);
      const initialUrl = new URL(INITIAL_RESET_HREF);
      if (liveUrl.pathname === initialUrl.pathname) return initial;
    } catch {
      /* fall through */
    }
  }
  return live;
}

export const Route = createFileRoute("/reset-password")({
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
  validateSearch: (search: Record<string, unknown>): { next?: string } => {
    const raw = search.next ?? search.redirect;
    const safe = sanitizeLoginRedirect(raw);
    return safe ? { next: safe } : {};
  },
  component: ResetPage,
});

function ResetPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<"checking" | "ready" | "invalid">("checking");
  const [invalidReason, setInvalidReason] = useState<InvalidReason>("missing");
  const [recoveryEmail, setRecoveryEmail] = useState<string | null>(null);
  const ready = status === "ready";
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const graceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;

    const markInvalid = (reason: InvalidReason) => {
      if (cancelled) return;
      setInvalidReason(reason);
      setStatus("invalid");
    };

    const markReady = (session: Session | null) => {
      if (cancelled) return;
      const user = session?.user ?? null;
      if (user?.email) setRecoveryEmail(user.email);
      if (user && !user.email_confirmed_at) {
        setUnverifiedEmail(user.email ?? null);
      } else {
        setUnverifiedEmail(null);
      }
      setStatus("ready");
    };

    const scrub = () => {
      try {
        window.history.replaceState(
          window.history.state,
          "",
          scrubRecoveryParams(window.location.href),
        );
      } catch {
        /* best-effort URL scrubbing */
      }
    };

    const acceptStoredSession = async (): Promise<boolean> => {
      try {
        const { data } = await supabase.auth.getSession();
        if (cancelled) return true;
        if (data.session?.user) {
          scrub();
          markReady(data.session);
          return true;
        }
      } catch {
        /* fall through to invalid */
      }
      return false;
    };

    const link = resolveArrivalLink();
    if (link.kind === "error") {
      const kind = classifyRecoveryError({ code: link.code, description: link.description });
      markInvalid(kind === "expired" ? "expired" : "failed");
      return;
    }

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      if (event === "PASSWORD_RECOVERY" || (event === "SIGNED_IN" && session?.user)) {
        markReady(session);
      }
    });

    (async () => {
      try {
        if (link.kind === "tokens") {
          try {
            const { data, error } = await supabase.auth.setSession({
              access_token: link.accessToken,
              refresh_token: link.refreshToken,
            });
            if (cancelled) return;
            if (!error && data.session?.user) {
              scrub();
              markReady(data.session);
              return;
            }
          } catch {
            /* fall back to a session the SDK may already have installed */
          }
          if (await acceptStoredSession()) return;
          markInvalid("expired");
          return;
        }

        if (link.kind === "code") {
          try {
            const { data, error } = await supabase.auth.exchangeCodeForSession(link.code);
            if (cancelled) return;
            if (!error && data.session?.user) {
              scrub();
              markReady(data.session);
              return;
            }
          } catch {
            /* code may already have been exchanged by the SDK initialiser */
          }
          if (await acceptStoredSession()) return;
          markInvalid("expired");
          return;
        }

        if (link.kind === "token_hash") {
          try {
            const { data, error } = await supabase.auth.verifyOtp({
              token_hash: link.tokenHash,
              type: "recovery",
            });
            if (cancelled) return;
            if (!error && data.session?.user) {
              scrub();
              markReady(data.session);
              return;
            }
          } catch {
            /* fall through to the invalid state */
          }
          markInvalid("expired");
          return;
        }

        if (await acceptStoredSession()) return;
        graceTimer.current = setTimeout(async () => {
          if (cancelled) return;
          if (await acceptStoredSession()) return;
          markInvalid("missing");
        }, 2500);
      } catch {
        markInvalid("failed");
      }
    })();

    return () => {
      cancelled = true;
      if (graceTimer.current) clearTimeout(graceTimer.current);
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) {
      if (tick.current) clearInterval(tick.current);
      tick.current = null;
      return;
    }
    tick.current = setInterval(() => setCooldown((c) => (c <= 1 ? 0 : c - 1)), 1000);
    return () => {
      if (tick.current) clearInterval(tick.current);
    };
  }, [cooldown]);

  useEffect(() => {
    if (unverifiedEmail) setCooldown(getCooldownSeconds(unverifiedEmail));
  }, [unverifiedEmail]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const parsed = resetSchema.safeParse({ password });
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);
    setBusy(true);
    const emailBefore = recoveryEmail ?? "";
    const { data, error } = await supabase.auth.updateUser({ password: parsed.data.password });
    setBusy(false);
    if (error) {
      const info = classifyAuthLinkError(error as { message?: string; code?: string; status?: number });
      if (info.kind === "expired") {
        setInvalidReason("expired");
        setStatus("invalid");
        return;
      }
      return toast.error(info.message);
    }
    toast.success("Password updated.");

    const verified = data.user?.email_confirmed_at;
    if (!verified) {
      setUnverifiedEmail(data.user?.email ?? null);
      await supabase.auth.signOut();
      return;
    }

    let session = null as Session | null;
    try {
      session = (await supabase.auth.getSession()).data.session ?? null;
    } catch {
      session = null;
    }
    const fallbackEmail = data.user?.email ?? emailBefore;
    if (!session?.user && fallbackEmail) {
      try {
        const signedIn = await supabase.auth.signInWithPassword({
          email: fallbackEmail,
          password: parsed.data.password,
        });
        session = signedIn.data?.session ?? null;
      } catch {
        session = null;
      }
    }
    if (!session?.user) {
      toast.message("Your password is updated. Sign in with your new password.");
      navigate({ to: "/login", replace: true });
      return;
    }

    const userId = data.user?.id ?? session.user.id;
    let profileRow: { onboarded?: boolean | null } | null = null;
    try {
      const res = await supabase
        .from("profiles")
        .select("onboarded")
        .eq("id", userId)
        .maybeSingle();
      profileRow = (res.data as { onboarded?: boolean | null } | null) ?? null;
    } catch {
      profileRow = null;
    }
    if (!profileRow?.onboarded) {
      navigate({ to: profileRow?.onboarded ? "/" : "/onboarding", replace: true });
      return;
    }
    const safeNext = sanitizeLoginRedirect(search.next);
    navigate({ to: (safeNext ?? "/") as never, replace: true });
  };

  const handleResend = async () => {
    const target = unverifiedEmail;
    if (!target) return;
    setResending(true);
    const result = await resendVerificationEmail(target);
    setResending(false);
    if (!result.ok) {
      if (result.reason === "cooldown") {
        setCooldown(result.waitSeconds);
        return toast.error(`Please wait ${result.waitSeconds}s before requesting another email.`);
      }
      if (result.reason === "quota") {
        return toast.error("Too many verification emails sent. Try again in an hour.");
      }
      return toast.error(result.message);
    }
    setCooldown(RESEND_COOLDOWN_SECONDS);
    toast.success(`Verification email sent to ${target}.`);
  };

  if (unverifiedEmail) {
    return (
      <AuthShell
        title={
          <>
            Almost <span className="text-gradient-gold">there</span>.
          </>
        }
        subtitle="Verify your email to activate your account."
        backHref="/login"
      >
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-amber-200">
                Verify your email first
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-pearl">
                Your password is updated, but{" "}
                <span className="font-semibold">{unverifiedEmail}</span> hasn't been verified yet.
                Open the verification email to activate your account before signing in.
              </p>
              <button
                type="button"
                onClick={handleResend}
                disabled={resending || cooldown > 0}
                aria-label="Resend verification email"
                className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-100 transition-colors hover:bg-amber-400/20 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {resending ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : cooldown > 0 ? (
                  <Clock className="h-3 w-3" />
                ) : (
                  <RefreshCw className="h-3 w-3" />
                )}
                {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend verification"}
              </button>
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-start gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-[11px] leading-relaxed text-mist">
          <MailCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-glow" />
          <span>
            After verifying, return to{" "}
            <Link
              to="/login"
              className="font-semibold text-pearl underline decoration-gold/60 underline-offset-2 hover:text-gold"
            >
              sign in
            </Link>{" "}
            with your new password.
          </span>
        </div>
      </AuthShell>
    );
  }

  if (status === "invalid") {
    const detail =
      invalidReason === "expired"
        ? RECOVERY_EXPIRED_MESSAGE
        : invalidReason === "failed"
          ? RECOVERY_FAILED_MESSAGE
          : RECOVERY_MISSING_MESSAGE;
    return (
      <AuthShell
        title={
          <>
            Link <span className="text-gradient-gold">expired</span>.
          </>
        }
        subtitle="This reset link can't be used."
        backHref="/login"
      >
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-amber-200">
                Reset link expired or already used
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-pearl">{detail}</p>
            </div>
          </div>
        </div>

        <Link
          to="/forgot-password"
          className="mt-3 block w-full rounded-full border border-white/15 bg-white/[0.06] px-6 py-3 text-center font-display text-sm font-bold uppercase tracking-[0.2em] text-pearl transition-all hover:border-gold/40 hover:bg-white/[0.10] active:scale-[0.98]"
        >
          Request a new link
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={
        <>
          Set a <span className="text-gradient-gold">new password</span>.
        </>
      }
      subtitle={
        ready
          ? recoveryEmail
            ? `Choose a new password for ${recoveryEmail} — at least 8 characters.`
            : "Choose a new password — at least 8 characters."
          : "Verifying your reset link…"
      }
      backHref="/login"
    >
      {ready ? (
        <form onSubmit={submit} className="space-y-3">
          <AuthField
            icon={<Lock className="h-4 w-4" />}
            type="password"
            placeholder="New password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            minLength={8}
          />
          <AuthPrimaryButton busy={busy} label="Update password" />
        </form>
      ) : (
        <div className="space-y-3" aria-busy="true" aria-live="polite">
          <AuthSkeleton />
          <AuthSkeleton height="h-12" />
        </div>
      )}
    </AuthShell>
  );
}
